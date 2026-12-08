import ExcelJS from 'exceljs';
import { formatDateTimeVN } from '@/lib/portable/date-utils';
import { listAuditLogs, type ListAuditLogsQuery } from '@/modules/audit/audit.service';
import {
  listEntityVersions,
  verifyEntityVersionsIntegrity,
  type EntityVersionListFilter,
} from '@/modules/audit/entity-versions.service';
import type { AuthContext } from '@/modules/auth/auth.service';
import { AppError } from '@/shared/api-response';

const MAX_EXPORT_ROWS = 5000;
const HEADER_BG = 'FF1E3A8A';
const HEADER_TEXT = 'FFFFFFFF';
const ZEBRA_BG = 'FFF8FAFC';
const BORDER_COLOR = 'FFD1D5DB';

const ACTION_TYPE_LABELS: Record<string, string> = {
  CREATE: 'Tạo mới',
  UPDATE: 'Chỉnh sửa',
  CANCEL: 'Hủy bỏ',
  DELETE: 'Xóa',
  STATUS_CHANGE: 'Chuyển trạng thái',
  AUTH: 'Xác thực',
  SYSTEM: 'Hệ thống',
};

function styleHeaderRow(row: ExcelJS.Row): void {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: HEADER_TEXT } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_BG } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: BORDER_COLOR } },
      bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
      left: { style: 'thin', color: { argb: BORDER_COLOR } },
      right: { style: 'thin', color: { argb: BORDER_COLOR } },
    };
  });
}

function styleDataRow(row: ExcelJS.Row, isZebra: boolean): void {
  row.height = 20;
  row.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 10, color: { argb: 'FF1E293B' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    if (isZebra) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_BG } };
    }
    cell.border = {
      top: { style: 'thin', color: { argb: BORDER_COLOR } },
      bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
      left: { style: 'thin', color: { argb: BORDER_COLOR } },
      right: { style: 'thin', color: { argb: BORDER_COLOR } },
    };
  });
}

async function fetchAllFilteredVersions(
  filter: EntityVersionListFilter,
  auth: AuthContext,
) {
  const first = await listEntityVersions({ ...filter, page: '1', limit: '100' }, auth);
  if (first.meta.total > MAX_EXPORT_ROWS) {
    throw new AppError(
      'EXPORT_LIMIT_EXCEEDED',
      `Số lượng bản ghi (${first.meta.total}) vượt quá giới hạn ${MAX_EXPORT_ROWS} dòng/lần xuất. Vui lòng thu hẹp khoảng thời gian hoặc bộ lọc.`,
      400,
    );
  }
  const all = [...first.items];
  for (let p = 2; p <= first.meta.totalPages; p += 1) {
    const next = await listEntityVersions({ ...filter, page: String(p), limit: '100' }, auth);
    all.push(...next.items);
  }
  return all;
}

async function fetchAllFilteredAuditLogs(query: ListAuditLogsQuery, auth: AuthContext) {
  const first = await listAuditLogs({ ...query, page: '1', limit: '100' }, auth);
  if (first.meta.total > MAX_EXPORT_ROWS) {
    throw new AppError(
      'EXPORT_LIMIT_EXCEEDED',
      `Số lượng bản ghi (${first.meta.total}) vượt quá giới hạn ${MAX_EXPORT_ROWS} dòng/lần xuất. Vui lòng thu hẹp khoảng thời gian hoặc bộ lọc.`,
      400,
    );
  }
  const all = [...first.items];
  for (let p = 2; p <= first.meta.totalPages; p += 1) {
    const next = await listAuditLogs({ ...query, page: String(p), limit: '100' }, auth);
    all.push(...next.items);
  }
  return all;
}

/**
 * Xuất file Excel (.xlsx) 2 sheet phục vụ đối soát lịch sử phiên bản / nhật ký hệ thống & chứng thực SHA-256.
 */
