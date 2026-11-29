'use client';

import { useMemo, useState } from 'react';
import {
  IconCheck,
  IconCode,
  IconCopy,
  IconFileDescription,
  IconListDetails,
  IconShieldCheck,
  IconShieldOff,
} from '@tabler/icons-react';
import {
  flattenSnapshotToRows,
  formatFriendlyFieldValue,
  formatSharePointVersionNo,
  getFieldDisplayLabel,
  isTechnicalField,
} from '@/components/audit/version-field-labels';
import { formatDateTimeVN } from '@/lib/portable/date-utils';
import { useI18n } from '@/shared/i18n/I18nContext';

export interface DiffFieldDto {
  path: string;
  kind: 'ADDED' | 'MODIFIED' | 'REMOVED';
  before: unknown;
  after: unknown;
}

export interface VersionViewerMeta {
  versionNo: number;
  actionType: 'CREATE' | 'UPDATE' | 'CANCEL' | 'DELETE' | 'STATUS_CHANGE';
  actionCode: string;
  actorName: string | null;
  actorEmail: string | null;
  changeReason: string | null;
  ipAddress: string | null;
  requestId?: string | null;
  prevChecksum: string;
  checksumSha256: string;
  createdAt: string;
  isCompromised?: boolean;
}

interface VersionDiffViewerProps {
  diffFields: readonly DiffFieldDto[];
  snapshotBefore?: unknown;
  snapshotAfter?: unknown;
  meta?: VersionViewerMeta | null;
  compareLabel?: string | null;
  fromLabel?: string;
  toLabel?: string;
  defaultViewMode?: 'diff' | 'form' | 'json';
  hideTechnicalFields?: boolean;
}

