import { sql } from 'kysely';
import { z } from 'zod';
import { getDb, type CrmSegment } from '@/config/database';
import { computeWeightedDealValue } from '@/lib/portable/crm-calculator';
import { getCalendarYearBounds, parseOptionalYearParam } from '@/lib/portable/fiscal-year-utils';
import { recordAuditLog } from '@/modules/audit/audit.service';
import type { AuthContext } from '@/modules/auth/auth.service';
import { assertBranchAccess } from '@/modules/auth/branch-scope';
import { resolveCrmScope } from '@/modules/crm/crm-access';
import { CRM_MODULE_CODE } from '@/modules/crm/crm.constants';

export const upsertSalesTargetSchema = z.object({
  fiscalYear: z.coerce.number().int().min(2020).max(2100),
  periodType: z.enum(['YEAR', 'QUARTER', 'MONTH']).default('MONTH'),
  periodValue: z.coerce.number().int().min(1).max(12).default(1),
  customerSegment: z.enum(['ALL', 'B2B', 'B2C']).default('ALL'),
  branchId: z.coerce.number().int().positive().optional().nullable(),
  userId: z.coerce.number().int().positive().optional().nullable(),
  targetRevenue: z.coerce.number().min(0).max(999_999_999_999),
  targetDealsCount: z.coerce.number().int().min(0).optional().nullable(),
  note: z.string().trim().max(300).optional().nullable(),
});