export async function exportAuditReconciliationExcel(
  auth: AuthContext,
  options: {
    mode: 'versions' | 'audit';
    filter: ListAuditLogsQuery;
  },
): Promise<{ buffer: Buffer; filename: string }> {
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  workbook.modified = new Date();

  const integrity = await verifyEntityVersionsIntegrity({
    moduleCode: options.filter.moduleCode,
    entityType: options.filter.entityType,
    entityId: options.filter.entityId,
    dateFrom: options.filter.dateFrom,
    dateTo: options.filter.dateTo,
    maxEntities: 200,
  });

  let totalExportedRows = 0;

  if (options.mode === 'audit') {
    const rows = await fetchAllFilteredAuditLogs(options.filter, auth);
    totalExportedRows = rows.length;

    const sheet = workbook.addWorksheet('Nhat_ky_He_thong');
    sheet.mergeCells('A1:K1');
    sheet.getCell('A1').value = 'BÁO CÁO NHẬT KÝ KIỂM TOÁN HỆ THỐNG — OPERON HUB';
    sheet.getCell('A1').font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF0F172A' } };
    sheet.getRow(1).height = 26;

    const header = sheet.getRow(3);
    header.values = [
      'STT',
      'Thời gian',
      'Module',
      'Nhóm hành động',
      'Mã hành động',
      'Loại đối tượng',
      'Mã / ID đối tượng',
      'Phiên bản',
      'Người thực hiện',
      'Lý do / Ghi chú',
      'Địa chỉ IP',
    ];
    styleHeaderRow(header);

    rows.forEach((item, idx) => {
      const row = sheet.getRow(4 + idx);
      row.values = [
        idx + 1,
        formatDateTimeVN(item.createdAt),
        item.moduleCode,
        ACTION_TYPE_LABELS[item.actionType] ?? item.actionType,
        item.action,
        item.entityType,
        item.entityCode ? `${item.entityCode} (#${item.entityId ?? ''})` : item.entityId ?? '-',
        item.versionNo ? `v${item.versionNo}` : '-',
        item.actorName ? `${item.actorName} (${item.actorEmail ?? ''})` : 'Hệ thống',
        item.changeReason ?? '-',
        item.ipAddress ?? '-',
      ];
      styleDataRow(row, idx % 2 === 1);
    });

    const widths = [7, 20, 14, 18, 26, 24, 24, 12, 30, 36, 16];
    widths.forEach((w, i) => {
      sheet.getColumn(i + 1).width = w;
    });
    sheet.views = [{ state: 'frozen', ySplit: 3 }];
  } else {
    const rows = await fetchAllFilteredVersions(options.filter, auth);
    totalExportedRows = rows.length;

    const sheet = workbook.addWorksheet('Lich_su_Phien_ban');
    sheet.mergeCells('A1:N1');
    sheet.getCell('A1').value = 'BÁO CÁO ĐỐI SOÁT LỊCH SỬ PHIÊN BẢN DỮ LIỆU — OPERON HUB';
    sheet.getCell('A1').font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF0F172A' } };
    sheet.getRow(1).height = 26;

    const header = sheet.getRow(3);
    header.values = [
      'STT',
      'Thời gian',
      'Module',
      'Loại đối tượng',
      'Mã đối tượng',
      'Tên / Tiêu đề',
      'Phiên bản',
      'Nhóm hành động',
      'Mã hành động',
      'Người thực hiện',
      'Số trường đổi',
      'Tóm tắt thay đổi',
      'Lý do thay đổi',
      'Mã SHA-256 (12 ký tự)',
    ];
    styleHeaderRow(header);

    rows.forEach((item, idx) => {
      const row = sheet.getRow(4 + idx);
      row.values = [
        idx + 1,
        formatDateTimeVN(item.createdAt),
        item.moduleCode,
        item.entityType,
        item.entityCode ?? `#${item.entityId}`,
        item.entityLabel ?? '-',
        `v${item.versionNo}`,
        ACTION_TYPE_LABELS[item.actionType] ?? item.actionType,
        item.actionCode,
        item.actorName ? `${item.actorName} (${item.actorEmail ?? ''})` : 'Hệ thống',
        item.changedFieldsCount,
        item.changeSummary ?? '-',
        item.changeReason ?? '-',
        item.checksumShort,
      ];
      styleDataRow(row, idx % 2 === 1);
    });

    const widths = [7, 20, 14, 22, 20, 30, 11, 18, 24, 28, 13, 34, 30, 18];
    widths.forEach((w, i) => {
      sheet.getColumn(i + 1).width = w;
    });
    sheet.views = [{ state: 'frozen', ySplit: 3 }];
  }

  // Sheet 2: Thông tin Đối soát & Chứng thực Toàn vẹn SHA-256
  const summarySheet = workbook.addWorksheet('Thong_tin_Doi_soat');
  summarySheet.mergeCells('A1:C1');
  summarySheet.getCell('A1').value = 'BIÊN BẢN TỔNG HỢP ĐỐI SOÁT & TOÀN VẸN DỮ LIỆU';
  summarySheet.getCell('A1').font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF0F172A' } };
  summarySheet.getRow(1).height = 26;

  const summaryHeader = summarySheet.getRow(3);
  summaryHeader.values = ['Chỉ tiêu đối soát', 'Giá trị', 'Ghi chú'];
  styleHeaderRow(summaryHeader);

  const filterSummary = [
    options.filter.moduleCode ? `Module=${options.filter.moduleCode}` : null,
    options.filter.entityType ? `Entity=${options.filter.entityType}` : null,
    options.filter.entityRef ? `ID/Code=${options.filter.entityRef}` : null,
    options.filter.latestOnly ? `Mode=Mỗi đối tượng 1 bản mới nhất` : null,
    options.filter.actionType ? `Action=${options.filter.actionType}` : null,
    options.filter.dateFrom ? `Từ=${options.filter.dateFrom}` : null,
    options.filter.dateTo ? `Đến=${options.filter.dateTo}` : null,
    options.filter.search ? `Tìm=${options.filter.search}` : null,
  ]
    .filter(Boolean)
    .join('; ');

  const summaryRows: Array<[string, string | number, string]> = [
    ['Thời điểm xuất báo cáo', formatDateTimeVN(new Date().toISOString()), 'Giờ hệ thống (VN)'],
    ['Người xuất báo cáo', `${auth.fullName} (${auth.email})`, `User ID #${auth.userId}`],
    ['Chế độ báo cáo', options.mode === 'audit' ? 'Nhật ký hệ thống tổng hợp' : 'Lịch sử phiên bản đối tượng', ''],
    ['Bộ lọc áp dụng', filterSummary || 'Tất cả dữ liệu', ''],
    ['Tổng số bản ghi xuất ra', totalExportedRows, `Giới hạn an toàn: ${MAX_EXPORT_ROWS} dòng`],
    [
      'Trạng thái toàn vẹn SHA-256',
      integrity.status === 'VERIFIED' ? 'TOÀN VẸN 100% (VERIFIED)' : 'PHÁT HIỆN BẤT THƯỜNG (COMPROMISED)',
      `Kiểm tra ${integrity.checkedEntities} đối tượng / ${integrity.checkedVersions} phiên bản`,
    ],
    ['Số phiên bản hợp lệ', integrity.validVersions, ''],
    ['Số phiên bản phát hiện sai lệch', integrity.compromisedVersions, integrity.issues.length > 0 ? JSON.stringify(integrity.issues.slice(0, 5)) : 'Không có lỗi'],
  ];

  summaryRows.forEach((tuple, idx) => {
    const row = summarySheet.getRow(4 + idx);
    row.values = tuple;
    styleDataRow(row, idx % 2 === 1);
  });

  summarySheet.getColumn(1).width = 34;
  summarySheet.getColumn(2).width = 44;
  summarySheet.getColumn(3).width = 44;

  const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const filename = `doi-soat-${options.mode === 'audit' ? 'nhat-ky' : 'phien-ban'}-${dateTag}.xlsx`;
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    filename,
  };
}
