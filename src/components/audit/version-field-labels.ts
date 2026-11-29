import { formatVND } from '@/lib/portable/currency-utils';
import { formatDateTimeVN, formatDateVN } from '@/lib/portable/date-utils';
import type { AppLocale } from '@/shared/i18n/config';

export interface BilingualLabel {
  vi: string;
  en: string;
}

export interface FlattenedFieldRow {
  path: string;
  value: unknown;
}

export interface EntityTypeFilterOption {
  value: string;
  moduleCode: string;
  vi: string;
  en: string;
}

const ENTITY_TYPE_LABELS: Record<string, BilingualLabel> = {
  room_bookings: { vi: 'Lịch đặt phòng họp', en: 'Meeting Room Booking' },
  meeting_rooms: { vi: 'Phòng họp', en: 'Meeting Room' },
  payment_requests: { vi: 'Phiếu đề nghị thanh toán', en: 'Payment Request' },
  payments: { vi: 'Phiếu đề nghị thanh toán', en: 'Payment Request' },
  payment_budgets: { vi: 'Ngân sách', en: 'Budget' },
  budgets: { vi: 'Ngân sách', en: 'Budget' },
  payment_categories: { vi: 'Danh mục thanh toán', en: 'Payment Category' },
  proposals: { vi: 'Đề xuất & Tờ trình', en: 'Proposal' },
  proposal_categories: { vi: 'Danh mục đề xuất', en: 'Proposal Category' },
  it_requests: { vi: 'Yêu cầu hỗ trợ IT', en: 'IT Support Request' },
  it_tickets: { vi: 'Yêu cầu hỗ trợ IT', en: 'IT Support Request' },
  it_request_categories: { vi: 'Danh mục hỗ trợ IT', en: 'IT Request Category' },
  projects: { vi: 'Dự án', en: 'Project' },
  tasks: { vi: 'Công việc', en: 'Task' },
  project_sprints: { vi: 'Sprint dự án', en: 'Project Sprint' },
  sprints: { vi: 'Sprint', en: 'Sprint' },
  project_milestones: { vi: 'Mốc tiến độ dự án', en: 'Project Milestone' },
  project_members: { vi: 'Thành viên dự án', en: 'Project Member' },
  project_budget_items: { vi: 'Hạng mục ngân sách dự án', en: 'Project Budget Item' },
  project_templates: { vi: 'Mẫu dự án', en: 'Project Template' },
  task_time_logs: { vi: 'Nhật ký giờ làm việc', en: 'Task Time Log' },
  employees: { vi: 'Hồ sơ nhân sự', en: 'Employee Profile' },
  employee_contracts: { vi: 'Hợp đồng lao động', en: 'Employment Contract' },
  contracts: { vi: 'Hợp đồng lao động', en: 'Employment Contract' },
  employee_documents: { vi: 'Tài liệu nhân sự', en: 'Employee Document' },
  employee_work_histories: { vi: 'Quá trình công tác', en: 'Work History' },
  employee_shift_assignments: { vi: 'Phân ca làm việc', en: 'Shift Assignment' },
  leave_requests: { vi: 'Đơn nghỉ phép', en: 'Leave Request' },
  leave_balances: { vi: 'Quỹ ngày phép', en: 'Leave Balance' },
  leave_types: { vi: 'Loại nghỉ phép', en: 'Leave Type' },
  overtime_requests: { vi: 'Đơn làm thêm giờ (OT)', en: 'Overtime Request' },
  business_trip_requests: { vi: 'Đơn công tác', en: 'Business Trip Request' },
  attendance_logs: { vi: 'Dữ liệu chấm công', en: 'Attendance Log' },
  attendance_summaries: { vi: 'Bảng tổng hợp công', en: 'Attendance Summary' },
  work_shifts: { vi: 'Ca làm việc', en: 'Work Shift' },
  holidays: { vi: 'Ngày nghỉ lễ', en: 'Holiday' },
  payroll_periods: { vi: 'Kỳ tính lương', en: 'Payroll Period' },
  payroll_runs: { vi: 'Kỳ tính lương', en: 'Payroll Run' },
  payslips: { vi: 'Phiếu lương', en: 'Payslip' },
  payroll: { vi: 'Bảng lương', en: 'Payroll' },
  users: { vi: 'Tài khoản người dùng', en: 'User Account' },
  roles: { vi: 'Vai trò & Phân quyền', en: 'Role & Permissions' },
  approval_workflows: { vi: 'Luồng phê duyệt', en: 'Approval Workflow' },
  approval_requests: { vi: 'Phiếu yêu cầu phê duyệt', en: 'Approval Request' },
  workflows: { vi: 'Luồng phê duyệt', en: 'Approval Workflow' },
  departments: { vi: 'Phòng ban', en: 'Department' },
  branches: { vi: 'Chi nhánh', en: 'Branch' },
  positions: { vi: 'Chức danh', en: 'Position' },
  assets: { vi: 'Tài sản cố định', en: 'Asset' },
  asset_assignments: { vi: 'Cấp phát tài sản', en: 'Asset Assignment' },
  vehicles: { vi: 'Phương tiện', en: 'Vehicle' },
  vehicle_bookings: { vi: 'Lịch đặt xe công tác', en: 'Vehicle Booking' },
  car_bookings: { vi: 'Phiếu đặt xe công tác', en: 'Car Booking' },
  company_vehicles: { vi: 'Xe công ty', en: 'Company Vehicle' },
  company_drivers: { vi: 'Tài xế công ty', en: 'Company Driver' },
  announcements: { vi: 'Thông báo nội bộ', en: 'Announcement' },
  settings: { vi: 'Cấu hình hệ thống', en: 'System Settings' },
  documents: { vi: 'Tài liệu', en: 'Document' },
};

