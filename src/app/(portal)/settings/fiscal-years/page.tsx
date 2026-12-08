'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  IconAlertCircle,
  IconCalendarPlus,
  IconCalendarStats,
  IconCheck,
  IconChecklist,
  IconInfoCircle,
  IconLock,
  IconLockOpen,
  IconRefresh,
  IconSparkles,
  IconStar,
  IconX,
} from '@tabler/icons-react';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { YearEndRolloverWizard } from '@/components/settings/YearEndRolloverWizard';
import { LoadingButton } from '@/components/ui/Loading';
import { SkeletonKpiGrid, SkeletonTable } from '@/components/ui/Skeleton';
import { useActionLock } from '@/lib/portable/use-action-lock';
import type { FiscalYearReadinessView } from '@/modules/fiscal-years/fiscal-years.service';
import { useI18n } from '@/shared/i18n/I18nContext';

type FiscalYearStatus = 'OPEN' | 'SOFT_CLOSED' | 'LOCKED';

interface FiscalYearItem {
  id: number;
  year: number;
  code: string;
  name: string;
  nameEn: string | null;
  startDate: string;
  endDate: string;
  status: FiscalYearStatus;
  isDefault: boolean;
  closedAt: string | null;
  lockedAt: string | null;
  note: string | null;
}

interface RolloverLogItem {
  id: number;
  sourceYear: number;
  targetYear: number;
  moduleCode: string;
  branchId: number | null;
  branchName: string | null;
  status: string;
  summary: Record<string, unknown>;
  actorName: string | null;
  createdAt: string;
}

interface ReadinessData {
  year: number;
  fiscalYear: FiscalYearItem;
  previousYear: number;
  targetChecklist: {
    holidaysCount: number;
    activeEmployeesCount: number;
    employeesWithLeaveBalanceCount: number;
    activeBudgetsCount: number;
  };
  previousYearPending: {
    unlockedAttendanceSummariesCount: number;
    unpaidPayrollPeriodsCount: number;
    pendingApprovalsCount: number;
    activeCarryableBudgetsCount: number;
  };
  rolloverLogs: RolloverLogItem[];
}

