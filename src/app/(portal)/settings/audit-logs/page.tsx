'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  IconDownload,
  IconEye,
  IconFilterOff,
  IconHash,
  IconHistory,
  IconInbox,
  IconRefresh,
  IconSearch,
  IconShieldCheck,
  IconShieldLock,
} from '@tabler/icons-react';
import { IntegrityCheckModal } from '@/components/audit/IntegrityCheckModal';
import {
  ENTITY_TYPE_FILTER_OPTIONS,
  flattenSnapshotToRows,
  formatFriendlyFieldValue,
  formatSharePointVersionNo,
  getEntityTypeLabel,
  getFieldDisplayLabel,
  localizeChangeSummary,
} from '@/components/audit/version-field-labels';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { SkeletonTable } from '@/components/ui/Skeleton';
import { formatDateTimeVN } from '@/lib/portable/date-utils';
import type { PaginationMeta } from '@/lib/portable/pagination';
import { useI18n } from '@/shared/i18n/I18nContext';

const EntityVersionHistoryDrawer = dynamic(
  () =>
    import('@/components/audit/EntityVersionHistoryDrawer').then(
      (m) => m.EntityVersionHistoryDrawer,
    ),
  { ssr: false },
);

type AuditTabMode = 'versions' | 'audit';
type VersionActionType = 'CREATE' | 'UPDATE' | 'CANCEL' | 'DELETE' | 'STATUS_CHANGE';
type AuditActionType = VersionActionType | 'AUTH' | 'SYSTEM';

interface EntityVersionRow {
  id: number;
  auditLogId: number | null;
  moduleCode: string;
  entityType: string;
  entityId: string;
  entityCode: string | null;
  entityLabel: string | null;
  versionNo: number;
  totalVersions?: number;
  actionType: VersionActionType;
  actionCode: string;
  actorName: string | null;
  actorEmail: string | null;
  changedFieldsCount: number;
  changeSummary: string | null;
  changeReason: string | null;
  checksumShort: string;
  ipAddress: string | null;
  createdAt: string;
}

interface AuditLogRow {
  id: number;
  actorName: string | null;
  actorEmail: string | null;
  moduleCode: string;
  action: string;
  actionType: AuditActionType;
  entityType: string;
  entityId: string | null;
  entityCode: string | null;
  versionNo: number | null;
  totalEvents?: number;
  changeReason: string | null;
  oldValues: unknown;
  newValues: unknown;
  ipAddress: string | null;
  createdAt: string;
}

const ERR_LOAD_DATA = '__ERR_LOAD_DATA__';
const ERR_NETWORK = '__ERR_NETWORK__';

const ACTION_BADGE_META: Record<
  AuditActionType,
  { vi: string; en: string; cls: string }