export function VersionDiffViewer({
  diffFields,
  snapshotBefore,
  snapshotAfter,
  meta,
  compareLabel,
  fromLabel,
  toLabel,
  defaultViewMode = 'diff',
  hideTechnicalFields = true,
}: VersionDiffViewerProps) {
  const { locale, tr } = useI18n();
  const [viewMode, setViewMode] = useState<'diff' | 'form' | 'json'>(defaultViewMode);
  const [showUnchangedInDiff, setShowUnchangedInDiff] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const hasSnapshots = snapshotBefore !== undefined || snapshotAfter !== undefined;
  const activeSnapshot = snapshotAfter ?? snapshotBefore ?? null;

  const changedPathSet = useMemo(() => {
    const set = new Set<string>();
    diffFields.forEach((d) => set.add(d.path));
    return set;
  }, [diffFields]);

  const visibleDiffFields = useMemo(() => {
    if (!hideTechnicalFields) {
      return diffFields;
    }
    const businessOnly = diffFields.filter((entry) => !isTechnicalField(entry.path));
    return businessOnly.length > 0 ? businessOnly : diffFields;
  }, [diffFields, hideTechnicalFields]);

  // Combined rows when user enables "Show unchanged fields" in Compare/Diff view
  const combinedCompareRows = useMemo(() => {
    if (!showUnchangedInDiff || !hasSnapshots) {
      return visibleDiffFields.map((entry) => ({
        path: entry.path,
        kind: entry.kind as 'ADDED' | 'MODIFIED' | 'REMOVED' | 'UNCHANGED',
        before: entry.before,
        after: entry.after,
      }));
    }

    const beforeRows = flattenSnapshotToRows(snapshotBefore);
    const afterRows = flattenSnapshotToRows(snapshotAfter);
    const beforeMap = new Map<string, unknown>(beforeRows.map((r) => [r.path, r.value]));
    const afterMap = new Map<string, unknown>(afterRows.map((r) => [r.path, r.value]));
    const diffMap = new Map<string, DiffFieldDto>(diffFields.map((d) => [d.path, d]));

    const orderedPaths: string[] = [];
    const seen = new Set<string>();
    const addPath = (p: string) => {
      if (hideTechnicalFields && isTechnicalField(p)) return;
      if (!seen.has(p)) {
        seen.add(p);
        orderedPaths.push(p);
      }
    };

    diffFields.forEach((d) => addPath(d.path));
    afterRows.forEach((r) => addPath(r.path));
    beforeRows.forEach((r) => addPath(r.path));

    return orderedPaths.map((path) => {
      const diff = diffMap.get(path);
      if (diff) {
        return {
          path,
          kind: diff.kind as 'ADDED' | 'MODIFIED' | 'REMOVED' | 'UNCHANGED',
          before: diff.before,
          after: diff.after,
        };
      }
      return {
        path,
        kind: 'UNCHANGED' as const,
        before: beforeMap.get(path),
        after: afterMap.get(path),
      };
    });
  }, [showUnchangedInDiff, hasSnapshots, visibleDiffFields, snapshotBefore, snapshotAfter, diffFields, hideTechnicalFields]);

  // Flattened Display Form rows (SharePoint DispForm style)
  const displayFormRows = useMemo(() => {
    const raw = flattenSnapshotToRows(activeSnapshot);
    const filtered = hideTechnicalFields ? raw.filter((r) => !isTechnicalField(r.path)) : raw;
    return filtered.length > 0 ? filtered : raw;
  }, [activeSnapshot, hideTechnicalFields]);

  async function handleCopyText(text: string, target: 'hash' | 'json') {
    try {
      await navigator.clipboard.writeText(text);
      if (target === 'hash') {
        setCopiedHash(true);
        setTimeout(() => setCopiedHash(false), 1800);
      } else {
        setCopiedJson(true);
        setTimeout(() => setCopiedJson(false), 1800);
      }
    } catch {
      // Clipboard API may be blocked in insecure context
    }
  }

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          {compareLabel ??
            tr('Chi tiết đối chiếu theo từng trường thông tin', 'Field-by-field comparison')}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewMode === 'diff' && hasSnapshots && (
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 select-none cursor-pointer">
              <input
                type="checkbox"
                checked={showUnchangedInDiff}
                onChange={(e) => setShowUnchangedInDiff(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300"
              />
              <span>{tr('Hiện cả trường không đổi', 'Show unchanged fields')}</span>
            </label>
          )}

          {hasSnapshots && (
            <div className="inline-flex rounded border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800/60">
              <button
                type="button"
                onClick={() => setViewMode('diff')}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium transition-colors ${
                  viewMode === 'diff'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <IconListDetails size={14} />
                <span>{tr('Đối chiếu thay đổi', 'Changes')}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('form')}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium transition-colors ${
                  viewMode === 'form'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <IconFileDescription size={14} />
                <span>{tr('Phiếu dữ liệu đầy đủ', 'Display Form')}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('json')}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium transition-colors ${
                  viewMode === 'json'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <IconCode size={14} />
                <span>JSON</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mode 1: Field-by-field comparison table */}
      {viewMode === 'diff' && (
        <div className="overflow-hidden rounded border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
          {combinedCompareRows.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {tr(
                'Không có sự khác biệt dữ liệu giữa hai phiên bản đã chọn.',
                'No field differences detected between the selected versions.',
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-700">
                <thead className="bg-slate-100/90 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <tr>
                    <th className="w-60 px-3 py-2.5 border-r border-slate-200 dark:border-slate-700">
                      {tr('Trường thông tin', 'Column / Field')}
                    </th>
                    <th className="px-3 py-2.5 border-r border-slate-200 dark:border-slate-700">
                      {fromLabel ?? tr('Giá trị trước', 'Previous Value')}
                    </th>
                    <th className="px-3 py-2.5">
                      {toLabel ?? tr('Giá trị sau', 'New Value')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 align-top dark:divide-slate-800">
                  {combinedCompareRows.map((entry) => {
                    const beforeFormatted = formatFriendlyFieldValue(entry.path, entry.before, locale);
                    const afterFormatted = formatFriendlyFieldValue(entry.path, entry.after, locale);
                    const displayLabel = getFieldDisplayLabel(entry.path, locale);

                    const kindMeta =
                      entry.kind === 'ADDED'
                        ? {
                            label: tr('Mới', 'Added'),
                            cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
                          }
                        : entry.kind === 'REMOVED'
                          ? {
                              label: tr('Đã xóa', 'Removed'),
                              cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
                            }
                          : entry.kind === 'MODIFIED'
                            ? {
                                label: tr('Thay đổi', 'Changed'),
                                cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
                              }
                            : {
                                label: tr('Giữ nguyên', 'Unchanged'),
                                cls: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
                              };

                    return (
                      <tr
                        key={entry.path}
                        className={
                          entry.kind === 'UNCHANGED'
                            ? 'bg-slate-50/40 text-slate-500 dark:bg-slate-900/50 dark:text-slate-400'
                            : 'hover:bg-blue-50/30 dark:hover:bg-slate-800/60'
                        }
                      >
                        <td className="px-3 py-2 border-r border-slate-100 dark:border-slate-800">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-800 dark:text-slate-100">
                                {displayLabel}
                              </div>
                              <div className="font-mono text-[10px] text-slate-400 dark:text-slate-500 break-all">
                                {entry.path}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium ${kindMeta.cls}`}
                            >
                              {kindMeta.label}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2 border-r border-slate-100 dark:border-slate-800">
                          <div
                            className={`rounded px-2 py-1 whitespace-pre-wrap break-words ${
                              entry.kind === 'REMOVED' || entry.kind === 'MODIFIED'
                                ? 'bg-rose-50/80 text-rose-800 line-through decoration-rose-400/70 dark:bg-rose-950/35 dark:text-rose-300'
                                : beforeFormatted.isEmpty
                                  ? 'italic text-slate-400 dark:text-slate-500'
                                  : 'text-slate-600 dark:text-slate-300'
                            }`}
                            title={beforeFormatted.rawCode}
                          >
                            {beforeFormatted.text}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div
                            className={`rounded px-2 py-1 whitespace-pre-wrap break-words ${
                              entry.kind === 'ADDED' || entry.kind === 'MODIFIED'
                                ? 'bg-emerald-50/80 font-medium text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200'
                                : afterFormatted.isEmpty
                                  ? 'italic text-slate-400 dark:text-slate-500'
                                  : 'text-slate-700 dark:text-slate-200'
                            }`}
                            title={afterFormatted.rawCode}
                          >
                            {afterFormatted.text}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Mode 2: SharePoint-style Display Form (2-column Property Sheet at this exact version) */}
      {viewMode === 'form' && (
        <div className="overflow-hidden rounded border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
          {displayFormRows.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {tr('Không có dữ liệu ảnh chụp ở phiên bản này.', 'No snapshot properties recorded for this version.')}
            </div>
          ) : (
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-700">
              <thead className="bg-slate-100/90 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <tr>
                  <th className="w-64 px-3.5 py-2 border-r border-slate-200 dark:border-slate-700">
                    {tr('Tên trường', 'Field Name')}
                  </th>
                  <th className="px-3.5 py-2">
                    {meta
                      ? tr(
                          `Giá trị tại phiên bản ${formatSharePointVersionNo(meta.versionNo)}`,
                          `Value at Version ${formatSharePointVersionNo(meta.versionNo)}`,
                        )
                      : tr('Giá trị lưu trữ', 'Stored Value')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {displayFormRows.map((row) => {
                  const formatted = formatFriendlyFieldValue(row.path, row.value, locale);
                  const wasChangedHere = changedPathSet.has(row.path);
                  return (
                    <tr
                      key={row.path}
                      className={
                        wasChangedHere
                          ? 'bg-blue-50/50 dark:bg-blue-950/25'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }
                    >
                      <td className="px-3.5 py-2 border-r border-slate-100 dark:border-slate-800 align-top">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {getFieldDisplayLabel(row.path, locale)}
                          </span>
                          {wasChangedHere && (
                            <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-900/60 dark:text-blue-300">
                              {tr('Đổi tại bản này', 'Modified')}
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                          {row.path}
                        </div>
                      </td>
                      <td className="px-3.5 py-2 align-top">
                        <div
                          className={`whitespace-pre-wrap break-words ${
                            formatted.isEmpty
                              ? 'italic text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                          title={formatted.rawCode}
                        >
                          {formatted.text}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Mode 3: Raw JSON */}
      {viewMode === 'json' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                handleCopyText(
                  JSON.stringify({ before: snapshotBefore ?? null, after: snapshotAfter ?? null }, null, 2),
                  'json',
                )
              }
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {copiedJson ? <IconCheck size={14} className="text-emerald-600" /> : <IconCopy size={14} />}
              <span>
                {copiedJson
                  ? tr('Đã sao chép JSON', 'JSON copied')
                  : tr('Sao chép JSON', 'Copy JSON')}
              </span>
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="rounded border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
              <div className="mb-1.5 text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                {tr('Ảnh chụp trước (snapshot_before)', 'Snapshot Before')}
              </div>
              <pre className="max-h-72 overflow-auto rounded bg-white p-2.5 font-mono text-[11px] text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                {JSON.stringify(snapshotBefore ?? null, null, 2)}
              </pre>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
              <div className="mb-1.5 text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                {tr('Ảnh chụp sau (snapshot_after)', 'Snapshot After')}
              </div>
              <pre className="max-h-72 overflow-auto rounded bg-white p-2.5 font-mono text-[11px] text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                {JSON.stringify(snapshotAfter ?? null, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Compact SHA-256 Cryptographic Proof Footer */}
      {meta && (
        <div className="rounded border border-slate-200 bg-slate-50/80 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/40">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-700">
            <div className="flex items-center gap-1.5 font-semibold">
              {meta.isCompromised ? (
                <>
                  <IconShieldOff size={15} className="text-rose-600" />
                  <span className="text-rose-700 dark:text-rose-300">
                    {tr('Cảnh báo: Sai lệch mã băm SHA-256', 'Warning: SHA-256 mismatch detected')}
                  </span>
                </>
              ) : (
                <>
                  <IconShieldCheck size={15} className="text-emerald-600" />
                  <span className="text-emerald-700 dark:text-emerald-300">
                    {tr('Chứng thực toàn vẹn SHA-256 hợp lệ', 'SHA-256 integrity verified')}
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => handleCopyText(meta.checksumSha256, 'hash')}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              {copiedHash ? <IconCheck size={13} className="text-emerald-600" /> : <IconCopy size={13} />}
              <span>
                {copiedHash
                  ? tr('Đã sao chép mã băm', 'Hash copied')
                  : tr('Sao chép SHA-256', 'Copy SHA-256')}
              </span>
            </button>
          </div>
          <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
            <div>
              <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr('Phiên bản & Mã sự kiện', 'Version & Event Code')}
              </dt>
              <dd className="font-mono font-medium text-slate-800 dark:text-slate-200">
                {formatSharePointVersionNo(meta.versionNo)} · {meta.actionCode}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr('Thời điểm & IP', 'Timestamp & IP')}
              </dt>
              <dd className="text-slate-800 dark:text-slate-200">
                {formatDateTimeVN(meta.createdAt)} · {meta.ipAddress ?? '—'}
              </dd>
            </div>
            {meta.changeReason && (
              <div className="sm:col-span-2">
                <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                  {tr('Ghi chú / Lý do thay đổi', 'Comments / Change Reason')}
                </dt>
                <dd className="text-slate-800 dark:text-slate-200">{meta.changeReason}</dd>
              </div>
            )}
            <div className="sm:col-span-2">
              <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr('Mã băm SHA-256 hiện tại', 'Current SHA-256')}
              </dt>
              <dd className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all">
                {meta.checksumSha256}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr('Liên kết phiên bản trước', 'Previous Checksum')}
              </dt>
              <dd className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                {meta.prevChecksum}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