export const ENTITY_TYPE_FILTER_OPTIONS: readonly EntityTypeFilterOption[] = [
  // HRM & Office Ops
  { value: 'room_bookings', moduleCode: 'hrm', vi: 'Lịch đặt phòng họp', en: 'Meeting Room Booking' },
  { value: 'meeting_rooms', moduleCode: 'hrm', vi: 'Phòng họp', en: 'Meeting Room' },
  { value: 'employees', moduleCode: 'hrm', vi: 'Hồ sơ nhân sự', en: 'Employee Profile' },
  { value: 'employee_contracts', moduleCode: 'hrm', vi: 'Hợp đồng lao động', en: 'Employment Contract' },
  { value: 'leave_requests', moduleCode: 'hrm', vi: 'Đơn nghỉ phép', en: 'Leave Request' },
  { value: 'overtime_requests', moduleCode: 'hrm', vi: 'Đơn làm thêm giờ (OT)', en: 'Overtime Request' },
  { value: 'business_trip_requests', moduleCode: 'hrm', vi: 'Đơn công tác', en: 'Business Trip Request' },
  { value: 'payroll_periods', moduleCode: 'hrm', vi: 'Kỳ tính lương', en: 'Payroll Period' },
  { value: 'payslips', moduleCode: 'hrm', vi: 'Phiếu lương', en: 'Payslip' },
  { value: 'assets', moduleCode: 'hrm', vi: 'Tài sản cố định', en: 'Asset' },
  { value: 'asset_assignments', moduleCode: 'hrm', vi: 'Cấp phát tài sản', en: 'Asset Assignment' },
  { value: 'announcements', moduleCode: 'hrm', vi: 'Thông báo nội bộ', en: 'Announcement' },
  // Payments & Budgets
  { value: 'payment_requests', moduleCode: 'payments', vi: 'Phiếu đề nghị thanh toán', en: 'Payment Request' },
  { value: 'payment_budgets', moduleCode: 'payments', vi: 'Ngân sách', en: 'Budget' },
  { value: 'payment_categories', moduleCode: 'payments', vi: 'Danh mục thanh toán', en: 'Payment Category' },
  // Proposals
  { value: 'proposals', moduleCode: 'proposals', vi: 'Đề xuất & Tờ trình', en: 'Proposal' },
  { value: 'proposal_categories', moduleCode: 'proposals', vi: 'Danh mục đề xuất', en: 'Proposal Category' },
  // IT Support
  { value: 'it_requests', moduleCode: 'it_requests', vi: 'Yêu cầu hỗ trợ IT', en: 'IT Support Request' },
  { value: 'it_request_categories', moduleCode: 'it_requests', vi: 'Danh mục hỗ trợ IT', en: 'IT Request Category' },
  // Car Booking & Fleet
  { value: 'car_bookings', moduleCode: 'car_booking', vi: 'Phiếu đặt xe công tác', en: 'Car Booking' },
  { value: 'company_vehicles', moduleCode: 'car_booking', vi: 'Xe công ty', en: 'Company Vehicle' },
  { value: 'company_drivers', moduleCode: 'car_booking', vi: 'Tài xế công ty', en: 'Company Driver' },
  // Projects
  { value: 'projects', moduleCode: 'projects', vi: 'Dự án', en: 'Project' },
  { value: 'tasks', moduleCode: 'projects', vi: 'Công việc', en: 'Task' },
  { value: 'project_sprints', moduleCode: 'projects', vi: 'Sprint dự án', en: 'Project Sprint' },
  { value: 'project_milestones', moduleCode: 'projects', vi: 'Mốc tiến độ dự án', en: 'Project Milestone' },
  // Core Platform
  { value: 'users', moduleCode: 'core', vi: 'Tài khoản người dùng', en: 'User Account' },
  { value: 'roles', moduleCode: 'core', vi: 'Vai trò & Phân quyền', en: 'Role & Permissions' },
  { value: 'approval_workflows', moduleCode: 'core', vi: 'Luồng phê duyệt', en: 'Approval Workflow' },
  { value: 'approval_requests', moduleCode: 'core', vi: 'Phiếu yêu cầu phê duyệt', en: 'Approval Request' },
  { value: 'departments', moduleCode: 'core', vi: 'Phòng ban', en: 'Department' },
  { value: 'branches', moduleCode: 'core', vi: 'Chi nhánh', en: 'Branch' },
  { value: 'positions', moduleCode: 'core', vi: 'Chức danh', en: 'Position' },
  { value: 'settings', moduleCode: 'core', vi: 'Cấu hình hệ thống', en: 'System Settings' },
];

