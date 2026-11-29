import type {
  CarBookingPriority,
  CarBookingStatus,
  CarDriveMode,
  CarTripScope,
  CarTripType,
  DriverStatus,
  FuelType,
  VehicleMaintenanceLogType,
  VehicleStatus,
  VehicleType,
} from '@/config/database';
import type { ComplianceAlertLevel } from '@/lib/portable/car-booking-calculator';

export interface BilingualMeta {
  vi: string;
  en: string;
}

export const CAR_BOOKING_STATUS_META: Record<
  CarBookingStatus,
  BilingualMeta & { badgeCls: string; barCls: string; dotCls: string }
> = {
  DRAFT: {
    vi: 'Bản nháp',
    en: 'Draft',
    badgeCls: 'border-slate-300 bg-slate-100 text-slate-700',
    barCls: 'border-slate-300 bg-slate-100 text-slate-700',
    dotCls: 'bg-slate-400',
  },
  PENDING_APPROVAL: {
    vi: 'Chờ phê duyệt',
    en: 'Pending Approval',
    badgeCls: 'border-amber-300 bg-amber-50 text-amber-800',
    barCls: 'border-amber-300 bg-amber-50 text-amber-900',
    dotCls: 'bg-amber-500',
  },
  APPROVED: {
    vi: 'Đã duyệt · Chờ điều xe',
    en: 'Approved · Pending Dispatch',
    badgeCls: 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-200',
    barCls: 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-200',
    dotCls: 'bg-sky-500',
  },
  DISPATCHED: {
    vi: 'Đã điều xe',
    en: 'Dispatched',
    badgeCls: 'border-[#BDD2EC] bg-[#E6EEF8] text-[#1D4E89] dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-200',
    barCls: 'border-[#1D4E89] bg-[#E6EEF8] text-[#1D4E89] dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200',
    dotCls: 'bg-[#1D4E89]',
  },
  IN_PROGRESS: {
    vi: 'Đang thực hiện',
    en: 'In Progress',
    badgeCls: 'border-blue-400 bg-blue-100 text-blue-900 dark:border-blue-600 dark:bg-blue-900/60 dark:text-blue-100',
    barCls: 'border-blue-600 bg-blue-100 text-blue-950 dark:border-blue-500 dark:bg-blue-900/60 dark:text-blue-100',
    dotCls: 'bg-blue-600 animate-pulse',
  },
  COMPLETED: {
    vi: 'Hoàn thành',
    en: 'Completed',
    badgeCls: 'border-emerald-300 bg-emerald-50 text-emerald-800',
    barCls: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    dotCls: 'bg-emerald-600',
  },
  REJECTED: {
    vi: 'Từ chối',
    en: 'Rejected',
    badgeCls: 'border-rose-300 bg-rose-50 text-rose-800',
    barCls: 'border-rose-300 bg-rose-50 text-rose-800',
    dotCls: 'bg-rose-500',
  },
  CANCELLED: {
    vi: 'Đã hủy',
    en: 'Cancelled',
    badgeCls: 'border-slate-300 bg-slate-50 text-slate-500 line-through',
    barCls: 'border-slate-300 bg-slate-50 text-slate-500 line-through',
    dotCls: 'bg-slate-400',
  },
};

export const VEHICLE_TYPE_LABELS: Record<VehicleType, BilingualMeta> = {
  SEDAN_4: { vi: 'Sedan 4–5 chỗ', en: '4–5 Seat Sedan' },
  SUV_7: { vi: 'SUV 7 chỗ', en: '7-Seat SUV' },
  MPV_7: { vi: 'MPV 7 chỗ', en: '7-Seat MPV' },
  VAN_16: { vi: 'Xe 16 chỗ (Van)', en: '16-Seat Van' },
  BUS_29: { vi: 'Xe đoàn 29+ chỗ', en: '29+ Seat Coach' },
  PICKUP: { vi: 'Xe bán tải', en: 'Pickup Truck' },
  OTHER: { vi: 'Loại khác', en: 'Other' },
};

export const FUEL_TYPE_LABELS: Record<FuelType, BilingualMeta> = {
  GASOLINE: { vi: 'Xăng', en: 'Gasoline' },
  DIESEL: { vi: 'Dầu Diesel', en: 'Diesel' },
  HYBRID: { vi: 'Hybrid', en: 'Hybrid' },
  ELECTRIC: { vi: 'Xe điện (EV)', en: 'Electric (EV)' },
};

export const VEHICLE_STATUS_META: Record<VehicleStatus, BilingualMeta & { badgeCls: string }> = {
  AVAILABLE: {
    vi: 'Sẵn sàng',
    en: 'Available',
    badgeCls: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  },
  MAINTENANCE: {
    vi: 'Đang bảo dưỡng',
    en: 'Maintenance',
    badgeCls: 'border-amber-300 bg-amber-50 text-amber-800',
  },
  INACTIVE: {
    vi: 'Ngưng hoạt động',
    en: 'Inactive',
    badgeCls: 'border-slate-300 bg-slate-100 text-slate-600',
  },
};