function formatIsoToVN(iso: string): string {
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export default function FiscalYearsSettingsPage() {
  const { t, tr, ln } = useI18n();
  const { user, hasPermission, refreshFiscalYears } = usePortalAuth();
  const { runLocked, isKeyLocked } = useActionLock();

  const canManage = hasPermission('core.fiscal_years.manage');
  const isSuperAdmin = user?.isSuperAdmin === true;

  const [items, setItems] = useState<FiscalYearItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isWizardOpen, setIsWizardOpen] = useState(false);

  const [inspectedYear, setInspectedYear] = useState<number | null>(null);
  const [readiness, setReadiness] = useState<ReadinessData | null>(null);
  const [isLoadingReadiness, setIsLoadingReadiness] = useState<boolean>(false);
  const [readinessError, setReadinessError] = useState<string | null>(null);

  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [newYear, setNewYear] = useState<string>(String(new Date().getFullYear() + 1));
  const [newName, setNewName] = useState<string>('');
  const [newNameEn, setNewNameEn] = useState<string>('');
  const [newNote, setNewNote] = useState<string>('');
  const [newSetDefault, setNewSetDefault] = useState<boolean>(false);

  const [statusModal, setStatusModal] = useState<{
    item: FiscalYearItem;
    nextStatus: FiscalYearStatus;
  } | null>(null);
  const [unlockReason, setUnlockReason] = useState<string>('');

  const [listReloadTick, setListReloadTick] = useState<number>(0);
  const [readinessReloadTick, setReadinessReloadTick] = useState<number>(0);

  const triggerReloadList = useCallback(() => {
    setIsLoading(true);
    setError(null);
    setListReloadTick((n) => n + 1);
  }, []);

  const triggerReloadReadiness = useCallback(() => {
    setIsLoadingReadiness(true);
    setReadinessError(null);
    setReadinessReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/v1/core/fiscal-years', { cache: 'no-store', signal: controller.signal })
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: { items?: FiscalYearItem[]; defaultYear?: number };
          error?: { message?: string };
        } | null;
        if (!res.ok || !json?.success || !json.data?.items) {
          throw new Error(json?.error?.message ?? t('common.loadError'));
        }
        return json.data;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        const list = data.items ?? [];
        setItems(list);
        setError(null);
        const firstYear = data.defaultYear ?? list[0]?.year ?? null;
        setInspectedYear((prev) => prev ?? firstYear);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : t('common.loadError'));
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [listReloadTick, t]);

  useEffect(() => {
    if (inspectedYear === null) return;
    const controller = new AbortController();
    fetch(`/api/v1/core/fiscal-years/${inspectedYear}/readiness`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: ReadinessData;
          error?: { message?: string };
        } | null;
        if (!res.ok || !json?.success || !json.data) {
          throw new Error(json?.error?.message ?? t('common.loadError'));
        }
        return json.data;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setReadiness(data);
        setReadinessError(null);
        setIsLoadingReadiness(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setReadinessError(err instanceof Error ? err.message : t('common.loadError'));
        setIsLoadingReadiness(false);
      });

    return () => controller.abort();
  }, [inspectedYear, readinessReloadTick, t]);

  function renderStatusBadge(status: FiscalYearStatus) {
    if (status === 'OPEN') {
      return (
        <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
          <IconLockOpen size={12} />
          {t('common.fiscalStatusOpen')}
        </span>
      );
    }
    if (status === 'SOFT_CLOSED') {
      return (
        <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
          <IconAlertCircle size={12} />
          {t('common.fiscalStatusSoftClosed')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
        <IconLock size={12} />
        {t('common.fiscalStatusLocked')}
      </span>
    );
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    await runLocked(async () => {
      setToast(null);
      const res = await fetch('/api/v1/core/fiscal-years', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          year: Number(newYear),
          name: newName.trim() || undefined,
          nameEn: newNameEn.trim() || undefined,
          note: newNote.trim() || undefined,
          setAsDefault: newSetDefault,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: FiscalYearItem;
        error?: { message?: string };
      } | null;
      if (!res.ok || !json?.success) {
        setToast({ type: 'error', text: json?.error?.message ?? t('common.saveError') });
        return;
      }
      setIsCreateOpen(false);
      setNewName('');
      setNewNameEn('');
      setNewNote('');
      setNewSetDefault(false);
      setToast({ type: 'success', text: t('fiscalYears.toast.created') });
      triggerReloadList();
      await refreshFiscalYears();
      if (json.data?.year) {
        setIsLoadingReadiness(true);
        setInspectedYear(json.data.year);
      }
    }, 'create-fy');
  }

  async function handleSetDefault(year: number) {
    await runLocked(async () => {
      setToast(null);
      const res = await fetch(`/api/v1/core/fiscal-years/${year}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isDefault: true }),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        error?: { message?: string };
      } | null;
      if (!res.ok || !json?.success) {
        setToast({ type: 'error', text: json?.error?.message ?? t('common.saveError') });
        return;
      }
      setToast({ type: 'success', text: t('fiscalYears.toast.updated') });
      triggerReloadList();
      await refreshFiscalYears();
    }, `default-${year}`);
  }

  async function handleConfirmStatusChange(e: React.FormEvent) {
    e.preventDefault();
    if (!statusModal) return;
    await runLocked(async () => {
      setToast(null);
      const res = await fetch(`/api/v1/core/fiscal-years/${statusModal.item.year}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: statusModal.nextStatus,
          ...(unlockReason.trim() ? { reason: unlockReason.trim() } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        error?: { message?: string };
      } | null;
      if (!res.ok || !json?.success) {
        setToast({ type: 'error', text: json?.error?.message ?? t('common.saveError') });
        return;
      }
      const changedYear = statusModal.item.year;
      setStatusModal(null);
      setUnlockReason('');
      setToast({ type: 'success', text: t('fiscalYears.toast.updated') });
      triggerReloadList();
      if (inspectedYear === changedYear) {
        triggerReloadReadiness();
      }
      await refreshFiscalYears();
    }, `status-${statusModal.item.year}`);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded border border-[#CFD6DF] bg-white p-4">
        <div>
          <h1 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <IconCalendarStats size={18} className="text-[#1D4E89]" />
            <span>{t('fiscalYears.title')}</span>
          </h1>
          <p className="mt-1 text-xs text-slate-600">{t('fiscalYears.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              triggerReloadList();
              if (inspectedYear !== null) triggerReloadReadiness();
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded border border-[#CFD6DF] bg-[#F8F9FB] px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <IconRefresh size={14} />
            <span>{t('common.refresh')}</span>
          </button>
          {canManage && inspectedYear !== null && (
            <button
              type="button"
              onClick={() => setIsWizardOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <IconSparkles size={14} />
              <span>
                {tr(
                  `Chuyển năm (Wizard ${inspectedYear})`,
                  `Rollover Wizard (${inspectedYear})`,
                )}
              </span>
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => {
                const maxYear = items.reduce((acc, it) => Math.max(acc, it.year), new Date().getFullYear());
                setNewYear(String(maxYear + 1));
                setIsCreateOpen(true);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded bg-[#1D4E89] px-3 text-xs font-semibold text-white hover:bg-[#163D6B]"
            >
              <IconCalendarPlus size={14} />
              <span>{t('fiscalYears.action.openYear')}</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900">
        <IconInfoCircle size={16} className="mt-0.5 shrink-0 text-[#1D4E89]" />
        <p>{t('fiscalYears.budgetPolicyNote')}</p>
      </div>

      {toast && (
        <div
          className={`flex items-center justify-between rounded border px-3.5 py-2 text-xs font-medium ${
            toast.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-red-300 bg-red-50 text-red-800'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="p-0.5">
            <IconX size={14} />
          </button>
        </div>
      )}

      {isLoading ? (
        <SkeletonTable rows={4} columns={5} />
      ) : error ? (
        <div className="rounded border border-red-300 bg-white p-6 text-center">
          <p className="text-xs font-semibold text-red-700">{error}</p>
          <button
            type="button"
            onClick={() => triggerReloadList()}
            className="mt-3 inline-flex items-center gap-1.5 rounded bg-[#1D4E89] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#163D6B]"
          >
            <IconRefresh size={14} />
            <span>{t('common.retry')}</span>
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded border border-[#CFD6DF] bg-white p-8 text-center text-xs text-slate-500">
          {t('fiscalYears.empty')}
        </div>
      ) : (
        <div className="overflow-x-auto rounded border border-[#CFD6DF] bg-white">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#CFD6DF] bg-[#F8F9FB] text-[11px] font-bold tracking-wide text-slate-600 uppercase">
                <th className="px-3.5 py-2.5">{t('fiscalYears.table.year')}</th>
                <th className="px-3.5 py-2.5">{t('fiscalYears.table.period')}</th>
                <th className="px-3.5 py-2.5">{t('fiscalYears.table.status')}</th>
                <th className="px-3.5 py-2.5">{t('fiscalYears.table.note')}</th>
                <th className="px-3.5 py-2.5 text-right">{t('fiscalYears.table.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.map((item) => {
                const isSelected = inspectedYear === item.year;
                return (
                  <tr
                    key={item.id}
                    className={isSelected ? 'bg-[#E6EEF8]/40' : 'hover:bg-slate-50'}
                  >
                    <td className="px-3.5 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#1D4E89]">
                          {item.code}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {ln(item.name, item.nameEn)}
                        </span>
                        {item.isDefault && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-[#1D4E89]">
                            <IconStar size={10} />
                            {t('fiscalYears.badge.default')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-slate-700">
                      {formatIsoToVN(item.startDate)} – {formatIsoToVN(item.endDate)}
                    </td>
                    <td className="px-3.5 py-2.5">{renderStatusBadge(item.status)}</td>
                    <td className="max-w-[240px] truncate px-3.5 py-2.5 text-slate-600">
                      {item.note ?? '—'}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (inspectedYear !== item.year) {
                              setIsLoadingReadiness(true);
                              setInspectedYear(item.year);
                            }
                          }}
                          className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold ${
                            isSelected
                              ? 'border-[#1D4E89] bg-[#1D4E89] text-white'
                              : 'border-[#CFD6DF] bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <IconChecklist size={12} />
                          <span>{t('fiscalYears.action.inspect')}</span>
                        </button>
                        {canManage && !item.isDefault && (
                          <LoadingButton
                            type="button"
                            isLoading={isKeyLocked(`default-${item.year}`)}
                            onClick={() => void handleSetDefault(item.year)}
                            className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-[#1D4E89] hover:bg-blue-100"
                          >
                            <IconCheck size={12} />
                            <span>{t('fiscalYears.action.setDefault')}</span>
                          </LoadingButton>
                        )}
                        {canManage && item.status === 'OPEN' && (
                          <button
                            type="button"
                            onClick={() => {
                              setUnlockReason('');
                              setStatusModal({ item, nextStatus: 'SOFT_CLOSED' });
                            }}
                            className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            {t('fiscalYears.action.softClose')}
                          </button>
                        )}
                        {canManage && item.status !== 'LOCKED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setUnlockReason('');
                              setStatusModal({ item, nextStatus: 'LOCKED' });
                            }}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
                          >
                            <IconLock size={12} />
                            <span>{t('fiscalYears.action.lock')}</span>
                          </button>
                        )}
                        {canManage &&
                          (item.status === 'SOFT_CLOSED' ||
                            (item.status === 'LOCKED' && isSuperAdmin)) && (
                            <button
                              type="button"
                              onClick={() => {
                                setUnlockReason('');
                                setStatusModal({ item, nextStatus: 'OPEN' });
                              }}
                              className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                            >
                              <IconLockOpen size={12} />
                              <span>{t('fiscalYears.action.reopen')}</span>
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {inspectedYear !== null && (
        <div className="space-y-4 rounded border border-[#CFD6DF] bg-white p-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <IconChecklist size={16} className="text-[#1D4E89]" />
              <span>{t('fiscalYears.readiness.title', { year: inspectedYear })}</span>
            </h2>
          </div>

          {isLoadingReadiness ? (
            <SkeletonKpiGrid count={4} />
          ) : readinessError ? (
            <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {readinessError}
            </div>
          ) : readiness ? (
            <div className="space-y-4">
              <div>
                <h3 className="mb-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                  {t('fiscalYears.readiness.targetTitle', { year: readiness.year })}
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded border border-[#CFD6DF] bg-[#F8F9FB] p-3">
                    <div className="text-[11px] text-slate-500">
                      {t('fiscalYears.readiness.holidays')}
                    </div>
                    <div className="mt-1 text-lg font-bold text-slate-900">
                      {readiness.targetChecklist.holidaysCount}
                    </div>
                  </div>
                  <div className="rounded border border-[#CFD6DF] bg-[#F8F9FB] p-3">
                    <div className="text-[11px] text-slate-500">
                      {t('fiscalYears.readiness.leaveBalances')}
                    </div>
                    <div className="mt-1 text-lg font-bold text-slate-900">
                      {readiness.targetChecklist.employeesWithLeaveBalanceCount} /{' '}
                      {readiness.targetChecklist.activeEmployeesCount}
                    </div>
                  </div>
                  <div className="rounded border border-[#CFD6DF] bg-[#F8F9FB] p-3">
                    <div className="text-[11px] text-slate-500">
                      {t('fiscalYears.readiness.activeBudgets')}
                    </div>
                    <div className="mt-1 text-lg font-bold text-slate-900">
                      {readiness.targetChecklist.activeBudgetsCount}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                  {t('fiscalYears.readiness.prevTitle', { year: readiness.previousYear })}
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded border border-amber-200 bg-amber-50/40 p-3">
                    <div className="text-[11px] text-slate-600">
                      {t('fiscalYears.readiness.unlockedAttendance')}
                    </div>
                    <div className="mt-1 text-lg font-bold text-amber-800">
                      {readiness.previousYearPending.unlockedAttendanceSummariesCount}
                    </div>
                  </div>
                  <div className="rounded border border-amber-200 bg-amber-50/40 p-3">
                    <div className="text-[11px] text-slate-600">
                      {t('fiscalYears.readiness.unpaidPayroll')}
                    </div>
                    <div className="mt-1 text-lg font-bold text-amber-800">
                      {readiness.previousYearPending.unpaidPayrollPeriodsCount}
                    </div>
                  </div>
                  <div className="rounded border border-amber-200 bg-amber-50/40 p-3">
                    <div className="text-[11px] text-slate-600">
                      {t('fiscalYears.readiness.pendingApprovals')}
                    </div>
                    <div className="mt-1 text-lg font-bold text-amber-800">
                      {readiness.previousYearPending.pendingApprovalsCount}
                    </div>
                  </div>
                  <div className="rounded border border-blue-200 bg-blue-50/40 p-3">
                    <div className="text-[11px] text-slate-600">
                      {t('fiscalYears.readiness.carryableBudgets')}
                    </div>
                    <div className="mt-1 text-lg font-bold text-[#1D4E89]">
                      {readiness.previousYearPending.activeCarryableBudgetsCount}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                  {t('fiscalYears.readiness.logsTitle')}
                </h3>
                {readiness.rolloverLogs.length === 0 ? (
                  <p className="rounded border border-dashed border-slate-300 p-3 text-xs text-slate-500">
                    {t('fiscalYears.readiness.noLogs')}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {readiness.rolloverLogs.map((log) => (
                      <div
                        key={log.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="font-medium text-slate-800">
                          <span className="font-mono font-bold text-[#1D4E89]">
                            {log.moduleCode}
                          </span>{' '}
                          ({log.sourceYear} → {log.targetYear})
                          {log.actorName ? ` · ${log.actorName}` : ''}
                        </div>
                        <span className="font-mono text-[11px] text-slate-500">
                          {formatIsoToVN(log.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded border border-[#CFD6DF] bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">
                {t('fiscalYears.modal.createTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <IconX size={15} />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  {t('fiscalYears.modal.yearLabel')}
                </label>
                <input
                  type="number"
                  min={2020}
                  max={2100}
                  required
                  value={newYear}
                  onChange={(e) => setNewYear(e.target.value)}
                  className="h-8 w-full rounded border border-[#BFC8D4] px-2.5 text-xs outline-none focus:border-[#1D4E89]"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  {t('fiscalYears.modal.nameLabel')}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={t('common.fiscalYearShort', { year: newYear })}
                  className="h-8 w-full rounded border border-[#BFC8D4] px-2.5 text-xs outline-none focus:border-[#1D4E89]"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  {t('fiscalYears.modal.nameEnLabel')}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={newNameEn}
                  onChange={(e) => setNewNameEn(e.target.value)}
                  placeholder={`Fiscal Year ${newYear}`}
                  className="h-8 w-full rounded border border-[#BFC8D4] px-2.5 text-xs outline-none focus:border-[#1D4E89]"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  {t('fiscalYears.modal.noteLabel')}
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  className="w-full rounded border border-[#BFC8D4] p-2 text-xs outline-none focus:border-[#1D4E89]"
                />
              </div>
              <label className="flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={newSetDefault}
                  onChange={(e) => setNewSetDefault(e.target.checked)}
                />
                <span>{t('fiscalYears.modal.setDefaultLabel')}</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="h-8 rounded border border-[#CFD6DF] px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {t('common.cancel')}
                </button>
                <LoadingButton
                  type="submit"
                  isLoading={isKeyLocked('create-fy')}
                  className="h-8 rounded bg-[#1D4E89] px-3.5 text-xs font-semibold text-white hover:bg-[#163D6B]"
                >
                  {t('common.save')}
                </LoadingButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {statusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded border border-[#CFD6DF] bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">
                {t('fiscalYears.modal.statusTitle', { year: statusModal.item.year })}
              </h3>
              <button
                type="button"
                onClick={() => setStatusModal(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <IconX size={15} />
              </button>
            </div>
            <form onSubmit={(e) => void handleConfirmStatusChange(e)} className="space-y-3 text-xs">
              <div className="flex items-center gap-2">
                {renderStatusBadge(statusModal.item.status)}
                <span className="text-slate-400">→</span>
                {renderStatusBadge(statusModal.nextStatus)}
              </div>
              {statusModal.item.status === 'LOCKED' && statusModal.nextStatus !== 'LOCKED' && (
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    {t('fiscalYears.modal.unlockReasonLabel')}
                  </label>
                  <textarea
                    rows={3}
                    required
                    minLength={5}
                    value={unlockReason}
                    onChange={(e) => setUnlockReason(e.target.value)}
                    placeholder={t('fiscalYears.modal.unlockReasonPlaceholder')}
                    className="w-full rounded border border-[#BFC8D4] p-2 text-xs outline-none focus:border-[#1D4E89]"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStatusModal(null)}
                  className="h-8 rounded border border-[#CFD6DF] px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {t('common.cancel')}
                </button>
                <LoadingButton
                  type="submit"
                  isLoading={isKeyLocked(`status-${statusModal.item.year}`)}
                  className="h-8 rounded bg-[#1D4E89] px-3.5 text-xs font-semibold text-white hover:bg-[#163D6B]"
                >
                  {t('fiscalYears.modal.confirmStatus')}
                </LoadingButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {isWizardOpen && inspectedYear !== null && (
        <YearEndRolloverWizard
          targetYear={inspectedYear}
          readiness={readiness as FiscalYearReadinessView | null}
          onClose={() => setIsWizardOpen(false)}
          onStepCompleted={() => {
            triggerReloadReadiness();
          }}
        />
      )}
    </div>
  );
}