const FIELD_LABELS: Record<string, BilingualLabel> = {
  // Common identifiers & titles
  id: { vi: 'ID bản ghi', en: 'Record ID' },
  code: { vi: 'Mã số', en: 'Code' },
  title: { vi: 'Tiêu đề', en: 'Title' },
  name: { vi: 'Tên', en: 'Name' },
  name_en: { vi: 'Tên (Tiếng Anh)', en: 'Name (English)' },
  subject: { vi: 'Chủ đề', en: 'Subject' },
  description: { vi: 'Mô tả chi tiết', en: 'Description' },
  summary: { vi: 'Tóm tắt', en: 'Summary' },
  notes: { vi: 'Ghi chú', en: 'Notes' },
  note: { vi: 'Ghi chú', en: 'Note' },
  remarks: { vi: 'Nhận xét', en: 'Remarks' },
  reason: { vi: 'Lý do', en: 'Reason' },
  cancel_reason: { vi: 'Lý do hủy', en: 'Cancellation Reason' },
  rejection_reason: { vi: 'Lý do từ chối', en: 'Rejection Reason' },
  change_reason: { vi: 'Lý do thay đổi', en: 'Change Reason' },
  status: { vi: 'Trạng thái', en: 'Status' },
  priority: { vi: 'Mức độ ưu tiên', en: 'Priority' },
  severity: { vi: 'Mức độ nghiêm trọng', en: 'Severity' },
  category: { vi: 'Danh mục', en: 'Category' },
  category_id: { vi: 'Danh mục (ID)', en: 'Category (ID)' },
  type: { vi: 'Loại', en: 'Type' },
  is_active: { vi: 'Đang hoạt động', en: 'Active' },
  is_deleted: { vi: 'Đã xóa mềm', en: 'Soft Deleted' },
  is_default: { vi: 'Mặc định', en: 'Default' },
  is_public: { vi: 'Công khai', en: 'Public' },
  is_locked: { vi: 'Đã khóa', en: 'Locked' },

  // Meeting rooms & bookings
  meeting_title: { vi: 'Tiêu đề cuộc họp', en: 'Meeting Title' },
  room_id: { vi: 'Phòng họp (ID)', en: 'Meeting Room (ID)' },
  room_name: { vi: 'Tên phòng họp', en: 'Room Name' },
  room_code: { vi: 'Mã phòng họp', en: 'Room Code' },
  start_time: { vi: 'Thời gian bắt đầu', en: 'Start Time' },
  end_time: { vi: 'Thời gian kết thúc', en: 'End Time' },
  booked_by_employee_id: { vi: 'Nhân viên đặt lịch (ID)', en: 'Booked By Employee (ID)' },
  booked_by_user_id: { vi: 'Tài khoản đặt lịch (ID)', en: 'Booked By User (ID)' },
  attendees_count: { vi: 'Số người tham dự', en: 'Attendees Count' },
  attendee_ids: { vi: 'Danh sách người tham dự', en: 'Attendees' },
  capacity: { vi: 'Sức chứa (người)', en: 'Capacity' },
  floor: { vi: 'Tầng', en: 'Floor' },
  location: { vi: 'Vị trí / Địa điểm', en: 'Location' },
  amenities: { vi: 'Trang thiết bị', en: 'Amenities' },
  equipment: { vi: 'Thiết bị đi kèm', en: 'Equipment' },
  has_projector: { vi: 'Có máy chiếu', en: 'Has Projector' },
  has_video_conf: { vi: 'Có hội nghị truyền hình', en: 'Has Video Conference' },
  recurrence_rule: { vi: 'Lịch lặp lại', en: 'Recurrence' },

  // Organization & People
  branch_id: { vi: 'Chi nhánh (ID)', en: 'Branch (ID)' },
  branch_name: { vi: 'Chi nhánh', en: 'Branch' },
  department_id: { vi: 'Phòng ban (ID)', en: 'Department (ID)' },
  department_name: { vi: 'Phòng ban', en: 'Department' },
  position_id: { vi: 'Chức danh (ID)', en: 'Position (ID)' },
  manager_id: { vi: 'Quản lý trực tiếp (ID)', en: 'Direct Manager (ID)' },
  employee_id: { vi: 'Nhân viên (ID)', en: 'Employee (ID)' },
  employee_code: { vi: 'Mã nhân viên', en: 'Employee Code' },
  full_name: { vi: 'Họ và tên', en: 'Full Name' },
  email: { vi: 'Email', en: 'Email' },
  work_email: { vi: 'Email công việc', en: 'Work Email' },
  personal_email: { vi: 'Email cá nhân', en: 'Personal Email' },
  phone: { vi: 'Số điện thoại', en: 'Phone Number' },
  phone_number: { vi: 'Số điện thoại', en: 'Phone Number' },
  gender: { vi: 'Giới tính', en: 'Gender' },
  date_of_birth: { vi: 'Ngày sinh', en: 'Date of Birth' },
  hire_date: { vi: 'Ngày vào làm', en: 'Hire Date' },
  join_date: { vi: 'Ngày gia nhập', en: 'Join Date' },
  termination_date: { vi: 'Ngày nghỉ việc', en: 'Termination Date' },
  employment_type: { vi: 'Loại hình lao động', en: 'Employment Type' },
  employment_status: { vi: 'Trạng thái nhân sự', en: 'Employment Status' },
  id_number: { vi: 'Số CCCD/CMND', en: 'National ID' },
  tax_code: { vi: 'Mã số thuế', en: 'Tax Code' },
  address: { vi: 'Địa chỉ', en: 'Address' },
  avatar_url: { vi: 'Ảnh đại diện', en: 'Avatar URL' },

  // Contracts, Leave, OT, Business Trips & Payroll
  contract_code: { vi: 'Mã hợp đồng', en: 'Contract Code' },
  contract_number: { vi: 'Số hợp đồng', en: 'Contract Number' },
  contract_type: { vi: 'Loại hợp đồng', en: 'Contract Type' },
  start_date: { vi: 'Ngày bắt đầu', en: 'Start Date' },
  end_date: { vi: 'Ngày kết thúc', en: 'End Date' },
  signed_date: { vi: 'Ngày ký', en: 'Signed Date' },
  base_salary: { vi: 'Lương cơ bản', en: 'Base Salary' },
  gross_salary: { vi: 'Lương Gross', en: 'Gross Salary' },
  net_salary: { vi: 'Lương thực nhận (Net)', en: 'Net Salary' },
  allowance_amount: { vi: 'Phụ cấp', en: 'Allowance' },
  bonus_amount: { vi: 'Thưởng', en: 'Bonus' },
  deduction_amount: { vi: 'Khấu trừ', en: 'Deduction' },
  leave_type: { vi: 'Loại nghỉ phép', en: 'Leave Type' },
  leave_type_id: { vi: 'Loại nghỉ phép (ID)', en: 'Leave Type (ID)' },
  total_days: { vi: 'Tổng số ngày', en: 'Total Days' },
  total_hours: { vi: 'Tổng số giờ', en: 'Total Hours' },
  ot_date: { vi: 'Ngày làm thêm (OT)', en: 'Overtime Date' },
  overtime_type: { vi: 'Loại làm thêm giờ', en: 'Overtime Type' },
  destination: { vi: 'Điểm đến công tác', en: 'Destination' },
  purpose: { vi: 'Mục đích', en: 'Purpose' },
  estimated_cost: { vi: 'Chi phí dự kiến', en: 'Estimated Cost' },
  period_code: { vi: 'Mã kỳ lương', en: 'Payroll Period Code' },
  period_name: { vi: 'Tên kỳ lương', en: 'Payroll Period Name' },
  month: { vi: 'Tháng', en: 'Month' },
  year: { vi: 'Năm', en: 'Year' },

  // Payments, Budgets & Proposals
  payment_code: { vi: 'Mã phiếu thanh toán', en: 'Payment Code' },
  payment_type: { vi: 'Loại thanh toán', en: 'Payment Type' },
  payment_method: { vi: 'Phương thức thanh toán', en: 'Payment Method' },
  budget_code: { vi: 'Mã ngân sách', en: 'Budget Code' },
  budget_id: { vi: 'Ngân sách liên kết (ID)', en: 'Linked Budget (ID)' },
  fiscal_year: { vi: 'Năm tài chính', en: 'Fiscal Year' },
  total_amount: { vi: 'Tổng số tiền', en: 'Total Amount' },
  amount: { vi: 'Số tiền', en: 'Amount' },
  subtotal_amount: { vi: 'Tạm tính trước thuế', en: 'Subtotal' },
  tax_amount: { vi: 'Tiền thuế (VAT)', en: 'Tax Amount' },
  vat_rate: { vi: 'Thuế suất VAT (%)', en: 'VAT Rate (%)' },
  allocated_amount: { vi: 'Hạn mức phân bổ', en: 'Allocated Budget' },
  reserved_amount: { vi: 'Số tiền đang giữ chỗ', en: 'Reserved Amount' },
  spent_amount: { vi: 'Số tiền đã chi', en: 'Spent Amount' },
  available_amount: { vi: 'Số dư khả dụng', en: 'Available Balance' },
  disbursed_amount: { vi: 'Số tiền đã giải ngân', en: 'Disbursed Amount' },
  currency: { vi: 'Đơn vị tiền tệ', en: 'Currency' },
  beneficiary_name: { vi: 'Người thụ hưởng', en: 'Beneficiary Name' },
  bank_name: { vi: 'Ngân hàng', en: 'Bank Name' },
  bank_account: { vi: 'Số tài khoản', en: 'Bank Account' },
  due_date: { vi: 'Hạn xử lý / Thanh toán', en: 'Due Date' },
  proposal_code: { vi: 'Mã đề xuất', en: 'Proposal Code' },
  proposal_type: { vi: 'Loại đề xuất', en: 'Proposal Type' },
  estimated_amount: { vi: 'Dự toán kinh phí', en: 'Estimated Amount' },
  items: { vi: 'Danh sách hạng mục', en: 'Line Items' },
  unit_price: { vi: 'Đơn giá', en: 'Unit Price' },
  quantity: { vi: 'Số lượng', en: 'Quantity' },
  unit: { vi: 'Đơn vị tính', en: 'Unit' },

  // IT Requests & Projects/Tasks
  ticket_code: { vi: 'Mã yêu cầu IT', en: 'Ticket Code' },
  requester_id: { vi: 'Người yêu cầu (ID)', en: 'Requester (ID)' },
  assignee_id: { vi: 'Người phụ trách (ID)', en: 'Assignee (ID)' },
  assigned_to: { vi: 'Người phụ trách (ID)', en: 'Assigned To' },
  sla_due_at: { vi: 'Hạn hoàn thành SLA', en: 'SLA Deadline' },
  resolved_at: { vi: 'Thời điểm xử lý xong', en: 'Resolved At' },
  resolution_note: { vi: 'Ghi chú kết quả xử lý', en: 'Resolution Note' },
  project_code: { vi: 'Mã dự án', en: 'Project Code' },
  project_id: { vi: 'Dự án (ID)', en: 'Project (ID)' },
  task_key: { vi: 'Mã công việc', en: 'Task Key' },
  sprint_id: { vi: 'Sprint (ID)', en: 'Sprint (ID)' },
  progress: { vi: 'Tiến độ (%)', en: 'Progress (%)' },
  progress_percent: { vi: 'Tiến độ (%)', en: 'Progress (%)' },
  story_points: { vi: 'Điểm Story Points', en: 'Story Points' },
  estimated_hours: { vi: 'Giờ dự kiến', en: 'Estimated Hours' },
  actual_hours: { vi: 'Giờ thực tế', en: 'Actual Hours' },
  owner_id: { vi: 'Chủ sở hữu (ID)', en: 'Owner (ID)' },
  lead_id: { vi: 'Trưởng nhóm (ID)', en: 'Lead (ID)' },

  // Core Auth, Roles & Workflows
  username: { vi: 'Tên đăng nhập', en: 'Username' },
  role_code: { vi: 'Mã vai trò', en: 'Role Code' },
  role_ids: { vi: 'Danh sách vai trò', en: 'Assigned Roles' },
  permission_codes: { vi: 'Danh sách quyền', en: 'Permissions' },
  permissions: { vi: 'Quyền hạn', en: 'Permissions' },
  is_super_admin: { vi: 'Quản trị tối cao', en: 'Super Admin' },
  module_code: { vi: 'Module', en: 'Module' },
  steps: { vi: 'Các bước phê duyệt', en: 'Approval Steps' },
  current_step: { vi: 'Bước duyệt hiện tại', en: 'Current Approval Step' },
  approval_status: { vi: 'Trạng thái phê duyệt', en: 'Approval Status' },

  // Car Booking & Fleet
  booking_code: { vi: 'Mã phiếu đặt xe', en: 'Booking Code' },
  plate_number: { vi: 'Biển số xe', en: 'License Plate' },
  vehicle_plate_number: { vi: 'Biển số xe điều phối', en: 'Dispatched Plate' },
  vehicle_type: { vi: 'Loại phương tiện', en: 'Vehicle Type' },
  requested_vehicle_type: { vi: 'Loại xe yêu cầu', en: 'Requested Vehicle Type' },
  seat_capacity: { vi: 'Số chỗ ngồi', en: 'Seat Capacity' },
  fuel_type: { vi: 'Nhiên liệu', en: 'Fuel Type' },
  current_odometer_km: { vi: 'Công-tơ-mét hiện tại (km)', en: 'Current Odometer (km)' },
  registration_expiry_date: { vi: 'Hạn đăng kiểm', en: 'Registration Expiry' },
  insurance_expiry_date: { vi: 'Hạn bảo hiểm xe', en: 'Insurance Expiry' },
  next_maintenance_km: { vi: 'Mốc bảo dưỡng (km)', en: 'Next Maintenance (km)' },
  next_maintenance_date: { vi: 'Ngày bảo dưỡng kế tiếp', en: 'Next Maintenance Date' },
  allow_self_drive: { vi: 'Cho phép tự lái', en: 'Allow Self-Drive' },
  driver_code: { vi: 'Mã tài xế', en: 'Driver Code' },
  driver_name: { vi: 'Tài xế phụ trách', en: 'Assigned Driver' },
  license_number: { vi: 'Số giấy phép lái xe', en: 'License Number' },
  license_class: { vi: 'Hạng bằng lái', en: 'License Class' },
  license_expiry_date: { vi: 'Hạn bằng lái', en: 'License Expiry' },
  drive_mode: { vi: 'Hình thức lái', en: 'Drive Mode' },
  trip_scope: { vi: 'Phạm vi chuyến đi', en: 'Trip Scope' },
  trip_type: { vi: 'Loại hành trình', en: 'Trip Type' },
  pickup_location: { vi: 'Điểm đón', en: 'Pickup Location' },
  waypoints: { vi: 'Điểm dừng trung gian', en: 'Waypoints' },
  passenger_count: { vi: 'Số hành khách', en: 'Passengers' },
  passengers_summary: { vi: 'Danh sách người đi cùng', en: 'Passenger Roster' },
  estimated_distance_km: { vi: 'Quãng đường dự kiến (km)', en: 'Estimated Distance (km)' },
  dispatch_note: { vi: 'Ghi chú điều xe', en: 'Dispatch Note' },
  actual_start_time: { vi: 'Giờ xuất phát thực tế', en: 'Actual Start Time' },
  actual_end_time: { vi: 'Giờ về thực tế', en: 'Actual End Time' },
  start_odometer_km: { vi: 'Công-tơ-mét đi (km)', en: 'Start Odometer (km)' },
  end_odometer_km: { vi: 'Công-tơ-mét về (km)', en: 'End Odometer (km)' },
  actual_distance_km: { vi: 'Quãng đường thực chạy (km)', en: 'Actual Distance (km)' },
  fuel_cost: { vi: 'Chi phí xăng / nhiên liệu', en: 'Fuel Cost' },
  toll_cost: { vi: 'Phí cầu đường / BOT', en: 'Toll Cost' },
  parking_cost: { vi: 'Phí gửi xe', en: 'Parking Cost' },
  other_cost: { vi: 'Chi phí khác', en: 'Other Cost' },
  service_rating: { vi: 'Đánh giá dịch vụ (sao)', en: 'Service Rating' },
  service_feedback: { vi: 'Phản hồi chuyến đi', en: 'Service Feedback' },

  // Technical timestamps
  created_at: { vi: 'Thời điểm tạo', en: 'Created At' },
  updated_at: { vi: 'Thời điểm cập nhật hệ thống', en: 'System Updated At' },
  deleted_at: { vi: 'Thời điểm xóa', en: 'Deleted At' },
  created_by: { vi: 'Người tạo (ID)', en: 'Created By (ID)' },
  updated_by: { vi: 'Người cập nhật (ID)', en: 'Updated By (ID)' },
  approved_by: { vi: 'Người phê duyệt (ID)', en: 'Approved By (ID)' },
  approved_at: { vi: 'Thời điểm phê duyệt', en: 'Approved At' },
  submitted_at: { vi: 'Thời điểm gửi duyệt', en: 'Submitted At' },
};

