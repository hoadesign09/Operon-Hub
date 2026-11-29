'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowsDiff,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconChevronsDown,
  IconChevronsUp,
  IconCopy,
  IconEye,
  IconHistory,
  IconMaximize,
  IconMinimize,
  IconRefresh,
  IconSearch,
  IconShieldCheck,
  IconShieldOff,
  IconX,
} from '@tabler/icons-react';
import {
  VersionDiffViewer,
  type DiffFieldDto,
} from '@/components/audit/VersionDiffViewer';
import {
  flattenSnapshotToRows,
  formatFriendlyFieldValue,
  formatSharePointVersionNo,
  getEntityTypeLabel,
  getFieldDisplayLabel,
  isTechnicalField,
} from '@/components/audit/version-field-labels';
import { SkeletonListRows } from '@/components/ui/Skeleton';
import { formatDateTimeVN } from '@/lib/portable/date-utils';
import { useI18n } from '@/shared/i18n/I18nContext';

type VersionActionType = 'CREATE' | 'UPDATE' | 'CANCEL' | 'DELETE' | 'STATUS_CHANGE';
type ActiveViewTab = 'history' | 'compare' | 'integrity';

interface VersionItemDto {
  id: number;
  versionNo: number;
  actionType: VersionActionType;
  actionCode: string;
  actorId: number | null;
  actorName: string | null;
  actorEmail: string | null;
  changedFieldsCount: number;
  changeSummary: string | null;
  changeReason: string | null;
  diffFields: DiffFieldDto[];
  snapshotBefore: unknown;
  snapshotAfter: unknown;
  prevChecksum: string;
  checksumSha256: string;
  ipAddress: string | null;
  requestId: string | null;
  createdAt: string;
}

interface IntegrityIssueDto {
  versionNo: number;
  issueType: 'VERSION_GAP' | 'CHAIN_BROKEN' | 'HASH_MISMATCH';
  expectedChecksum: string;
  actualChecksum: string;
}

interface EntityHistoryPayload {
  entity: {
    entityType: string;
    entityId: string;
    entityCode: string | null;
    entityLabel: string | null;
    moduleCode: string | null;
    latestVersionNo: number;
    totalVersions: number;
  };
  integrity: {
    status: 'VERIFIED' | 'COMPROMISED';
    checkedVersions: number;
    validVersions: number;
    compromisedVersions: number;
    issues: IntegrityIssueDto[];
  };
  versions: VersionItemDto[];
}

interface CompareResultDto {
  fromVersion: { versionNo: number; actionCode: string; createdAt: string };
  toVersion: { versionNo: number; actionCode: string; createdAt: string };
  summary: { added: number; modified: number; removed: number; total: number };
  diffFields: DiffFieldDto[];
}

interface EntityVersionHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  entityType: string;
  entityId: string | number;
  title?: string;
  initialVersionNo?: number | null;
}

const ACTION_BADGE_MAP: Record<
  VersionActionType,
  { vi: string; en: string; cls: string }
> = {
  CREATE: {
    vi: 'Tạo mới',
    en: 'Created',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  },
  UPDATE: {
    vi: 'Chỉnh sửa',
    en: 'Modified',
    cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
  },
  CANCEL: {
    vi: 'Hủy bỏ',
    en: 'Cancelled',
    cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  },
  DELETE: {
    vi: 'Xóa',
    en: 'Deleted',
    cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
  },
  STATUS_CHANGE: {
    vi: 'Đổi trạng thái',
    en: 'Status Change',
    cls: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800',
  },
};