> = {
  CREATE: { vi: 'Tạo mới', en: 'Create', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  UPDATE: { vi: 'Chỉnh sửa', en: 'Update', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  CANCEL: { vi: 'Hủy bỏ', en: 'Cancel', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  DELETE: { vi: 'Xóa', en: 'Delete', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  STATUS_CHANGE: {
    vi: 'Đổi trạng thái',
    en: 'Status Change',
    cls: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  AUTH: { vi: 'Xác thực', en: 'Auth', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  SYSTEM: { vi: 'Hệ thống', en: 'System', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
};

const MODULE_OPTIONS = [
  { value: '', vi: 'Tất cả module', en: 'All modules' },
  { value: 'core', vi: 'Nền tảng Hệ thống (Core)', en: 'Core Platform' },
  { value: 'hrm', vi: 'Hành chính Nhân sự (HRM)', en: 'Human Resources (HRM)' },
  { value: 'projects', vi: 'Quản lý Dự án', en: 'Projects' },
  { value: 'proposals', vi: 'Đề xuất & Tờ trình', en: 'Proposals' },
  { value: 'it_requests', vi: 'Yêu cầu Hỗ trợ IT', en: 'IT Support' },
  { value: 'payments', vi: 'Thanh toán & Ngân sách', en: 'Payments & Budgets' },
  { value: 'car_booking', vi: 'Đặt xe Công tác & Đội xe', en: 'Company Car Booking & Fleet' },
] as const;

export default function AuditLogsSettingsPage() {
  const { locale, tr } = useI18n();
  const { user, selectedYear } = usePortalAuth();

  const [activeTab, setActiveTab] = useState<AuditTabMode>('versions');
  const [latestOnly, setLatestOnly] = useState(true);
  const [versions, setVersions] = useState<EntityVersionRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [viewState, setViewState] = useState<'loading' | 'success' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState('');

  // Multi-dimensional filters
  const [moduleCode, setModuleCode] = useState('');
  const [entityType, setEntityType] = useState('');
  const [entityRefInput, setEntityRefInput] = useState('');
  const [debouncedEntityRef, setDebouncedEntityRef] = useState('');
  const [actionType, setActionType] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [reloadTick, setReloadTick] = useState(0);

  // Drawers, modals & export state
  const [drawerTarget, setDrawerTarget] = useState<{
    entityType: string;
    entityId: string;
    title?: string;
    versionNo?: number | null;
  } | null>(null);
  const [expandedAuditId, setExpandedAuditId] = useState<number | null>(null);
  const [showAuditRawJson, setShowAuditRawJson] = useState(false);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const canVerify = useMemo(() => {
    if (!user) return false;
    return user.isSuperAdmin || user.permissions.includes('core.audit_logs.verify');
  }, [user]);

  const canExport = useMemo(() => {
    if (!user) return false;
    return user.isSuperAdmin || user.permissions.includes('core.audit_logs.export');
  }, [user]);

  const filteredEntityTypeOptions = useMemo(() => {
    if (!moduleCode) {
      return ENTITY_TYPE_FILTER_OPTIONS;
    }
    return ENTITY_TYPE_FILTER_OPTIONS.filter((opt) => opt.moduleCode === moduleCode);
  }, [moduleCode]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) {
      return;
    }
    const timer = setTimeout(() => {
      setViewState('loading');
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  useEffect(() => {
    const trimmed = entityRefInput.trim();
    if (trimmed === debouncedEntityRef) {
      return;
    }
    const timer = setTimeout(() => {
      setViewState('loading');
      setDebouncedEntityRef(trimmed);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [entityRefInput, debouncedEntityRef]);

  useEffect(() => {
    const controller = new AbortController();

    const params = new URLSearchParams({ page: String(page), limit: '20' });
    if (latestOnly) params.set('latestOnly', 'true');
    if (moduleCode) params.set('moduleCode', moduleCode);
    if (actionType) params.set('actionType', actionType);
    if (entityType.trim()) params.set('entityType', entityType.trim());
    if (debouncedEntityRef) params.set('entityRef', debouncedEntityRef);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (selectedYear !== null && !dateFrom && !dateTo) params.set('year', String(selectedYear));
    if (debouncedSearch) params.set('search', debouncedSearch);

    const endpoint =
      activeTab === 'versions'
        ? `/api/v1/core/entity-versions?${params.toString()}`
        : `/api/v1/core/audit-logs?${params.toString()}`;

    fetch(endpoint, { cache: 'no-store', signal: controller.signal })
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: unknown[];
          meta?: PaginationMeta;
          error?: { message?: string };
        } | null;
        if (controller.signal.aborted) {
          return;
        }
        if (!res.ok || !json?.success) {
          setErrorMessage(json?.error?.message ?? ERR_LOAD_DATA);
          setViewState('error');
          return;
        }
        if (activeTab === 'versions') {
          setVersions((json.data ?? []) as EntityVersionRow[]);
        } else {
          setAuditLogs((json.data ?? []) as AuditLogRow[]);
        }
        setMeta(json.meta ?? null);
        setErrorMessage('');
        setViewState('success');
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setErrorMessage(ERR_NETWORK);
        setViewState('error');
      });

    return () => controller.abort();
  }, [
    activeTab,
    latestOnly,
    page,
    moduleCode,
    actionType,
    entityType,
    debouncedEntityRef,
    dateFrom,
    dateTo,
    selectedYear,
    debouncedSearch,
    reloadTick,
  ]);

  function triggerReload() {
    setViewState('loading');
    setReloadTick((t) => t + 1);
  }

  function resetFilters() {
    setViewState('loading');
    setModuleCode('');
    setActionType('');
    setEntityType('');
    setEntityRefInput('');
    setDebouncedEntityRef('');
    setDateFrom('');
    setDateTo('');
    setSearchInput('');
    setDebouncedSearch('');
    setPage(1);
  }

  function handleModuleChange(nextModule: string) {
    setViewState('loading');
    setModuleCode(nextModule);
    if (
      nextModule &&
      entityType &&
      !ENTITY_TYPE_FILTER_OPTIONS.some(
        (opt) => opt.moduleCode === nextModule && opt.value === entityType,
      )
    ) {
      setEntityType('');
    }
    setPage(1);
  }

  async function handleExportExcel() {
    setIsExporting(true);
    setExportError('');
    try {
      const params = new URLSearchParams({ mode: activeTab });
      if (latestOnly) params.set('latestOnly', 'true');
      if (moduleCode) params.set('moduleCode', moduleCode);
      if (actionType) params.set('actionType', actionType);
      if (entityType.trim()) params.set('entityType', entityType.trim());
      if (debouncedEntityRef) params.set('entityRef', debouncedEntityRef);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (selectedYear !== null && !dateFrom && !dateTo) params.set('year', String(selectedYear));
      if (debouncedSearch) params.set('search', debouncedSearch);

      const res = await fetch(`/api/v1/core/audit-logs/export?${params.toString()}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setExportError(
          errJson?.error?.message ??
            tr('Không thể xuất báo cáo đối soát Excel.', 'Unable to export Excel report.'),
        );
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `doi-soat-${activeTab}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setExportError(
        tr('Lỗi kết nối khi xuất báo cáo Excel.', 'Connection error while exporting Excel.'),
      );
    } finally {
      setIsExporting(false);
    }
  }

  const hasActiveFilters = Boolean(
    moduleCode ||
      actionType ||
      entityType ||
      debouncedEntityRef ||
      dateFrom ||
      dateTo ||
      debouncedSearch,
  );

  const resolvedErrorMessage =
    errorMessage === ERR_LOAD_DATA
      ? tr('Không thể tải dữ liệu nhật ký và lịch sử phiên bản.', 'Unable to load audit and version records.')
      : errorMessage === ERR_NETWORK
        ? tr('Lỗi kết nối khi tải dữ liệu đối soát.', 'Connection error while loading reconciliation records.')
        : errorMessage;

  const isEmpty =
    viewState === 'success' &&
    (activeTab === 'versions' ? versions.length === 0 : auditLogs.length === 0);

  return (
    <div className="w-full space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {tr('Nhật ký & Lịch sử Phiên bản Hệ thống', 'System Audit & Version History')}
          </h1>
          <p className="text-sm text-slate-500">
            {tr(
              'Lưu vết bất biến mọi thao tác tạo, chỉnh sửa, hủy, xóa kèm chuỗi băm SHA-256 phục vụ đối soát và bảo toàn tính toàn vẹn dữ liệu.',
              'Immutable tracking of every create, edit, cancel, and delete action with SHA-256 hash chains for reconciliation and data integrity.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:shrink-0 xl:flex-nowrap">
          {canVerify && (
            <button
              type="button"
              onClick={() => setIsVerifyModalOpen(true)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
            >
              <IconShieldCheck size={15} className="shrink-0" />
              <span>{tr('Kiểm tra Toàn vẹn (SHA-256)', 'Verify Integrity (SHA-256)')}</span>
            </button>
          )}
          {canExport && (
            <button
              type="button"
              disabled={isExporting}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <IconDownload size={15} className="shrink-0" />
              <span>
                {isExporting
                  ? tr('Đang xuất...', 'Exporting...')
                  : tr('Xuất Excel Đối soát', 'Export Excel')}
              </span>
            </button>
          )}
          <button
            type="button"
            disabled={viewState === 'loading'}
            onClick={triggerReload}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <IconRefresh size={15} className="shrink-0" />
            <span>{tr('Tải lại', 'Reload')}</span>
          </button>
        </div>
      </div>

      {exportError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {exportError}
        </div>
      )}

      {/* Tabs + Latest-per-Item Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setViewState('loading');
              setActiveTab('versions');
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
              activeTab === 'versions'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <IconHistory size={16} />
            <span>{tr('Lịch sử Phiên bản Đối tượng', 'Item Version History')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setViewState('loading');
              setActiveTab('audit');
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
              activeTab === 'audit'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <IconShieldLock size={16} />
            <span>{tr('Nhật ký Hệ thống Tổng hợp', 'System Audit Logs')}</span>
          </button>
        </div>

        <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
          <input
            id="audit-latest-only"
            name="latestOnly"
            type="checkbox"
            checked={latestOnly}
            onChange={(e) => {
              setViewState('loading');
              setLatestOnly(e.target.checked);
              setPage(1);
            }}
            className="h-3.5 w-3.5 rounded border-slate-300"
          />
          <span>
            {tr(
              'Gom theo từng mục (chỉ hiện bản mới nhất)',
              'Group by item (latest version only)',
            )}
          </span>
        </label>
      </div>

      {/* Multi-dimensional Filters (ID/Request No., Item Type, Module, Action, Search, Date Range) */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5">
        {/* Row 1: Structured Entity Filters */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <IconHash
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              id="audit-entity-ref"
              name="entityRef"
              type="text"
              value={entityRefInput}
              onChange={(e) => setEntityRefInput(e.target.value)}
              placeholder={tr(
                'ID / Mã phiếu (VD: #9, PAY-2026-001)...',
                'ID / Request No. (e.g. #9, PAY-2026-001)...',
              )}
              aria-label={tr('Lọc theo ID hoặc mã phiếu', 'Filter by ID or request number')}
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 outline-none focus:border-blue-500"
            />
          </div>

          <select
            id="audit-entity-type"
            name="entityType"
            value={entityType}
            onChange={(e) => {
              setViewState('loading');
              setEntityType(e.target.value);
              setPage(1);
            }}
            aria-label={tr('Loại mục', 'Item type')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-500"
          >
            <option value="">{tr('Tất cả loại mục (Item Type)', 'All item types')}</option>
            {filteredEntityTypeOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {tr(opt.vi, opt.en)}
              </option>
            ))}
          </select>

          <select
            id="audit-module-code"
            name="moduleCode"
            value={moduleCode}
            onChange={(e) => handleModuleChange(e.target.value)}
            aria-label={tr('Module', 'Module')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-500"
          >
            {MODULE_OPTIONS.map((opt) => (
              <option key={opt.value || 'all'} value={opt.value}>
                {tr(opt.vi, opt.en)}
              </option>
            ))}
          </select>

          <select
            id="audit-action-type"
            name="actionType"
            value={actionType}
            onChange={(e) => {
              setViewState('loading');
              setActionType(e.target.value);
              setPage(1);
            }}
            aria-label={tr('Hành động', 'Action')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-500"
          >
            <option value="">{tr('Tất cả hành động', 'All actions')}</option>
            <option value="CREATE">{tr('Tạo mới (CREATE)', 'Create')}</option>
            <option value="UPDATE">{tr('Chỉnh sửa (UPDATE)', 'Update')}</option>
            <option value="CANCEL">{tr('Hủy bỏ (CANCEL)', 'Cancel')}</option>
            <option value="DELETE">{tr('Xóa (DELETE)', 'Delete')}</option>
            <option value="STATUS_CHANGE">{tr('Đổi trạng thái', 'Status Change')}</option>
            {activeTab === 'audit' && <option value="AUTH">{tr('Xác thực (AUTH)', 'Auth')}</option>}
          </select>
        </div>

        {/* Row 2: Free-text Search & Date Boundaries */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <IconSearch
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              id="audit-search"
              name="search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label={tr('Tìm kiếm nhật ký', 'Search audit records')}
              placeholder={tr(
                'Tìm theo tiêu đề, người thực hiện, tóm tắt thay đổi, lý do...',
                'Search title, actor, change summary, comment...',
              )}
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 outline-none focus:border-blue-500"
            />
          </div>

          <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-1.5 focus-within:border-blue-500">
            <span className="shrink-0 text-xs font-medium text-slate-500">
              {tr('Từ ngày:', 'From:')}
            </span>
            <input
              id="audit-date-from"
              name="dateFrom"
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setViewState('loading');
                setDateFrom(e.target.value);
                setPage(1);
              }}
              aria-label={tr('Từ ngày', 'From date')}
              className="w-full min-w-0 bg-transparent py-0.5 text-sm text-slate-700 outline-none"
            />
          </label>

          <div className="flex items-center gap-1.5">
            <label className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-1.5 focus-within:border-blue-500">
              <span className="shrink-0 text-xs font-medium text-slate-500">
                {tr('Đến ngày:', 'To:')}
              </span>
              <input
                id="audit-date-to"
                name="dateTo"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setViewState('loading');
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                aria-label={tr('Đến ngày', 'To date')}
                className="w-full min-w-0 bg-transparent py-0.5 text-sm text-slate-700 outline-none"
              />
            </label>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                title={tr('Xóa toàn bộ bộ lọc', 'Clear all filters')}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <IconFilterOff size={15} />
                <span className="hidden xl:inline">{tr('Xóa lọc', 'Reset')}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Loading */}
      {viewState === 'loading' && (
        <SkeletonTable rows={6} columns={7} showToolbar={false} showPagination />
      )}

      {/* Error */}
      {viewState === 'error' && (
        <div className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 p-5">
          <span className="text-sm font-medium text-rose-700">{resolvedErrorMessage}</span>
          <button
            type="button"
            onClick={triggerReload}
            className="rounded-xl border border-rose-300 bg-white px-3.5 py-1.5 text-xs font-medium text-rose-700"
          >
            {tr('Thử lại', 'Retry')}
          </button>
        </div>
      )}

      {/* Empty */}
      {isEmpty && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
          <IconInbox size={32} className="text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-700">
            {tr('Chưa có bản ghi phù hợp với bộ lọc hiện tại', 'No records match the current filters')}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {tr('Xóa toàn bộ bộ lọc', 'Reset all filters')}
            </button>
          )}
        </div>
      )}

      {/* Tab 1: Entity Version History Table (Grouped 1 row per item by default) */}
      {viewState === 'success' && activeTab === 'versions' && versions.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {latestOnly && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-2 text-xs text-slate-600">
              <span>
                {tr(
                  'Đang hiển thị phiên bản mới nhất cho từng mục — nhấp vào bất kỳ dòng nào để mở toàn bộ lịch sử phiên bản.',
                  'Showing the latest version per item — click any row to inspect its complete version history.',
                )}
              </span>
              {meta && (
                <span className="font-semibold text-slate-700">
                  {tr(`${meta.total} mục`, `${meta.total} items`)}
                </span>
              )}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="whitespace-nowrap px-2.5 py-2.5">{tr('Cập nhật', 'Modified')}</th>
                  <th className="px-2.5 py-2.5">{tr('Loại mục / Mã phiếu', 'Item / Code')}</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5">
                    {latestOnly ? tr('Phiên bản', 'Latest Ver') : tr('Bản', 'Ver')}
                  </th>
                  <th className="whitespace-nowrap px-2.5 py-2.5">{tr('Hành động', 'Action')}</th>
                  <th className="px-2.5 py-2.5">{tr('Người thực hiện', 'Modified By')}</th>
                  <th className="px-2.5 py-2.5">{tr('Tóm tắt thay đổi', 'Change Summary')}</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5">{tr('SHA-256', 'SHA-256')}</th>
                  <th className="sticky right-0 bg-slate-50 px-2.5 py-2.5 text-right shadow-[-4px_0_6px_-4px_rgba(15,23,42,0.12)]">
                    {tr('Lịch sử', 'History')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {versions.map((ver) => {
                  const badge = ACTION_BADGE_META[ver.actionType];
                  const entityDisplayName = getEntityTypeLabel(ver.entityType, locale);
                  const friendlySummary = localizeChangeSummary(
                    ver.changeSummary,
                    ver.changedFieldsCount,
                    locale,
                  );
                  const totalVerCount = ver.totalVersions ?? ver.versionNo;
                  const openHistory = () =>
                    setDrawerTarget({
                      entityType: ver.entityType,
                      entityId: ver.entityId,
                      title:
                        ver.entityLabel ??
                        ver.entityCode ??
                        `${entityDisplayName} #${ver.entityId}`,
                      versionNo: latestOnly ? null : ver.versionNo,
                    });

                  return (
                    <tr
                      key={ver.id}
                      onClick={openHistory}
                      className="cursor-pointer hover:bg-blue-50/40 transition-colors"
                    >
                      <td className="whitespace-nowrap px-2.5 py-2.5 text-xs text-slate-600">
                        {formatDateTimeVN(ver.createdAt)}
                      </td>
                      <td className="max-w-[185px] px-2.5 py-2.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                            {entityDisplayName}
                          </span>
                          <span
                            className="truncate font-mono text-xs font-bold text-blue-700"
                            title={ver.entityCode ?? `#${ver.entityId}`}
                          >
                            {ver.entityCode ?? `#${ver.entityId}`}
                          </span>
                        </div>
                        <div
                          className="mt-0.5 truncate text-[11px] text-slate-500"
                          title={ver.entityLabel ?? `${entityDisplayName} #${ver.entityId}`}
                        >
                          {ver.entityLabel ?? `${entityDisplayName} #${ver.entityId}`}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5">
                        <div className="flex items-center gap-1">
                          <span className="rounded-md bg-blue-50 px-1.5 py-0.5 font-mono text-xs font-bold text-blue-700">
                            {formatSharePointVersionNo(ver.versionNo)}
                          </span>
                          {latestOnly && totalVerCount > 1 && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              {tr(`${totalVerCount} bản`, `${totalVerCount} vers`)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${badge.cls}`}
                        >
                          {tr(badge.vi, badge.en)}
                        </span>
                      </td>
                      <td className="max-w-[145px] px-2.5 py-2.5">
                        <div
                          className="truncate text-xs font-medium text-slate-900"
                          title={ver.actorName ?? tr('Hệ thống', 'System')}
                        >
                          {ver.actorName ?? tr('Hệ thống', 'System')}
                        </div>
                        <div
                          className="truncate text-[11px] text-slate-500"
                          title={ver.actorEmail ?? '-'}
                        >
                          {ver.actorEmail ?? '-'}
                        </div>
                      </td>
                      <td className="max-w-[200px] px-2.5 py-2.5 text-xs text-slate-700">
                        <div className="line-clamp-2" title={friendlySummary}>
                          {friendlySummary}
                        </div>
                        {ver.changeReason && (
                          <div className="mt-0.5 truncate text-[11px] text-amber-700" title={ver.changeReason}>
                            {tr('Lý do:', 'Comment:')} {ver.changeReason}
                          </div>
                        )}
                      </td>
                      <td
                        className="whitespace-nowrap px-2.5 py-2.5 font-mono text-[11px] text-emerald-700"
                        title={ver.checksumShort}
                      >
                        {ver.checksumShort.slice(0, 8)}
                      </td>
                      <td className="sticky right-0 whitespace-nowrap bg-white px-2.5 py-2.5 text-right shadow-[-4px_0_6px_-4px_rgba(15,23,42,0.12)] group-hover:bg-blue-50/40">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openHistory();
                          }}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          <IconEye size={14} />
                          <span>
                            {latestOnly && totalVerCount > 1
                              ? tr(`Xem ${totalVerCount} bản`, `View ${totalVerCount}`)
                              : tr('Xem lịch sử', 'View History')}
                          </span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {meta && meta.totalPages > 1 && (
            <PaginationFooter meta={meta} onPageChange={setPage} tr={tr} />
          )}
        </div>
      )}

      {/* Tab 2: System Audit Logs Table */}
      {viewState === 'success' && activeTab === 'audit' && auditLogs.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">{tr('Thời gian', 'Timestamp')}</th>
                  <th className="px-4 py-3">{tr('Người thực hiện', 'Actor')}</th>
                  <th className="px-4 py-3">{tr('Module / Hành động', 'Module / Action')}</th>
                  <th className="px-4 py-3">{tr('Loại mục / ID & Phiên bản', 'Item Type / ID & Version')}</th>
                  <th className="px-4 py-3">IP</th>
                  <th className="px-4 py-3 text-right">{tr('Chi tiết', 'Details')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => {
                  const badge = ACTION_BADGE_META[log.actionType] ?? ACTION_BADGE_META.SYSTEM;
                  const isExpanded = expandedAuditId === log.id;
                  const canOpenHistory = Boolean(log.entityId && log.versionNo);
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600 align-top">
                        {formatDateTimeVN(log.createdAt)}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="text-xs font-medium text-slate-900">
                          {log.actorName ?? tr('Hệ thống', 'System')}
                        </div>
                        <div className="text-[11px] text-slate-500">{log.actorEmail ?? '-'}</div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                          >
                            {tr(badge.vi, badge.en)}
                          </span>
                          <span className="font-mono text-xs text-slate-700">
                            {log.moduleCode}:{log.action}
                          </span>
                        </div>
                        {isExpanded && (
                          <div className="mt-2.5 space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-semibold text-slate-700">
                                {tr('Dữ liệu trước & sau thao tác', 'Before & After Details')}
                              </span>
                              <button
                                type="button"
                                onClick={() => setShowAuditRawJson((v) => !v)}
                                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50"
                              >
                                {showAuditRawJson ? tr('Xem dạng bảng', 'Table view') : 'Raw JSON'}
                              </button>
                            </div>
                            {showAuditRawJson ? (
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <pre className="max-h-40 overflow-auto rounded bg-white p-2 font-mono text-[10px] text-slate-600">
                                  {tr('Trước:', 'Before:')}{' '}
                                  {JSON.stringify(log.oldValues ?? null, null, 2)}
                                </pre>
                                <pre className="max-h-40 overflow-auto rounded bg-white p-2 font-mono text-[10px] text-slate-600">
                                  {tr('Sau:', 'After:')}{' '}
                                  {JSON.stringify(log.newValues ?? null, null, 2)}
                                </pre>
                              </div>
                            ) : (
                              <AuditLogInlineTable
                                oldValues={log.oldValues}
                                newValues={log.newValues}
                                locale={locale}
                                tr={tr}
                              />
                            )}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600 align-top">
                        <div>
                          <span className="font-medium text-slate-800">
                            {getEntityTypeLabel(log.entityType, locale)}
                          </span>
                          <span className="ml-1 font-mono text-[11px] font-semibold text-blue-700">
                            {log.entityCode ?? (log.entityId ? `#${log.entityId}` : '')}
                          </span>
                          {log.entityCode && log.entityId && (
                            <span className="ml-1 font-mono text-[10px] text-slate-400">
                              #{log.entityId}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          {log.versionNo && (
                            <span className="inline-block rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-700">
                              {formatSharePointVersionNo(log.versionNo)}
                            </span>
                          )}
                          {latestOnly && (log.totalEvents ?? 1) > 1 && (
                            <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              {tr(`${log.totalEvents} bản ghi`, `${log.totalEvents} logs`)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-500 align-top">
                        {log.ipAddress ?? '-'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setExpandedAuditId(isExpanded ? null : log.id)}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {isExpanded ? tr('Thu gọn', 'Hide') : tr('Chi tiết', 'Details')}
                          </button>
                          {canOpenHistory && (
                            <button
                              type="button"
                              onClick={() =>
                                setDrawerTarget({
                                  entityType: log.entityType,
                                  entityId: log.entityId as string,
                                  title:
                                    log.entityCode ??
                                    `${getEntityTypeLabel(log.entityType, locale)} #${log.entityId}`,
                                  versionNo: latestOnly ? null : log.versionNo,
                                })
                              }
                              className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                            >
                              {tr('Lịch sử phiên bản', 'Version History')}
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
          {meta && meta.totalPages > 1 && (
            <PaginationFooter meta={meta} onPageChange={setPage} tr={tr} />
          )}
        </div>
      )}

      {/* Drawers & Modals */}
      {drawerTarget && (
        <EntityVersionHistoryDrawer
          isOpen={Boolean(drawerTarget)}
          onClose={() => setDrawerTarget(null)}
          entityType={drawerTarget.entityType}
          entityId={drawerTarget.entityId}
          title={drawerTarget.title}
          initialVersionNo={drawerTarget.versionNo ?? null}
        />
      )}

      <IntegrityCheckModal
        isOpen={isVerifyModalOpen}
        onClose={() => setIsVerifyModalOpen(false)}
        filters={{ moduleCode, entityType, dateFrom, dateTo }}
        onInspectEntity={(eType, eId) =>
          setDrawerTarget({ entityType: eType, entityId: eId })
        }
      />
    </div>
  );
}

function AuditLogInlineTable({
  oldValues,
  newValues,
  locale,
  tr,
}: {
  oldValues: unknown;
  newValues: unknown;
  locale: 'vi' | 'en';
  tr: (vi: string, en: string) => string;
}) {
  const beforeRows = flattenSnapshotToRows(oldValues);
  const afterRows = flattenSnapshotToRows(newValues);
  const beforeMap = new Map(beforeRows.map((r) => [r.path, r.value]));
  const afterMap = new Map(afterRows.map((r) => [r.path, r.value]));
  const paths = Array.from(new Set([...afterMap.keys(), ...beforeMap.keys()]));

  if (paths.length === 0) {
    return (
      <div className="py-2 text-[11px] italic text-slate-400">
        {tr('Không có dữ liệu chi tiết đi kèm.', 'No structured details recorded.')}
      </div>
    );
  }

  return (
    <div className="max-h-56 overflow-auto rounded border border-slate-200 bg-white">
      <table className="min-w-full divide-y divide-slate-100 text-[11px]">
        <thead className="bg-slate-50 text-[10px] font-semibold uppercase text-slate-500">
          <tr>
            <th className="px-2.5 py-1.5 text-left">{tr('Trường', 'Field')}</th>
            <th className="px-2.5 py-1.5 text-left">{tr('Trước', 'Before')}</th>
            <th className="px-2.5 py-1.5 text-left">{tr('Sau', 'After')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {paths.map((path) => {
            const b = formatFriendlyFieldValue(path, beforeMap.get(path), locale);
            const a = formatFriendlyFieldValue(path, afterMap.get(path), locale);
            const changed = b.text !== a.text;
            return (
              <tr key={path} className={changed ? 'bg-amber-50/30' : ''}>
                <td className="px-2.5 py-1 font-medium text-slate-700" title={path}>
                  {getFieldDisplayLabel(path, locale)}
                </td>
                <td className="px-2.5 py-1 text-slate-500 whitespace-pre-wrap break-words">
                  {b.text}
                </td>
                <td className="px-2.5 py-1 font-medium text-slate-800 whitespace-pre-wrap break-words">
                  {a.text}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PaginationFooter({
  meta,
  onPageChange,
  tr,
}: {
  meta: PaginationMeta;
  onPageChange: (nextPage: number) => void;
  tr: (vi: string, en: string) => string;
}) {
  return (
    <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
      <span>
        {tr(
          `Trang ${meta.page}/${meta.totalPages} (Tổng ${meta.total} bản ghi)`,
          `Page ${meta.page}/${meta.totalPages} (${meta.total} entries)`,
        )}
      </span>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={!meta.hasPrev}
          onClick={() => onPageChange(Math.max(1, meta.page - 1))}
          className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-50"
        >
          {tr('Trước', 'Previous')}
        </button>
        <button
          type="button"
          disabled={!meta.hasNext}
          onClick={() => onPageChange(meta.page + 1)}
          className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-50"
        >
          {tr('Sau', 'Next')}
        </button>
      </div>
    </div>
  );
}
