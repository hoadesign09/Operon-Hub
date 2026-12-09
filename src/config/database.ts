import { Kysely, MysqlDialect, sql, type ColumnType, type Generated } from 'kysely';
import { createPool, type Pool } from 'mysql2';
import { getServerEnv } from '@/config/env';

export type OptionalNullableString = ColumnType<
  string | null,
  string | null | undefined,
  string | null | undefined
>;

export type UserStatus = 'ACTIVE' | 'LOCKED';
export type FiscalYearStatus = 'OPEN' | 'SOFT_CLOSED' | 'LOCKED';
export type FiscalYearRolloverStatus = 'COMPLETED' | 'PARTIAL' | 'FAILED';
export type DataScope = 'OWN' | 'DEPARTMENT' | 'BRANCH' | 'ALL';
export type ApproverType = 'DIRECT_MANAGER' | 'ROLE' | 'SPECIFIC_USER';
export type ApprovalRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type ApprovalHistoryAction = 'SUBMIT' | 'APPROVE' | 'REJECT' | 'CANCEL';
export type EmployeeGender = 'MALE' | 'FEMALE' | 'OTHER';
export type EmploymentStatus = 'PROBATION' | 'ACTIVE' | 'ON_LEAVE' | 'RESIGNED' | 'TERMINATED';
export type EmployeeDocType = 'ID_CARD' | 'DEGREE' | 'CONTRACT' | 'HEALTH_CERT' | 'OTHER';
export type ContractType = 'PROBATION' | 'FIXED_TERM' | 'INDEFINITE' | 'PART_TIME';
export type ContractStatus = 'DRAFT' | 'ACTIVE' | 'EXPIRED' | 'TERMINATED';
export type WorkHistoryChangeType =
  | 'HIRE'
  | 'PROMOTION'
  | 'TRANSFER'
  | 'SALARY_ADJUST'
  | 'TERMINATION';
export type LeaveSession = 'FULL' | 'AM' | 'PM';
export type LeaveRequestStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type HolidayCalendarType = 'SOLAR_FIXED' | 'LUNAR_VARIABLE' | 'ONE_TIME';
export type OtRateType = 'WEEKDAY_150' | 'WEEKEND_200' | 'HOLIDAY_300';
export type AttendanceSource = 'WEB' | 'IMPORT' | 'MANUAL';
export type AttendanceStatus = 'PRESENT' | 'LATE' | 'ABSENT' | 'LEAVE' | 'HOLIDAY';
export type AttendanceSummaryStatus = 'DRAFT' | 'LOCKED';
export type PayrollPeriodStatus = 'DRAFT' | 'CALCULATED' | 'APPROVED' | 'PAID';
export type PayslipStatus = 'DRAFT' | 'PUBLISHED';
export type PayslipItemType = 'EARNING' | 'DEDUCTION';
export type PayslipItemSource = 'AUTO' | 'MANUAL';
export type AssetCategory = 'LAPTOP' | 'MONITOR' | 'PHONE' | 'FURNITURE' | 'OTHER';
export type AssetStatus = 'AVAILABLE' | 'ASSIGNED' | 'MAINTENANCE' | 'RETIRED';
export type AssetAssignmentStatus = 'ACTIVE' | 'RETURNED';
export type RoomBookingStatus = 'PENDING' | 'IN_PROGRESS' | 'CANCELLED' | 'DONE';
export type AnnouncementCategory = 'GENERAL' | 'HR_POLICY' | 'EVENT' | 'URGENT';
export type AnnouncementStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type ProjectMethodology = 'KANBAN' | 'SCRUM' | 'WATERFALL' | 'HYBRID';
export type ProjectVisibility = 'PUBLIC_COMPANY' | 'BRANCH' | 'DEPARTMENT' | 'PRIVATE_INVITE';
export type ProjectPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type ProjectStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'PLANNING'
  | 'ACTIVE'
  | 'ON_HOLD'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'ARCHIVED';
export type ProjectHealthStatus = 'ON_TRACK' | 'AT_RISK' | 'OFF_TRACK';
export type ProjectMemberRole =
  | 'PROJECT_OWNER'
  | 'PROJECT_MANAGER'
  | 'TEAM_LEAD'
  | 'MEMBER'
  | 'VIEWER';
export type TaskStatusCategory = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'BLOCKED' | 'DONE';
export type SprintStatus = 'PLANNED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
export type MilestoneStatus =
  | 'UPCOMING'
  | 'IN_PROGRESS'
  | 'PENDING_SIGNOFF'
  | 'COMPLETED'
  | 'DELAYED'
  | 'CANCELLED';
export type TaskType = 'EPIC' | 'TASK' | 'BUG' | 'FEATURE' | 'IMPROVEMENT';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type TaskAssignmentRole = 'PRIMARY' | 'COLLABORATOR';
export type TaskDependencyType = 'FS' | 'SS' | 'FF' | 'SF';
export type TimeLogApprovalStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
export type ProjectBudgetCategory =
  | 'LABOR'
  | 'VENDOR'
  | 'INFRA'
  | 'SOFTWARE'
  | 'TRAVEL'
  | 'OTHER';
export type ProjectBudgetStatus =
  | 'PLANNED'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'SPENT'
  | 'CANCELLED';
export type ProjectRiskItemType = 'RISK' | 'ISSUE';
export type ProjectRiskStatus = 'OPEN' | 'MITIGATING' | 'ESCALATED' | 'RESOLVED' | 'CLOSED';
export type TaskRecurrenceFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY';
export type ProjectAutomationTrigger =
  | 'TASK_MOVED_COLUMN'
  | 'TASK_OVERDUE'
  | 'ALL_SUBTASKS_DONE'
  | 'TASK_ASSIGNED';
export type ProjectAutomationAction =
  | 'NOTIFY_PM'
  | 'MOVE_COLUMN'
  | 'SET_BLOCKED'
  | 'ADD_WATCHER';
export type ProposalPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type ProposalStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'NEEDS_REVISION'
  | 'APPROVED'
  | 'REJECTED'
  | 'IN_EXECUTION'
  | 'COMPLETED'
  | 'CANCELLED';
export type ProposalCommentType = 'GENERAL' | 'REVISION_REQUEST' | 'EXECUTION_UPDATE';
export type ItRequestKind =
  | 'INCIDENT'
  | 'SERVICE_REQUEST'
  | 'ACCESS_REQUEST'
  | 'HARDWARE_PROVISION';
export type ItRequestPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type ItRequestStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'WAITING_USER'
  | 'RESOLVED'
  | 'CLOSED'
  | 'REJECTED'
  | 'CANCELLED';
export type ItRequestCommentVisibility = 'PUBLIC' | 'INTERNAL_NOTE';
export type ItRequestCommentType = 'COMMENT' | 'RESOLUTION' | 'STATUS_NOTE' | 'SYSTEM';
export type PaymentType =
  | 'CASH_ADVANCE'
  | 'REIMBURSEMENT'
  | 'VENDOR_PAYMENT'
  | 'ADVANCE_SETTLEMENT';
export type PaymentPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type PaymentStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'NEEDS_REVISION'
  | 'APPROVED'
  | 'REJECTED'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'CANCELLED';
export type PaymentMethod = 'BANK_TRANSFER' | 'CASH';
export type PaymentBeneficiaryType = 'EMPLOYEE' | 'VENDOR';
export type PaymentDisbursementDirection = 'OUTGOING' | 'INCOMING_REFUND';
export type PaymentCommentType = 'GENERAL' | 'REVISION_REQUEST' | 'FINANCE_NOTE' | 'SYSTEM';
export type PaymentAttachmentKind =
  | 'INVOICE'
  | 'RECEIPT'
  | 'CONTRACT'
  | 'UNC_RECEIPT'
  | 'OTHER';
