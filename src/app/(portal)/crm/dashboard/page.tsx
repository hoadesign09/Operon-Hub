'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CRM_CARD,
  CrmBadge,
  CrmErrorBanner,
  CrmSegmentSwitch,
  crmFetchJson,
  formatCrmDate,
  type CrmSegmentFilterValue,
} from '@/components/crm/CrmUiKit';
import { getActivityTypeLabel } from '@/components/crm/crm-ui.labels';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { SkeletonCardGrid, SkeletonKpiGrid } from '@/components/ui/Skeleton';
import { formatVND } from '@/lib/portable/currency-utils';
import { useI18n } from '@/shared/i18n/I18nContext';

interface DashboardData {
  year: number;
  segment: CrmSegmentFilterValue;
  kpis: {
    openPipelineValue: number;
    weightedForecastValue: number;
    closedWonRevenue: number;
    annualTargetRevenue: number;
    targetAttainmentPercent: number;
    openDealsCount: number;
    winRate: number;
    leadConversionRate: number;
    totalLeads: number;
    openTicketsCount: number;
    breachedTicketsCount: number;
  };
  funnel: { stageName: string; count: number; amount: number }[];
  monthlySeries: { month: string; revenue: number; target: number }[];
  expiringContracts: {
    id: number;
    contractCode: string;
    title: string;
    accountName: string;
    endDate: string | null;
    contractValue: number;
  }[];
  upcomingActivities: { id: number; activityType: string; subject: string; dueAt: string | null }[];
}

function formatCompactVndAxis(value: number, isEn: boolean): string {
  if (!value) return '0';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) {
    const v = (value / 1_000_000_000).toFixed(abs >= 10_000_000_000 ? 0 : 1).replace(/\.0$/, '');
    return isEn ? `${v}B` : `${v}tỷ`;
  }
  if (abs >= 1_000_000) {
    const v = (value / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1).replace(/\.0$/, '');
    return isEn ? `${v}M` : `${v}tr`;
  }
  if (abs >= 1_000) {
    return `${Math.round(value / 1_000)}k`;
  }
  return String(value);
}

