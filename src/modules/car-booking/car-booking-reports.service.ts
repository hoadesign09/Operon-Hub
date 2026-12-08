import ExcelJS from 'exceljs';
import { sql } from 'kysely';
import { getDb } from '@/config/database';
import { evaluateComplianceAlert } from '@/lib/portable/car-booking-calculator';
import { formatVND } from '@/lib/portable/currency-utils';
import { formatDateTimeVN, formatDateVN } from '@/lib/portable/date-utils';
import {
  getCalendarYearBounds,
  parseOptionalYearParam,
} from '@/lib/portable/fiscal-year-utils';
import {
  buildStructuredPdfDocument,
  generatePdfBuffer,
  type PdfSignatureSlot,
} from '@/lib/portable/pdf-generator';
import type { AuthContext } from '@/modules/auth/auth.service';
import { canAccessBranch, getBranchScopeIds } from '@/modules/auth/branch-scope';
import {
  normalizeIsoDateOnly,
} from '@/modules/car-booking/car-booking-access.service';
import {
  getCarBookingDetail,
  listCarBookings,
  type ListCarBookingsQuery,
} from '@/modules/car-booking/car-bookings.service';

export interface CarBookingSummaryStats {
  monthTotal: number;
  pendingApprovalCount: number;
  pendingDispatchCount: number;
  activeTripsToday: number;
  availableVehicles: number;
  totalVehicles: number;
  availableDrivers: number;
  totalDrivers: number;
  monthDistanceKm: number;
  monthTotalCost: number;
  complianceAlertsCount: number;
}

const STATUS_LABELS_VI: Record<string, string> = {
  DRAFT: 'Bản nháp',
  PENDING_APPROVAL: 'Chờ phê duyệt',
  APPROVED: 'Đã duyệt (Chờ điều xe)',
  DISPATCHED: 'Đã điều xe',
  IN_PROGRESS: 'Đang thực hiện',
  COMPLETED: 'Hoàn thành',
  REJECTED: 'Từ chối',
  CANCELLED: 'Đã hủy',
};

const SCOPE_LABELS_VI: Record<string, string> = {
  INNER_CITY: 'Nội thành',
  INTER_CITY: 'Ngoại tỉnh / Liên tỉnh',
  AIRPORT: 'Đưa đón Sân bay',
  CLIENT_VIP: 'Đưa đón Khách VIP',
};

const TRIP_TYPE_LABELS_VI: Record<string, string> = {
  ONE_WAY: 'Một chiều',
  ROUND_TRIP: 'Khứ hồi',
  MULTI_STOP: 'Nhiều điểm dừng',
};

