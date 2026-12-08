import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDatabase, getDb } from '@/config/database';
import { invalidateAuthContextCache } from '@/modules/auth/auth.service';
import { signAccessToken } from '@/modules/auth/jwt';

import { GET as getAuthMe } from '@/app/api/v1/auth/me/route';
import { GET as getBranches } from '@/app/api/v1/core/branches/route';
import { GET as getBranchById } from '@/app/api/v1/core/branches/[id]/route';
import { GET as getPeopleLookup } from '@/app/api/v1/core/people/lookup/route';
import { GET as getUsers } from '@/app/api/v1/core/users/route';
import { PATCH as patchUserById } from '@/app/api/v1/core/users/[id]/route';
import {
  GET as getUserBranchAccess,
  PUT as putUserBranchAccess,
} from '@/app/api/v1/core/users/[id]/branch-access/route';
import { GET as getAuditLogs } from '@/app/api/v1/core/audit-logs/route';
import { GET as getEntityVersions } from '@/app/api/v1/core/entity-versions/[entityType]/[entityId]/route';
import { GET as getEmployees } from '@/app/api/v1/hrm/employees/route';
import { GET as getEmployeeById } from '@/app/api/v1/hrm/employees/[id]/route';
import { GET as getDepartments } from '@/app/api/v1/hrm/org/departments/route';
import { PATCH as patchDepartmentById } from '@/app/api/v1/hrm/org/departments/[id]/route';
import { GET as getHrmDashboard } from '@/app/api/v1/hrm/dashboard/summary/route';
import { GET as getProjects } from '@/app/api/v1/projects/route';
import { GET as getProjectById } from '@/app/api/v1/projects/[id]/route';
import { GET as getProposals } from '@/app/api/v1/proposals/route';
import { GET as getProposalById } from '@/app/api/v1/proposals/[id]/route';
import { GET as getItRequests } from '@/app/api/v1/it-requests/route';
import { GET as getItRequestById } from '@/app/api/v1/it-requests/[id]/route';
import { GET as getPayments } from '@/app/api/v1/payments/route';
import { GET as getPaymentById } from '@/app/api/v1/payments/[id]/route';
import { GET as getBudgets } from '@/app/api/v1/payments/budgets/route';
import { GET as getBudgetById } from '@/app/api/v1/payments/budgets/[id]/route';
import { GET as getCarBookings } from '@/app/api/v1/car-booking/bookings/route';
import { GET as getCarBookingById } from '@/app/api/v1/car-booking/bookings/[id]/route';
import { GET as getCarVehicles } from '@/app/api/v1/car-booking/vehicles/route';
import { GET as getCarVehicleById } from '@/app/api/v1/car-booking/vehicles/[id]/route';
import { GET as getCarDrivers } from '@/app/api/v1/car-booking/drivers/route';
import { GET as getCarDriverById } from '@/app/api/v1/car-booking/drivers/[id]/route';
import { GET as getCarSummary } from '@/app/api/v1/car-booking/summary/route';

const EMPTY_CTX = { params: Promise.resolve({}) };
const idCtx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