export default function CrmDashboardPage() {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const { selectedBranchId, selectedYear } = usePortalAuth();

  const [segment, setSegment] = useState<CrmSegmentFilterValue>('ALL');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (segment !== 'ALL') qs.set('segment', segment);
      if (selectedBranchId) qs.set('branchId', String(selectedBranchId));
      if (selectedYear !== null) qs.set('year', String(selectedYear));
      const res = await crmFetchJson<DashboardData>(`/api/v1/crm/dashboard?${qs.toString()}`);
      setData(res.data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : isEn ? 'Failed to load dashboard' : 'Không tải được tổng quan CRM.');
    } finally {
      setLoading(false);
    }
  }, [segment, selectedBranchId, selectedYear, isEn]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDashboard();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDashboard]);

  const hasChartData = Boolean(
    data?.monthlySeries.some((m) => Number(m.revenue) > 0 || Number(m.target) > 0),
  );

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isEn ? 'CRM Sales Dashboard' : 'Tổng quan Kinh doanh (CRM Dashboard)'}
          </h1>
          <p className="text-sm text-slate-500">
            {isEn
              ? `Real-time pipeline forecast, target attainment & customer health (${data?.year ?? new Date().getFullYear()}).`
              : `Dự báo doanh số có trọng số, tiến độ mục tiêu năm ${data?.year ?? new Date().getFullYear()} & cảnh báo vận hành.`}
          </p>
        </div>
        <CrmSegmentSwitch value={segment} onChange={setSegment} includeAll />
      </div>

      {error && <CrmErrorBanner message={error} onRetry={() => void loadDashboard()} />}

      {loading ? (
        <>
          <SkeletonKpiGrid count={4} />
          <SkeletonCardGrid count={2} />
        </>
      ) : !data ? null : (
        <>
          {/* KPI Hero */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className={`${CRM_CARD} p-4`}>
              <p className="text-xs font-medium text-slate-500">
                {isEn ? 'Open Pipeline / Weighted' : 'Pipeline Đang mở / Dự báo'}
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-blue-600">
                {formatVND(data.kpis.openPipelineValue)}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {isEn ? 'Weighted:' : 'Dự báo:'}{' '}
                <b className="tabular-nums text-slate-800">{formatVND(data.kpis.weightedForecastValue)}</b> (
                {data.kpis.openDealsCount} {isEn ? 'deals' : 'cơ hội'})
              </p>
            </div>
            <div className={`${CRM_CARD} p-4`}>
              <p className="text-xs font-medium text-slate-500">
                {isEn ? 'Closed Won vs Target' : 'Doanh thu Chốt thắng / Mục tiêu'}
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-emerald-600">
                {formatVND(data.kpis.closedWonRevenue)}
              </p>
              <p className="mt-0.5 text-xs tabular-nums text-slate-500">
                {isEn ? 'Target:' : 'Mục tiêu:'} {formatVND(data.kpis.annualTargetRevenue)} (
                {data.kpis.targetAttainmentPercent}%)
              </p>
            </div>
            <div className={`${CRM_CARD} p-4`}>
              <p className="text-xs font-medium text-slate-500">
                {isEn ? 'Lead Conversion / Win Rate' : 'Chuyển đổi Lead / Tỷ lệ Thắng'}
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                {data.kpis.leadConversionRate}%{' '}
                <span className="text-sm font-medium text-slate-400">/ {data.kpis.winRate}%</span>
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {isEn ? `${data.kpis.totalLeads} leads in year` : `${data.kpis.totalLeads} Lead trong năm`}
              </p>
            </div>
            <div className={`${CRM_CARD} p-4`}>
              <p className="text-xs font-medium text-slate-500">
                {isEn ? 'Open Support Tickets' : 'Ticket CSKH Đang mở'}
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                {data.kpis.openTicketsCount}
              </p>
              <p
                className={`mt-0.5 text-xs ${
                  data.kpis.breachedTicketsCount > 0
                    ? 'font-semibold text-rose-600'
                    : 'text-slate-500'
                }`}
              >
                {isEn
                  ? `SLA Breached: ${data.kpis.breachedTicketsCount}`
                  : `Quá hạn SLA: ${data.kpis.breachedTicketsCount}`}
              </p>
            </div>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className={`${CRM_CARD} p-4 xl:col-span-7`}>
              <h2 className="mb-3 text-sm font-bold text-slate-900">
                {isEn ? 'Monthly Closed Revenue vs Target' : 'Doanh thu Chốt thắng vs Mục tiêu theo Tháng'}
              </h2>
              <div className="relative h-64 w-full">
                {!hasChartData ? (
                  <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 text-center">
                    <p className="text-xs font-semibold text-slate-600">
                      {isEn ? 'No revenue or target data for this period.' : 'Chưa có dữ liệu doanh thu hoặc mục tiêu trong năm này.'}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {isEn
                        ? 'Configure monthly targets in CRM Settings or close opportunities to populate this chart.'
                        : 'Thiết lập mục tiêu theo tháng tại Cấu hình CRM hoặc chốt thắng cơ hội để hiển thị biểu đồ.'}
                    </p>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.monthlySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--pg-border-subtle)" />
                      <XAxis
                        dataKey="month"
                        tick={{ fill: 'var(--pg-text-muted)', fontSize: 11 }}
                        axisLine={{ stroke: 'var(--pg-border)' }}
                        tickLine={false}
                      />
                      <YAxis
                        width={60}
                        tick={{ fill: 'var(--pg-text-muted)', fontSize: 11 }}
                        axisLine={{ stroke: 'var(--pg-border)' }}
                        tickLine={false}
                        tickFormatter={(val: number) => formatCompactVndAxis(val, isEn)}
                      />
                      <Tooltip
                        formatter={(val: unknown) => formatVND(Number(val ?? 0))}
                        contentStyle={{
                          backgroundColor: 'var(--pg-surface)',
                          borderColor: 'var(--pg-border)',
                          color: 'var(--pg-text)',
                          borderRadius: '4px',
                          fontSize: '12px',
                        }}
                        labelStyle={{ color: 'var(--pg-text)', fontWeight: 600 }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--pg-text-secondary)' }} />
                      <Bar
                        dataKey="revenue"
                        name={isEn ? 'Revenue' : 'Doanh thu'}
                        fill="var(--pg-primary)"
                        radius={[3, 3, 0, 0]}
                      />
                      <Bar
                        dataKey="target"
                        name={isEn ? 'Target' : 'Mục tiêu'}
                        fill="#94A3B8"
                        radius={[3, 3, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className={`${CRM_CARD} p-4 xl:col-span-5`}>
              <h2 className="mb-3 text-sm font-bold text-slate-900">
                {isEn ? 'Sales Pipeline Funnel' : 'Phễu Chuyển đổi theo Giai đoạn'}
              </h2>
              <div className="space-y-2">
                {data.funnel.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">
                    {isEn ? 'No deals in funnel yet.' : 'Chưa có dữ liệu cơ hội trong phễu.'}
                  </p>
                ) : (
                  data.funnel.map((f) => (
                    <div key={f.stageName} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span className="truncate text-slate-800">{f.stageName}</span>
                        <span className="shrink-0 tabular-nums text-slate-700">
                          {f.count} · {formatVND(f.amount)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Action Center: Expiring Contracts & Upcoming Activities */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className={`${CRM_CARD} p-4`}>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  {isEn ? 'Contracts Expiring (Next 60 Days)' : 'Hợp đồng Sắp hết hạn (60 ngày tới)'}
                </h2>
                <Link href="/crm/contracts" className="text-xs font-semibold text-blue-600 hover:underline">
                  {isEn ? 'View all' : 'Xem tất cả'}
                </Link>
              </div>
              {data.expiringContracts.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  {isEn ? 'No contracts expiring soon.' : 'Không có hợp đồng nào sắp hết hạn.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {data.expiringContracts.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/50 p-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900">{c.title}</div>
                        <div className="text-slate-500">
                          {c.contractCode} · {c.accountName}
                        </div>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <div className="font-bold text-amber-700">{formatCrmDate(c.endDate)}</div>
                        <div className="text-slate-500">{formatVND(c.contractValue)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className={`${CRM_CARD} p-4`}>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  {isEn ? 'My Upcoming Activities' : 'Lịch chăm sóc & Nhắc việc của tôi'}
                </h2>
                <Link href="/crm/activities" className="text-xs font-semibold text-blue-600 hover:underline">
                  {isEn ? 'Open Workspace' : 'Mở danh sách'}
                </Link>
              </div>
              {data.upcomingActivities.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  {isEn ? 'All caught up! No pending tasks.' : 'Tuyệt vời! Bạn không có việc tồn đọng.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {data.upcomingActivities.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <CrmBadge label={getActivityTypeLabel(a.activityType, isEn)} tone="blue" />
                        <span className="truncate font-medium text-slate-800">{a.subject}</span>
                      </div>
                      <span className="shrink-0 tabular-nums text-slate-500">{formatCrmDate(a.dueAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