function getInitials(name: string | null): string {
  if (!name || !name.trim()) {
    return 'SY';
  }
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function getEffectiveDiffRows(
  ver: VersionItemDto,
  hideTechnical: boolean,
): DiffFieldDto[] {
  let source: DiffFieldDto[] = ver.diffFields;

  // Fallback for initial CREATE or DELETE snapshots if diffFields is empty
  if (source.length === 0 && ver.actionType === 'CREATE' && ver.snapshotAfter) {
    source = flattenSnapshotToRows(ver.snapshotAfter)
      .filter((r) => r.value !== null && r.value !== undefined && r.value !== '')
      .map((r) => ({
        path: r.path,
        kind: 'ADDED' as const,
        before: null,
        after: r.value,
      }));
  } else if (source.length === 0 && ver.actionType === 'DELETE' && ver.snapshotBefore) {
    source = flattenSnapshotToRows(ver.snapshotBefore)
      .filter((r) => r.value !== null && r.value !== undefined && r.value !== '')
      .map((r) => ({
        path: r.path,
        kind: 'REMOVED' as const,
        before: r.value,
        after: null,
      }));
  }

  if (!hideTechnical) {
    return source;
  }
  const filtered = source.filter((item) => !isTechnicalField(item.path));
  return filtered.length > 0 ? filtered : source;
}

export function EntityVersionHistoryDrawer({
  isOpen,
  onClose,
  entityType,
  entityId,
  title,
  initialVersionNo = null,
}: EntityVersionHistoryDrawerProps) {
  const { locale, tr } = useI18n();
  const [viewState, setViewState] = useState<'loading' | 'success' | 'error'>('loading');
  const [loadedKey, setLoadedKey] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [payload, setPayload] = useState<EntityHistoryPayload | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Dialog & SharePoint display controls
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveViewTab>('history');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [showOldAndNew, setShowOldAndNew] = useState(true);
  const [hideTechnical, setHideTechnical] = useState(true);
  const [collapsedVersions, setCollapsedVersions] = useState<Record<number, boolean>>({});
  const [inspectVersionNo, setInspectVersionNo] = useState<number | null>(null);
  const [copiedVersionHash, setCopiedVersionHash] = useState<number | null>(null);

  // Cross-version comparison state
  const [compareFrom, setCompareFrom] = useState<number | ''>('');
  const [compareTo, setCompareTo] = useState<number | ''>('');
  const [isComparing, setIsComparing] = useState(false);
  const [compareResult, setCompareResult] = useState<CompareResultDto | null>(null);
  const [compareError, setCompareError] = useState('');

  const requestKey = `${entityType}:${String(entityId)}:${reloadTick}`;
  const effectiveViewState = loadedKey === requestKey ? viewState : 'loading';

  useEffect(() => {
    if (!isOpen || !entityType || String(entityId).trim() === '') {
      return;
    }
    const controller = new AbortController();

    fetch(
      `/api/v1/core/entity-versions/${encodeURIComponent(entityType)}/${encodeURIComponent(String(entityId))}?limit=100`,
      { cache: 'no-store', signal: controller.signal },
    )
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: EntityHistoryPayload;
          error?: { message?: string };
        } | null;
        if (controller.signal.aborted) {
          return;
        }
        setCompareResult(null);
        setCompareError('');
        setInspectVersionNo(null);
        setActiveTab('history');
        setSearchKeyword('');

        if (!res.ok || !json?.success || !json.data) {
          setErrorMessage(
            json?.error?.message ??
              tr('Không thể tải lịch sử phiên bản.', 'Unable to load version history.'),
          );
          setLoadedKey(requestKey);
          setViewState('error');
          return;
        }
        setPayload(json.data);

        // SharePoint default: expand all versions when <= 15, otherwise expand top 10
        const nextCollapsed: Record<number, boolean> = {};
        if (json.data.versions.length > 15) {
          json.data.versions.forEach((v, idx) => {
            if (idx >= 10 && v.versionNo !== initialVersionNo) {
              nextCollapsed[v.versionNo] = true;
            }
          });
        }
        setCollapsedVersions(nextCollapsed);

        if (json.data.versions.length >= 2) {
          const newest = json.data.versions[0].versionNo;
          const prev = json.data.versions[1].versionNo;
          setCompareFrom(prev);
          setCompareTo(newest);
        } else {
          setCompareFrom('');
          setCompareTo('');
        }
        setErrorMessage('');
        setLoadedKey(requestKey);
        setViewState('success');
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setErrorMessage(
          tr('Lỗi kết nối khi tải lịch sử phiên bản.', 'Network error while loading version history.'),
        );
        setLoadedKey(requestKey);
        setViewState('error');
      });

    return () => controller.abort();
  }, [isOpen, entityType, entityId, reloadTick, requestKey, initialVersionNo, tr]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (inspectVersionNo !== null) {
          setInspectVersionNo(null);
          return;
        }
        onClose();
      }
    }
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose, inspectVersionNo]);

  const compromisedSet = useMemo(() => {
    const set = new Set<number>();
    payload?.integrity.issues.forEach((issue) => set.add(issue.versionNo));
    return set;
  }, [payload]);

  const versionMap = useMemo(() => {
    const map = new Map<number, VersionItemDto>();
    payload?.versions.forEach((v) => map.set(v.versionNo, v));
    return map;
  }, [payload]);

  const inspectedVersion = useMemo(
    () => (inspectVersionNo !== null ? versionMap.get(inspectVersionNo) ?? null : null),
    [inspectVersionNo, versionMap],
  );

  // Filter versions & their inline rows by searchKeyword
  const filteredVersions = useMemo(() => {
    if (!payload) return [];
    const kw = searchKeyword.trim().toLowerCase();
    return payload.versions
      .map((ver) => {
        const rows = getEffectiveDiffRows(ver, hideTechnical);
        if (!kw) {
          return { ver, rows };
        }
        const metaMatch =
          formatSharePointVersionNo(ver.versionNo).includes(kw) ||
          (ver.actorName ?? '').toLowerCase().includes(kw) ||
          (ver.actorEmail ?? '').toLowerCase().includes(kw) ||
          (ver.changeReason ?? '').toLowerCase().includes(kw) ||
          ver.actionCode.toLowerCase().includes(kw);

        const matchingRows = rows.filter((row) => {
          const label = getFieldDisplayLabel(row.path, locale).toLowerCase();
          const beforeText = formatFriendlyFieldValue(row.path, row.before, locale).text.toLowerCase();
          const afterText = formatFriendlyFieldValue(row.path, row.after, locale).text.toLowerCase();
          return (
            row.path.toLowerCase().includes(kw) ||
            label.includes(kw) ||
            beforeText.includes(kw) ||
            afterText.includes(kw)
          );
        });

        if (metaMatch) {
          return { ver, rows };
        }
        if (matchingRows.length > 0) {
          return { ver, rows: matchingRows };
        }
        return null;
      })
      .filter((entry): entry is { ver: VersionItemDto; rows: DiffFieldDto[] } => entry !== null);
  }, [payload, searchKeyword, hideTechnical, locale]);

  const areAllExpanded = useMemo(() => {
    if (filteredVersions.length === 0) return true;
    return filteredVersions.every(({ ver }) => !collapsedVersions[ver.versionNo]);
  }, [filteredVersions, collapsedVersions]);

  function toggleAllExpanded() {
    if (!payload) return;
    if (areAllExpanded) {
      const next: Record<number, boolean> = {};
      payload.versions.forEach((v) => {
        next[v.versionNo] = true;
      });
      setCollapsedVersions(next);
    } else {
      setCollapsedVersions({});
    }
  }

  function toggleSingleVersion(versionNo: number) {
    setCollapsedVersions((prev) => ({
      ...prev,
      [versionNo]: !prev[versionNo],
    }));
  }

  async function runCompareVersions(fromVer: number, toVer: number) {
    if (!fromVer || !toVer || fromVer === toVer) {
      setCompareError(
        tr('Vui lòng chọn 2 phiên bản khác nhau để so sánh.', 'Please select two distinct versions.'),
      );
      return;
    }
    setCompareFrom(fromVer);
    setCompareTo(toVer);
    setActiveTab('compare');
    setInspectVersionNo(null);
    setIsComparing(true);
    setCompareError('');
    try {
      const res = await fetch(
        `/api/v1/core/entity-versions/${encodeURIComponent(entityType)}/${encodeURIComponent(String(entityId))}/compare?from=${fromVer}&to=${toVer}`,
        { cache: 'no-store' },
      );
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: CompareResultDto;
        error?: { message?: string };
      } | null;
      if (!res.ok || !json?.success || !json.data) {
        setCompareError(
          json?.error?.message ??
            tr('Không thể so sánh hai phiên bản.', 'Unable to compare selected versions.'),
        );
        return;
      }
      setCompareResult(json.data);
    } catch {
      setCompareError(
        tr('Lỗi kết nối khi so sánh phiên bản.', 'Connection error while comparing versions.'),
      );
    } finally {
      setIsComparing(false);
    }
  }

  async function handleCopyChecksum(versionNo: number, checksum: string) {
    try {
      await navigator.clipboard.writeText(checksum);
      setCopiedVersionHash(versionNo);
      setTimeout(() => setCopiedVersionHash(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  }

  if (!isOpen) {
    return null;
  }

  const entityTypeDisplay = getEntityTypeLabel(entityType, locale);
  const compareFromSnap =
    compareResult && versionMap.get(compareResult.fromVersion.versionNo)
      ? versionMap.get(compareResult.fromVersion.versionNo)?.snapshotAfter ??
        versionMap.get(compareResult.fromVersion.versionNo)?.snapshotBefore
      : undefined;
  const compareToSnap =
    compareResult && versionMap.get(compareResult.toVersion.versionNo)
      ? versionMap.get(compareResult.toVersion.versionNo)?.snapshotAfter ??
        versionMap.get(compareResult.toVersion.versionNo)?.snapshotBefore
      : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2 sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={tr('Lịch sử Phiên bản', 'Version History')}
    >
      <div
        className={`flex flex-col border border-slate-300 bg-white shadow-2xl transition-all dark:border-slate-700 dark:bg-slate-900 ${
          isFullscreen
            ? 'h-[98vh] w-[99vw] rounded'
            : 'h-[90vh] w-[96vw] max-w-6xl rounded-md'
        }`}
      >
        {/* Top SharePoint-Style Dialog Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-5 py-3.5 dark:border-slate-700 dark:bg-slate-800/80">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <IconHistory size={20} className="text-blue-700 dark:text-blue-400 shrink-0" />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {tr('Lịch sử Phiên bản', 'Version History')}
              </h2>
              <span className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">
                {entityTypeDisplay}
              </span>
              {payload?.entity.entityCode ? (
                <span className="rounded bg-blue-50 px-2 py-0.5 font-mono text-xs font-bold text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                  {payload.entity.entityCode}
                </span>
              ) : (
                <span className="rounded bg-slate-200/80 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                  #{String(entityId)}
                </span>
              )}
              {effectiveViewState === 'success' && payload && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  ({payload.entity.totalVersions}{' '}
                  {tr('phiên bản', payload.entity.totalVersions === 1 ? 'version' : 'versions')})
                </span>
              )}
            </div>
            {(title || payload?.entity.entityLabel) && (
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 truncate">
                {title ?? payload?.entity.entityLabel}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {effectiveViewState === 'success' && payload && (
              <button
                type="button"
                onClick={() => {
                  setInspectVersionNo(null);
                  setActiveTab('integrity');
                }}
                title={tr('Xem chi tiết chuỗi chứng thực SHA-256', 'Inspect SHA-256 integrity chain')}
                className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  payload.integrity.status === 'VERIFIED'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                }`}
              >
                {payload.integrity.status === 'VERIFIED' ? (
                  <>
                    <IconShieldCheck size={14} />
                    <span>{tr('Toàn vẹn SHA-256', 'SHA-256 Verified')}</span>
                  </>
                ) : (
                  <>
                    <IconShieldOff size={14} />
                    <span>
                      {tr(
                        `Cảnh báo (${payload.integrity.issues.length})`,
                        `Tamper Alert (${payload.integrity.issues.length})`,
                      )}
                    </span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              disabled={effectiveViewState === 'loading'}
              className="rounded border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              title={tr('Tải lại', 'Reload')}
              aria-label={tr('Tải lại', 'Reload')}
            >
              <IconRefresh size={16} />
            </button>
            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              className="rounded border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              title={
                isFullscreen
                  ? tr('Thu gọn cửa sổ', 'Exit fullscreen')
                  : tr('Mở rộng toàn màn hình', 'Fullscreen')
              }
              aria-label={tr('Toàn màn hình', 'Toggle fullscreen')}
            >
              {isFullscreen ? <IconMinimize size={16} /> : <IconMaximize size={16} />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-rose-950/50"
              title={tr('Đóng (Esc)', 'Close (Esc)')}
              aria-label={tr('Đóng', 'Close')}
            >
              <IconX size={16} />
            </button>
          </div>
        </div>

        {/* SharePoint Command Bar (Tabs + Inline Filters) */}
        {effectiveViewState === 'success' && payload && payload.versions.length > 0 && (
          <div className="flex flex-col gap-2.5 border-b border-slate-200 bg-white px-5 py-2.5 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* View Mode Tabs */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setInspectVersionNo(null);
                    setActiveTab('history');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeTab === 'history' && inspectVersionNo === null
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <IconHistory size={14} />
                  <span>{tr('Bảng Lịch sử Phiên bản', 'Version History Table')}</span>
                </button>
                {payload.versions.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      setInspectVersionNo(null);
                      setActiveTab('compare');
                      if (!compareResult && compareFrom && compareTo && compareFrom !== compareTo) {
                        void runCompareVersions(Number(compareFrom), Number(compareTo));
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                      activeTab === 'compare'
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <IconArrowsDiff size={14} />
                    <span>{tr('So sánh 2 phiên bản', 'Compare Versions')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setInspectVersionNo(null);
                    setActiveTab('integrity');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeTab === 'integrity'
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <IconShieldCheck size={14} />
                  <span>{tr('Chuỗi chứng thực SHA-256', 'SHA-256 Chain')}</span>
                </button>
              </div>

              {/* Right-side Quick Controls for SharePoint Table */}
              {activeTab === 'history' && inspectVersionNo === null && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <div className="relative">
                    <IconSearch
                      size={14}
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="text"
                      value={searchKeyword}
                      onChange={(e) => setSearchKeyword(e.target.value)}
                      placeholder={tr('Lọc trường, giá trị, người sửa...', 'Filter field, value, user...')}
                      className="w-56 rounded border border-slate-300 bg-white py-1 pl-8 pr-2.5 text-xs text-slate-700 outline-none focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                    />
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 select-none cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showOldAndNew}
                      onChange={(e) => setShowOldAndNew(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    <span>{tr('Hiện cũ → mới', 'Show Old → New')}</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 select-none cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hideTechnical}
                      onChange={(e) => setHideTechnical(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    <span>{tr('Ẩn trường kỹ thuật', 'Hide system fields')}</span>
                  </label>
                  <button
                    type="button"
                    onClick={toggleAllExpanded}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {areAllExpanded ? (
                      <>
                        <IconChevronsUp size={14} />
                        <span>{tr('Thu gọn tất cả', 'Collapse all')}</span>
                      </>
                    ) : (
                      <>
                        <IconChevronsDown size={14} />
                        <span>{tr('Mở rộng tất cả', 'Expand all')}</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Integrity Warning Banner if Compromised */}
            {payload.integrity.status === 'COMPROMISED' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
                <div className="flex items-center gap-1.5 font-semibold">
                  <IconAlertTriangle size={15} className="shrink-0" />
                  <span>
                    {tr(
                      'Cảnh báo toàn vẹn dữ liệu: Phát hiện sai lệch chuỗi băm SHA-256 ở các phiên bản: ',
                      'Data Integrity Alert: SHA-256 mismatch detected at version(s): ',
                    )}
                    {payload.integrity.issues
                      .map((i) => `${formatSharePointVersionNo(i.versionNo)} (${i.issueType})`)
                      .join(', ')}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Main Scrollable Body */}
        <div className="flex-1 overflow-y-auto precision-scroll bg-white dark:bg-slate-900">
          {effectiveViewState === 'loading' && (
            <div className="p-5">
              <SkeletonListRows rows={6} />
            </div>
          )}

          {effectiveViewState === 'error' && (
            <div className="p-5">
              <div className="flex items-center justify-between rounded border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
                <span>{errorMessage}</span>
                <button
                  type="button"
                  onClick={() => setReloadTick((t) => t + 1)}
                  className="rounded border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 dark:bg-slate-800"
                >
                  {tr('Thử lại', 'Retry')}
                </button>
              </div>
            </div>
          )}

          {effectiveViewState === 'success' && payload && payload.versions.length === 0 && (
            <div className="m-5 rounded border border-dashed border-slate-300 py-16 text-center dark:border-slate-700">
              <IconHistory size={34} className="mx-auto text-slate-400" />
              <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                {tr(
                  'Chưa có lịch sử phiên bản nào được ghi nhận cho mục này.',
                  'No version history recorded for this item yet.',
                )}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {tr(
                  'Mọi thao tác tạo, chỉnh sửa, hủy hoặc xóa tiếp theo sẽ được lưu vết đầy đủ theo từng phiên bản.',
                  'Every create, edit, cancel, or delete action will be versioned automatically.',
                )}
              </p>
            </div>
          )}

          {/* SUB-VIEW A: SharePoint "View Item at Version X.0" (DispForm) */}
          {effectiveViewState === 'success' && payload && inspectedVersion && (
            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-blue-200 bg-blue-50/60 px-4 py-3 dark:border-blue-900/60 dark:bg-blue-950/30">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setInspectVersionNo(null)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <IconArrowLeft size={14} />
                    <span>{tr('Quay lại Lịch sử Phiên bản', 'Back to Version History')}</span>
                  </button>
                  <div className="text-xs">
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {tr(
                        `Phiếu dữ liệu tại Phiên bản ${formatSharePointVersionNo(inspectedVersion.versionNo)}`,
                        `Item Snapshot at Version ${formatSharePointVersionNo(inspectedVersion.versionNo)}`,
                      )}
                    </span>
                    <span className="ml-2 text-slate-600 dark:text-slate-300">
                      · {formatDateTimeVN(inspectedVersion.createdAt)} ·{' '}
                      {inspectedVersion.actorName ?? tr('Hệ thống', 'System')}
                    </span>
                  </div>
                </div>
                {inspectedVersion.versionNo > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      void runCompareVersions(
                        inspectedVersion.versionNo - 1,
                        inspectedVersion.versionNo,
                      )
                    }
                    className="inline-flex items-center gap-1 rounded border border-blue-300 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:bg-slate-800 dark:text-blue-300"
                  >
                    <IconArrowsDiff size={14} />
                    <span>
                      {tr(
                        `So sánh với ${formatSharePointVersionNo(inspectedVersion.versionNo - 1)}`,
                        `Compare with ${formatSharePointVersionNo(inspectedVersion.versionNo - 1)}`,
                      )}
                    </span>
                  </button>
                )}
              </div>

              <VersionDiffViewer
                diffFields={inspectedVersion.diffFields}
                snapshotBefore={inspectedVersion.snapshotBefore}
                snapshotAfter={inspectedVersion.snapshotAfter}
                defaultViewMode="form"
                hideTechnicalFields={hideTechnical}
                fromLabel={
                  inspectedVersion.versionNo > 1
                    ? tr(
                        `Trước (${formatSharePointVersionNo(inspectedVersion.versionNo - 1)})`,
                        `Before (${formatSharePointVersionNo(inspectedVersion.versionNo - 1)})`,
                      )
                    : tr('Trước', 'Before')
                }
                toLabel={tr(
                  `Sau (${formatSharePointVersionNo(inspectedVersion.versionNo)})`,
                  `After (${formatSharePointVersionNo(inspectedVersion.versionNo)})`,
                )}
                meta={{
                  versionNo: inspectedVersion.versionNo,
                  actionType: inspectedVersion.actionType,
                  actionCode: inspectedVersion.actionCode,
                  actorName: inspectedVersion.actorName,
                  actorEmail: inspectedVersion.actorEmail,
                  changeReason: inspectedVersion.changeReason,
                  ipAddress: inspectedVersion.ipAddress,
                  requestId: inspectedVersion.requestId,
                  prevChecksum: inspectedVersion.prevChecksum,
                  checksumSha256: inspectedVersion.checksumSha256,
                  createdAt: inspectedVersion.createdAt,
                  isCompromised: compromisedSet.has(inspectedVersion.versionNo),
                }}
              />
            </div>
          )}

          {/* SUB-VIEW B: SharePoint On-Premises Stacked Version History Grid (Default!) */}
          {effectiveViewState === 'success' &&
            payload &&
            payload.versions.length > 0 &&
            activeTab === 'history' &&
            inspectVersionNo === null && (
              <div>
                {filteredVersions.length === 0 ? (
                  <div className="px-6 py-14 text-center text-xs text-slate-500 dark:text-slate-400">
                    {tr(
                      `Không tìm thấy phiên bản hoặc trường thay đổi nào khớp với "${searchKeyword}".`,
                      `No versions or changed fields match "${searchKeyword}".`,
                    )}
                  </div>
                ) : (
                  <table className="min-w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-slate-300 bg-slate-100 text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <tr>
                        <th className="w-28 px-4 py-2.5 border-r border-slate-200 dark:border-slate-700">
                          {tr('Phiên bản', 'No.')}
                        </th>
                        <th className="w-60 px-4 py-2.5 border-r border-slate-200 dark:border-slate-700">
                          {tr('Thời điểm sửa', 'Modified')}
                        </th>
                        <th className="w-56 px-4 py-2.5 border-r border-slate-200 dark:border-slate-700">
                          {tr('Người thực hiện', 'Modified By')}
                        </th>
                        <th className="px-4 py-2.5">
                          {tr('Thao tác & Ghi chú thay đổi', 'Action & Comments')}
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                      {filteredVersions.map(({ ver, rows }) => {
                        const isLatest = ver.versionNo === payload.entity.latestVersionNo;
                        const isFocused = initialVersionNo === ver.versionNo;
                        const isCollapsed = Boolean(collapsedVersions[ver.versionNo]);
                        const isBad = compromisedSet.has(ver.versionNo);
                        const badge = ACTION_BADGE_MAP[ver.actionType];
                        const isInitialCreate = ver.actionType === 'CREATE';
                        const isDeleteAction = ver.actionType === 'DELETE';

                        return (
                          <Fragment key={ver.id}>
                            {/* SharePoint Version Header Row */}
                            <tr
                              className={`transition-colors ${
                                isBad
                                  ? 'bg-rose-50/70 dark:bg-rose-950/30'
                                  : isFocused
                                    ? 'bg-blue-50/80 dark:bg-blue-950/35'
                                    : isLatest
                                      ? 'bg-slate-50/90 dark:bg-slate-800/60'
                                      : 'bg-slate-50/40 hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              {/* Column 1: No. (e.g. 3.0) */}
                              <td className="px-4 py-3 align-top border-r border-slate-200/80 dark:border-slate-700/80">
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleSingleVersion(ver.versionNo)}
                                    className="rounded p-0.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700"
                                    aria-label={
                                      isCollapsed
                                        ? tr('Mở rộng chi tiết', 'Expand details')
                                        : tr('Thu gọn chi tiết', 'Collapse details')
                                    }
                                  >
                                    {isCollapsed ? (
                                      <IconChevronRight size={15} />
                                    ) : (
                                      <IconChevronDown size={15} />
                                    )}
                                  </button>
                                  <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                                    {formatSharePointVersionNo(ver.versionNo)}
                                  </span>
                                </div>
                                {isLatest && (
                                  <span className="mt-1 ml-5 inline-block rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800 dark:bg-blue-900/60 dark:text-blue-200">
                                    {tr('Hiện tại', 'Current')}
                                  </span>
                                )}
                                {isBad && (
                                  <span className="mt-1 ml-5 inline-block rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-900/60 dark:text-rose-200">
                                    TAMPERED
                                  </span>
                                )}
                              </td>

                              {/* Column 2: Modified Timestamp (Clickable like SharePoint) + Quick Actions */}
                              <td className="px-4 py-3 align-top border-r border-slate-200/80 dark:border-slate-700/80">
                                <button
                                  type="button"
                                  onClick={() => setInspectVersionNo(ver.versionNo)}
                                  className="font-semibold text-blue-700 hover:underline dark:text-blue-400 text-left"
                                  title={tr(
                                    'Nhấp để xem toàn bộ phiếu dữ liệu tại phiên bản này',
                                    'Click to view full item snapshot at this version',
                                  )}
                                >
                                  {formatDateTimeVN(ver.createdAt)}
                                </button>
                                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() => setInspectVersionNo(ver.versionNo)}
                                    className="inline-flex items-center gap-1 text-slate-600 hover:text-blue-700 dark:text-slate-400 dark:hover:text-blue-300"
                                  >
                                    <IconEye size={12} />
                                    <span>{tr('Xem bản đầy đủ', 'View')}</span>
                                  </button>
                                  {ver.versionNo > 1 && (
                                    <>
                                      <span className="text-slate-300 dark:text-slate-600">|</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void runCompareVersions(ver.versionNo - 1, ver.versionNo)
                                        }
                                        className="inline-flex items-center gap-1 text-slate-600 hover:text-blue-700 dark:text-slate-400 dark:hover:text-blue-300"
                                      >
                                        <IconArrowsDiff size={12} />
                                        <span>
                                          {tr(
                                            `So với ${formatSharePointVersionNo(ver.versionNo - 1)}`,
                                            `Diff ${formatSharePointVersionNo(ver.versionNo - 1)}`,
                                          )}
                                        </span>
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>

                              {/* Column 3: Modified By */}
                              <td className="px-4 py-3 align-top border-r border-slate-200/80 dark:border-slate-700/80">
                                <div className="flex items-start gap-2">
                                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                                    {getInitials(ver.actorName)}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                      {ver.actorName ?? tr('Hệ thống', 'System')}
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                      {ver.actorEmail ?? (ver.ipAddress ? `IP: ${ver.ipAddress}` : '—')}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {/* Column 4: Action Badge + Field Count + Comments / Reason */}
                              <td className="px-4 py-3 align-top">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                                  >
                                    {tr(badge.vi, badge.en)}
                                  </span>
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {isInitialCreate
                                      ? tr(
                                          `Khởi tạo ${rows.length} trường thông tin`,
                                          `Initialized ${rows.length} fields`,
                                        )
                                      : tr(
                                          `${rows.length} trường thay đổi`,
                                          `${rows.length} field(s) changed`,
                                        )}
                                  </span>
                                  <span
                                    className="ml-auto font-mono text-[10px] text-slate-400 dark:text-slate-500"
                                    title={`SHA-256: ${ver.checksumSha256}`}
                                  >
                                    #{ver.checksumSha256.slice(0, 8)}
                                  </span>
                                </div>
                                {ver.changeReason && (
                                  <div className="mt-1.5 rounded border-l-2 border-amber-400 bg-amber-50/70 px-2.5 py-1 text-xs text-slate-800 dark:border-amber-600 dark:bg-amber-950/30 dark:text-amber-100">
                                    <span className="font-semibold text-amber-800 dark:text-amber-300">
                                      {tr('Ghi chú / Lý do:', 'Comment:')}
                                    </span>{' '}
                                    {ver.changeReason}
                                  </div>
                                )}
                              </td>
                            </tr>

                            {/* SharePoint Signature Inline Field-Level Changes Sub-Row */}
                            {!isCollapsed && (
                              <tr className="bg-white dark:bg-slate-900">
                                {/* Vertical continuation gutter under No. column */}
                                <td className="border-r border-slate-200/80 bg-slate-50/30 dark:border-slate-700/80 dark:bg-slate-900/40" />

                                {/* Spans Modified + Modified By + Action/Comments just like SharePoint On-Premises! */}
                                <td colSpan={3} className="px-4 py-2.5">
                                  {rows.length === 0 ? (
                                    <div className="py-1 text-[11px] italic text-slate-400 dark:text-slate-500">
                                      {tr(
                                        'Không có thay đổi trường dữ liệu nghiệp vụ ở phiên bản này.',
                                        'No business field values changed in this version.',
                                      )}
                                    </div>
                                  ) : isInitialCreate || isDeleteAction || !showOldAndNew ? (
                                    /* Classic 2-column SharePoint Property List (for v1.0 Create, Delete, or compact mode) */
                                    <div className="overflow-hidden rounded border border-slate-200/90 dark:border-slate-700/80">
                                      <table className="min-w-full divide-y divide-slate-100 text-xs dark:divide-slate-800">
                                        <thead className="bg-slate-50/90 text-[10px] font-semibold uppercase text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                                          <tr>
                                            <th className="w-64 px-3 py-1.5 border-r border-slate-200/70 dark:border-slate-700/70">
                                              {tr('Trường thông tin', 'Field')}
                                            </th>
                                            <th className="px-3 py-1.5">
                                              {isInitialCreate
                                                ? tr('Giá trị khởi tạo', 'Initial Value')
                                                : isDeleteAction
                                                  ? tr('Giá trị trước khi xóa', 'Value Before Delete')
                                                  : tr(
                                                      `Giá trị mới (v${formatSharePointVersionNo(ver.versionNo)})`,
                                                      `New Value (v${formatSharePointVersionNo(ver.versionNo)})`,
                                                    )}
                                            </th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                          {rows.map((entry) => {
                                            const valToDisplay = isDeleteAction
                                              ? entry.before
                                              : entry.after;
                                            const formatted = formatFriendlyFieldValue(
                                              entry.path,
                                              valToDisplay,
                                              locale,
                                            );
                                            return (
                                              <tr
                                                key={`${ver.id}-${entry.path}`}
                                                className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                                              >
                                                <td
                                                  className="w-64 px-3 py-1.5 align-top font-medium text-slate-700 border-r border-slate-100 dark:border-slate-800 dark:text-slate-300"
                                                  title={entry.path}
                                                >
                                                  {getFieldDisplayLabel(entry.path, locale)}
                                                </td>
                                                <td
                                                  className={`px-3 py-1.5 align-top whitespace-pre-wrap break-words ${
                                                    isDeleteAction
                                                      ? 'text-rose-700 line-through dark:text-rose-300'
                                                      : formatted.isEmpty
                                                        ? 'italic text-slate-400 dark:text-slate-500'
                                                        : 'text-slate-900 dark:text-slate-100'
                                                  }`}
                                                  title={formatted.rawCode}
                                                >
                                                  {formatted.text}
                                                </td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    </div>
                                  ) : (
                                    /* Enhanced SharePoint 3-column Inline Diff (Field | Previous Value | New Value) */
                                    <div className="overflow-hidden rounded border border-slate-200/90 dark:border-slate-700/80">
                                      <table className="min-w-full divide-y divide-slate-100 text-xs dark:divide-slate-800">
                                        <thead className="bg-slate-50/90 text-[10px] font-semibold uppercase text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                                          <tr>
                                            <th className="w-60 px-3 py-1.5 border-r border-slate-200/70 dark:border-slate-700/70">
                                              {tr('Trường thay đổi', 'Changed Field')}
                                            </th>
                                            <th className="w-1/2 px-3 py-1.5 border-r border-slate-200/70 dark:border-slate-700/70">
                                              {ver.versionNo > 1
                                                ? tr(
                                                    `Giá trị trước (${formatSharePointVersionNo(ver.versionNo - 1)})`,
                                                    `Previous (${formatSharePointVersionNo(ver.versionNo - 1)})`,
                                                  )
                                                : tr('Giá trị trước', 'Previous Value')}
                                            </th>
                                            <th className="w-1/2 px-3 py-1.5">
                                              {tr(
                                                `Giá trị mới (${formatSharePointVersionNo(ver.versionNo)})`,
                                                `New Value (${formatSharePointVersionNo(ver.versionNo)})`,
                                              )}
                                            </th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                          {rows.map((entry) => {
                                            const beforeFmt = formatFriendlyFieldValue(
                                              entry.path,
                                              entry.before,
                                              locale,
                                            );
                                            const afterFmt = formatFriendlyFieldValue(
                                              entry.path,
                                              entry.after,
                                              locale,
                                            );
                                            const dotCls =
                                              entry.kind === 'ADDED'
                                                ? 'bg-emerald-500'
                                                : entry.kind === 'REMOVED'
                                                  ? 'bg-rose-500'
                                                  : 'bg-amber-500';
                                            return (
                                              <tr
                                                key={`${ver.id}-${entry.path}`}
                                                className="hover:bg-blue-50/25 dark:hover:bg-slate-800/40"
                                              >
                                                <td
                                                  className="px-3 py-1.5 align-top border-r border-slate-100 dark:border-slate-800"
                                                  title={entry.path}
                                                >
                                                  <div className="flex items-center gap-1.5">
                                                    <span
                                                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotCls}`}
                                                    />
                                                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                                                      {getFieldDisplayLabel(entry.path, locale)}
                                                    </span>
                                                  </div>
                                                </td>
                                                <td className="px-3 py-1.5 align-top border-r border-slate-100 dark:border-slate-800">
                                                  <div
                                                    className={`rounded px-1.5 py-0.5 whitespace-pre-wrap break-words ${
                                                      entry.kind === 'MODIFIED' ||
                                                      entry.kind === 'REMOVED'
                                                        ? 'bg-rose-50/75 text-rose-800 line-through decoration-rose-400/70 dark:bg-rose-950/30 dark:text-rose-300'
                                                        : 'italic text-slate-400 dark:text-slate-500'
                                                    }`}
                                                    title={beforeFmt.rawCode}
                                                  >
                                                    {beforeFmt.text}
                                                  </div>
                                                </td>
                                                <td className="px-3 py-1.5 align-top">
                                                  <div
                                                    className={`rounded px-1.5 py-0.5 whitespace-pre-wrap break-words ${
                                                      entry.kind === 'MODIFIED' ||
                                                      entry.kind === 'ADDED'
                                                        ? 'bg-emerald-50/80 font-medium text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                                                        : 'italic text-slate-400 dark:text-slate-500'
                                                    }`}
                                                    title={afterFmt.rawCode}
                                                  >
                                                    {afterFmt.text}
                                                  </div>
                                                </td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}

          {/* SUB-VIEW C: Side-by-Side Compare Any Two Versions */}
          {effectiveViewState === 'success' &&
            payload &&
            activeTab === 'compare' &&
            inspectVersionNo === null && (
              <div className="p-5 space-y-4">
                <div className="flex flex-wrap items-center gap-2.5 rounded border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-slate-700 dark:bg-slate-800/60">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                    <IconArrowsDiff size={16} className="text-blue-600 dark:text-blue-400" />
                    {tr('Chọn 2 phiên bản cần đối chiếu:', 'Compare two versions:')}
                  </span>
                  <select
                    value={compareFrom}
                    onChange={(e) => setCompareFrom(e.target.value ? Number(e.target.value) : '')}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                  >
                    {payload.versions.map((v) => (
                      <option key={`from-${v.versionNo}`} value={v.versionNo}>
                        {formatSharePointVersionNo(v.versionNo)} —{' '}
                        {formatDateTimeVN(v.createdAt)} (
                        {tr(ACTION_BADGE_MAP[v.actionType].vi, ACTION_BADGE_MAP[v.actionType].en)})
                      </option>
                    ))}
                  </select>
                  <span className="font-semibold text-slate-400">→</span>
                  <select
                    value={compareTo}
                    onChange={(e) => setCompareTo(e.target.value ? Number(e.target.value) : '')}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                  >
                    {payload.versions.map((v) => (
                      <option key={`to-${v.versionNo}`} value={v.versionNo}>
                        {formatSharePointVersionNo(v.versionNo)} —{' '}
                        {formatDateTimeVN(v.createdAt)} (
                        {tr(ACTION_BADGE_MAP[v.actionType].vi, ACTION_BADGE_MAP[v.actionType].en)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={isComparing || !compareFrom || !compareTo || compareFrom === compareTo}
                    onClick={() => void runCompareVersions(Number(compareFrom), Number(compareTo))}
                    className="rounded bg-blue-600 px-3.5 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {isComparing
                      ? tr('Đang đối chiếu...', 'Comparing...')
                      : tr('Đối chiếu ngay', 'Compare')}
                  </button>
                  {compareError && (
                    <span className="font-medium text-rose-600 dark:text-rose-400">{compareError}</span>
                  )}
                </div>

                {isComparing && <SkeletonListRows rows={5} />}

                {!isComparing && compareResult && (
                  <VersionDiffViewer
                    diffFields={compareResult.diffFields}
                    snapshotBefore={compareFromSnap}
                    snapshotAfter={compareToSnap}
                    hideTechnicalFields={hideTechnical}
                    fromLabel={tr(
                      `Phiên bản ${formatSharePointVersionNo(compareResult.fromVersion.versionNo)}`,
                      `Version ${formatSharePointVersionNo(compareResult.fromVersion.versionNo)}`,
                    )}
                    toLabel={tr(
                      `Phiên bản ${formatSharePointVersionNo(compareResult.toVersion.versionNo)}`,
                      `Version ${formatSharePointVersionNo(compareResult.toVersion.versionNo)}`,
                    )}
                    compareLabel={tr(
                      `Đối chiếu ${formatSharePointVersionNo(compareResult.fromVersion.versionNo)} → ${formatSharePointVersionNo(compareResult.toVersion.versionNo)} (${compareResult.summary.total} khác biệt: +${compareResult.summary.added} mới / ~${compareResult.summary.modified} sửa / -${compareResult.summary.removed} xóa)`,
                      `Compare ${formatSharePointVersionNo(compareResult.fromVersion.versionNo)} → ${formatSharePointVersionNo(compareResult.toVersion.versionNo)} (${compareResult.summary.total} diffs: +${compareResult.summary.added} / ~${compareResult.summary.modified} / -${compareResult.summary.removed})`,
                    )}
                  />
                )}
              </div>
            )}

          {/* SUB-VIEW D: Cryptographic SHA-256 Chain Proof Table */}
          {effectiveViewState === 'success' &&
            payload &&
            activeTab === 'integrity' &&
            inspectVersionNo === null && (
              <div className="p-5 space-y-4">
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 rounded border p-4 text-xs ${
                    payload.integrity.status === 'VERIFIED'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/35 dark:text-emerald-200'
                      : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/35 dark:text-rose-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {payload.integrity.status === 'VERIFIED' ? (
                      <IconShieldCheck size={22} className="text-emerald-600 shrink-0" />
                    ) : (
                      <IconShieldOff size={22} className="text-rose-600 shrink-0" />
                    )}
                    <div>
                      <div className="text-sm font-bold">
                        {payload.integrity.status === 'VERIFIED'
                          ? tr(
                              'Chuỗi phiên bản toàn vẹn 100% — Không phát hiện can thiệp dữ liệu',
                              '100% Verified Hash Chain — No tampering detected',
                            )
                          : tr(
                              'Phát hiện bất thường chuỗi băm SHA-256!',
                              'Tampering detected in SHA-256 hash chain!',
                            )}
                      </div>
                      <div className="opacity-85">
                        {tr(
                          `Hợp lệ ${payload.integrity.validVersions}/${payload.integrity.checkedVersions} phiên bản liên kết chặt từ v1.0 đến v${formatSharePointVersionNo(payload.entity.latestVersionNo)}.`,
                          `Validated ${payload.integrity.validVersions}/${payload.integrity.checkedVersions} chained versions from v1.0 to v${formatSharePointVersionNo(payload.entity.latestVersionNo)}.`,
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto rounded border border-slate-200 dark:border-slate-700">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-700">
                    <thead className="bg-slate-100 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <tr>
                        <th className="px-3 py-2">{tr('Phiên bản', 'No.')}</th>
                        <th className="px-3 py-2">{tr('Thời gian / IP', 'Timestamp / IP')}</th>
                        <th className="px-3 py-2">{tr('Mã sự kiện', 'Event Code')}</th>
                        <th className="px-3 py-2">{tr('Mã băm SHA-256', 'SHA-256 Checksum')}</th>
                        <th className="px-3 py-2">{tr('Trạng thái', 'Integrity')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {payload.versions.map((ver) => {
                        const isBad = compromisedSet.has(ver.versionNo);
                        return (
                          <tr key={`chain-${ver.id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="px-3 py-2 font-mono font-bold text-slate-900 dark:text-slate-100">
                              {formatSharePointVersionNo(ver.versionNo)}
                            </td>
                            <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                              <div>{formatDateTimeVN(ver.createdAt)}</div>
                              <div className="font-mono text-[10px] text-slate-400">
                                {ver.ipAddress ?? '—'}
                              </div>
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                              {ver.actionCode}
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
                                  {ver.checksumSha256}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyChecksum(ver.versionNo, ver.checksumSha256)}
                                  className="shrink-0 rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                                  title={tr('Sao chép SHA-256', 'Copy SHA-256')}
                                >
                                  {copiedVersionHash === ver.versionNo ? (
                                    <IconCheck size={12} className="text-emerald-600" />
                                  ) : (
                                    <IconCopy size={12} />
                                  )}
                                </button>
                              </div>
                              <div className="mt-0.5 font-mono text-[10px] text-slate-400 truncate max-w-md">
                                prev: {ver.prevChecksum}
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              {isBad ? (
                                <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                                  <IconShieldOff size={12} />
                                  {tr('Sai lệch', 'Tampered')}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                                  <IconShieldCheck size={12} />
                                  {tr('Hợp lệ', 'Valid')}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
        </div>

        {/* Footer Bar */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/80 px-5 py-2.5 text-[11px] text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400">
          <span>
            {tr(
              'Mẹo: Nhấp trực tiếp vào thời điểm sửa (Modified) của bất kỳ phiên bản nào để xem toàn bộ phiếu dữ liệu tại thời điểm đó.',
              'Tip: Click any version timestamp to open the complete read-only item form as it existed at that point in time.',
            )}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-slate-300 bg-white px-3.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          >
            {tr('Đóng', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
}