function makeReq(path: string, token: string, method = 'GET', body?: unknown): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe('Branch Isolation API Leak Audit (Live DB + Real Route Handlers)', () => {
  let adminToken = '';
  let hqExecToken = '';
  let hqHrToken = '';
  let hcmHrToken = '';

  let hqBranchId = 0;
  let hcmBranchId = 0;
  let hcmDeptId = 0;

  let hqHrUserId = 0;
  let hcmHrUserId = 0;
  let hqEmpId = 0;
  let hcmEmpId = 0;

  // Temp HCM fixtures cleaned up in afterAll
  const cleanup = {
    projectId: 0,
    proposalId: 0,
    itRequestId: 0,
    paymentId: 0,
    budgetId: 0,
    vehicleId: 0,
    driverId: 0,
    carBookingId: 0,
    auditLogId: 0,
  };

  beforeAll(async () => {
    try {
      const proc = process as NodeJS.Process & { loadEnvFile?: (p?: string) => void };
      proc.loadEnvFile?.('.env');
    } catch {
      // already loaded
    }

    const db = getDb();
    const branches = await db
      .selectFrom('branches')
      .select(['id', 'code'])
      .where('code', 'in', ['HQ', 'HCM'])
      .where('deleted_at', 'is', null)
      .execute();

    hqBranchId = Number(branches.find((b) => b.code === 'HQ')?.id ?? 0);
    hcmBranchId = Number(branches.find((b) => b.code === 'HCM')?.id ?? 0);
    expect(hqBranchId).toBeGreaterThan(0);
    expect(hcmBranchId).toBeGreaterThan(0);

    const depts = await db
      .selectFrom('departments')
      .select(['id', 'branch_id'])
      .where('branch_id', 'in', [hqBranchId, hcmBranchId])
      .where('deleted_at', 'is', null)
      .execute();
    hcmDeptId = Number(depts.find((d) => Number(d.branch_id) === hcmBranchId)?.id ?? 0);

    const users = await db
      .selectFrom('users')
      .select(['id', 'email'])
      .where('email', 'in', [
        'admin@operonhub.local',
        'ceo@operonhub.local',
        'hr.manager@operonhub.local',
        'hr.staff.hcm@operonhub.local',
      ])
      .where('deleted_at', 'is', null)
      .execute();

    const byEmail = new Map(users.map((u) => [u.email, Number(u.id)]));
    const adminId = byEmail.get('admin@operonhub.local')!;
    const hqExecId = byEmail.get('ceo@operonhub.local')!;
    hqHrUserId = byEmail.get('hr.manager@operonhub.local')!;
    hcmHrUserId = byEmail.get('hr.staff.hcm@operonhub.local')!;

    adminToken = await signAccessToken({ userId: adminId, email: 'admin@operonhub.local' });
    hqExecToken = await signAccessToken({ userId: hqExecId, email: 'ceo@operonhub.local' });
    hqHrToken = await signAccessToken({ userId: hqHrUserId, email: 'hr.manager@operonhub.local' });
    hcmHrToken = await signAccessToken({
      userId: hcmHrUserId,
      email: 'hr.staff.hcm@operonhub.local',
    });

    const emps = await db
      .selectFrom('employees')
      .select(['id', 'user_id', 'branch_id'])
      .where('deleted_at', 'is', null)
      .execute();
    hqEmpId = Number(emps.find((e) => Number(e.branch_id) === hqBranchId)?.id ?? 0);
    hcmEmpId = Number(emps.find((e) => Number(e.branch_id) === hcmBranchId)?.id ?? 0);
    expect(hqEmpId).toBeGreaterThan(0);
    expect(hcmEmpId).toBeGreaterThan(0);

    // Ensure clean branch access for HQ HR user before starting
    await db.deleteFrom('user_branch_access').where('user_id', '=', hqHrUserId).execute();
    invalidateAuthContextCache(hqHrUserId);

    const suffix = String(Date.now()).slice(-6);

    // Seed temporary HCM fixtures across all modules
    const projRes = await db
      .insertInto('projects')
      .values({
        code: `HCM-TEST-${suffix}`,
        name: 'HCM Isolation Test Project',
        branch_id: hcmBranchId,
        department_id: hcmDeptId,
        owner_employee_id: hcmEmpId,
        manager_employee_id: hcmEmpId,
        methodology: 'KANBAN',
        status: 'ACTIVE',
        health_status: 'ON_TRACK',
        priority: 'MEDIUM',
        visibility: 'PUBLIC_COMPANY',
        planned_budget: '0.00',
        actual_cost: '0.00',
        progress_percent: '0.00',
        task_seq_counter: 0,
        color_hex: '#1D4ED8',
        created_by: hcmHrUserId,
      })
      .executeTakeFirst();
    cleanup.projectId = Number(projRes.insertId);

    const propCat = await db
      .selectFrom('proposal_categories')
      .select(['id'])
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (propCat) {
      const propRes = await db
        .insertInto('proposals')
        .values({
          proposal_code: `DX-HCM-${suffix}`,
          title: 'HCM Isolation Test Proposal',
          content: 'Test HCM branch isolation proposal content',
          category_id: Number(propCat.id),
          requester_user_id: hcmHrUserId,
          requester_employee_id: hcmEmpId,
          branch_id: hcmBranchId,
          department_id: hcmDeptId,
          status: 'DRAFT',
          priority: 'MEDIUM',
          estimated_budget: '1000000.00',
          budget_reserved_amount: '0.00',
          is_over_budget: 0,
          currency: 'VND',
        })
        .executeTakeFirst();
      cleanup.proposalId = Number(propRes.insertId);
    }

    const itCat = await db
      .selectFrom('it_request_categories')
      .select(['id'])
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (itCat) {
      const itRes = await db
        .insertInto('it_requests')
        .values({
          code: `IT-HCM-${suffix}`,
          request_kind: 'SERVICE_REQUEST',
          title: 'HCM Isolation Test Ticket',
          description: 'Test HCM branch isolation',
          category_id: Number(itCat.id),
          requester_user_id: hcmHrUserId,
          requester_employee_id: hcmEmpId,
          branch_id: hcmBranchId,
          department_id: hcmDeptId,
          estimated_cost: '0.00',
          sla_paused_minutes: 0,
          status: 'OPEN',
          priority: 'MEDIUM',
        })
        .executeTakeFirst();
      cleanup.itRequestId = Number(itRes.insertId);
    }

    const payCat = await db
      .selectFrom('payment_categories')
      .select(['id'])
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (payCat) {
      const payRes = await db
        .insertInto('payment_requests')
        .values({
          code: `TT-HCM-${suffix}`,
          title: 'HCM Isolation Test Payment',
          description: 'Test HCM payment isolation',
          priority: 'MEDIUM',
          payment_type: 'REIMBURSEMENT',
          category_id: Number(payCat.id),
          requester_user_id: hcmHrUserId,
          requester_employee_id: hcmEmpId,
          branch_id: hcmBranchId,
          department_id: hcmDeptId,
          beneficiary_type: 'EMPLOYEE',
          beneficiary_name: 'HCM Staff',
          payment_method: 'BANK_TRANSFER',
          currency: 'VND',
          subtotal_amount: '1000000.00',
          tax_amount: '0.00',
          total_amount: '1000000.00',
          advance_amount: '0.00',
          net_settlement_amount: '0.00',
          payable_amount: '1000000.00',
          budget_reserved_amount: '0.00',
          is_over_budget: 0,
          disbursed_amount: '0.00',
          budget_spent_amount: '0.00',
          proposal_reserve_used: '0.00',
          is_settled: 0,
          status: 'DRAFT',
        })
        .executeTakeFirst();
      cleanup.paymentId = Number(payRes.insertId);

      const budRes = await db
        .insertInto('payment_budgets')
        .values({
          code: `NS-HCM-${suffix}`,
          name: 'HCM Isolation Test Budget',
          fiscal_year: 2026,
          period_type: 'ANNUAL',
          period_label: 'FY2026',
          start_date: '2026-01-01',
          end_date: '2026-12-31',
          branch_id: hcmBranchId,
          department_id: hcmDeptId,
          category_id: Number(payCat.id),
          currency: 'VND',
          allocated_amount: '50000000.00',
          reserved_amount: '0.00',
          spent_amount: '0.00',
          warning_threshold_percent: 80,
          enforcement_mode: 'SOFT_WARN',
          status: 'ACTIVE',
          created_by: adminId,
        })
        .executeTakeFirst();
      cleanup.budgetId = Number(budRes.insertId);
    }

    const drvRes = await db
      .insertInto('company_drivers')
      .values({
        driver_code: `DRV-HCM-${suffix}`,
        full_name: 'HCM Test Driver',
        phone: '0909888777',
        license_number: `LIC-HCM-${suffix}`,
        license_class: 'B2',
        license_expiry_date: '2030-12-31',
        branch_id: hcmBranchId,
        status: 'AVAILABLE',
        created_by: adminId,
      })
      .executeTakeFirst();
    cleanup.driverId = Number(drvRes.insertId);

    const vehRes = await db
      .insertInto('company_vehicles')
      .values({
        plate_number: `51A-${suffix.slice(-5)}`,
        name: 'HCM Test Innova',
        brand: 'Toyota',
        model: 'Innova',
        vehicle_type: 'SUV_7',
        seat_capacity: 7,
        fuel_type: 'GASOLINE',
        current_odometer_km: 12000,
        allow_self_drive: 0,
        branch_id: hcmBranchId,
        default_driver_id: cleanup.driverId,
        status: 'AVAILABLE',
        created_by: adminId,
      })
      .executeTakeFirst();
    cleanup.vehicleId = Number(vehRes.insertId);

    const startTime = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const endTime = new Date(startTime.getTime() + 2 * 60 * 60 * 1000);
    const cbRes = await db
      .insertInto('car_bookings')
      .values({
        booking_code: `CAR-HCM-${suffix}`,
        drive_mode: 'WITH_DRIVER',
        trip_scope: 'INNER_CITY',
        trip_type: 'ROUND_TRIP',
        priority: 'NORMAL',
        purpose: 'HCM Isolation Test Trip',
        requester_user_id: hcmHrUserId,
        requester_employee_id: hcmEmpId,
        branch_id: hcmBranchId,
        department_id: hcmDeptId,
        vehicle_id: cleanup.vehicleId,
        driver_id: cleanup.driverId,
        start_time: startTime,
        end_time: endTime,
        pickup_location: 'HCM Office',
        destination: 'Tan Son Nhat Airport',
        passenger_count: 2,
        fuel_cost: '0.00',
        toll_cost: '0.00',
        parking_cost: '0.00',
        other_cost: '0.00',
        total_cost: '0.00',
        status: 'DRAFT',
      })
      .executeTakeFirst();
    cleanup.carBookingId = Number(cbRes.insertId);

    const auditRes = await db
      .insertInto('audit_logs')
      .values({
        user_id: hcmHrUserId,
        module_code: 'hrm',
        action: 'TEST_HCM_AUDIT_EVENT',
        action_type: 'UPDATE',
        entity_type: 'employees',
        entity_id: String(hcmEmpId),
      })
      .executeTakeFirst();
    cleanup.auditLogId = Number(auditRes.insertId);
  });

  afterAll(async () => {
    const db = getDb();
    await db.deleteFrom('user_branch_access').where('user_id', '=', hqHrUserId).execute();
    invalidateAuthContextCache(hqHrUserId);
    if (cleanup.auditLogId) {
      await db.deleteFrom('audit_logs').where('id', '=', cleanup.auditLogId).execute();
    }
    if (cleanup.carBookingId) {
      await db.deleteFrom('car_bookings').where('id', '=', cleanup.carBookingId).execute();
    }
    if (cleanup.vehicleId) {
      await db.deleteFrom('company_vehicles').where('id', '=', cleanup.vehicleId).execute();
    }
    if (cleanup.driverId) {
      await db.deleteFrom('company_drivers').where('id', '=', cleanup.driverId).execute();
    }
    if (cleanup.paymentId) {
      await db.deleteFrom('payment_requests').where('id', '=', cleanup.paymentId).execute();
    }
    if (cleanup.budgetId) {
      await db.deleteFrom('payment_budgets').where('id', '=', cleanup.budgetId).execute();
    }
    if (cleanup.itRequestId) {
      await db.deleteFrom('it_requests').where('id', '=', cleanup.itRequestId).execute();
    }
    if (cleanup.proposalId) {
      await db.deleteFrom('proposals').where('id', '=', cleanup.proposalId).execute();
    }
    if (cleanup.projectId) {
      await db.deleteFrom('projects').where('id', '=', cleanup.projectId).execute();
    }
    await closeDatabase();
  });

  it('1. /api/v1/auth/me exposes exact branch scope per user', async () => {
    const adminRes = await getAuthMe(makeReq('/api/v1/auth/me', adminToken), EMPTY_CTX);
    const adminBody = await adminRes.json();
    expect(adminRes.status).toBe(200);
    expect(adminBody.data.user.hasAllBranches).toBe(true);
    expect(adminBody.data.user.branchIds).toContain(hqBranchId);
    expect(adminBody.data.user.branchIds).toContain(hcmBranchId);

    const hqRes = await getAuthMe(makeReq('/api/v1/auth/me', hqExecToken), EMPTY_CTX);
    const hqBody = await hqRes.json();
    expect(hqRes.status).toBe(200);
    expect(hqBody.data.user.hasAllBranches).toBe(false);
    expect(hqBody.data.user.branchIds).toEqual([hqBranchId]);

    const hcmRes = await getAuthMe(makeReq('/api/v1/auth/me', hcmHrToken), EMPTY_CTX);
    const hcmBody = await hcmRes.json();
    expect(hcmRes.status).toBe(200);
    expect(hcmBody.data.user.hasAllBranches).toBe(false);
    expect(hcmBody.data.user.branchIds).toEqual([hcmBranchId]);
  });

  it('2. /api/v1/core/branches & [id] isolate branches and return 404 cross-branch', async () => {
    const hqList = await getBranches(makeReq('/api/v1/core/branches?limit=100', hqExecToken), EMPTY_CTX);
    const hqItems = (await hqList.json()).data as Array<{ id: number }>;
    expect(hqItems.map((b) => b.id)).toEqual([hqBranchId]);

    const hqCross = await getBranchById(
      makeReq(`/api/v1/core/branches/${hcmBranchId}`, hqExecToken),
      idCtx(hcmBranchId),
    );
    expect(hqCross.status).toBe(404);

    const hcmList = await getBranches(makeReq('/api/v1/core/branches?limit=100', hcmHrToken), EMPTY_CTX);
    const hcmItems = (await hcmList.json()).data as Array<{ id: number }>;
    expect(hcmItems.map((b) => b.id)).toEqual([hcmBranchId]);

    const hcmCross = await getBranchById(
      makeReq(`/api/v1/core/branches/${hqBranchId}`, hcmHrToken),
      idCtx(hqBranchId),
    );
    expect(hcmCross.status).toBe(404);
  });

  it('3. /api/v1/core/people/lookup never leaks cross-branch people (list, ids, branchId)', async () => {
    const hqEmpLookup = await getPeopleLookup(
      makeReq('/api/v1/core/people/lookup?entity=employee&limit=50', hqExecToken),
      EMPTY_CTX,
    );
    const hqEmpItems = (await hqEmpLookup.json()).data as Array<{ branchId: number | null }>;
    expect(hqEmpItems.length).toBeGreaterThan(0);
    expect(hqEmpItems.every((p) => p.branchId === hqBranchId)).toBe(true);

    const hqCrossIds = await getPeopleLookup(
      makeReq(`/api/v1/core/people/lookup?entity=employee&ids=${hcmEmpId}`, hqExecToken),
      EMPTY_CTX,
    );
    expect((await hqCrossIds.json()).data).toHaveLength(0);

    const hqCrossBranch = await getPeopleLookup(
      makeReq(`/api/v1/core/people/lookup?entity=all&branchId=${hcmBranchId}`, hqExecToken),
      EMPTY_CTX,
    );
    expect((await hqCrossBranch.json()).data).toHaveLength(0);

    const hcmLookup = await getPeopleLookup(
      makeReq('/api/v1/core/people/lookup?entity=all&limit=50', hcmHrToken),
      EMPTY_CTX,
    );
    const hcmItems = (await hcmLookup.json()).data as Array<{ branchId: number | null }>;
    expect(hcmItems.length).toBeGreaterThan(0);
    expect(hcmItems.every((p) => p.branchId === hcmBranchId)).toBe(true);
  });

  it('4. /api/v1/core/users & [id] isolate user directory by branch', async () => {
    const hqUsersRes = await getUsers(makeReq('/api/v1/core/users?limit=100', hqExecToken), EMPTY_CTX);
    if (hqUsersRes.status === 200) {
      const hqUsers = (await hqUsersRes.json()).data as Array<{ id: number }>;
      expect(hqUsers.some((u) => u.id === hcmHrUserId)).toBe(false);
    }
    const hqCrossUser = await patchUserById(
      makeReq(`/api/v1/core/users/${hcmHrUserId}`, hqExecToken, 'PATCH', { fullName: 'Hacked' }),
      idCtx(hcmHrUserId),
    );
    expect([403, 404]).toContain(hqCrossUser.status);
  });

  it('5. HRM (employees, departments, dashboard) strictly isolates HQ vs HCM', async () => {
    const hqEmpRes = await getEmployees(
      makeReq('/api/v1/hrm/employees?limit=100', hqHrToken),
      EMPTY_CTX,
    );
    const hqEmps = (await hqEmpRes.json()).data as Array<{ id: number; branchId: number }>;
    expect(hqEmps.length).toBeGreaterThan(0);
    expect(hqEmps.every((e) => e.branchId === hqBranchId)).toBe(true);

    const hqForced = await getEmployees(
      makeReq(`/api/v1/hrm/employees?branchId=${hcmBranchId}`, hqHrToken),
      EMPTY_CTX,
    );
    expect((await hqForced.json()).data).toHaveLength(0);

    const hqCrossEmp = await getEmployeeById(
      makeReq(`/api/v1/hrm/employees/${hcmEmpId}`, hqHrToken),
      idCtx(hcmEmpId),
    );
    expect(hqCrossEmp.status).toBe(404);

    const hcmCrossEmp = await getEmployeeById(
      makeReq(`/api/v1/hrm/employees/${hqEmpId}`, hcmHrToken),
      idCtx(hqEmpId),
    );
    expect(hcmCrossEmp.status).toBe(404);

    const hqDeptRes = await getDepartments(
      makeReq('/api/v1/hrm/org/departments?limit=100', hqHrToken),
      EMPTY_CTX,
    );
    const hqDepts = (await hqDeptRes.json()).data as Array<{ branchId: number }>;
    expect(hqDepts.every((d) => d.branchId === hqBranchId)).toBe(true);

    const hqCrossDept = await patchDepartmentById(
      makeReq(`/api/v1/hrm/org/departments/${hcmDeptId}`, hqHrToken, 'PATCH', { name: 'Hacked' }),
      idCtx(hcmDeptId),
    );
    expect(hqCrossDept.status).toBe(404);

    const hqDashCross = await getHrmDashboard(
      makeReq(`/api/v1/hrm/dashboard/summary?branchId=${hcmBranchId}`, hqHrToken),
      EMPTY_CTX,
    );
    expect(hqDashCross.status).toBe(200);
    const dashData = (await hqDashCross.json()).data;
    expect(dashData.kpis.workforce?.activeEmployees ?? 0).toBe(0);
  });

  it('6. Projects, Proposals, IT Requests, Payments & Budgets return 404 cross-branch and zero leaks in lists', async () => {
    // Projects
    const projList = await getProjects(makeReq('/api/v1/projects?limit=100', hqExecToken), EMPTY_CTX);
    const projBody = await projList.json();
    const projItems = (Array.isArray(projBody.data) ? projBody.data : projBody.data.items) as Array<{
      id: number;
    }>;
    expect(projItems.some((p) => p.id === cleanup.projectId)).toBe(false);
    const projCross = await getProjectById(
      makeReq(`/api/v1/projects/${cleanup.projectId}`, hqExecToken),
      idCtx(cleanup.projectId),
    );
    expect(projCross.status).toBe(404);

    // Proposals
    if (cleanup.proposalId) {
      const propList = await getProposals(makeReq('/api/v1/proposals?limit=100', hqExecToken), EMPTY_CTX);
      const propItems = (await propList.json()).data as Array<{ id: number }>;
      expect(propItems.some((p) => p.id === cleanup.proposalId)).toBe(false);
      const propCross = await getProposalById(
        makeReq(`/api/v1/proposals/${cleanup.proposalId}`, hqExecToken),
        idCtx(cleanup.proposalId),
      );
      expect(propCross.status).toBe(404);
    }

    // IT Requests
    if (cleanup.itRequestId) {
      const itList = await getItRequests(makeReq('/api/v1/it-requests?limit=100', hqExecToken), EMPTY_CTX);
      const itItems = (await itList.json()).data as Array<{ id: number }>;
      expect(itItems.some((t) => t.id === cleanup.itRequestId)).toBe(false);
      const itCross = await getItRequestById(
        makeReq(`/api/v1/it-requests/${cleanup.itRequestId}`, hqExecToken),
        idCtx(cleanup.itRequestId),
      );
      expect(itCross.status).toBe(404);
    }

    // Payments & Budgets
    if (cleanup.paymentId) {
      const payList = await getPayments(makeReq('/api/v1/payments?limit=100', hqExecToken), EMPTY_CTX);
      const payItems = (await payList.json()).data as Array<{ id: number }>;
      expect(payItems.some((p) => p.id === cleanup.paymentId)).toBe(false);
      const payCross = await getPaymentById(
        makeReq(`/api/v1/payments/${cleanup.paymentId}`, hqExecToken),
        idCtx(cleanup.paymentId),
      );
      expect(payCross.status).toBe(404);
    }

    if (cleanup.budgetId) {
      const budList = await getBudgets(
        makeReq('/api/v1/payments/budgets?limit=100', hqExecToken),
        EMPTY_CTX,
      );
      const budItems = (await budList.json()).data as Array<{ id: number }>;
      expect(budItems.some((b) => b.id === cleanup.budgetId)).toBe(false);
      const budCross = await getBudgetById(
        makeReq(`/api/v1/payments/budgets/${cleanup.budgetId}`, hqExecToken),
        idCtx(cleanup.budgetId),
      );
      expect(budCross.status).toBe(404);
    }
  });

  it('7. Car Booking (bookings, vehicles, drivers, summary) isolates HQ vs HCM', async () => {
    const bList = await getCarBookings(
      makeReq('/api/v1/car-booking/bookings?limit=100', hqExecToken),
      EMPTY_CTX,
    );
    expect(((await bList.json()).data as Array<{ id: number }>).some((b) => b.id === cleanup.carBookingId)).toBe(false);

    const bCross = await getCarBookingById(
      makeReq(`/api/v1/car-booking/bookings/${cleanup.carBookingId}`, hqExecToken),
      idCtx(cleanup.carBookingId),
    );
    expect(bCross.status).toBe(404);

    const vList = await getCarVehicles(
      makeReq('/api/v1/car-booking/vehicles?limit=100', hqExecToken),
      EMPTY_CTX,
    );
    expect(((await vList.json()).data as Array<{ id: number }>).some((v) => v.id === cleanup.vehicleId)).toBe(false);

    const vCross = await getCarVehicleById(
      makeReq(`/api/v1/car-booking/vehicles/${cleanup.vehicleId}`, hqExecToken),
      idCtx(cleanup.vehicleId),
    );
    expect(vCross.status).toBe(404);

    const dList = await getCarDrivers(
      makeReq('/api/v1/car-booking/drivers?limit=100', hqExecToken),
      EMPTY_CTX,
    );
    expect(((await dList.json()).data as Array<{ id: number }>).some((d) => d.id === cleanup.driverId)).toBe(false);

    const dCross = await getCarDriverById(
      makeReq(`/api/v1/car-booking/drivers/${cleanup.driverId}`, hqExecToken),
      idCtx(cleanup.driverId),
    );
    expect(dCross.status).toBe(404);

    const sCross = await getCarSummary(
      makeReq(`/api/v1/car-booking/summary?branchId=${hcmBranchId}`, hqExecToken),
      EMPTY_CTX,
    );
    expect(sCross.status).toBe(200);
    expect((await sCross.json()).data.totalVehicles).toBe(0);
  });

  it('8. Audit Logs & Entity Versions block cross-branch leaks even with core.audit_logs.read', async () => {
    const auditRes = await getAuditLogs(
      makeReq('/api/v1/core/audit-logs?action=TEST_HCM_AUDIT_EVENT&limit=50', hqExecToken),
      EMPTY_CTX,
    );
    expect(auditRes.status).toBe(200);
    const auditItems = (await auditRes.json()).data as Array<{ id: number }>;
    expect(auditItems.some((a) => a.id === cleanup.auditLogId)).toBe(false);

    // SUPER_ADMIN still sees it
    const adminAuditRes = await getAuditLogs(
      makeReq('/api/v1/core/audit-logs?action=TEST_HCM_AUDIT_EVENT&limit=50', adminToken),
      EMPTY_CTX,
    );
    expect(adminAuditRes.status).toBe(200);
    expect(
      ((await adminAuditRes.json()).data as Array<{ id: number }>).some(
        (a) => a.id === cleanup.auditLogId,
      ),
    ).toBe(true);

    // Entity versions cross-branch check -> must return 404 (not 200!)
    const evCross = await getEntityVersions(
      makeReq(`/api/v1/core/entity-versions/employees/${hcmEmpId}`, hqExecToken),
      { params: Promise.resolve({ entityType: 'employees', entityId: String(hcmEmpId) }) },
    );
    expect(evCross.status).toBe(404);
  });

  it('9. Multi-branch grant & revoke (user_branch_access) dynamically updates API access', async () => {
    // Initially HQ HR cannot access HCM employee -> 404
    const beforeRes = await getEmployeeById(
      makeReq(`/api/v1/hrm/employees/${hcmEmpId}`, hqHrToken),
      idCtx(hcmEmpId),
    );
    expect(beforeRes.status).toBe(404);

    // Admin grants HCM branch to HQ HR
    const grantRes = await putUserBranchAccess(
      makeReq(`/api/v1/core/users/${hqHrUserId}/branch-access`, adminToken, 'PUT', {
        branchIds: [hcmBranchId],
      }),
      idCtx(hqHrUserId),
    );
    expect(grantRes.status).toBe(200);

    const getAccessRes = await getUserBranchAccess(
      makeReq(`/api/v1/core/users/${hqHrUserId}/branch-access`, adminToken),
      idCtx(hqHrUserId),
    );
    expect(getAccessRes.status).toBe(200);
    const accessBody = (await getAccessRes.json()).data;
    expect(accessBody.branchIds ?? accessBody.extraBranchIds).toEqual([hcmBranchId]);

    // Now HQ HR CAN access HCM employee -> 200!
    const grantedEmpRes = await getEmployeeById(
      makeReq(`/api/v1/hrm/employees/${hcmEmpId}`, hqHrToken),
      idCtx(hcmEmpId),
    );
    expect(grantedEmpRes.status).toBe(200);

    // Admin revokes HCM branch -> immediately back to 404!
    const revokeRes = await putUserBranchAccess(
      makeReq(`/api/v1/core/users/${hqHrUserId}/branch-access`, adminToken, 'PUT', {
        branchIds: [],
      }),
      idCtx(hqHrUserId),
    );
    expect(revokeRes.status).toBe(200);

    const afterRevokeRes = await getEmployeeById(
      makeReq(`/api/v1/hrm/employees/${hcmEmpId}`, hqHrToken),
      idCtx(hcmEmpId),
    );
    expect(afterRevokeRes.status).toBe(404);
  });
});
