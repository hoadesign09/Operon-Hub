import { sql } from 'kysely';
import {
  getDb,
  type AnnouncementCategory,
  type AttendanceStatus,
  type EmploymentStatus,
  type PayrollPeriodStatus,
} from '@/config/database';
import { roundCurrency } from '@/lib/portable/currency-utils';
import type { AuthContext } from '@/modules/auth/auth.service';
import { canAccessBranch, getBranchScopeIds } from '@/modules/auth/branch-scope';
import {
  buildAttendanceBreakdown,
  buildEmploymentStatusDistribution,
  computeDaysRemaining,
  computePercentage,
  formatPeriodMonthLabel,
  resolveDashboardVisibility,
  type AttendanceStatusDatum,
  type DashboardVisibility,
  type HeadcountStatusDatum,
} from '@/modules/hrm/dashboard/dashboard-metrics';
import {
  resolveEmployeeAccessScope,
  type EmployeeAccessScope,
} from '@/modules/hrm/employees/employees.scope';
import { formatMysqlDateTime } from '@/modules/hrm/office/room-booking-validator';
import { AppError } from '@/shared/api-response';

const WORKING_STATUSES: EmploymentStatus[] = ['ACTIVE', 'PROBATION', 'ON_LEAVE'];

export interface DashboardSummaryData {
  period: { year: number; month: number };
  scopeMode: EmployeeAccessScope['mode'];
  visibility: DashboardVisibility;
  kpis: {
    workforce: {
      activeEmployees: number;
      probationCount: number;
      newHiresThisMonth: number;
    } | null;
    expiringContractsCount: number | null;
    pendingApprovalsCount: number;
    attendance: {
      totalLogs: number;
      presentCount: number;
      lateCount: number;
      lateRatePercent: number;
    };
    latestPayroll: {
      id: number;
      code: string;
      name: string;
      year: number;
      month: number;
      status: PayrollPeriodStatus;
      totalEmployees: number;
      totalGross: number;
      totalNet: number;
    } | null;
    assets: {
      total: number;
      assigned: number;
      available: number;
      offboardingAlertsCount: number;
    } | null;
    office: {
      todayBookingsCount: number;
      unreadAnnouncementsCount: number;
    };
  };
  charts: {
    headcountByDepartment: Array<{
      departmentId: number;
      departmentCode: string;
      departmentName: string;
      departmentNameEn: string | null;
      count: number;
    }>;
    headcountByStatus: HeadcountStatusDatum[];
    attendanceBreakdown: AttendanceStatusDatum[];
    payrollTrend: Array<{
      periodId: number;
      periodLabel: string;
      status: PayrollPeriodStatus;
      totalEmployees: number;
      totalGross: number;
      totalNet: number;
    }>;
  };
  widgets: {
    expiringContracts: Array<{
      id: number;
      contractNo: string;
      employeeId: number;
      employeeCode: string;
      employeeName: string;
      endDate: string;
      daysRemaining: number;
    }>;
    upcomingMeetings: Array<{
      id: number;
      title: string;
      roomCode: string;
      roomName: string;
      roomNameEn: string | null;
      startTime: string;
      endTime: string;
      bookedByEmployeeName: string;
    }>;
    latestAnnouncements: Array<{
      id: number;
      title: string;
      category: AnnouncementCategory;
      isPinned: boolean;
      branchName: string | null;
      branchNameEn: string | null;
      publishedAt: string | null;
      isReadByMe: boolean;
    }>;
  };
  selfService: {
    employeeId: number;
    employeeCode: string;
    fullName: string;
    departmentName: string;
    departmentNameEn: string | null;
    positionName: string;
    positionNameEn: string | null;
    annualLeaveRemainingDays: number;
    todayAttendanceStatus: 'NOT_CHECKED_IN' | 'CHECKED_IN' | 'CHECKED_OUT';
    todayCheckInAt: string | null;
    assignedAssetsCount: number;
    myPendingRequestsCount: number;
  } | null;
}