export async function getCrmDashboard(
  auth: AuthContext,
  filter: { segment?: string | null; branchId?: string | null; year?: string | null },
) {
  const db = getDb();
  const scope = await resolveCrmScope(auth);
  const year = parseOptionalYearParam(filter.year) ?? new Date().getFullYear();
  const bounds = getCalendarYearBounds(year);
  const segFilter: CrmSegment | null =
    filter.segment === 'B2B' || filter.segment === 'B2C' ? filter.segment : null;

  let reqBranch: number | null = null;
  if (filter.branchId && Number(filter.branchId) > 0) {
    reqBranch = Number(filter.branchId);
    assertBranchAccess(auth, reqBranch);
  }

  // 1. Deals summary & funnel
  let dealQ = db
    .selectFrom('crm_deals as d')
    .innerJoin('crm_pipeline_stages as s', 's.id', 'd.stage_id')
    .where('d.deleted_at', 'is', null);

  if (scope.branchIds !== null) dealQ = dealQ.where('d.branch_id', 'in', scope.branchIds);
  if (reqBranch) dealQ = dealQ.where('d.branch_id', '=', reqBranch);
  if (scope.ownOnly) dealQ = dealQ.where('d.owner_user_id', '=', scope.userId);
  if (segFilter) dealQ = dealQ.where('d.customer_segment', '=', segFilter);

  const dealRows = await dealQ
    .select([
      'd.id',
      'd.status',
      'd.amount',
      'd.win_probability',
      'd.actual_close_date',
      'd.created_at',
      's.name as stage_name',
      's.sort_order as stage_order',
    ])
    .execute();

  let openPipelineValue = 0;
  let weightedForecastValue = 0;
  let closedWonRevenue = 0;
  let openDealsCount = 0;
  let wonCount = 0;
  let lostCount = 0;

  const funnelMap = new Map<string, { stageName: string; order: number; count: number; amount: number }>();
  const monthlyWon = Array.from({ length: 12 }, (_, idx) => ({
    month: `T${idx + 1}`,
    monthIndex: idx + 1,
    revenue: 0,
    target: 0,
  }));

  for (const d of dealRows) {
    const amt = Number(d.amount ?? 0);
    const prob = Number(d.win_probability ?? 0);
    if (d.status === 'OPEN') {
      openPipelineValue += amt;
      weightedForecastValue += computeWeightedDealValue(amt, prob);
      openDealsCount += 1;
    } else if (d.status === 'WON') {
      const closeStr = d.actual_close_date ? String(d.actual_close_date).slice(0, 10) : null;
      if (!closeStr || (closeStr >= bounds.startDate && closeStr <= bounds.endDate)) {
        closedWonRevenue += amt;
        wonCount += 1;
        const mIdx = closeStr ? Number(closeStr.slice(5, 7)) - 1 : new Date(d.created_at).getMonth();
        if (mIdx >= 0 && mIdx < 12) {
          monthlyWon[mIdx]!.revenue += amt;
        }
      }
    } else if (d.status === 'LOST') {
      lostCount += 1;
    }

    const fEntry = funnelMap.get(d.stage_name) ?? {
      stageName: d.stage_name,
      order: Number(d.stage_order ?? 0),
      count: 0,
      amount: 0,
    };
    fEntry.count += 1;
    fEntry.amount += amt;
    funnelMap.set(d.stage_name, fEntry);
  }

  // 2. Leads conversion rate
  let leadQ = db
    .selectFrom('crm_leads')
    .where('deleted_at', 'is', null)
    .where('created_at', '>=', bounds.startUtc)
    .where('created_at', '<=', bounds.endUtc);
  if (scope.branchIds !== null) leadQ = leadQ.where('branch_id', 'in', scope.branchIds);
  if (reqBranch) leadQ = leadQ.where('branch_id', '=', reqBranch);
  if (scope.ownOnly) leadQ = leadQ.where('owner_user_id', '=', scope.userId);
  if (segFilter) leadQ = leadQ.where('customer_segment', '=', segFilter);

  const leadAgg = await leadQ
    .select([
      sql<number>`COUNT(*)`.as('total'),
      sql<number>`SUM(CASE WHEN status = 'CONVERTED' THEN 1 ELSE 0 END)`.as('converted'),
    ])
    .executeTakeFirst();

  const totalLeads = Number(leadAgg?.total ?? 0);
  const convertedLeads = Number(leadAgg?.converted ?? 0);

  // 3. Sales Targets for year
  let targetQ = db
    .selectFrom('crm_sales_targets')
    .select(['period_type', 'period_value', 'target_revenue'])
    .where('fiscal_year', '=', year)
    .where('deleted_at', 'is', null);
  if (segFilter) {
    targetQ = targetQ.where((eb) =>
      eb.or([eb('customer_segment', '=', 'ALL'), eb('customer_segment', '=', segFilter)]),
    );
  }
  if (reqBranch) {
    targetQ = targetQ.where((eb) => eb.or([eb('branch_id', '=', reqBranch), eb('branch_id', 'is', null)]));
  }
  const targetRows = await targetQ.execute();
  let annualTargetRevenue = 0;
  for (const t of targetRows) {
    const rev = Number(t.target_revenue ?? 0);
    if (t.period_type === 'MONTH' && t.period_value >= 1 && t.period_value <= 12) {
      monthlyWon[t.period_value - 1]!.target += rev;
      annualTargetRevenue += rev;
    } else if (t.period_type === 'YEAR') {
      annualTargetRevenue += rev;
    }
  }

  // 4. Open Tickets & Expiring Contracts (next 60 days)
  const in60Days = new Date();
  in60Days.setDate(in60Days.getDate() + 60);

  let ticketQ = db
    .selectFrom('crm_tickets')
    .where('deleted_at', 'is', null)
    .where('status', 'in', ['NEW', 'IN_PROGRESS', 'WAITING_CUSTOMER']);
  if (scope.branchIds !== null) ticketQ = ticketQ.where('branch_id', 'in', scope.branchIds);
  if (segFilter) ticketQ = ticketQ.where('customer_segment', '=', segFilter);

  let expContractQ = db
    .selectFrom('crm_contracts as c')
    .innerJoin('crm_accounts as a', 'a.id', 'c.account_id')
    .where('c.deleted_at', 'is', null)
    .where('c.status', '=', 'ACTIVE')
    .where('c.end_date', 'is not', null)
    .where('c.end_date', '<=', in60Days.toISOString().slice(0, 10));
  if (scope.branchIds !== null) expContractQ = expContractQ.where('c.branch_id', 'in', scope.branchIds);
  if (segFilter) expContractQ = expContractQ.where('c.customer_segment', '=', segFilter);

  const [ticketAgg, expiringContracts, upcomingActivities] = await Promise.all([
    ticketQ
      .select([
        sql<number>`COUNT(*)`.as('open_count'),
        sql<number>`SUM(CASE WHEN sla_status = 'BREACHED' THEN 1 ELSE 0 END)`.as('breached_count'),
      ])
      .executeTakeFirst(),
    expContractQ
      .select(['c.id', 'c.contract_code', 'c.title', 'a.name as account_name', 'c.end_date', 'c.contract_value'])
      .orderBy('c.end_date', 'asc')
      .limit(8)
      .execute(),
    db
      .selectFrom('crm_activities')
      .select(['id', 'activity_type', 'subject', 'due_at', 'status'])
      .where('assigned_to_user_id', '=', auth.userId)
      .where('status', '=', 'PLANNED')
      .where('deleted_at', 'is', null)
      .orderBy('due_at', 'asc')
      .limit(8)
      .execute(),
  ]);

  const winRate =
    wonCount + lostCount > 0 ? Math.round((wonCount / (wonCount + lostCount)) * 1000) / 10 : 0;
  const leadConversionRate =
    totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 1000) / 10 : 0;
  const targetAttainmentPercent =
    annualTargetRevenue > 0 ? Math.round((closedWonRevenue / annualTargetRevenue) * 1000) / 10 : 0;

  return {
    year,
    segment: segFilter ?? 'ALL',
    kpis: {
      openPipelineValue: Math.round(openPipelineValue),
      weightedForecastValue: Math.round(weightedForecastValue),
      closedWonRevenue: Math.round(closedWonRevenue),
      annualTargetRevenue: Math.round(annualTargetRevenue),
      targetAttainmentPercent,
      openDealsCount,
      winRate,
      leadConversionRate,
      totalLeads,
      openTicketsCount: Number(ticketAgg?.open_count ?? 0),
      breachedTicketsCount: Number(ticketAgg?.breached_count ?? 0),
    },
    funnel: Array.from(funnelMap.values()).sort((a, b) => a.order - b.order),
    monthlySeries: monthlyWon,
    expiringContracts: expiringContracts.map((c) => ({
      id: Number(c.id),
      contractCode: c.contract_code,
      title: c.title,
      accountName: c.account_name,
      endDate: c.end_date ? String(c.end_date).slice(0, 10) : null,
      contractValue: Number(c.contract_value ?? 0),
    })),
    upcomingActivities: upcomingActivities.map((a) => ({
      id: Number(a.id),
      activityType: a.activity_type,
      subject: a.subject,
      dueAt: a.due_at ? new Date(a.due_at).toISOString() : null,
    })),
  };
}