export type BudgetPeriodType = 'ANNUAL' | 'QUARTERLY' | 'MONTHLY' | 'CUSTOM';
export type BudgetEnforcementMode = 'HARD_BLOCK' | 'SOFT_WARN';
export type BudgetStatus = 'DRAFT' | 'ACTIVE' | 'FROZEN' | 'CLOSED';
export type BudgetTxType =
  | 'ALLOCATE'
  | 'TOP_UP'
  | 'REDUCE'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'RESERVE'
  | 'RELEASE'
  | 'CONSUME'
  | 'REFUND';
export type BudgetSourceType =
  | 'MANUAL'
  | 'TRANSFER'
  | 'PROPOSAL'
  | 'PAYMENT'
  | 'DISBURSEMENT';

export interface SchemaMigrationsTable {
  id: Generated<number>;
  filename: string;
  applied_at: Generated<Date>;
}

export interface SettingsTable {
  id: Generated<number>;
  module_code: string;
  setting_key: string;
  setting_value: string;
  description: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface BranchesTable {
  id: Generated<number>;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  tax_code: string | null;
  address: string | null;
  phone: string | null;
  is_headquarters: number;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface UsersTable {
  id: Generated<number>;
  email: string;
  password_hash: string;
  full_name: string;
  avatar_url: string | null;
  status: UserStatus;
  last_login_at: Date | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface RolesTable {
  id: Generated<number>;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  data_scope: DataScope;
  description: string | null;
  is_system: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface PermissionsTable {
  id: Generated<number>;
  module_code: string;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  description: string | null;
  created_at: Generated<Date>;
}

export interface RolePermissionsTable {
  role_id: number;
  permission_id: number;
  created_at: Generated<Date>;
}

export interface UserRolesTable {
  id: Generated<number>;
  user_id: number;
  role_id: number;
  branch_id: number | null;
  created_at: Generated<Date>;
}

export interface UserBranchAccessTable {
  id: Generated<number>;
  user_id: number;
  branch_id: number;
  granted_by: number | null;
  created_at: Generated<Date>;
}

export interface RefreshTokensTable {
  id: Generated<number>;
  user_id: number;
  token_hash: string;
  expires_at: Date;
  revoked_at: Date | null;
  user_agent: string | null;
  ip_address: string | null;
  created_at: Generated<Date>;
}

export type EntityVersionActionType =
  | 'CREATE'
  | 'UPDATE'
  | 'CANCEL'
  | 'DELETE'
  | 'STATUS_CHANGE';
export type AuditLogActionType = EntityVersionActionType | 'AUTH' | 'SYSTEM';

export interface AuditLogsTable {
  id: Generated<number>;
  user_id: number | null;
  module_code: string;
  action: string;
  action_type: Generated<AuditLogActionType>;
  entity_type: string;
  entity_id: string | null;
  entity_code: OptionalNullableString;
  version_no: ColumnType<number | null, number | null | undefined, number | null | undefined>;
  old_values: string | null;
  new_values: string | null;
  change_reason: OptionalNullableString;
  ip_address: string | null;
  request_id: OptionalNullableString;
  user_agent: OptionalNullableString;
  created_at: Generated<Date>;
}

export interface EntityVersionsTable {
  id: Generated<number>;
  audit_log_id: ColumnType<number | null, number | null | undefined, number | null | undefined>;
  module_code: string;
  entity_type: string;
  entity_id: string;
  entity_code: OptionalNullableString;
  entity_label: OptionalNullableString;
  version_no: number;
  action_type: EntityVersionActionType;
  action_code: string;
  actor_id: number | null;
  snapshot_before: OptionalNullableString;
  snapshot_after: OptionalNullableString;
  diff_fields: OptionalNullableString;
  changed_fields_count: Generated<number>;
  change_summary: OptionalNullableString;
  change_reason: OptionalNullableString;
  ip_address: OptionalNullableString;
  user_agent: OptionalNullableString;
  request_id: OptionalNullableString;
  prev_checksum: string;
  checksum_sha256: string;
  created_at_ms: number;
  created_at: Generated<Date>;
}

export interface ApprovalWorkflowsTable {
  id: Generated<number>;
  module_code: string;
  request_type: string;
  branch_id: number | null;
  name: string;
  name_en: OptionalNullableString;
  description: string | null;
  conditions_json: string | null;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ApprovalWorkflowStepsTable {
  id: Generated<number>;
  workflow_id: number;
  step_order: number;
  approver_type: ApproverType;
  approver_role_id: number | null;
  approver_user_id: number | null;
  created_at: Generated<Date>;
}

export interface ApprovalRequestsTable {
  id: Generated<number>;
  workflow_id: number;
  module_code: string;
  request_type: string;
  entity_type: string;
  entity_id: number;
  branch_id: number | null;
  requester_id: number;
  title: string;
  summary: string | null;
  current_step: number;
  total_steps: number;
  current_approver_user_id: number | null;
  current_approver_role_id: number | null;
  status: ApprovalRequestStatus;
  submitted_at: Generated<Date>;
  completed_at: Date | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ApprovalHistoriesTable {
  id: Generated<number>;
  approval_request_id: number;
  step_order: number;
  actor_id: number;
  action: ApprovalHistoryAction;
  comment: string | null;
  acted_at: Generated<Date>;
}

export interface NotificationsTable {
  id: Generated<number>;
  user_id: number;
  module_code: string;
  type: string;
  title: string;
  message: string;
  link_url: string | null;
  is_read: number;
  read_at: Date | null;
  created_at: Generated<Date>;
}

export interface DepartmentsTable {
  id: Generated<number>;
  branch_id: number;
  parent_id: number | null;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  description: string | null;
  manager_employee_id: number | null;
  sort_order: number;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface PositionsTable {
  id: Generated<number>;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  level: number;
  description: string | null;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface EmployeesTable {
  id: Generated<number>;
  user_id: number | null;
  employee_code: string;
  branch_id: number;
  department_id: number;
  position_id: number;
  manager_id: number | null;
  full_name: string;
  gender: EmployeeGender | null;
  date_of_birth: Date | string | null;
  national_id: string | null;
  tax_code: string | null;
  social_insurance_no: string | null;
  phone: string | null;
  work_email: string;
  personal_email: string | null;
  address: string | null;
  bank_name: string | null;
  bank_account_no: string | null;
  hire_date: Date | string;
  probation_end_date: Date | string | null;
  termination_date: Date | string | null;
  employment_status: EmploymentStatus;
  dependents_count: number;
  avatar_url: string | null;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface EmployeeDocumentsTable {
  id: Generated<number>;
  employee_id: number;
  doc_type: EmployeeDocType;
  title: string;
  file_name: string;
  file_url: string;
  file_size: number;
  mime_type: string;
  expired_at: Date | string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface EmployeeContractsTable {
  id: Generated<number>;
  employee_id: number;
  contract_no: string;
  contract_type: ContractType;
  start_date: Date | string;
  end_date: Date | string | null;
  base_salary: string | number;
  insurance_salary: string | number;
  allowances_json: string | null;
  status: ContractStatus;
  signed_date: Date | string | null;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface EmployeeWorkHistoriesTable {
  id: Generated<number>;
  employee_id: number;
  change_type: WorkHistoryChangeType;
  effective_date: Date | string;
  decision_no: string | null;
  from_branch_id: number | null;
  to_branch_id: number | null;
  from_department_id: number | null;
  to_department_id: number | null;
  from_position_id: number | null;
  to_position_id: number | null;
  from_salary: string | number | null;
  to_salary: string | number | null;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface LeaveTypesTable {
  id: Generated<number>;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  is_paid: number;
  default_days_per_year: string | number;
  allow_carry_over: number;
  max_carry_over_days: string | number;
  requires_attachment: number;
  description: string | null;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface LeaveBalancesTable {
  id: Generated<number>;
  employee_id: number;
  leave_type_id: number;
  year: number;
  entitled_days: string | number;
  carried_over_days: string | number;
  carry_over_expiry_date: Date | string | null;
  used_days: string | number;
  pending_days: string | number;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface LeaveRequestYearSplitsTable {
  id: Generated<number>;
  leave_request_id: number;
  leave_balance_id: number;
  year: number;
  days: string | number;
  created_at: Generated<Date>;
}

export interface LeaveRequestsTable {
  id: Generated<number>;
  request_code: string;
  employee_id: number;
  leave_type_id: number;
  start_date: Date | string;
  end_date: Date | string;
  start_session: LeaveSession;
  end_session: LeaveSession;
  total_days: string | number;
  reason: string;
  attachment_url: string | null;
  status: LeaveRequestStatus;
  approval_request_id: number | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface OvertimeRequestsTable {
  id: Generated<number>;
  request_code: string;
  employee_id: number;
  work_date: Date | string;
  start_time: string;
  end_time: string;
  total_hours: string | number;
  ot_rate_type: OtRateType;
  is_holiday: number;
  reason: string;
  status: LeaveRequestStatus;
  approval_request_id: number | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface BusinessTripRequestsTable {
  id: Generated<number>;
  request_code: string;
  employee_id: number;
  destination: string;
  start_date: Date | string;
  end_date: Date | string;
  total_days: string | number;
  purpose: string;
  estimated_cost: string | number;
  status: LeaveRequestStatus;
  approval_request_id: number | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface WorkShiftsTable {
  id: Generated<number>;
  branch_id: number | null;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  start_time: string;
  end_time: string;
  break_start_time: string | null;
  break_end_time: string | null;
  late_grace_minutes: number;
  early_leave_grace_minutes: number;
  working_hours: string | number;
  is_default: number;
  is_active: number;
  description: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface EmployeeShiftAssignmentsTable {
  id: Generated<number>;
  employee_id: number;
  shift_id: number;
  effective_from: Date | string;
  effective_to: Date | string | null;
  work_days_json: string | number[];
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface HolidaysTable {
  id: Generated<number>;
  branch_id: number | null;
  holiday_date: Date | string;
  name: string;
  name_en: OptionalNullableString;
  is_paid: number;
  calendar_type: Generated<HolidayCalendarType>;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface AttendanceLogsTable {
  id: Generated<number>;
  employee_id: number;
  work_date: Date | string;
  shift_id: number | null;
  check_in_at: Date | string | null;
  check_out_at: Date | string | null;
  source: AttendanceSource;
  late_minutes: number;
  early_leave_minutes: number;
  worked_hours: string | number;
  status: AttendanceStatus;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface AttendanceSummariesTable {
  id: Generated<number>;
  employee_id: number;
  branch_id: number;
  year: number;
  month: number;
  standard_work_days: string | number;
  actual_work_days: string | number;
  business_trip_days: string | number;
  paid_leave_days: string | number;
  unpaid_leave_days: string | number;
  holiday_days: string | number;
  payable_days: string | number;
  ot_hours_150: string | number;
  ot_hours_200: string | number;
  ot_hours_300: string | number;
  late_count: number;
  total_late_minutes: number;
  early_leave_count: number;
  total_early_leave_minutes: number;
  status: AttendanceSummaryStatus;
  locked_by: number | null;
  locked_at: Date | string | null;
  adjustment_note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface PayrollPeriodsTable {
  id: Generated<number>;
  branch_id: number | null;
  year: number;
  month: number;
  code: string;
  name: string;
  status: PayrollPeriodStatus;
  total_employees: number;
  total_gross: string | number;
  total_insurance_emp: string | number;
  total_pit: string | number;
  total_net: string | number;
  config_snapshot_json: string | null;
  approved_by: number | null;
  approved_at: Date | string | null;
  paid_by: number | null;
  paid_at: Date | string | null;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface PayslipsTable {
  id: Generated<number>;
  payroll_period_id: number;
  employee_id: number;
  branch_id: number;
  department_id: number;
  attendance_summary_id: number | null;
  contract_id: number | null;
  standard_work_days: string | number;
  payable_days: string | number;
  ot_hours_150: string | number;
  ot_hours_200: string | number;
  ot_hours_300: string | number;
  dependents_count: number;
  base_salary: string | number;
  insurance_salary: string | number;
  prorated_salary: string | number;
  total_allowances: string | number;
  total_ot_pay: string | number;
  total_bonus: string | number;
  gross_salary: string | number;
  social_insurance_emp: string | number;
  health_insurance_emp: string | number;
  unemployment_insurance_emp: string | number;
  taxable_income: string | number;
  personal_income_tax: string | number;
  other_deductions: string | number;
  net_salary: string | number;
  status: PayslipStatus;
  published_at: Date | string | null;
  bank_name_snapshot: string | null;
  bank_account_snapshot: string | null;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface PayslipItemsTable {
  id: Generated<number>;
  payslip_id: number;
  item_type: PayslipItemType;
  source: PayslipItemSource;
  code: string;
  label: string;
  amount: string | number;
  is_taxable: number;
  note: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface AssetsTable {
  id: Generated<number>;
  branch_id: number;
  asset_code: string;
  name: string;
  category: AssetCategory;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  purchase_date: Date | string | null;
  warranty_expiry_date: Date | string | null;
  purchase_value: string | number;
  status: AssetStatus;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface AssetAssignmentsTable {
  id: Generated<number>;
  asset_id: number;
  employee_id: number;
  assigned_by: number | null;
  returned_by: number | null;
  assigned_at: Date | string;
  expected_return_at: Date | string | null;
  returned_at: Date | string | null;
  condition_on_assign: string;
  condition_on_return: string | null;
  status: AssetAssignmentStatus;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface MeetingRoomsTable {
  id: Generated<number>;
  branch_id: number;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  floor: string | null;
  capacity: number;
  equipment_json: string | string[] | null;
  description: string | null;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface RoomBookingsTable {
  id: Generated<number>;
  room_id: number;
  booked_by_employee_id: number;
  title: string;
  start_time: Date | string;
  end_time: Date | string;
  attendees_count: number;
  status: RoomBookingStatus;
  cancel_reason: string | null;
  cancelled_by: number | null;
  cancelled_at: Date | string | null;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface AnnouncementsTable {
  id: Generated<number>;
  branch_id: number | null;
  title: string;
  content: string;
  category: AnnouncementCategory;
  is_pinned: number;
  published_at: Date | string | null;
  status: AnnouncementStatus;
  author_id: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface AnnouncementReadsTable {
  announcement_id: number;
  employee_id: number;
  read_at: Generated<Date>;
}

export interface ProjectsTable {
  id: Generated<number>;
  code: string;
  name: string;
  description: string | null;
  branch_id: number;
  department_id: number | null;
  owner_employee_id: number;
  manager_employee_id: number;
  methodology: ProjectMethodology;
  visibility: ProjectVisibility;
  priority: ProjectPriority;
  status: ProjectStatus;
  health_status: ProjectHealthStatus;
  start_date: Date | string | null;
  target_end_date: Date | string | null;
  actual_end_date: Date | string | null;
  baseline_start_date: Date | string | null;
  baseline_end_date: Date | string | null;
  planned_budget: string | number;
  actual_cost: string | number;
  progress_percent: string | number;
  task_seq_counter: number;
  approval_request_id: number | null;
  crm_account_id?: number | null;
  crm_contract_id?: number | null;
  color_hex: string;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProjectMembersTable {
  id: Generated<number>;
  project_id: number;
  employee_id: number;
  project_role: ProjectMemberRole;
  allocation_percent: number;
  hourly_cost_rate: string | number;
  joined_at: Generated<Date>;
  left_at: Date | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProjectBoardColumnsTable {
  id: Generated<number>;
  project_id: number;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  status_category: TaskStatusCategory;
  color_hex: string;
  wip_limit: number | null;
  sort_order: number;
  is_default_initial: number;
  is_done_column: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProjectLabelsTable {
  id: Generated<number>;
  project_id: number | null;
  name: string;
  color_hex: string;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProjectSprintsTable {
  id: Generated<number>;
  project_id: number;
  name: string;
  goal: string | null;
  start_date: Date | string | null;
  end_date: Date | string | null;
  status: SprintStatus;
  committed_points: string | number;
  completed_points: string | number;
  completed_at: Date | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProjectMilestonesTable {
  id: Generated<number>;
  project_id: number;
  name: string;
  description: string | null;
  due_date: Date | string;
  completed_at: Date | null;
  status: MilestoneStatus;
  requires_signoff: number;
  approval_request_id: number | null;
  owner_employee_id: number | null;
  sort_order: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface TasksTable {
  id: Generated<number>;
  project_id: number;
  parent_task_id: number | null;
  column_id: number;
  sprint_id: number | null;
  milestone_id: number | null;
  task_key: string;
  title: string;
  description: string | null;
  task_type: TaskType;
  priority: TaskPriority;
  status_category: TaskStatusCategory;
  reporter_employee_id: number;
  start_date: Date | string | null;
  due_date: Date | string | null;
  baseline_start_date: Date | string | null;
  baseline_due_date: Date | string | null;
  completed_at: Date | null;
  estimated_hours: string | number;
  actual_hours: string | number;
  story_points: string | number | null;
  progress_percent: number;
  sort_rank: string;
  is_blocked: number;
  blocked_reason: string | null;
  version: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface TaskAssigneesTable {
  task_id: number;
  employee_id: number;
  assignment_role: TaskAssignmentRole;
  assigned_by: number | null;
  assigned_at: Generated<Date>;
}

export interface TaskWatchersTable {
  task_id: number;
  employee_id: number;
  created_at: Generated<Date>;
}

export interface TaskLabelLinksTable {
  task_id: number;
  label_id: number;
}

export interface TaskChecklistsTable {
  id: Generated<number>;
  task_id: number;
  title: string;
  is_completed: number;
  assignee_employee_id: number | null;
  due_date: Date | string | null;
  sort_order: number;
  completed_at: Date | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface TaskDependenciesTable {
  id: Generated<number>;
  project_id: number;
  predecessor_task_id: number;
  successor_task_id: number;
  dependency_type: TaskDependencyType;
  lag_days: number;
  created_by: number | null;
  created_at: Generated<Date>;
}

export interface TaskCommentsTable {
  id: Generated<number>;
  task_id: number;
  parent_comment_id: number | null;
  author_employee_id: number;
  content: string;
  mentioned_employee_ids_json: string | null;
  is_resolved: number;
  edited_at: Date | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface TaskAttachmentsTable {
  id: Generated<number>;
  project_id: number;
  task_id: number | null;
  uploaded_by_employee_id: number;
  file_name: string;
  stored_path: string;
  mime_type: string;
  file_size_bytes: number;
  checksum_sha256: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface TaskActivitiesTable {
  id: Generated<number>;
  project_id: number;
  task_id: number | null;
  actor_user_id: number;
  action_type: string;
  field_name: string | null;
  old_value_json: string | null;
  new_value_json: string | null;
  created_at: Generated<Date>;
}

export interface TaskTimeLogsTable {
  id: Generated<number>;
  project_id: number;
  task_id: number;
  employee_id: number;
  logged_date: Date | string;
  started_at: Date | string | null;
  ended_at: Date | string | null;
  duration_minutes: number;
  is_billable: number;
  hourly_cost_snapshot: string | number;
  description: string | null;
  approval_status: TimeLogApprovalStatus;
  approved_by_user_id: number | null;
  approved_at: Date | null;
  rejection_reason: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProjectBudgetItemsTable {
  id: Generated<number>;
  project_id: number;
  category: ProjectBudgetCategory;
  title: string;
  planned_amount: string | number;
  actual_amount: string | number;
  incurred_date: Date | string | null;
  status: ProjectBudgetStatus;
  approval_request_id: number | null;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProjectRisksTable {
  id: Generated<number>;
  project_id: number;
  code: string;
  item_type: ProjectRiskItemType;
  title: string;
  description: string | null;
  probability: number;
  impact: number;
  severity_score: number;
  status: ProjectRiskStatus;
  owner_employee_id: number | null;
  mitigation_plan: string | null;
  linked_task_id: number | null;
  identified_date: Date | string;
  resolved_at: Date | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProjectTemplatesTable {
  id: Generated<number>;
  branch_id: number | null;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  description: string | null;
  methodology: ProjectMethodology;
  template_payload_json: string | Record<string, unknown>;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface TaskRecurrenceRulesTable {
  id: Generated<number>;
  project_id: number;
  template_task_id: number;
  frequency: TaskRecurrenceFrequency;
  interval_value: number;
  weekdays_json: string | number[] | null;
  day_of_month: number | null;
  next_run_date: Date | string;
  end_date: Date | string | null;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProjectAutomationRulesTable {
  id: Generated<number>;
  project_id: number;
  name: string;
  trigger_event: ProjectAutomationTrigger;
  condition_json: string | Record<string, unknown> | null;
  action_type: ProjectAutomationAction;
  action_payload_json: string | Record<string, unknown> | null;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProposalCategoriesTable {
  id: Generated<number>;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  description: string | null;
  default_request_type: string;
  requires_budget: number;
  budget_threshold_high: number | string;
  icon_name: string | null;
  color_hex: string;
  sort_order: number;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProposalsTable {
  id: Generated<number>;
  proposal_code: string;
  category_id: number;
  branch_id: number;
  department_id: number | null;
  budget_id: number | null;
  requester_employee_id: number | null;
  requester_user_id: number;
  title: string;
  summary: string | null;
  content: string;
  expected_outcome: string | null;
  priority: ProposalPriority;
  status: ProposalStatus;
  estimated_budget: number | string;
  approved_budget: number | string | null;
  budget_reserved_amount: number | string;
  is_over_budget: number;
  currency: string;
  needed_by_date: Date | string | null;
  effective_from: Date | string | null;
  effective_to: Date | string | null;
  vendor_name: string | null;
  approval_request_id: number | null;
  submitted_at: Date | null;
  approved_at: Date | null;
  completed_at: Date | null;
  rejection_reason: string | null;
  execution_notes: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProposalItemsTable {
  id: Generated<number>;
  proposal_id: number;
  line_no: number;
  item_name: string;
  specification: string | null;
  unit: string;
  quantity: number | string;
  unit_price: number | string;
  line_total: number | string;
  vendor_note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProposalCommentsTable {
  id: Generated<number>;
  proposal_id: number;
  author_user_id: number;
  comment_type: ProposalCommentType;
  content: string;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProposalAttachmentsTable {
  id: Generated<number>;
  proposal_id: number;
  uploaded_by_user_id: number;
  file_name: string;
  stored_path: string;
  mime_type: string;
  file_size_bytes: number | string;
  checksum_sha256: string;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ProposalActivitiesTable {
  id: Generated<number>;
  proposal_id: number;
  actor_user_id: number;
  action_type: string;
  detail_json: string | null;
  created_at: Generated<Date>;
}

export interface ItRequestCategoriesTable {
  id: Generated<number>;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  description: string | null;
  request_kind: ItRequestKind;
  requires_approval: number;
  default_priority: ItRequestPriority;
  sla_response_hours: number;
  sla_resolution_hours: number;
  color: string;
  sort_order: number;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ItRequestsTable {
  id: Generated<number>;
  code: string;
  category_id: number;
  request_kind: ItRequestKind;
  title: string;
  description: string;
  priority: ItRequestPriority;
  status: ItRequestStatus;
  requester_user_id: number;
  requester_employee_id: number | null;
  branch_id: number | null;
  department_id: number | null;
  asset_id: number | null;
  assigned_to_user_id: number | null;
  estimated_cost: number | string;
  location_detail: string | null;
  contact_phone: string | null;
  approval_request_id: number | null;
  sla_response_due_at: Date | null;
  sla_resolution_due_at: Date | null;
  first_responded_at: Date | null;
  sla_paused_at: Date | null;
  sla_paused_minutes: number;
  submitted_at: Date | null;
  resolved_at: Date | null;
  closed_at: Date | null;
  resolution_summary: string | null;
  rejection_reason: string | null;
  satisfaction_rating: number | null;
  satisfaction_feedback: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ItRequestChecklistItemsTable {
  id: Generated<number>;
  it_request_id: number;
  title: string;
  note: string | null;
  is_done: number;
  done_by_user_id: number | null;
  done_at: Date | null;
  sort_order: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ItRequestCommentsTable {
  id: Generated<number>;
  it_request_id: number;
  author_user_id: number;
  visibility: ItRequestCommentVisibility;
  comment_type: ItRequestCommentType;
  content: string;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ItRequestAttachmentsTable {
  id: Generated<number>;
  it_request_id: number;
  uploaded_by_user_id: number;
  file_name: string;
  stored_path: string;
  mime_type: string;
  file_size: number | string;
  checksum_sha256: string;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface ItRequestActivitiesTable {
  id: Generated<number>;
  it_request_id: number;
  actor_user_id: number | null;
  action: string;
  summary: string;
  metadata_json: string | Record<string, unknown> | null;
  created_at: Generated<Date>;
}

export interface PaymentCategoriesTable {
  id: Generated<number>;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  description: string | null;
  default_payment_type: PaymentType;
  requires_receipt: number;
  color: string;
  sort_order: number;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface PaymentRequestsTable {
  id: Generated<number>;
  code: string;
  payment_type: PaymentType;
  category_id: number;
  title: string;
  description: string;
  priority: PaymentPriority;
  status: PaymentStatus;
  requester_user_id: number;
  requester_employee_id: number | null;
  branch_id: number | null;
  department_id: number | null;
  budget_id: number | null;
  proposal_id: number | null;
  project_id: number | null;
  linked_advance_id: number | null;
  is_settled: number;
  settled_by_payment_id: number | null;
  payment_method: PaymentMethod;
  beneficiary_type: PaymentBeneficiaryType;
  beneficiary_name: string;
  beneficiary_tax_code: string | null;
  bank_name: string | null;
  bank_account_no: string | null;
  bank_branch: string | null;
  currency: string;
  subtotal_amount: number | string;
  tax_amount: number | string;
  total_amount: number | string;
  advance_amount: number | string;
  net_settlement_amount: number | string;
  payable_amount: number | string;
  approved_amount: number | string | null;
  disbursed_amount: number | string;
  budget_reserved_amount: number | string;
  budget_spent_amount: number | string;
  proposal_reserve_used: number | string;
  is_over_budget: number;
  due_date: Date | string | null;
  advance_due_date: Date | string | null;
  approval_request_id: number | null;
  submitted_at: Date | null;
  approved_at: Date | null;
  paid_at: Date | null;
  rejection_reason: string | null;
  revision_note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface PaymentRequestItemsTable {
  id: Generated<number>;
  payment_request_id: number;
  description: string;
  invoice_no: string | null;
  invoice_date: Date | string | null;
  quantity: number | string;
  unit_price: number | string;
  tax_rate: number | string;
  subtotal_amount: number | string;
  tax_amount: number | string;
  line_total: number | string;
  note: string | null;
  sort_order: number;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface PaymentDisbursementsTable {
  id: Generated<number>;
  payment_request_id: number;
  direction: PaymentDisbursementDirection;
  disbursement_date: Date | string;
  amount: number | string;
  payment_method: PaymentMethod;
  bank_transaction_ref: string | null;
  source_account: string | null;
  note: string | null;
  disbursed_by_user_id: number;
  created_at: Generated<Date>;
}

export interface PaymentCommentsTable {
  id: Generated<number>;
  payment_request_id: number;
  author_user_id: number;
  comment_type: PaymentCommentType;
  content: string;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface PaymentAttachmentsTable {
  id: Generated<number>;
  payment_request_id: number;
  attachment_kind: PaymentAttachmentKind;
  file_name: string;
  stored_path: string;
  mime_type: string;
  file_size: number | string;
  checksum_sha256: string;
  uploaded_by_user_id: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface PaymentActivitiesTable {
  id: Generated<number>;
  payment_request_id: number;
  actor_user_id: number | null;
  action: string;
  summary: string;
  metadata_json: string | Record<string, unknown> | null;
  created_at: Generated<Date>;
}

export interface PaymentBudgetsTable {
  id: Generated<number>;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  description: string | null;
  fiscal_year: number;
  period_type: BudgetPeriodType;
  period_label: string;
  start_date: Date | string;
  end_date: Date | string;
  branch_id: number | null;
  department_id: number | null;
  category_id: number | null;
  project_id: number | null;
  owner_user_id: number | null;
  currency: string;
  allocated_amount: number | string;
  reserved_amount: number | string;
  spent_amount: number | string;
  warning_threshold_percent: number | string;
  enforcement_mode: BudgetEnforcementMode;
  status: BudgetStatus;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface PaymentBudgetTransactionsTable {
  id: Generated<number>;
  budget_id: number;
  tx_type: BudgetTxType;
  source_type: BudgetSourceType;
  source_id: number | null;
  source_code: string | null;
  related_budget_id: number | null;
  allocated_delta: number | string;
  reserved_delta: number | string;
  spent_delta: number | string;
  balance_allocated_after: number | string;
  balance_reserved_after: number | string;
  balance_spent_after: number | string;
  balance_available_after: number | string;
  note: string | null;
  actor_user_id: number | null;
  created_at: Generated<Date>;
}

export type VehicleType =
  | 'SEDAN_4'
  | 'SUV_7'
  | 'MPV_7'
  | 'VAN_16'
  | 'BUS_29'
  | 'PICKUP'
  | 'OTHER';
export type FuelType = 'GASOLINE' | 'DIESEL' | 'HYBRID' | 'ELECTRIC';
export type VehicleStatus = 'AVAILABLE' | 'MAINTENANCE' | 'INACTIVE';
export type DriverStatus = 'AVAILABLE' | 'ON_LEAVE' | 'INACTIVE';
export type DriverLicenseClass = 'B1' | 'B2' | 'C' | 'D' | 'E';
export type VehicleMaintenanceLogType =
  | 'MAINTENANCE'
  | 'REPAIR'
  | 'INSPECTION'
  | 'INSURANCE'
  | 'OTHER';
export type CarDriveMode = 'WITH_DRIVER' | 'SELF_DRIVE';
export type CarTripScope = 'INNER_CITY' | 'INTER_CITY' | 'AIRPORT' | 'CLIENT_VIP';
export type CarTripType = 'ONE_WAY' | 'ROUND_TRIP' | 'MULTI_STOP';
export type CarBookingPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
export type CarBookingStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'DISPATCHED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export interface CompanyDriversTable {
  id: Generated<number>;
  branch_id: number;
  employee_id: number | null;
  driver_code: string;
  full_name: string;
  phone: string;
  license_number: string;
  license_class: DriverLicenseClass;
  license_expiry_date: Date | string;
  status: DriverStatus;
  notes: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CompanyVehiclesTable {
  id: Generated<number>;
  branch_id: number;
  default_driver_id: number | null;
  plate_number: string;
  name: string;
  name_en: string | null;
  brand: string;
  model: string;
  manufacture_year: number | null;
  color: string | null;
  vehicle_type: VehicleType;
  seat_capacity: number;
  fuel_type: FuelType;
  fuel_rate_per_100km: number | string | null;
  current_odometer_km: number;
  registration_expiry_date: Date | string | null;
  insurance_expiry_date: Date | string | null;
  next_maintenance_km: number | null;
  next_maintenance_date: Date | string | null;
  allow_self_drive: number;
  features_json: string | null;
  status: VehicleStatus;
  notes: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface VehicleMaintenanceLogsTable {
  id: Generated<number>;
  vehicle_id: number;
  log_type: VehicleMaintenanceLogType;
  service_date: Date | string;
  odometer_km: number | null;
  cost: number | string;
  vendor_name: string | null;
  description: string;
  next_due_date: Date | string | null;
  next_due_km: number | null;
  created_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CarBookingsTable {
  id: Generated<number>;
  booking_code: string;
  branch_id: number;
  department_id: number | null;
  requester_user_id: number;
  requester_employee_id: number | null;
  vehicle_id: number | null;
  driver_id: number | null;
  requested_vehicle_type: VehicleType | null;
  drive_mode: CarDriveMode;
  trip_scope: CarTripScope;
  trip_type: CarTripType;
  priority: CarBookingPriority;
  purpose: string;
  pickup_location: string;
  destination: string;
  waypoints_json: string | null;
  start_time: Date | string;
  end_time: Date | string;
  passenger_count: number;
  passengers_summary: string | null;
  estimated_distance_km: number | null;
  business_trip_request_id: number | null;
  project_id: number | null;
  status: CarBookingStatus;
  approval_request_id: number | null;
  dispatched_by: number | null;
  dispatched_at: Date | string | null;
  dispatch_note: string | null;
  actual_start_time: Date | string | null;
  actual_end_time: Date | string | null;
  start_odometer_km: number | null;
  end_odometer_km: number | null;
  actual_distance_km: number | null;
  fuel_cost: number | string;
  toll_cost: number | string;
  parking_cost: number | string;
  other_cost: number | string;
  total_cost: number | string;
  trip_notes: string | null;
  notes: string | null;
  rejection_reason: string | null;
  cancel_reason: string | null;
  cancelled_by: number | null;
  cancelled_at: Date | string | null;
  service_rating: number | null;
  service_feedback: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CarBookingActivitiesTable {
  id: Generated<number>;
  booking_id: number;
  actor_user_id: number | null;
  action_type: string;
  detail_json: string | null;
  created_at: Generated<Date>;
}

export interface FiscalYearsTable {
  id: Generated<number>;
  year: number;
  code: string;
  name: string;
  name_en: OptionalNullableString;
  start_date: string | Date;
  end_date: string | Date;
  status: ColumnType<FiscalYearStatus, FiscalYearStatus | undefined, FiscalYearStatus | undefined>;
  is_default: ColumnType<number, number | undefined, number | undefined>;
  closed_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null | undefined>;
  closed_by: ColumnType<number | null, number | null | undefined, number | null | undefined>;
  locked_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null | undefined>;
  locked_by: ColumnType<number | null, number | null | undefined, number | null | undefined>;
  note: OptionalNullableString;
  created_by: ColumnType<number | null, number | null | undefined, number | null | undefined>;
  updated_by: ColumnType<number | null, number | null | undefined, number | null | undefined>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: ColumnType<Date | null, Date | null | undefined, Date | null | undefined>;
}

export interface FiscalYearRolloverLogsTable {
  id: Generated<number>;
  source_year: number;
  target_year: number;
  module_code: string;
  branch_id: ColumnType<number | null, number | null | undefined, number | null | undefined>;
  status: ColumnType<
    FiscalYearRolloverStatus,
    FiscalYearRolloverStatus | undefined,
    FiscalYearRolloverStatus | undefined
  >;
  summary_json: ColumnType<unknown, string, string>;
  actor_user_id: ColumnType<number | null, number | null | undefined, number | null | undefined>;
  created_at: Generated<Date>;
}

export interface DocumentSequencesTable {
  id: Generated<number>;
  doc_type: string;
  scope_key: string;
  period_key: string;
  last_seq: number;
  updated_at: Generated<Date>;
}

export interface DatabaseSchema {
  schema_migrations: SchemaMigrationsTable;
  settings: SettingsTable;
  fiscal_years: FiscalYearsTable;
  fiscal_year_rollover_logs: FiscalYearRolloverLogsTable;
  document_sequences: DocumentSequencesTable;
  branches: BranchesTable;
  users: UsersTable;
  roles: RolesTable;
  permissions: PermissionsTable;
  role_permissions: RolePermissionsTable;
  user_roles: UserRolesTable;
  user_branch_access: UserBranchAccessTable;
  refresh_tokens: RefreshTokensTable;
  audit_logs: AuditLogsTable;
  entity_versions: EntityVersionsTable;
  approval_workflows: ApprovalWorkflowsTable;
  approval_workflow_steps: ApprovalWorkflowStepsTable;
  approval_requests: ApprovalRequestsTable;
  approval_histories: ApprovalHistoriesTable;
  notifications: NotificationsTable;
  departments: DepartmentsTable;
  positions: PositionsTable;
  employees: EmployeesTable;
  employee_documents: EmployeeDocumentsTable;
  employee_contracts: EmployeeContractsTable;
  employee_work_histories: EmployeeWorkHistoriesTable;
  leave_types: LeaveTypesTable;
  leave_balances: LeaveBalancesTable;
  leave_requests: LeaveRequestsTable;
  leave_request_year_splits: LeaveRequestYearSplitsTable;
  overtime_requests: OvertimeRequestsTable;
  business_trip_requests: BusinessTripRequestsTable;
  work_shifts: WorkShiftsTable;
  employee_shift_assignments: EmployeeShiftAssignmentsTable;
  holidays: HolidaysTable;
  attendance_logs: AttendanceLogsTable;
  attendance_summaries: AttendanceSummariesTable;
  payroll_periods: PayrollPeriodsTable;
  payslips: PayslipsTable;
  payslip_items: PayslipItemsTable;
  assets: AssetsTable;
  asset_assignments: AssetAssignmentsTable;
  meeting_rooms: MeetingRoomsTable;
  room_bookings: RoomBookingsTable;
  announcements: AnnouncementsTable;
  announcement_reads: AnnouncementReadsTable;
  projects: ProjectsTable;
  project_members: ProjectMembersTable;
  project_board_columns: ProjectBoardColumnsTable;
  project_labels: ProjectLabelsTable;
  project_sprints: ProjectSprintsTable;
  project_milestones: ProjectMilestonesTable;
  tasks: TasksTable;
  task_assignees: TaskAssigneesTable;
  task_watchers: TaskWatchersTable;
  task_label_links: TaskLabelLinksTable;
  task_checklists: TaskChecklistsTable;
  task_dependencies: TaskDependenciesTable;
  task_comments: TaskCommentsTable;
  task_attachments: TaskAttachmentsTable;
  task_activities: TaskActivitiesTable;
  task_time_logs: TaskTimeLogsTable;
  project_budget_items: ProjectBudgetItemsTable;
  project_risks: ProjectRisksTable;
  project_templates: ProjectTemplatesTable;
  task_recurrence_rules: TaskRecurrenceRulesTable;
  project_automation_rules: ProjectAutomationRulesTable;
  proposal_categories: ProposalCategoriesTable;
  proposals: ProposalsTable;
  proposal_items: ProposalItemsTable;
  proposal_comments: ProposalCommentsTable;
  proposal_attachments: ProposalAttachmentsTable;
  proposal_activities: ProposalActivitiesTable;
  it_request_categories: ItRequestCategoriesTable;
  it_requests: ItRequestsTable;
  it_request_checklist_items: ItRequestChecklistItemsTable;
  it_request_comments: ItRequestCommentsTable;
  it_request_attachments: ItRequestAttachmentsTable;
  it_request_activities: ItRequestActivitiesTable;
  payment_categories: PaymentCategoriesTable;
  payment_requests: PaymentRequestsTable;
  payment_request_items: PaymentRequestItemsTable;
  payment_disbursements: PaymentDisbursementsTable;
  payment_comments: PaymentCommentsTable;
  payment_attachments: PaymentAttachmentsTable;
  payment_activities: PaymentActivitiesTable;
  payment_budgets: PaymentBudgetsTable;
  payment_budget_transactions: PaymentBudgetTransactionsTable;
  company_drivers: CompanyDriversTable;
  company_vehicles: CompanyVehiclesTable;
  vehicle_maintenance_logs: VehicleMaintenanceLogsTable;
  car_bookings: CarBookingsTable;
  car_booking_activities: CarBookingActivitiesTable;
  crm_pipelines: CrmPipelinesTable;
  crm_pipeline_stages: CrmPipelineStagesTable;
  crm_catalog_options: CrmCatalogOptionsTable;
  crm_approval_policies: CrmApprovalPoliciesTable;
  crm_products: CrmProductsTable;
  crm_accounts: CrmAccountsTable;
  crm_contacts: CrmContactsTable;
  crm_leads: CrmLeadsTable;
  crm_deals: CrmDealsTable;
  crm_deal_members: CrmDealMembersTable;
  crm_quotes: CrmQuotesTable;
  crm_quote_items: CrmQuoteItemsTable;
  crm_contracts: CrmContractsTable;
  crm_contract_milestones: CrmContractMilestonesTable;
  crm_activities: CrmActivitiesTable;
  crm_tickets: CrmTicketsTable;
  crm_attachments: CrmAttachmentsTable;
  crm_sales_targets: CrmSalesTargetsTable;
}

export type CrmSegment = 'B2B' | 'B2C';
export type CrmSegmentScope = 'ALL' | 'B2B' | 'B2C';
export type CrmStageType = 'OPEN' | 'WON' | 'LOST';
export type CrmCatalogOptionType = 'LEAD_SOURCE' | 'INDUSTRY' | 'LOST_REASON' | 'TICKET_CATEGORY';
export type CrmPolicyType = 'QUOTE_DISCOUNT' | 'CONTRACT_VALUE';
export type CrmPolicyAction = 'AUTO_APPROVE' | 'REQUIRE_APPROVAL' | 'BLOCK';
export type CrmBillingCycle = 'ONE_TIME' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
export type CrmAccountType = 'CORPORATE' | 'INDIVIDUAL';
export type CrmCompanySize = 'MICRO' | 'SMALL' | 'MEDIUM' | 'ENTERPRISE';
export type CrmAccountTier = 'STANDARD' | 'SILVER' | 'GOLD' | 'VIP' | 'STRATEGIC';
export type CrmAccountStatus = 'PROSPECT' | 'ACTIVE' | 'AT_RISK' | 'INACTIVE' | 'BLACKLISTED';
export type CrmPreferredChannel = 'PHONE' | 'EMAIL' | 'ZALO' | 'IN_PERSON';
export type CrmBuyingRole =
  | 'DECISION_MAKER'
  | 'CHAMPION'
  | 'INFLUENCER'
  | 'TECHNICAL_EVALUATOR'
  | 'FINANCE_BUYER'
  | 'END_USER';
export type CrmLeadRatingType = 'COLD' | 'WARM' | 'HOT';
export type CrmLeadStatus = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'CONVERTED' | 'DISQUALIFIED';
export type CrmDealStatus = 'OPEN' | 'WON' | 'LOST';
export type CrmDealMemberRole = 'OWNER' | 'CO_SELLER' | 'PRESALES' | 'VIEWER';
export type CrmQuoteStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'SENT'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'SUPERSEDED'
  | 'CANCELLED';
export type CrmContractType = 'NEW' | 'RENEWAL' | 'ADDENDUM';
export type CrmContractStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'TERMINATED'
  | 'CANCELLED';
export type CrmMilestoneStatus =
  | 'PLANNED'
  | 'INVOICED'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'OVERDUE'
  | 'CANCELLED';
export type CrmActivityType =
  | 'CALL'
  | 'EMAIL'
  | 'MEETING'
  | 'DEMO'
  | 'TASK'
  | 'NOTE'
  | 'SYSTEM_LOG';
export type CrmActivityStatus = 'PLANNED' | 'COMPLETED' | 'CANCELLED';
export type CrmCallOutcome =
  | 'CONNECTED'
  | 'NO_ANSWER'
  | 'BUSY'
  | 'LEFT_VOICEMAIL'
  | 'RESCHEDULED';
export type CrmTicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type CrmTicketStatus =
  | 'NEW'
  | 'IN_PROGRESS'
  | 'WAITING_CUSTOMER'
  | 'RESOLVED'
  | 'CLOSED'
  | 'CANCELLED';
export type CrmTicketSlaStatus = 'ON_TRACK' | 'AT_RISK' | 'BREACHED' | 'MET' | 'PAUSED';
export type CrmAttachmentEntityType =
  | 'LEAD'
  | 'ACCOUNT'
  | 'DEAL'
  | 'QUOTE'
  | 'CONTRACT'
  | 'TICKET';
export type CrmTargetPeriodType = 'YEAR' | 'QUARTER' | 'MONTH';

export interface CrmPipelinesTable {
  id: Generated<number>;
  code: string;
  customer_segment: CrmSegment;
  name: string;
  name_en: string | null;
  description: string | null;
  is_default: number;
  is_active: number;
  sort_order: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmPipelineStagesTable {
  id: Generated<number>;
  pipeline_id: number;
  code: string;
  name: string;
  name_en: string | null;
  stage_type: CrmStageType;
  win_probability: number;
  rotting_days: number | null;
  color_hex: string;
  sort_order: number;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmCatalogOptionsTable {
  id: Generated<number>;
  option_type: CrmCatalogOptionType;
  customer_segment: CrmSegmentScope;
  code: string;
  name: string;
  name_en: string | null;
  color_hex: string | null;
  sort_order: number;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmApprovalPoliciesTable {
  id: Generated<number>;
  code: string;
  name: string;
  name_en: string | null;
  policy_type: CrmPolicyType;
  customer_segment: CrmSegmentScope;
  branch_id: number | null;
  product_category: string | null;
  min_discount_percent: string | number | null;
  max_discount_percent: string | number | null;
  min_total_amount: string | number | null;
  max_total_amount: string | number | null;
  approval_action: CrmPolicyAction;
  workflow_request_type: string | null;
  priority_order: number;
  is_active: number;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmProductsTable {
  id: Generated<number>;
  sku: string;
  name: string;
  name_en: string | null;
  category_name: string;
  applicable_segment: CrmSegmentScope;
  billing_cycle: CrmBillingCycle;
  unit: string;
  unit_price: string | number;
  cost_price: string | number | null;
  default_tax_rate: string | number;
  description: string | null;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmAccountsTable {
  id: Generated<number>;
  account_code: string;
  branch_id: number;
  department_id: number | null;
  parent_account_id: number | null;
  owner_user_id: number;
  customer_segment: CrmSegment;
  account_type: CrmAccountType;
  name: string;
  short_name: string | null;
  tax_code: string | null;
  industry_code: string | null;
  company_size: CrmCompanySize | null;
  tier: CrmAccountTier;
  status: CrmAccountStatus;
  phone: string | null;
  normalized_phone: string | null;
  email: string | null;
  zalo_id: string | null;
  preferred_channel: CrmPreferredChannel | null;
  date_of_birth: Date | string | null;
  gender: EmployeeGender | null;
  website: string | null;
  billing_address: string | null;
  shipping_address: string | null;
  city: string | null;
  source_code: string | null;
  notes: string | null;
  last_activity_at: Date | null;
  version: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmContactsTable {
  id: Generated<number>;
  account_id: number;
  branch_id: number;
  full_name: string;
  salutation: string | null;
  job_title: string | null;
  department_name: string | null;
  buying_role: CrmBuyingRole;
  is_primary: number;
  phone: string | null;
  normalized_phone: string | null;
  email: string | null;
  zalo_id: string | null;
  birthday: Date | string | null;
  do_not_contact: number;
  notes: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmLeadsTable {
  id: Generated<number>;
  lead_code: string;
  branch_id: number;
  department_id: number | null;
  owner_user_id: number | null;
  customer_segment: CrmSegment;
  full_name: string;
  company_name: string | null;
  job_title: string | null;
  phone: string | null;
  normalized_phone: string | null;
  email: string | null;
  zalo_id: string | null;
  tax_code: string | null;
  source_code: string | null;
  industry_code: string | null;
  rating: CrmLeadRatingType;
  lead_score: number;
  estimated_budget: string | number | null;
  status: CrmLeadStatus;
  disqualified_reason: string | null;
  converted_account_id: number | null;
  converted_contact_id: number | null;
  converted_deal_id: number | null;
  converted_at: Date | null;
  last_contacted_at: Date | null;
  notes: string | null;
  version: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmDealsTable {
  id: Generated<number>;
  deal_code: string;
  branch_id: number;
  department_id: number | null;
  customer_segment: CrmSegment;
  pipeline_id: number;
  stage_id: number;
  account_id: number;
  primary_contact_id: number | null;
  owner_user_id: number;
  title: string;
  description: string | null;
  amount: string | number;
  currency: string;
  win_probability: number;
  expected_close_date: Date | string | null;
  actual_close_date: Date | string | null;
  status: CrmDealStatus;
  lost_reason_code: string | null;
  lost_note: string | null;
  competitor_name: string | null;
  source_code: string | null;
  sort_rank: string;
  stage_entered_at: Generated<Date>;
  last_activity_at: Date | null;
  linked_project_id: number | null;
  version: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmDealMembersTable {
  deal_id: number;
  user_id: number;
  member_role: CrmDealMemberRole;
  added_by: number | null;
  created_at: Generated<Date>;
}

export interface CrmQuotesTable {
  id: Generated<number>;
  quote_code: string;
  quote_group_code: string;
  version_no: number;
  branch_id: number;
  department_id: number | null;
  customer_segment: CrmSegment;
  account_id: number;
  contact_id: number | null;
  deal_id: number | null;
  owner_user_id: number;
  title: string;
  status: CrmQuoteStatus;
  issue_date: Date | string;
  valid_until: Date | string;
  subtotal_amount: string | number;
  line_discount_total: string | number;
  extra_discount_percent: string | number;
  extra_discount_amount: string | number;
  effective_discount_percent: string | number;
  tax_amount: string | number;
  total_amount: string | number;
  total_cost_amount: string | number;
  payment_terms: string | null;
  delivery_terms: string | null;
  notes: string | null;
  matched_policy_code: string | null;
  approval_request_id: number | null;
  approved_at: Date | null;
  sent_at: Date | null;
  accepted_at: Date | null;
  rejection_reason: string | null;
  version: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmQuoteItemsTable {
  id: Generated<number>;
  quote_id: number;
  product_id: number | null;
  line_no: number;
  item_name: string;
  category_name: string | null;
  description: string | null;
  unit: string;
  quantity: string | number;
  unit_price: string | number;
  cost_price_snapshot: string | number;
  discount_percent: string | number;
  discount_amount: string | number;
  tax_rate: string | number;
  tax_amount: string | number;
  line_total: string | number;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface CrmContractsTable {
  id: Generated<number>;
  contract_code: string;
  branch_id: number;
  department_id: number | null;
  customer_segment: CrmSegment;
  account_id: number;
  contact_id: number | null;
  deal_id: number | null;
  quote_id: number | null;
  parent_contract_id: number | null;
  owner_user_id: number;
  title: string;
  contract_type: CrmContractType;
  status: CrmContractStatus;
  signed_date: Date | string | null;
  start_date: Date | string;
  end_date: Date | string | null;
  auto_renew: number;
  renewal_notice_days: number;
  contract_value: string | number;
  paid_value: string | number;
  matched_policy_code: string | null;
  approval_request_id: number | null;
  linked_project_id: number | null;
  terms_summary: string | null;
  termination_reason: string | null;
  version: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmContractMilestonesTable {
  id: Generated<number>;
  contract_id: number;
  milestone_no: number;
  title: string;
  due_date: Date | string;
  percent_of_contract: string | number | null;
  expected_amount: string | number;
  paid_amount: string | number;
  status: CrmMilestoneStatus;
  invoice_number: string | null;
  invoiced_at: Date | string | null;
  paid_at: Date | null;
  payment_reference: string | null;
  confirmed_by_user_id: number | null;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmActivitiesTable {
  id: Generated<number>;
  branch_id: number;
  activity_type: CrmActivityType;
  subject: string;
  description: string | null;
  status: CrmActivityStatus;
  due_at: Date | null;
  completed_at: Date | null;
  duration_minutes: number | null;
  call_outcome: CrmCallOutcome | null;
  lead_id: number | null;
  account_id: number | null;
  contact_id: number | null;
  deal_id: number | null;
  contract_id: number | null;
  assigned_to_user_id: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmTicketsTable {
  id: Generated<number>;
  ticket_code: string;
  branch_id: number;
  customer_segment: CrmSegment;
  account_id: number;
  contact_id: number | null;
  contract_id: number | null;
  owner_user_id: number | null;
  subject: string;
  description: string | null;
  category_code: string;
  priority: CrmTicketPriority;
  status: CrmTicketStatus;
  first_response_due_at: Date | null;
  first_responded_at: Date | null;
  resolution_due_at: Date | null;
  resolved_at: Date | null;
  sla_paused_at: Date | null;
  sla_paused_minutes: number;
  sla_status: CrmTicketSlaStatus;
  csat_score: number | null;
  csat_comment: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmAttachmentsTable {
  id: Generated<number>;
  branch_id: number;
  entity_type: CrmAttachmentEntityType;
  entity_id: number;
  file_name: string;
  stored_path: string;
  mime_type: string;
  file_size_bytes: number;
  checksum_sha256: string;
  uploaded_by_user_id: number;
  created_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface CrmSalesTargetsTable {
  id: Generated<number>;
  fiscal_year: number;
  period_type: CrmTargetPeriodType;
  period_value: number;
  customer_segment: CrmSegmentScope;
  branch_id: number | null;
  department_id: number | null;
  user_id: number | null;
  target_revenue: string | number;
  target_deals_count: number | null;
  note: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
}

export interface DatabasePingResult {
  ok: boolean;
  latencyMs: number | null;
  errorCode?: string;
}

interface GlobalDbContainer {
  __operonMysqlPool?: Pool;
  __operonKyselyDb?: Kysely<DatabaseSchema>;
}

const globalContainer = globalThis as unknown as GlobalDbContainer;

function createMysqlPool(): Pool {
  const env = getServerEnv();
  return createPool({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    connectionLimit: env.DB_POOL_LIMIT,
    waitForConnections: true,
    queueLimit: 100,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10_000,
    connectTimeout: 10_000,
    maxIdle: Math.min(10, env.DB_POOL_LIMIT),
    idleTimeout: 60_000,
    charset: 'utf8mb4',
    decimalNumbers: false,
  });
}

export function getDb(): Kysely<DatabaseSchema> {
  if (globalContainer.__operonKyselyDb) {
    return globalContainer.__operonKyselyDb;
  }

  const pool = createMysqlPool();
  const db = new Kysely<DatabaseSchema>({
    dialect: new MysqlDialect({ pool }),
  });

  globalContainer.__operonMysqlPool = pool;
  globalContainer.__operonKyselyDb = db;
  return db;
}

export async function pingDatabase(): Promise<DatabasePingResult> {
  const startedAt = Date.now();
  try {
    const db = getDb();
    await sql`SELECT 1 AS ok`.execute(db);
    return {
      ok: true,
      latencyMs: Date.now() - startedAt,
    };
  } catch {
    return {
      ok: false,
      latencyMs: null,
      errorCode: 'DATABASE_UNAVAILABLE',
    };
  }
}

export async function closeDatabase(): Promise<void> {
  if (globalContainer.__operonKyselyDb) {
    await globalContainer.__operonKyselyDb.destroy();
    globalContainer.__operonKyselyDb = undefined;
    globalContainer.__operonMysqlPool = undefined;
  }
}