function toIsoDateOnly(val: Date | string): string {
  if (val instanceof Date) {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${val.getFullYear()}-${pad(val.getMonth() + 1)}-${pad(val.getDate())}`;
  }
  return String(val).slice(0, 10);
}

function toIsoString(val: Date | string | null | undefined): string | null {
  if (!val) {
    return null;
  }
  const d = val instanceof Date ? val : new Date(val);
  return Number.isNaN(d.getTime()) ? String(val) : d.toISOString();
}

function parseMonthYear(query: { year?: string | null; month?: string | null }): {
  year: number;
  month: number;
} {
  const now = new Date();
  const year = query.year ? Number(query.year) : now.getFullYear();
  const month = query.month ? Number(query.month) : now.getMonth() + 1;

  if (!Number.isInteger(year) || year < 2020 || year > 2100) {
    throw new AppError('INVALID_PERIOD', 'Tham số năm không hợp lệ (2020–2100).', 400);
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new AppError('INVALID_PERIOD', 'Tham số tháng không hợp lệ (1–12).', 400);
  }
  return { year, month };
}

function resolveAllowedBranchFilter(
  auth: AuthContext,
  requestedBranchId: number | null,
): { branchFilter: number[] | null; isOutOfScopeFilter: boolean } {
  if (requestedBranchId !== null) {
    if (!canAccessBranch(auth, requestedBranchId)) {
      return { branchFilter: [-1], isOutOfScopeFilter: true };
    }
    return { branchFilter: [requestedBranchId], isOutOfScopeFilter: false };
  }

  return { branchFilter: getBranchScopeIds(auth), isOutOfScopeFilter: false };
}

export async function getHrmDashboardSummary(
  auth: AuthContext,
  query: {
    branchId?: string | null;
    year?: string | null;
    month?: string | null;
  },
): Promise<DashboardSummaryData> {
  const { year, month } = parseMonthYear(query);
  const requestedBranchId = query.branchId ? Number(query.branchId) : null;
  if (
    query.branchId &&
    (requestedBranchId === null || !Number.isInteger(requestedBranchId) || requestedBranchId <= 0)
  ) {
    throw new AppError('INVALID_BRANCH_ID', 'ID chi nhánh không hợp lệ.', 400);
  }

  const { branchFilter, isOutOfScopeFilter } = resolveAllowedBranchFilter(auth, requestedBranchId);
  const db = getDb();

  // Stage 1: Resolve access scope, self employee profile & user's own pending approvals in parallel
  const [scope, selfEmployeeRow, essPendingReqRow] = await Promise.all([
    resolveEmployeeAccessScope(auth),
    db
      .selectFrom('employees')
      .innerJoin('departments', 'departments.id', 'employees.department_id')
      .innerJoin('positions', 'positions.id', 'employees.position_id')
      .select([
        'employees.id',
        'employees.employee_code',
        'employees.full_name',
        'departments.name as department_name',
        'departments.name_en as department_name_en',
        'positions.name as position_name',
        'positions.name_en as position_name_en',
      ])
      .where('employees.user_id', '=', auth.userId)
      .where('employees.deleted_at', 'is', null)
      .executeTakeFirst(),
    db
      .selectFrom('approval_requests')
      .select((eb) => eb.fn.count<number>('id').as('total'))
      .where('requester_id', '=', auth.userId)
      .where('status', '=', 'PENDING')
      .executeTakeFirst(),
  ]);

  const visibility = resolveDashboardVisibility(auth, scope.mode);
  const selfEmpId = selfEmployeeRow ? Number(selfEmployeeRow.id) : null;

  const now = new Date();
  const todayIso = toIsoDateOnly(now);
  const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
  const lastDayOfMonth = new Date(year, month, 0).getDate();
  const monthEnd = `${year}-${String(month).padStart(2, '0')}-${String(lastDayOfMonth).padStart(2, '0')}`;

  const expiryCutoffDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30);
  const expiryCutoffIso = toIsoDateOnly(expiryCutoffDate);

  const hasEmptyEmployeeScope =
    isOutOfScopeFilter ||
    (branchFilter !== null && (branchFilter.length === 0 || (branchFilter.length === 1 && branchFilter[0] === -1))) ||
    (scope.mode === 'DEPARTMENT' && scope.departmentIds.length === 0 && scope.selfEmployeeId === null) ||
    (scope.mode === 'OWN' && scope.selfEmployeeId === null);

  // Scoped base query for Workforce SQL aggregates (no full-table load into Node memory)
  let scopedEmpBase = db
    .selectFrom('employees')
    .innerJoin('departments', 'departments.id', 'employees.department_id')
    .where('employees.deleted_at', 'is', null);

  if (branchFilter !== null && branchFilter.length > 0) {
    scopedEmpBase = scopedEmpBase.where('employees.branch_id', 'in', branchFilter);
  }
  if (scope.mode === 'DEPARTMENT') {
    if (scope.departmentIds.length > 0) {
      scopedEmpBase = scopedEmpBase.where('employees.department_id', 'in', scope.departmentIds);
    } else if (scope.selfEmployeeId !== null) {
      scopedEmpBase = scopedEmpBase.where('employees.id', '=', scope.selfEmployeeId);
    }
  } else if (scope.mode === 'OWN' && scope.selfEmployeeId !== null) {
    scopedEmpBase = scopedEmpBase.where('employees.id', '=', scope.selfEmployeeId);
  }

  // Scoped base query for Expiring Contracts (COUNT + LIMIT 5)
  let expiringContractsBase = db
    .selectFrom('employee_contracts')
    .innerJoin('employees', 'employees.id', 'employee_contracts.employee_id')
    .innerJoin('departments', 'departments.id', 'employees.department_id')
    .where('employee_contracts.deleted_at', 'is', null)
    .where('employee_contracts.status', '=', 'ACTIVE')
    .where('employee_contracts.end_date', 'is not', null)
    .where('employee_contracts.end_date', '<=', expiryCutoffIso)
    .where('employees.deleted_at', 'is', null);

  if (branchFilter !== null && branchFilter.length > 0) {
    expiringContractsBase = expiringContractsBase.where('employees.branch_id', 'in', branchFilter);
  }
  if (scope.mode === 'DEPARTMENT') {
    if (scope.departmentIds.length > 0) {
      expiringContractsBase = expiringContractsBase.where('employees.department_id', 'in', scope.departmentIds);
    } else if (scope.selfEmployeeId !== null) {
      expiringContractsBase = expiringContractsBase.where('employees.id', '=', scope.selfEmployeeId);
    }
  } else if (scope.mode === 'OWN' && scope.selfEmployeeId !== null) {
    expiringContractsBase = expiringContractsBase.where('employees.id', '=', scope.selfEmployeeId);
  }

  // Scoped base query for Attendance breakdown
  let attendanceBase = db
    .selectFrom('attendance_logs')
    .innerJoin('employees', 'employees.id', 'attendance_logs.employee_id')
    .innerJoin('departments', 'departments.id', 'employees.department_id')
    .where('attendance_logs.deleted_at', 'is', null)
    .where('attendance_logs.work_date', '>=', monthStart)
    .where('attendance_logs.work_date', '<=', monthEnd)
    .where('employees.deleted_at', 'is', null);

  if (branchFilter !== null && branchFilter.length > 0) {
    attendanceBase = attendanceBase.where('employees.branch_id', 'in', branchFilter);
  }
  if (scope.mode === 'DEPARTMENT') {
    if (scope.departmentIds.length > 0) {
      attendanceBase = attendanceBase.where('employees.department_id', 'in', scope.departmentIds);
    } else if (scope.selfEmployeeId !== null) {
      attendanceBase = attendanceBase.where('employees.id', '=', scope.selfEmployeeId);
    }
  } else if (scope.mode === 'OWN' && scope.selfEmployeeId !== null) {
    attendanceBase = attendanceBase.where('employees.id', '=', scope.selfEmployeeId);
  }

  // Scoped base query for Published Announcements visible to user
  let announcementsBase = db
    .selectFrom('announcements')
    .where('announcements.deleted_at', 'is', null)
    .where('announcements.status', '=', 'PUBLISHED');

  if (isOutOfScopeFilter) {
    announcementsBase = announcementsBase.where('announcements.id', '=', -1);
  } else if (branchFilter !== null) {
    if (branchFilter.length > 0 && !(branchFilter.length === 1 && branchFilter[0] === -1)) {
      announcementsBase = announcementsBase.where((eb) =>
        eb.or([
          eb('announcements.branch_id', 'is', null),
          eb('announcements.branch_id', 'in', branchFilter),
        ]),
      );
    } else {
      announcementsBase = announcementsBase.where('announcements.branch_id', 'is', null);
    }
  }

  // Stage 2: Execute all remaining dashboard KPIs, charts, widgets & ESS queries in a single Promise.all
  const roleIds = auth.roles.map((r) => r.id);

  const [
    statusCountRows,
    newHiresRow,
    deptCountRows,
    expiringContractsCountRow,
    expiringContractRows,
    pendingApprovalRow,
    attendanceRows,
    payrollRows,
    assetRows,
    offboardingAlertRow,
    todayBookingCountRow,
    upcomingMeetingRows,
    latestAnnouncementRows,
    unreadAnnouncementsCountRow,
    essLeaveRow,
    essTodayLog,
    essAssetsRow,
  ] = await Promise.all([
    // Workforce status breakdown via SQL GROUP BY
    visibility.canViewWorkforce && !hasEmptyEmployeeScope
      ? scopedEmpBase
          .select([
            'employees.employment_status',
            (eb) => eb.fn.count<number>('employees.id').as('cnt'),
          ])
          .groupBy('employees.employment_status')
          .execute()
      : Promise.resolve([]),

    // New hires this month via SQL COUNT
    visibility.canViewWorkforce && !hasEmptyEmployeeScope
      ? scopedEmpBase
          .select((eb) => eb.fn.count<number>('employees.id').as('total'))
          .where('employees.hire_date', '>=', monthStart)
          .where('employees.hire_date', '<=', monthEnd)
          .executeTakeFirst()
      : Promise.resolve(undefined),

    // Top 8 departments by active headcount via SQL GROUP BY + LIMIT 8
    visibility.canViewWorkforce && !hasEmptyEmployeeScope
      ? scopedEmpBase
          .select([
            'employees.department_id',
            'departments.code as department_code',
            'departments.name as department_name',
            'departments.name_en as department_name_en',
            (eb) => eb.fn.count<number>('employees.id').as('cnt'),
          ])
          .where('employees.employment_status', 'in', WORKING_STATUSES)
          .groupBy([
            'employees.department_id',
            'departments.code',
            'departments.name',
            'departments.name_en',
          ])
          .orderBy(sql`COUNT(employees.id)`, 'desc')
          .limit(8)
          .execute()
      : Promise.resolve([]),

    // Expiring contracts total count (<= 30 days or overdue)
    visibility.canViewContracts && !hasEmptyEmployeeScope
      ? expiringContractsBase
          .select((eb) => eb.fn.count<number>('employee_contracts.id').as('total'))
          .executeTakeFirst()
      : Promise.resolve(undefined),

    // Top 5 soonest expiring contracts (LIMIT 5)
    visibility.canViewContracts && !hasEmptyEmployeeScope
      ? expiringContractsBase
          .select([
            'employee_contracts.id',
            'employee_contracts.contract_no',
            'employee_contracts.employee_id',
            'employees.employee_code',
            'employees.full_name',
            'employee_contracts.end_date',
          ])
          .orderBy('employee_contracts.end_date', 'asc')
          .limit(5)
          .execute()
      : Promise.resolve([]),

    // Pending approvals waiting for current user
    visibility.canViewApprovals && !isOutOfScopeFilter
      ? (() => {
          let q = db
            .selectFrom('approval_requests')
            .select((eb) => eb.fn.count<number>('approval_requests.id').as('total'))
            .where('approval_requests.status', '=', 'PENDING');

          if (!auth.isSuperAdmin) {
            q = q.where((eb) => {
              const conds = [eb('approval_requests.current_approver_user_id', '=', auth.userId)];
              if (roleIds.length > 0) {
                conds.push(eb('approval_requests.current_approver_role_id', 'in', roleIds));
              }
              return eb.or(conds);
            });
          }

          if (branchFilter !== null) {
            if (branchFilter.length > 0) {
              q = q.where((eb) =>
                eb.or([
                  eb('approval_requests.branch_id', 'is', null),
                  eb('approval_requests.branch_id', 'in', branchFilter),
                ]),
              );
            } else {
              q = q.where('approval_requests.branch_id', 'is', null);
            }
          }
          return q.executeTakeFirst();
        })()
      : Promise.resolve(undefined),

    // Attendance logs in selected month
    visibility.canViewAttendance && !hasEmptyEmployeeScope
      ? attendanceBase
          .select([
            'attendance_logs.status',
            (eb) => eb.fn.count<number>('attendance_logs.id').as('cnt'),
          ])
          .groupBy('attendance_logs.status')
          .execute()
      : Promise.resolve([]),

    // Payroll periods (STRICTLY guarded by canViewPayroll)
    visibility.canViewPayroll && !isOutOfScopeFilter
      ? (() => {
          let q = db
            .selectFrom('payroll_periods')
            .select([
              'id',
              'code',
              'name',
              'year',
              'month',
              'status',
              'total_employees',
              'total_gross',
              'total_net',
            ])
            .where('deleted_at', 'is', null);

          if (branchFilter !== null) {
            if (branchFilter.length > 0) {
              q = q.where((eb) =>
                eb.or([
                  eb('branch_id', 'is', null),
                  eb('branch_id', 'in', branchFilter),
                ]),
              );
            } else {
              q = q.where('branch_id', 'is', null);
            }
          }

          return q.orderBy('year', 'desc').orderBy('month', 'desc').orderBy('id', 'desc').limit(6).execute();
        })()
      : Promise.resolve([]),

    // Assets inventory summary
    visibility.canViewAssets && !isOutOfScopeFilter
      ? (() => {
          if (scope.mode === 'DEPARTMENT') {
            if (scope.departmentIds.length === 0) {
              return Promise.resolve([]);
            }
            let deptAssetsQuery = db
              .selectFrom('assets')
              .innerJoin('asset_assignments', (join) =>
                join
                  .onRef('asset_assignments.asset_id', '=', 'assets.id')
                  .on('asset_assignments.status', '=', 'ACTIVE')
                  .on('asset_assignments.deleted_at', 'is', null),
              )
              .innerJoin('employees', 'employees.id', 'asset_assignments.employee_id')
              .select(['assets.status', (eb) => eb.fn.count<number>('assets.id').as('cnt')])
              .where('assets.deleted_at', 'is', null)
              .where('employees.deleted_at', 'is', null)
              .where('employees.department_id', 'in', scope.departmentIds);
            if (branchFilter !== null) {
              deptAssetsQuery = deptAssetsQuery.where('assets.branch_id', 'in', branchFilter);
            }
            return deptAssetsQuery.groupBy('assets.status').execute();
          }

          let q = db
            .selectFrom('assets')
            .select(['status', (eb) => eb.fn.count<number>('id').as('cnt')])
            .where('deleted_at', 'is', null);

          if (branchFilter !== null) {
            if (branchFilter.length > 0) {
              q = q.where('branch_id', 'in', branchFilter);
            } else {
              q = q.where('id', '=', -1);
            }
          }
          return q.groupBy('status').execute();
        })()
      : Promise.resolve([]),

    // Offboarding unreturned asset alerts
    visibility.canViewAssets && !isOutOfScopeFilter
      ? (() => {
          let q = db
            .selectFrom('asset_assignments')
            .innerJoin('assets', 'assets.id', 'asset_assignments.asset_id')
            .innerJoin('employees', 'employees.id', 'asset_assignments.employee_id')
            .select((eb) => eb.fn.count<number>('asset_assignments.id').as('total'))
            .where('asset_assignments.deleted_at', 'is', null)
            .where('asset_assignments.status', '=', 'ACTIVE')
            .where('assets.deleted_at', 'is', null)
            .where('employees.deleted_at', 'is', null)
            .where('employees.employment_status', 'in', ['RESIGNED', 'TERMINATED']);

          if (branchFilter !== null) {
            if (branchFilter.length > 0) {
              q = q.where('assets.branch_id', 'in', branchFilter);
            } else {
              q = q.where('asset_assignments.id', '=', -1);
            }
          }
          if (scope.mode === 'DEPARTMENT') {
            if (scope.departmentIds.length > 0) {
              q = q.where('employees.department_id', 'in', scope.departmentIds);
            } else {
              q = q.where('asset_assignments.id', '=', -1);
            }
          }
          return q.executeTakeFirst();
        })()
      : Promise.resolve(undefined),

    // Today's meeting room bookings count
    (() => {
      const todayStart = `${todayIso} 00:00:00`;
      const todayEnd = `${todayIso} 23:59:59`;
      let q = db
        .selectFrom('room_bookings')
        .innerJoin('meeting_rooms', 'meeting_rooms.id', 'room_bookings.room_id')
        .select((eb) => eb.fn.count<number>('room_bookings.id').as('total'))
        .where('room_bookings.deleted_at', 'is', null)
        .where('meeting_rooms.deleted_at', 'is', null)
        .where('room_bookings.status', '!=', 'CANCELLED')
        .where('room_bookings.start_time', '<=', todayEnd)
        .where('room_bookings.end_time', '>=', todayStart);

      if (branchFilter !== null) {
        if (branchFilter.length > 0) {
          q = q.where('meeting_rooms.branch_id', 'in', branchFilter);
        } else {
          q = q.where('room_bookings.id', '=', -1);
        }
      }
      return q.executeTakeFirst();
    })(),

    // Top 5 upcoming meeting bookings
    (() => {
      let q = db
        .selectFrom('room_bookings')
        .innerJoin('meeting_rooms', 'meeting_rooms.id', 'room_bookings.room_id')
        .innerJoin('employees', 'employees.id', 'room_bookings.booked_by_employee_id')
        .select([
          'room_bookings.id',
          'room_bookings.title',
          'meeting_rooms.code as room_code',
          'meeting_rooms.name as room_name',
          'meeting_rooms.name_en as room_name_en',
          'room_bookings.start_time',
          'room_bookings.end_time',
          'employees.full_name as booked_by_employee_name',
        ])
        .where('room_bookings.deleted_at', 'is', null)
        .where('meeting_rooms.deleted_at', 'is', null)
        .where('room_bookings.status', 'in', ['PENDING', 'IN_PROGRESS'])
        .where('room_bookings.end_time', '>=', formatMysqlDateTime(now));

      if (branchFilter !== null) {
        if (branchFilter.length > 0) {
          q = q.where('meeting_rooms.branch_id', 'in', branchFilter);
        } else {
          q = q.where('room_bookings.id', '=', -1);
        }
      }
      return q.orderBy('room_bookings.start_time', 'asc').limit(5).execute();
    })(),

    // Top 5 latest published announcements with read flag (LIMIT 5)
    announcementsBase
      .leftJoin('branches', 'branches.id', 'announcements.branch_id')
      .select([
        'announcements.id',
        'announcements.title',
        'announcements.category',
        'announcements.is_pinned',
        'branches.name as branch_name',
        'branches.name_en as branch_name_en',
        'announcements.published_at',
        ...(selfEmpId !== null
          ? [
              sql<number>`EXISTS (SELECT 1 FROM announcement_reads ar WHERE ar.announcement_id = announcements.id AND ar.employee_id = ${selfEmpId})`.as(
                'is_read_by_me',
              ),
            ]
          : [sql<number>`0`.as('is_read_by_me')]),
      ])
      .orderBy('announcements.is_pinned', 'desc')
      .orderBy('announcements.published_at', 'desc')
      .orderBy('announcements.id', 'desc')
      .limit(5)
      .execute(),

    // Unread published announcements count via SQL COUNT + NOT EXISTS
    (() => {
      let q = announcementsBase.select((eb) => eb.fn.count<number>('announcements.id').as('total'));
      if (selfEmpId !== null) {
        q = q.where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom('announcement_reads')
                .select('announcement_reads.announcement_id')
                .whereRef('announcement_reads.announcement_id', '=', 'announcements.id')
                .where('announcement_reads.employee_id', '=', selfEmpId),
            ),
          ),
        );
      }
      return q.executeTakeFirst();
    })(),

    // ESS queries (parallelized in Stage 2 using selfEmpId from Stage 1)
    selfEmpId !== null
      ? db
          .selectFrom('leave_balances')
          .innerJoin('leave_types', 'leave_types.id', 'leave_balances.leave_type_id')
          .select([
            'leave_balances.entitled_days',
            'leave_balances.carried_over_days',
            'leave_balances.used_days',
            'leave_balances.pending_days',
          ])
          .where('leave_balances.employee_id', '=', selfEmpId)
          .where('leave_balances.year', '=', year)
          .where('leave_balances.deleted_at', 'is', null)
          .where('leave_types.code', '=', 'ANNUAL')
          .executeTakeFirst()
      : Promise.resolve(undefined),

    selfEmpId !== null
      ? db
          .selectFrom('attendance_logs')
          .select(['check_in_at', 'check_out_at'])
          .where('employee_id', '=', selfEmpId)
          .where('work_date', '=', todayIso)
          .where('deleted_at', 'is', null)
          .executeTakeFirst()
      : Promise.resolve(undefined),

    selfEmpId !== null
      ? db
          .selectFrom('asset_assignments')
          .select((eb) => eb.fn.count<number>('id').as('total'))
          .where('employee_id', '=', selfEmpId)
          .where('status', '=', 'ACTIVE')
          .where('deleted_at', 'is', null)
          .executeTakeFirst()
      : Promise.resolve(undefined),
  ]);

  // Process Workforce KPI & Charts from SQL aggregates
  const statusCounts: Partial<Record<EmploymentStatus, number>> = {};
  let activeEmployees = 0;
  let probationCount = 0;
  for (const row of statusCountRows) {
    const cnt = Number(row.cnt ?? 0);
    statusCounts[row.employment_status] = cnt;
    if (WORKING_STATUSES.includes(row.employment_status)) {
      activeEmployees += cnt;
    }
    if (row.employment_status === 'PROBATION') {
      probationCount = cnt;
    }
  }
  const newHiresThisMonth = Number(newHiresRow?.total ?? 0);

  const headcountByDepartment = visibility.canViewWorkforce
    ? deptCountRows.map((d) => ({
        departmentId: Number(d.department_id),
        departmentCode: d.department_code,
        departmentName: d.department_name,
        departmentNameEn: d.department_name_en ?? null,
        count: Number(d.cnt ?? 0),
      }))
    : [];

  const headcountByStatus = visibility.canViewWorkforce
    ? buildEmploymentStatusDistribution(statusCounts)
    : [];

  // Process Attendance
  const attCounts: Partial<Record<AttendanceStatus, number>> = {};
  let totalAttLogs = 0;
  for (const row of attendanceRows) {
    const cnt = Number(row.cnt ?? 0);
    attCounts[row.status] = cnt;
    totalAttLogs += cnt;
  }
  const presentCount = Number(attCounts.PRESENT ?? 0);
  const lateCount = Number(attCounts.LATE ?? 0);
  const attendedBase = presentCount + lateCount;

  // Process Payroll
  const latestPayrollRow = payrollRows[0] ?? null;
  const latestPayroll =
    visibility.canViewPayroll && latestPayrollRow
      ? {
          id: Number(latestPayrollRow.id),
          code: latestPayrollRow.code,
          name: latestPayrollRow.name,
          year: Number(latestPayrollRow.year),
          month: Number(latestPayrollRow.month),
          status: latestPayrollRow.status,
          totalEmployees: Number(latestPayrollRow.total_employees ?? 0),
          totalGross: roundCurrency(Number(latestPayrollRow.total_gross ?? 0)),
          totalNet: roundCurrency(Number(latestPayrollRow.total_net ?? 0)),
        }
      : null;

  const payrollTrend = visibility.canViewPayroll
    ? [...payrollRows].reverse().map((p) => ({
        periodId: Number(p.id),
        periodLabel: formatPeriodMonthLabel(Number(p.month), Number(p.year)),
        status: p.status,
        totalEmployees: Number(p.total_employees ?? 0),
        totalGross: roundCurrency(Number(p.total_gross ?? 0)),
        totalNet: roundCurrency(Number(p.total_net ?? 0)),
      }))
    : [];

  // Process Assets
  let assetsSummary: DashboardSummaryData['kpis']['assets'] = null;
  if (visibility.canViewAssets) {
    let totalAssets = 0;
    let assignedAssets = 0;
    let availableAssets = 0;
    for (const row of assetRows) {
      const cnt = Number(row.cnt ?? 0);
      totalAssets += cnt;
      if (row.status === 'ASSIGNED') {
        assignedAssets = cnt;
      } else if (row.status === 'AVAILABLE') {
        availableAssets = cnt;
      }
    }
    assetsSummary = {
      total: totalAssets,
      assigned: assignedAssets,
      available: availableAssets,
      offboardingAlertsCount: Number(offboardingAlertRow?.total ?? 0),
    };
  }

  // Process Announcements & Self-Service ESS
  const unreadAnnouncementsCount = Number(unreadAnnouncementsCountRow?.total ?? 0);

  const latestAnnouncements = latestAnnouncementRows.map((a) => ({
    id: Number(a.id),
    title: a.title,
    category: a.category,
    isPinned: Number(a.is_pinned) === 1,
    branchName: a.branch_name,
    branchNameEn: a.branch_name_en ?? null,
    publishedAt: toIsoString(a.published_at),
    isReadByMe: Boolean(Number(a.is_read_by_me ?? 0)),
  }));

  const annualLeaveRemainingDays = essLeaveRow
    ? Math.max(
        0,
        Math.round(
          (Number(essLeaveRow.entitled_days) +
            Number(essLeaveRow.carried_over_days) -
            Number(essLeaveRow.used_days) -
            Number(essLeaveRow.pending_days)) *
            100,
        ) / 100,
      )
    : 0;

  const todayAttendanceStatus: 'NOT_CHECKED_IN' | 'CHECKED_IN' | 'CHECKED_OUT' =
    essTodayLog?.check_out_at
      ? 'CHECKED_OUT'
      : essTodayLog?.check_in_at
        ? 'CHECKED_IN'
        : 'NOT_CHECKED_IN';

  return {
    period: { year, month },
    scopeMode: scope.mode,
    visibility,
    kpis: {
      workforce: visibility.canViewWorkforce
        ? { activeEmployees, probationCount, newHiresThisMonth }
        : null,
      expiringContractsCount: visibility.canViewContracts
        ? Number(expiringContractsCountRow?.total ?? 0)
        : null,
      pendingApprovalsCount: Number(pendingApprovalRow?.total ?? 0),
      attendance: {
        totalLogs: totalAttLogs,
        presentCount,
        lateCount,
        lateRatePercent: computePercentage(lateCount, attendedBase),
      },
      latestPayroll,
      assets: assetsSummary,
      office: {
        todayBookingsCount: Number(todayBookingCountRow?.total ?? 0),
        unreadAnnouncementsCount,
      },
    },
    charts: {
      headcountByDepartment,
      headcountByStatus,
      attendanceBreakdown: visibility.canViewAttendance ? buildAttendanceBreakdown(attCounts) : [],
      payrollTrend,
    },
    widgets: {
      expiringContracts: expiringContractRows.map((c) => {
        const endDate = toIsoDateOnly(c.end_date!);
        return {
          id: Number(c.id),
          contractNo: c.contract_no,
          employeeId: Number(c.employee_id),
          employeeCode: c.employee_code,
          employeeName: c.full_name,
          endDate,
          daysRemaining: computeDaysRemaining(endDate, now),
        };
      }),
      upcomingMeetings: upcomingMeetingRows.map((m) => ({
        id: Number(m.id),
        title: m.title,
        roomCode: m.room_code,
        roomName: m.room_name,
        roomNameEn: m.room_name_en ?? null,
        startTime: toIsoString(m.start_time) ?? '',
        endTime: toIsoString(m.end_time) ?? '',
        bookedByEmployeeName: m.booked_by_employee_name,
      })),
      latestAnnouncements,
    },
    selfService: selfEmployeeRow
      ? {
          employeeId: Number(selfEmployeeRow.id),
          employeeCode: selfEmployeeRow.employee_code,
          fullName: selfEmployeeRow.full_name,
          departmentName: selfEmployeeRow.department_name,
          departmentNameEn: selfEmployeeRow.department_name_en ?? null,
          positionName: selfEmployeeRow.position_name,
          positionNameEn: selfEmployeeRow.position_name_en ?? null,
          annualLeaveRemainingDays,
          todayAttendanceStatus,
          todayCheckInAt: toIsoString(essTodayLog?.check_in_at),
          assignedAssetsCount: Number(essAssetsRow?.total ?? 0),
          myPendingRequestsCount: Number(essPendingReqRow?.total ?? 0),
        }
      : null,
  };
}
