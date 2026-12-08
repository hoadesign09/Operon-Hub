'use client';

import { useState } from 'react';
import {
  IconAlertTriangle,
  IconShieldCheck,
  IconShieldOff,
  IconX,
} from '@tabler/icons-react';
import { Spinner } from '@/components/ui/Loading';
import { formatDateTimeVN } from '@/lib/portable/date-utils';
import { useActionLock } from '@/lib/portable/use-action-lock';
import { useI18n } from '@/shared/i18n/I18nContext';

interface VerifyIssueRow {
  entityType: string;
  entityId: string;
  entityCode: string | null;
  versionNo: number;
  issueType: 'VERSION_GAP' | 'CHAIN_BROKEN' | 'HASH_MISMATCH';
  expectedChecksum: string;
  actualChecksum: string;
}

interface BatchVerifyResponse {
  status: 'VERIFIED' | 'COMPROMISED';
  checkedEntities: number;
  checkedVersions: number;
  validVersions: number;
  compromisedVersions: number;
  issues: VerifyIssueRow[];
  verifiedAt: string;
}

interface IntegrityCheckModalProps {
  isOpen: boolean;
  onClose: () => void;
  filters: {
    moduleCode?: string;
    entityType?: string;
    dateFrom?: string;
    dateTo?: string;
  };
  onInspectEntity?: (entityType: string, entityId: string) => void;
}

export function IntegrityCheckModal({
  isOpen,
  onClose,
  filters,
  onInspectEntity,
}: IntegrityCheckModalProps) {
  const { tr } = useI18n();
  const { isLocked: isRunning, runLocked } = useActionLock();
  const [errorMessage, setErrorMessage] = useState('');
  const [result, setResult] = useState<BatchVerifyResponse | null>(null);

  if (!isOpen) {
    return null;
  }

  async function handleRunVerify() {
    await runLocked(async () => {
      setErrorMessage('');
      try {
        const res = await fetch('/api/v1/core/entity-versions/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            moduleCode: filters.moduleCode || null,
            entityType: filters.entityType || null,
            dateFrom: filters.dateFrom || null,
            dateTo: filters.dateTo || null,
            maxEntities: 250,
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: BatchVerifyResponse;
          error?: { message?: string };
        } | null;
        if (!res.ok || !json?.success || !json.data) {
          setErrorMessage(
            json?.error?.message ??
              tr('Không thể thực hiện kiểm tra toàn vẹn dữ liệu.', 'Unable to run integrity check.'),
          );
          return;
        }
        setResult(json.data);
      } catch {
        setErrorMessage(
          tr('Lỗi kết nối khi kiểm tra toàn vẹn.', 'Network error during integrity verification.'),
        );
      }
    }, 'verify');
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <IconShieldCheck size={20} className="text-blue-600" />
            <h3 className="text-base font-bold text-slate-900">
              {tr('Kiểm tra Toàn vẹn Dữ liệu (SHA-256)', 'Data Integrity Verification (SHA-256)')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label={tr('Đóng', 'Close')}
          >
            <IconX size={18} />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <p className="text-xs text-slate-600 leading-relaxed">
            {tr(
              'Hệ thống sẽ tính lại mã băm SHA-256 và đối chiếu chuỗi liên kết phiên bản (v1 → vN) nhằm phát hiện mọi dấu hiệu can thiệp trực tiếp vào cơ sở dữ liệu (HASH_MISMATCH, CHAIN_BROKEN, VERSION_GAP).',
              'The system recomputes SHA-256 hashes and validates version chain links (v1 → vN) to detect unauthorized database tampering (HASH_MISMATCH, CHAIN_BROKEN, VERSION_GAP).',
            )}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
            <div className="text-slate-600">
              <span className="font-semibold text-slate-800">{tr('Phạm vi quét:', 'Scan Scope:')}</span>{' '}
              {filters.moduleCode ? `Module=${filters.moduleCode}` : tr('Tất cả module', 'All modules')}
              {filters.entityType ? ` · ${filters.entityType}` : ''}
              {filters.dateFrom ? ` · ${tr('Từ', 'From')} ${filters.dateFrom}` : ''}
              {filters.dateTo ? ` · ${tr('Đến', 'To')} ${filters.dateTo}` : ''}
            </div>
            <button
              type="button"
              disabled={isRunning}
              aria-busy={isRunning || undefined}
              data-loading={isRunning ? 'true' : undefined}
              onClick={() => void handleRunVerify()}
              className="pg-btn-loading inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {isRunning ? <Spinner size="xs" tone="current" /> : <IconShieldCheck size={15} />}
              <span>
                {isRunning
                  ? tr('Đang quét chuỗi băm...', 'Verifying hash chains...')
                  : tr('Chạy kiểm tra ngay', 'Run Verification')}
              </span>
            </button>
          </div>

          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {errorMessage}
            </div>
          )}

          {result && (
            <div className="space-y-3">
              <div
                className={`flex items-center justify-between rounded-xl border p-4 ${
                  result.status === 'VERIFIED'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {result.status === 'VERIFIED' ? (
                    <IconShieldCheck size={24} className="text-emerald-600 shrink-0" />
                  ) : (
                    <IconShieldOff size={24} className="text-rose-600 shrink-0" />
                  )}
                  <div>
                    <div className="text-sm font-bold">
                      {result.status === 'VERIFIED'
                        ? tr('TOÀN VẸN 100% — Không phát hiện sai lệch', '100% VERIFIED — No tampering detected')
                        : tr('PHÁT HIỆN BẤT THƯỜNG DỮ LIỆU', 'COMPROMISED — Integrity anomalies detected')}
                    </div>
                    <div className="text-xs opacity-90">
                      {tr(
                        `Đã kiểm tra ${result.checkedEntities} đối tượng / ${result.checkedVersions} phiên bản lúc ${formatDateTimeVN(result.verifiedAt)}`,
                        `Verified ${result.checkedEntities} entities / ${result.checkedVersions} versions at ${formatDateTimeVN(result.verifiedAt)}`,
                      )}
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono text-xs font-bold">
                  {result.validVersions}/{result.checkedVersions} OK
                </div>
              </div>

              {result.issues.length > 0 && (
                <div className="max-h-60 overflow-auto rounded-xl border border-rose-200">
                  <table className="min-w-full divide-y divide-rose-100 text-left text-xs">
                    <thead className="bg-rose-50 font-semibold text-rose-700">
                      <tr>
                        <th className="px-3 py-2">{tr('Đối tượng', 'Entity')}</th>
                        <th className="px-3 py-2">{tr('Phiên bản', 'Ver')}</th>
                        <th className="px-3 py-2">{tr('Loại lỗi', 'Issue')}</th>
                        <th className="px-3 py-2">{tr('Đối soát', 'Inspect')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rose-100 bg-white">
                      {result.issues.map((issue, idx) => (
                        <tr key={`${issue.entityType}-${issue.entityId}-${issue.versionNo}-${idx}`}>
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-800">
                            {issue.entityCode ?? `${issue.entityType} #${issue.entityId}`}
                          </td>
                          <td className="px-3 py-2 font-mono font-semibold">v{issue.versionNo}</td>
                          <td className="px-3 py-2">
                            <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700">
                              <IconAlertTriangle size={12} />
                              {issue.issueType}
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            {onInspectEntity && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onInspectEntity(issue.entityType, issue.entityId);
                                }}
                                className="text-blue-600 hover:underline font-medium"
                              >
                                {tr('Xem chuỗi', 'Inspect')}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