const ENUM_VALUE_LABELS: Record<string, BilingualLabel> = {
  DRAFT: { vi: 'Bản nháp', en: 'Draft' },
  PENDING: { vi: 'Chờ xử lý', en: 'Pending' },
  PENDING_APPROVAL: { vi: 'Chờ phê duyệt', en: 'Pending Approval' },
  SUBMITTED: { vi: 'Đã gửi duyệt', en: 'Submitted' },
  IN_REVIEW: { vi: 'Đang xem xét', en: 'In Review' },
  APPROVED: { vi: 'Đã phê duyệt', en: 'Approved' },
  REJECTED: { vi: 'Bị từ chối', en: 'Rejected' },
  CONFIRMED: { vi: 'Đã xác nhận', en: 'Confirmed' },
  IN_PROGRESS: { vi: 'Đang diễn ra / Xử lý', en: 'In Progress' },
  COMPLETED: { vi: 'Đã hoàn thành', en: 'Completed' },
  DONE: { vi: 'Hoàn tất', en: 'Done' },
  CANCELLED: { vi: 'Đã hủy', en: 'Cancelled' },
  CANCELED: { vi: 'Đã hủy', en: 'Cancelled' },
  PAID: { vi: 'Đã thanh toán', en: 'Paid' },
  PARTIALLY_PAID: { vi: 'Thanh toán một phần', en: 'Partially Paid' },
  DISBURSED: { vi: 'Đã giải ngân', en: 'Disbursed' },
  ACTIVE: { vi: 'Đang hoạt động', en: 'Active' },
  INACTIVE: { vi: 'Ngưng hoạt động', en: 'Inactive' },
  ARCHIVED: { vi: 'Đã lưu trữ', en: 'Archived' },
  LOCKED: { vi: 'Đã khóa', en: 'Locked' },
  OPEN: { vi: 'Đang mở', en: 'Open' },
  RESOLVED: { vi: 'Đã giải quyết', en: 'Resolved' },
  CLOSED: { vi: 'Đã đóng', en: 'Closed' },
  ON_HOLD: { vi: 'Tạm dừng', en: 'On Hold' },
  TODO: { vi: 'Cần làm', en: 'To Do' },
  BACKLOG: { vi: 'Tồn đọng (Backlog)', en: 'Backlog' },
  LOW: { vi: 'Thấp', en: 'Low' },
  MEDIUM: { vi: 'Trung bình', en: 'Medium' },
  NORMAL: { vi: 'Bình thường', en: 'Normal' },
  HIGH: { vi: 'Cao', en: 'High' },
  URGENT: { vi: 'Khẩn cấp', en: 'Urgent' },
  CRITICAL: { vi: 'Nghiêm trọng', en: 'Critical' },
  MALE: { vi: 'Nam', en: 'Male' },
  FEMALE: { vi: 'Nữ', en: 'Female' },
  OTHER: { vi: 'Khác', en: 'Other' },
  BANK_TRANSFER: { vi: 'Chuyển khoản ngân hàng', en: 'Bank Transfer' },
  CASH: { vi: 'Tiền mặt', en: 'Cash' },
  ADVANCE: { vi: 'Tạm ứng', en: 'Advance' },
  REIMBURSEMENT: { vi: 'Hoàn ứng / Thanh toán', en: 'Reimbursement' },
  VENDOR_PAYMENT: { vi: 'Thanh toán nhà cung cấp', en: 'Vendor Payment' },
  FULL_TIME: { vi: 'Toàn thời gian', en: 'Full-Time' },
  PART_TIME: { vi: 'Bán thời gian', en: 'Part-Time' },
  PROBATION: { vi: 'Thử việc', en: 'Probation' },
  INTERN: { vi: 'Thực tập sinh', en: 'Intern' },
  DISPATCHED: { vi: 'Đã điều xe', en: 'Dispatched' },
  AVAILABLE: { vi: 'Sẵn sàng', en: 'Available' },
  MAINTENANCE: { vi: 'Đang bảo dưỡng', en: 'Maintenance' },
  ON_LEAVE: { vi: 'Đang nghỉ phép', en: 'On Leave' },
  WITH_DRIVER: { vi: 'Có tài xế', en: 'With Driver' },
  SELF_DRIVE: { vi: 'Tự lái', en: 'Self-Drive' },
  INNER_CITY: { vi: 'Nội thành', en: 'Inner-City' },
  INTER_CITY: { vi: 'Ngoại tỉnh / Liên tỉnh', en: 'Inter-City' },
  AIRPORT: { vi: 'Đưa đón Sân bay', en: 'Airport Transfer' },
  CLIENT_VIP: { vi: 'Đưa đón Khách VIP', en: 'VIP / Client Transfer' },
  ONE_WAY: { vi: 'Một chiều', en: 'One-Way' },
  ROUND_TRIP: { vi: 'Khứ hồi', en: 'Round-Trip' },
  MULTI_STOP: { vi: 'Nhiều điểm dừng', en: 'Multi-Stop' },
};