export async function getCarBookingSummary(
  auth: AuthContext,
  branchIdParam?: string | null,
  yearParam?: string | null,
): Promise<CarBookingSummaryStats> {
  const db = getDb();
  let filterBranchId: number | null = null;
  if (branchIdParam) {
    const parsed = Number(branchIdParam);
    if (Number.isInteger(parsed) && parsed > 0) {
      if (!canAccessBranch(auth, parsed)) {
        return {
          monthTotal: 0,
          pendingApprovalCount: 0,
          pendingDispatchCount: 0,
          activeTripsToday: 0,
          availableVehicles: 0,
          totalVehicles: 0,
          availableDrivers: 0,
          totalDrivers: 0,
          monthDistanceKm: 0,
          monthTotalCost: 0,
          complianceAlertsCount: 0,
        };
      }
      filterBranchId = parsed;
    }
  }

  const branchScopeIds = getBranchScopeIds(auth);
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const monthStart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01 00:00:00`;
  const todayStart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} 00:00:00`;
  const todayEnd = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} 23:59:59`;

  const applyBranchScope = <T extends { where: (...args: never[]) => T }>(
    q: T,
    col: string,
  ): T => {
    if (filterBranchId) {
      return (q as unknown as { where: (c: string, op: string, v: unknown) => T }).where(
        col,
        '=',
        filterBranchId,
      );
    }
    if (branchScopeIds !== null) {
      return (q as unknown as { where: (c: string, op: string, v: unknown) => T }).where(
        col,
        'in',
        branchScopeIds,
      );
    }
    return q;
  };

  let bookingAgg = db
    .selectFrom('car_bookings')
    .select([
      sql<number>`SUM(CASE WHEN start_time >= ${monthStart} THEN 1 ELSE 0 END)`.as('month_total'),
      sql<number>`SUM(CASE WHEN status = 'PENDING_APPROVAL' THEN 1 ELSE 0 END)`.as('pending_approval'),
      sql<number>`SUM(CASE WHEN status = 'APPROVED' THEN 1 ELSE 0 END)`.as('pending_dispatch'),
      sql<number>`SUM(CASE WHEN status IN ('DISPATCHED','IN_PROGRESS') AND start_time <= ${todayEnd} AND end_time >= ${todayStart} THEN 1 ELSE 0 END)`.as('active_today'),
      sql<number>`COALESCE(SUM(CASE WHEN status = 'COMPLETED' AND start_time >= ${monthStart} THEN COALESCE(actual_distance_km, 0) ELSE 0 END), 0)`.as('month_km'),
      sql<number>`COALESCE(SUM(CASE WHEN status = 'COMPLETED' AND start_time >= ${monthStart} THEN COALESCE(total_cost, 0) ELSE 0 END), 0)`.as('month_cost'),
    ])
    .where('deleted_at', 'is', null);

  const parsedYear = parseOptionalYearParam(yearParam);
  if (parsedYear !== null) {
    const bounds = getCalendarYearBounds(parsedYear);
    bookingAgg = bookingAgg
      .where('end_time', '>=', `${bounds.startDate} 00:00:00`)
      .where('start_time', '<=', `${bounds.endDate} 23:59:59`);
  }

  let vehiclesList = db
    .selectFrom('company_vehicles')
    .select([
      'status',
      'registration_expiry_date',
      'insurance_expiry_date',
      'next_maintenance_date',
      'current_odometer_km',
      'next_maintenance_km',
    ])
    .where('deleted_at', 'is', null);

  let driversList = db
    .selectFrom('company_drivers')
    .select(['status', 'license_expiry_date'])
    .where('deleted_at', 'is', null);

  bookingAgg = applyBranchScope(bookingAgg as never, 'branch_id') as typeof bookingAgg;
  vehiclesList = applyBranchScope(vehiclesList as never, 'branch_id') as typeof vehiclesList;
  driversList = applyBranchScope(driversList as never, 'branch_id') as typeof driversList;

  const [bStats, vRows, dRows] = await Promise.all([
    bookingAgg.executeTakeFirst(),
    vehiclesList.execute(),
    driversList.execute(),
  ]);

  let availableVehicles = 0;
  let complianceAlertsCount = 0;

  for (const v of vRows) {
    if (v.status === 'AVAILABLE') {
      availableVehicles += 1;
    }
    const alert = evaluateComplianceAlert({
      registrationExpiryDate: normalizeIsoDateOnly(v.registration_expiry_date),
      insuranceExpiryDate: normalizeIsoDateOnly(v.insurance_expiry_date),
      nextMaintenanceDate: normalizeIsoDateOnly(v.next_maintenance_date),
      currentOdometerKm: Number(v.current_odometer_km ?? 0),
      nextMaintenanceKm: v.next_maintenance_km !== null ? Number(v.next_maintenance_km) : null,
      now,
    });
    if (alert.level !== 'OK') {
      complianceAlertsCount += 1;
    }
  }

  let availableDrivers = 0;
  for (const d of dRows) {
    if (d.status === 'AVAILABLE') {
      availableDrivers += 1;
    }
    const alert = evaluateComplianceAlert({
      licenseExpiryDate: normalizeIsoDateOnly(d.license_expiry_date),
      now,
    });
    if (alert.level !== 'OK') {
      complianceAlertsCount += 1;
    }
  }

  return {
    monthTotal: Number(bStats?.month_total ?? 0),
    pendingApprovalCount: Number(bStats?.pending_approval ?? 0),
    pendingDispatchCount: Number(bStats?.pending_dispatch ?? 0),
    activeTripsToday: Number(bStats?.active_today ?? 0),
    availableVehicles,
    totalVehicles: vRows.length,
    availableDrivers,
    totalDrivers: dRows.length,
    monthDistanceKm: Number(bStats?.month_km ?? 0),
    monthTotalCost: Number(bStats?.month_cost ?? 0),
    complianceAlertsCount,
  };
}

export async function exportCarBookingsExcel(
  auth: AuthContext,
  query: ListCarBookingsQuery,
): Promise<Buffer> {
  const { items } = await listCarBookings(
    auth,
    { ...query, page: '1', limit: '5000', calendar: undefined },
    { maxLimit: 5000 },
  );

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Operon Hub';
  workbook.created = new Date();

  const headerStyle: Partial<ExcelJS.Style> = {
    font: { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4E89' } },
    alignment: { vertical: 'middle', horizontal: 'center', wrapText: true },
  };

  // Sheet 1: Danh_sach_chuyen_di
  const sheet1 = workbook.addWorksheet('Danh_sach_chuyen_di');
  sheet1.mergeCells('A1:P1');
  const t1 = sheet1.getCell('A1');
  t1.value = 'BÁO CÁO DANH SÁCH CHUYẾN XE CÔNG TÁC & CHI PHÍ VẬN HÀNH';
  t1.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF0F172A' } };
  t1.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet1.getRow(1).height = 24;

  sheet1.mergeCells('A2:P2');
  const s1 = sheet1.getCell('A2');
  s1.value = `Ngày xuất: ${formatDateTimeVN(new Date())} | Tổng số phiếu: ${items.length}`;
  s1.font = { name: 'Arial', size: 9, italic: true, color: { argb: 'FF475569' } };

  const headers1 = [
    'Mã phiếu',
    'Chi nhánh',
    'Người đề nghị',
    'Phòng ban',
    'Mục đích chuyến đi',
    'Điểm đón',
    'Điểm đến',
    'Phạm vi',
    'Khởi hành',
    'Dự kiến về',
    'Biển số xe',
    'Tài xế',
    'Trạng thái',
    'Km thực tế',
    'Tổng chi phí (VNĐ)',
    'Đánh giá',
  ];
  const hRow1 = sheet1.getRow(4);
  hRow1.height = 24;
  headers1.forEach((h, i) => {
    const cell = hRow1.getCell(i + 1);
    cell.value = h;
    cell.style = headerStyle;
  });

  const vehicleRollup = new Map<
    string,
    { plate: string; vehicleName: string; trips: number; completed: number; totalKm: number; fuel: number; toll: number; parking: number; other: number; totalCost: number }
  >();

  items.forEach((b, idx) => {
    const row = sheet1.getRow(5 + idx);
    row.height = 20;
    const values = [
      b.bookingCode,
      b.branchName,
      b.requesterName,
      b.departmentName ?? '',
      b.purpose,
      b.pickupLocation,
      b.destination,
      SCOPE_LABELS_VI[b.tripScope] ?? b.tripScope,
      formatDateTimeVN(b.startTime),
      formatDateTimeVN(b.endTime),
      b.vehiclePlateNumber ?? 'Chưa điều xe',
      b.driveMode === 'SELF_DRIVE' ? 'Tự lái' : (b.driverName ?? ''),
      STATUS_LABELS_VI[b.status] ?? b.status,
      b.actualDistanceKm ?? 0,
      b.totalCost,
      b.serviceRating ? `${b.serviceRating}/5` : '',
    ];
    values.forEach((v, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = v;
      cell.font = { name: 'Arial', size: 10, color: { argb: 'FF1E293B' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colIdx === 13 || colIdx === 14 ? 'right' : colIdx === 15 ? 'center' : 'left',
      };
      if (colIdx === 13 || colIdx === 14) {
        cell.numFmt = '#,##0';
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCFD6DF' } },
        bottom: { style: 'thin', color: { argb: 'FFCFD6DF' } },
        left: { style: 'thin', color: { argb: 'FFCFD6DF' } },
        right: { style: 'thin', color: { argb: 'FFCFD6DF' } },
      };
    });

    if (b.vehiclePlateNumber) {
      const existing = vehicleRollup.get(b.vehiclePlateNumber) ?? {
        plate: b.vehiclePlateNumber,
        vehicleName: b.vehicleName ?? '',
        trips: 0,
        completed: 0,
        totalKm: 0,
        fuel: 0,
        toll: 0,
        parking: 0,
        other: 0,
        totalCost: 0,
      };
      existing.trips += 1;
      if (b.status === 'COMPLETED') {
        existing.completed += 1;
        existing.totalKm += b.actualDistanceKm ?? 0;
        existing.fuel += b.fuelCost;
        existing.toll += b.tollCost;
        existing.parking += b.parkingCost;
        existing.other += b.otherCost;
        existing.totalCost += b.totalCost;
      }
      vehicleRollup.set(b.vehiclePlateNumber, existing);
    }
  });

  const widths1 = [18, 18, 22, 20, 32, 26, 26, 18, 18, 18, 15, 20, 20, 13, 18, 11];
  widths1.forEach((w, i) => {
    sheet1.getColumn(i + 1).width = w;
  });
  sheet1.views = [{ state: 'frozen', ySplit: 4 }];
  if (items.length > 0) {
    sheet1.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: 16 } };
  }

  // Sheet 2: Tong_hop_theo_xe
  const sheet2 = workbook.addWorksheet('Tong_hop_theo_xe');
  sheet2.mergeCells('A1:J1');
  const t2 = sheet2.getCell('A1');
  t2.value = 'TỔNG HỢP SỐ CHUYẾN, SỐ KM & CHI PHÍ VẬN HÀNH THEO PHƯƠNG TIỆN';
  t2.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF0F172A' } };
  sheet2.getRow(1).height = 24;

  const headers2 = [
    'Biển số xe',
    'Tên phương tiện',
    'Tổng số chuyến',
    'Đã hoàn thành',
    'Tổng Km thực tế',
    'Xăng / Nhiên liệu (VNĐ)',
    'Cầu đường / BOT (VNĐ)',
    'Gửi xe (VNĐ)',
    'Chi phí khác (VNĐ)',
    'Tổng chi phí (VNĐ)',
  ];
  const hRow2 = sheet2.getRow(3);
  hRow2.height = 24;
  headers2.forEach((h, i) => {
    const cell = hRow2.getCell(i + 1);
    cell.value = h;
    cell.style = headerStyle;
  });

  const rollupRows = Array.from(vehicleRollup.values());
  rollupRows.forEach((r, idx) => {
    const row = sheet2.getRow(4 + idx);
    row.height = 20;
    const vals = [
      r.plate,
      r.vehicleName,
      r.trips,
      r.completed,
      r.totalKm,
      r.fuel,
      r.toll,
      r.parking,
      r.other,
      r.totalCost,
    ];
    vals.forEach((v, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = v;
      cell.font = { name: 'Arial', size: 10, color: { argb: 'FF1E293B' } };
      cell.alignment = { vertical: 'middle', horizontal: colIdx >= 2 ? 'right' : 'left' };
      if (colIdx >= 2) {
        cell.numFmt = '#,##0';
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCFD6DF' } },
        bottom: { style: 'thin', color: { argb: 'FFCFD6DF' } },
        left: { style: 'thin', color: { argb: 'FFCFD6DF' } },
        right: { style: 'thin', color: { argb: 'FFCFD6DF' } },
      };
    });
  });

  [16, 30, 16, 16, 16, 20, 20, 16, 18, 20].forEach((w, i) => {
    sheet2.getColumn(i + 1).width = w;
  });
  sheet2.views = [{ state: 'frozen', ySplit: 3 }];

  const arr = await workbook.xlsx.writeBuffer();
  return Buffer.from(arr);
}

export async function buildCarBookingDispatchPdf(
  auth: AuthContext,
  bookingId: number,
): Promise<{ buffer: Buffer; fileName: string }> {
  const { booking, approvalDetail } = await getCarBookingDetail(auth, bookingId);

  const signatures: PdfSignatureSlot[] = [
    {
      title: 'NGƯỜI ĐỀ NGHỊ',
      roleTitle: booking.departmentName ?? 'Đơn vị đề nghị',
      name: booking.requesterName,
      statusText: 'Đã lập phiếu',
      statusTone: 'approved',
      signedAt: formatDateTimeVN(booking.createdAt),
    },
    {
      title: 'ĐIỀU PHỐI ĐỘI XE',
      roleTitle: 'Hành chính Văn phòng',
      name: booking.dispatchedByName ?? 'Chưa phân công',
      statusText: booking.dispatchedAt ? 'Đã điều xe' : 'Chờ điều xe',
      statusTone: booking.dispatchedAt ? 'approved' : 'pending',
      signedAt: booking.dispatchedAt ? formatDateTimeVN(booking.dispatchedAt) : undefined,
    },
    {
      title: 'TÀI XẾ PHỤ TRÁCH',
      roleTitle: booking.driveMode === 'SELF_DRIVE' ? 'Nhân viên tự lái' : 'Đội xe công ty',
      name:
        booking.driveMode === 'SELF_DRIVE'
          ? booking.requesterName
          : (booking.driverName ?? 'Chưa gán'),
      statusText: booking.status === 'COMPLETED' ? 'Đã hoàn thành' : 'Tiếp nhận lệnh',
      statusTone: booking.status === 'COMPLETED' ? 'approved' : 'draft',
    },
    {
      title: 'PHÊ DUYỆT',
      roleTitle: approvalDetail?.request.currentApproverRoleName ?? 'Lãnh đạo phụ trách',
      statusText:
        approvalDetail?.request.status === 'APPROVED'
          ? 'Đã phê duyệt'
          : approvalDetail?.request.status === 'REJECTED'
            ? 'Từ chối'
            : booking.status === 'DISPATCHED' || booking.status === 'COMPLETED'
              ? 'Xác nhận'
              : 'Chờ duyệt',
      statusTone:
        approvalDetail?.request.status === 'APPROVED'
          ? 'approved'
          : approvalDetail?.request.status === 'REJECTED'
            ? 'rejected'
            : 'pending',
    },
  ];

  const doc = buildStructuredPdfDocument({
    companyName: 'OPERON HUB — BỘ PHẬN HÀNH CHÍNH & QUẢN LÝ ĐỘI XE',
    companyMeta: `Chi nhánh: ${booking.branchName} (${booking.branchCode}) | Ngày in: ${formatDateVN(new Date())}`,
    title: 'LỆNH ĐIỀU XE CÔNG TÁC',
    subtitle: `Mã phiếu: ${booking.bookingCode} | Trạng thái: ${STATUS_LABELS_VI[booking.status] ?? booking.status}`,
    pageSize: 'A4',
    metadata: [
      { label: 'Mã phiếu điều xe', value: booking.bookingCode },
      { label: 'Người đề nghị', value: booking.requesterName },
      { label: 'Phòng ban', value: booking.departmentName ?? '—' },
      { label: 'Phạm vi / Loại chuyến', value: `${SCOPE_LABELS_VI[booking.tripScope] ?? booking.tripScope} · ${TRIP_TYPE_LABELS_VI[booking.tripType] ?? booking.tripType}` },
      { label: 'Thời gian đi (dự kiến)', value: formatDateTimeVN(booking.startTime) },
      { label: 'Thời gian về (dự kiến)', value: formatDateTimeVN(booking.endTime) },
    ],
    sections: [
      {
        title: '1. Thông tin Hành trình & Hành khách',
        labelHeader: 'Hạng mục',
        valueHeader: 'Nội dung chi tiết',
        noteHeader: 'Ghi chú',
        columnWidths: ['28%', '46%', '26%'],
        rows: [
          { label: 'Mục đích chuyến đi', value: booking.purpose, note: `Ưu tiên: ${booking.priority}` },
          { label: 'Điểm đón', value: booking.pickupLocation, note: '' },
          { label: 'Điểm đến', value: booking.destination, note: booking.waypoints.length > 0 ? `Điểm dừng: ${booking.waypoints.join(' → ')}` : '' },
          {
            label: 'Hành khách',
            value: `${booking.passengerCount} người`,
            note: booking.passengersSummary ?? '',
          },
          {
            label: 'Yêu cầu bổ sung',
            value: booking.notes ?? 'Không có',
            note: booking.estimatedDistanceKm ? `Dự kiến ~${booking.estimatedDistanceKm} km` : '',
          },
        ],
      },
      {
        title: '2. Phương tiện & Tài xế Điều phối',
        labelHeader: 'Thông số',
        valueHeader: 'Thông tin phân công',
        noteHeader: 'Ghi chú',
        columnWidths: ['28%', '46%', '26%'],
        rows: [
          {
            label: 'Phương tiện / Biển số',
            value: booking.vehiclePlateNumber
              ? `${booking.vehiclePlateNumber} — ${booking.vehicleName ?? ''}`
              : 'Chưa gán xe',
            note: booking.vehicleSeatCapacity ? `${booking.vehicleSeatCapacity} chỗ ngồi` : '',
            isBold: true,
          },
          {
            label: 'Chế độ & Tài xế',
            value:
              booking.driveMode === 'SELF_DRIVE'
                ? 'Nhân viên tự lái'
                : booking.driverName
                  ? `${booking.driverName}${booking.driverPhone ? ` (${booking.driverPhone})` : ''}`
                  : 'Chưa gán tài xế',
            note: booking.dispatchNote ?? '',
          },
        ],
      },
      {
        title: '3. Ghi nhận Công-tơ-mét & Chi phí Thực tế',
        labelHeader: 'Khoản mục',
        valueHeader: 'Giá trị thực tế',
        noteHeader: 'Ghi chú',
        valueAlignment: 'right',
        columnWidths: ['36%', '32%', '32%'],
        rows: [
          {
            label: 'Giờ đi / Giờ về thực tế',
            value:
              booking.actualStartTime || booking.actualEndTime
                ? `${booking.actualStartTime ? formatDateTimeVN(booking.actualStartTime) : '—'} → ${booking.actualEndTime ? formatDateTimeVN(booking.actualEndTime) : '—'}`
                : 'Ghi tay khi chạy / chưa chốt',
            note: '',
          },
          {
            label: 'Công-tơ-mét đi → về',
            value:
              booking.startOdometerKm !== null || booking.endOdometerKm !== null
                ? `${(booking.startOdometerKm ?? 0).toLocaleString('vi-VN')} → ${(booking.endOdometerKm ?? 0).toLocaleString('vi-VN')} km`
                : '—',
            note:
              booking.actualDistanceKm !== null
                ? `Thực chạy: ${booking.actualDistanceKm.toLocaleString('vi-VN')} km`
                : '',
          },
          { label: 'Chi phí xăng / nhiên liệu', value: formatVND(booking.fuelCost), note: '' },
          { label: 'Phí cầu đường / BOT', value: formatVND(booking.tollCost), note: '' },
          { label: 'Phí gửi xe / bến bãi', value: formatVND(booking.parkingCost), note: '' },
          { label: 'Chi phí phát sinh khác', value: formatVND(booking.otherCost), note: booking.tripNotes ?? '' },
        ],
        totalLabel: 'TỔNG CHI PHÍ CHUYẾN ĐI',
        totalValue: formatVND(booking.totalCost),
        totalNote: booking.serviceRating ? `Đánh giá: ${booking.serviceRating}/5 sao` : '',
      },
    ],
    signatureSectionTitle: 'XÁC NHẬN ĐIỀU ĐỘNG & HOÀN THÀNH CHUYẾN XE',
    signatures,
    footerLeftText: `Operon Hub • Lệnh điều xe ${booking.bookingCode}`,
  });

  const buffer = await generatePdfBuffer(doc);
  return {
    buffer,
    fileName: `Lenh-Dieu-Xe-${booking.bookingCode}.pdf`,
  };
}