export const DRIVER_STATUS_META: Record<DriverStatus, BilingualMeta & { badgeCls: string }> = {
  AVAILABLE: {
    vi: 'Sẵn sàng',
    en: 'Available',
    badgeCls: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  },
  ON_LEAVE: {
    vi: 'Đang nghỉ phép',
    en: 'On Leave',
    badgeCls: 'border-amber-300 bg-amber-50 text-amber-800',
  },
  INACTIVE: {
    vi: 'Ngưng hoạt động',
    en: 'Inactive',
    badgeCls: 'border-slate-300 bg-slate-100 text-slate-600',
  },
};

export const TRIP_SCOPE_LABELS: Record<CarTripScope, BilingualMeta> = {
  INNER_CITY: { vi: 'Nội thành', en: 'Inner-City' },
  INTER_CITY: { vi: 'Ngoại tỉnh / Liên tỉnh', en: 'Inter-City' },
  AIRPORT: { vi: 'Đưa đón Sân bay', en: 'Airport Transfer' },
  CLIENT_VIP: { vi: 'Đưa đón Khách VIP', en: 'VIP / Client' },
};

export const TRIP_TYPE_LABELS: Record<CarTripType, BilingualMeta> = {
  ONE_WAY: { vi: 'Một chiều', en: 'One-Way' },
  ROUND_TRIP: { vi: 'Khứ hồi', en: 'Round-Trip' },
  MULTI_STOP: { vi: 'Nhiều điểm dừng', en: 'Multi-Stop' },
};

export const DRIVE_MODE_LABELS: Record<CarDriveMode, BilingualMeta> = {
  WITH_DRIVER: { vi: 'Có tài xế công ty', en: 'With Company Driver' },
  SELF_DRIVE: { vi: 'Nhân viên tự lái', en: 'Self-Drive' },
};

export const PRIORITY_META: Record<CarBookingPriority, BilingualMeta & { badgeCls: string }> = {
  LOW: { vi: 'Thấp', en: 'Low', badgeCls: 'border-slate-300 bg-slate-50 text-slate-600' },
  NORMAL: { vi: 'Bình thường', en: 'Normal', badgeCls: 'border-slate-300 bg-white text-slate-700' },
  HIGH: { vi: 'Cao', en: 'High', badgeCls: 'border-amber-300 bg-amber-50 text-amber-800' },
  URGENT: { vi: 'Khẩn cấp', en: 'Urgent', badgeCls: 'border-rose-300 bg-rose-50 text-rose-700' },
};

export const MAINTENANCE_LOG_TYPE_LABELS: Record<VehicleMaintenanceLogType, BilingualMeta> = {
  MAINTENANCE: { vi: 'Bảo dưỡng định kỳ', en: 'Scheduled Maintenance' },
  REPAIR: { vi: 'Sửa chữa / Thay thế', en: 'Repair / Replacement' },
  INSPECTION: { vi: 'Đăng kiểm', en: 'Vehicle Inspection' },
  INSURANCE: { vi: 'Bảo hiểm xe', en: 'Vehicle Insurance' },
  OTHER: { vi: 'Khác', en: 'Other' },
};

export const COMPLIANCE_ALERT_META: Record<
  ComplianceAlertLevel,
  BilingualMeta & { badgeCls: string }
> = {
  EXPIRED: {
    vi: 'Quá hạn',
    en: 'Overdue',
    badgeCls: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200',
  },
  CRITICAL_15D: {
    vi: 'Sắp hạn ≤ 15 ngày',
    en: 'Due ≤ 15d',
    badgeCls: 'border-orange-300 bg-orange-50 text-orange-700 dark:border-orange-700 dark:bg-orange-950/60 dark:text-orange-200',
  },
  MAINTENANCE_DUE: {
    vi: 'Đến kỳ bảo dưỡng',
    en: 'Service Due',
    badgeCls: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200',
  },
  WARNING_30D: {
    vi: 'Còn ≤ 30 ngày',
    en: 'Due ≤ 30d',
    badgeCls: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200',
  },
  OK: {
    vi: 'Đạt chuẩn',
    en: 'Compliant',
    badgeCls: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200',
  },
};

export const ACTIVITY_ACTION_LABELS: Record<string, BilingualMeta> = {
  CREATED: { vi: 'Khởi tạo phiếu đặt xe', en: 'Created car booking' },
  UPDATED: { vi: 'Cập nhật thông tin chuyến đi', en: 'Updated booking details' },
  SUBMITTED: { vi: 'Gửi duyệt qua Hệ thống Phê duyệt', en: 'Submitted for approval' },
  APPROVED: { vi: 'Đã phê duyệt yêu cầu đặt xe', en: 'Approved car booking' },
  REJECTED: { vi: 'Từ chối yêu cầu đặt xe', en: 'Rejected car booking' },
  DISPATCHED: { vi: 'Điều phối gán xe & tài xế', en: 'Dispatched vehicle & driver' },
  REASSIGNED: { vi: 'Điều chỉnh phân công xe / tài xế', en: 'Reassigned vehicle / driver' },
  STARTED: { vi: 'Xác nhận xuất phát chuyến đi', en: 'Started trip' },
  COMPLETED: { vi: 'Hoàn thành chuyến & chốt công-tơ-mét', en: 'Completed trip & logged odometer' },
  CANCELLED: { vi: 'Hủy phiếu đặt xe', en: 'Cancelled booking' },
  RATED: { vi: 'Đánh giá chất lượng chuyến đi', en: 'Rated trip service' },
};