const TECHNICAL_SYSTEM_FIELDS = new Set([
  'updated_at',
  'updatedAt',
  'created_at',
  'createdAt',
  'updated_by',
  'updatedBy',
]);

const CURRENCY_FIELD_REGEX =
  /(amount|budget|salary|price|total_cost|estimated_cost|cost|vnd|allowance|bonus|deduction|net_salary|gross_salary)/i;
const ISO_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?/;
const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function toSnakeCase(segment: string): string {
  return segment
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[-\s]+/g, '_')
    .toLowerCase();
}

function humanizeFallbackKey(segment: string): string {
  const spaced = segment
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim();
  if (!spaced) {
    return segment;
  }
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * Tra cứu tên hiển thị dễ hiểu cho loại đối tượng (VD: `room_bookings` -> `Lịch đặt phòng họp`).
 */
export function getEntityTypeLabel(entityType: string, locale: AppLocale): string {
  const normalized = toSnakeCase(entityType);
  const found = ENTITY_TYPE_LABELS[normalized] ?? ENTITY_TYPE_LABELS[entityType];
  if (found) {
    return locale === 'en' ? found.en : found.vi;
  }
  return humanizeFallbackKey(entityType);
}

/**
 * Kiểm tra trường có thuộc nhóm metadata kỹ thuật hệ thống (như `updated_at`, `created_at`) hay không.
 */
export function isTechnicalField(path: string): boolean {
  const leaf = path.split('.').pop() ?? path;
  const cleanLeaf = leaf.replace(/\[\d+\]$/, '');
  return TECHNICAL_SYSTEM_FIELDS.has(cleanLeaf) || TECHNICAL_SYSTEM_FIELDS.has(toSnakeCase(cleanLeaf));
}

/**
 * Chuyển đổi đường dẫn trường dữ liệu (hỗ trợ cả `snake_case`, `camelCase`, và mảng lồng `items[0].unit_price`)
 * thành tên cột nghiệp vụ thân thiện giống SharePoint List Column Display Name.
 */
export function getFieldDisplayLabel(path: string, locale: AppLocale): string {
  if (!path || path === '(root)') {
    return locale === 'en' ? 'Record Data' : 'Dữ liệu bản ghi';
  }
  const directSnake = toSnakeCase(path);
  const directFound = FIELD_LABELS[directSnake];
  if (directFound) {
    return locale === 'en' ? directFound.en : directFound.vi;
  }

  const segments = path.split('.').filter(Boolean);
  const formattedSegments = segments.map((rawSeg) => {
    const arrayMatch = rawSeg.match(/^([^[]+)\[(\d+)\]$/);
    if (arrayMatch) {
      const baseKey = arrayMatch[1];
      const idx = Number(arrayMatch[2]) + 1;
      const baseFound = FIELD_LABELS[toSnakeCase(baseKey)];
      const baseLabel = baseFound
        ? locale === 'en'
          ? baseFound.en
          : baseFound.vi
        : humanizeFallbackKey(baseKey);
      return `${baseLabel} #${idx}`;
    }
    const found = FIELD_LABELS[toSnakeCase(rawSeg)];
    if (found) {
      return locale === 'en' ? found.en : found.vi;
    }
    return humanizeFallbackKey(rawSeg);
  });

  return formattedSegments.join(' › ');
}

/**
 * Định dạng giá trị trường dữ liệu sang dạng nghiệp vụ rõ ràng (ngày giờ VN, VNĐ, Có/Không, nhãn trạng thái).
 */
export function formatFriendlyFieldValue(
  path: string,
  value: unknown,
  locale: AppLocale,
): { text: string; isEmpty: boolean; rawCode?: string } {
  if (value === null || value === undefined || value === '') {
    return {
      text: locale === 'en' ? '(Empty)' : '(Trống)',
      isEmpty: true,
    };
  }
  if (typeof value === 'boolean') {
    return {
      text: value ? (locale === 'en' ? 'Yes' : 'Có') : locale === 'en' ? 'No' : 'Không',
      isEmpty: false,
    };
  }
  if (typeof value === 'number') {
    if (CURRENCY_FIELD_REGEX.test(path) && !/(id|count|rate|percent|year|month)$/i.test(path)) {
      return { text: formatVND(value), isEmpty: false };
    }
    if (/(percent|rate)$/i.test(path)) {
      return { text: `${value}%`, isEmpty: false };
    }
    return {
      text: value.toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN'),
      isEmpty: false,
    };
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return { text: locale === 'en' ? '(Empty)' : '(Trống)', isEmpty: true };
    }
    if (ISO_DATE_ONLY_REGEX.test(trimmed)) {
      return { text: formatDateVN(trimmed), isEmpty: false };
    }
    if (ISO_DATETIME_REGEX.test(trimmed)) {
      return { text: formatDateTimeVN(trimmed), isEmpty: false };
    }
    const enumFound = ENUM_VALUE_LABELS[trimmed];
    if (enumFound) {
      return {
        text: locale === 'en' ? enumFound.en : enumFound.vi,
        isEmpty: false,
        rawCode: trimmed,
      };
    }
    // Check numeric string for currency fields (e.g., MySQL DECIMAL returned as "15000000.00")
    if (
      CURRENCY_FIELD_REGEX.test(path) &&
      !/(id|count|rate|percent|code)$/i.test(path) &&
      /^-?\d+(\.\d+)?$/.test(trimmed)
    ) {
      const parsedNum = Number(trimmed);
      if (Number.isFinite(parsedNum)) {
        return { text: formatVND(parsedNum), isEmpty: false };
      }
    }
    return { text: value, isEmpty: false };
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return { text: locale === 'en' ? '(Empty list)' : '(Danh sách trống)', isEmpty: true };
    }
    const allPrimitives = value.every(
      (item) =>
        item === null ||
        typeof item === 'string' ||
        typeof item === 'number' ||
        typeof item === 'boolean',
    );
    if (allPrimitives) {
      const joined = value
        .map((item) => formatFriendlyFieldValue(path, item, locale).text)
        .join(', ');
      return { text: joined, isEmpty: false };
    }
    try {
      return { text: JSON.stringify(value, null, 2), isEmpty: false };
    } catch {
      return { text: String(value), isEmpty: false };
    }
  }
  try {
    return { text: JSON.stringify(value, null, 2), isEmpty: false };
  } catch {
    return { text: String(value), isEmpty: false };
  }
}