export async function listSalesTargets(auth: AuthContext, year: number) {
  const db = getDb();
  const scope = await resolveCrmScope(auth);
  let q = db
    .selectFrom('crm_sales_targets')
    .select([
      'id',
      'fiscal_year',
      'period_type',
      'period_value',
      'customer_segment',
      'branch_id',
      'user_id',
      'target_revenue',
      'target_deals_count',
      'note',
    ])
    .where('fiscal_year', '=', year)
    .where('deleted_at', 'is', null);

  if (scope.branchIds !== null) {
    q = q.where((eb) =>
      eb.or([eb('branch_id', 'is', null), eb('branch_id', 'in', scope.branchIds!)]),
    );
  }
  const rows = await q.orderBy('period_type', 'asc').orderBy('period_value', 'asc').execute();

  return rows.map((r) => ({
    id: Number(r.id),
    fiscalYear: Number(r.fiscal_year),
    periodType: r.period_type,
    periodValue: Number(r.period_value),
    customerSegment: r.customer_segment,
    branchId: r.branch_id ? Number(r.branch_id) : null,
    userId: r.user_id ? Number(r.user_id) : null,
    targetRevenue: Number(r.target_revenue),
    targetDealsCount: r.target_deals_count !== null ? Number(r.target_deals_count) : null,
    note: r.note ?? null,
  }));
}

export async function createSalesTarget(
  input: z.infer<typeof upsertSalesTargetSchema>,
  auth: AuthContext,
  ipAddress: string | null,
) {
  const db = getDb();
  const res = await db
    .insertInto('crm_sales_targets')
    .values({
      fiscal_year: input.fiscalYear,
      period_type: input.periodType,
      period_value: input.periodValue,
      customer_segment: input.customerSegment,
      branch_id: input.branchId ?? null,
      department_id: null,
      user_id: input.userId ?? null,
      target_revenue: input.targetRevenue,
      target_deals_count: input.targetDealsCount ?? null,
      note: input.note ?? null,
      created_by: auth.userId,
      updated_by: auth.userId,
      deleted_at: null,
    })
    .executeTakeFirstOrThrow();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_SALES_TARGET_CREATED',
    entityType: 'crm_sales_targets',
    entityId: String(res.insertId),
    newValues: input as Record<string, unknown>,
    ipAddress,
  });

  return { id: Number(res.insertId) };
}