/**
 * Làm phẳng 1 snapshot đối tượng thành danh sách cặp (path, value) phục vụ hiển thị dạng Phiếu xem chi tiết (SharePoint Display Form).
 */
export function flattenSnapshotToRows(snapshot: unknown, prefix = ''): FlattenedFieldRow[] {
  if (snapshot === null || snapshot === undefined) {
    return [];
  }
  if (typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    return [{ path: prefix || '(root)', value: snapshot }];
  }
  const rows: FlattenedFieldRow[] = [];
  const entries = Object.entries(snapshot as Record<string, unknown>);
  for (const [key, val] of entries) {
    const nextPath = prefix ? `${prefix}.${key}` : key;
    if (
      val !== null &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      Object.keys(val as Record<string, unknown>).length > 0 &&
      Object.keys(val as Record<string, unknown>).length <= 12
    ) {
      rows.push(...flattenSnapshotToRows(val, nextPath));
    } else {
      rows.push({ path: nextPath, value: val });
    }
  }
  return rows;
}

/**
 * Format chuỗi tóm tắt thay đổi từ backend (VD: `Cập nhật 3 trường: start_time, end_time, status`)
 * sang ngôn ngữ nghiệp vụ thân thiện cho bảng tổng hợp.
 */
export function localizeChangeSummary(
  rawSummary: string | null | undefined,
  changedFieldsCount: number,
  locale: AppLocale,
): string {
  if (!rawSummary || !rawSummary.trim()) {
    return locale === 'en'
      ? `${changedFieldsCount} field(s) updated`
      : `${changedFieldsCount} trường dữ liệu`;
  }
  const colonIdx = rawSummary.indexOf(':');
  if (colonIdx === -1) {
    return rawSummary;
  }
  const prefix = rawSummary.slice(0, colonIdx).trim();
  const fieldPart = rawSummary.slice(colonIdx + 1).trim();
  if (!fieldPart) {
    return rawSummary;
  }

  const extraMatch = fieldPart.match(/(\(\+\d+\s+[^)]+\))$/);
  const extraSuffix = extraMatch ? ` ${extraMatch[1]}` : '';
  const cleanFieldList = extraMatch ? fieldPart.slice(0, extraMatch.index).trim() : fieldPart;

  const translatedFields = cleanFieldList
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((key) => getFieldDisplayLabel(key, locale));

  if (translatedFields.length === 0) {
    return rawSummary;
  }

  const normalizedPrefix = prefix.toLowerCase();
  let friendlyPrefix = prefix;
  if (normalizedPrefix.startsWith('created') || normalizedPrefix.includes('tạo mới')) {
    friendlyPrefix = locale === 'en' ? 'Initialized' : 'Khởi tạo';
  } else if (normalizedPrefix.startsWith('updated') || normalizedPrefix.includes('cập nhật')) {
    friendlyPrefix = locale === 'en' ? 'Changed' : 'Thay đổi';
  } else if (normalizedPrefix.startsWith('removed') || normalizedPrefix.includes('xóa')) {
    friendlyPrefix = locale === 'en' ? 'Removed' : 'Xóa bỏ';
  }

  return `${friendlyPrefix}: ${translatedFields.join(', ')}${extraSuffix}`;
}

/**
 * Định dạng số phiên bản theo chuẩn SharePoint On-Premises (`1.0`, `2.0`, `3.0`).
 */
export function formatSharePointVersionNo(versionNo: number): string {
  return `${versionNo}.0`;
}
