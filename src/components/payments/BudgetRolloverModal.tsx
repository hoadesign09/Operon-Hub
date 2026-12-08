'use client';

import { useState, type FormEvent } from 'react';
import { IconAlertTriangle, IconArrowsTransferUp, IconCheck, IconX } from '@tabler/icons-react';
import { LoadingButton } from '@/components/ui/Loading';
import { formatVND } from '@/lib/portable/currency-utils';
import { useActionLock } from '@/lib/portable/use-action-lock';
import type { BudgetRolloverResult } from '@/modules/payments/budgets.service';
import { useI18n } from '@/shared/i18n/I18nContext';

interface BudgetRolloverModalProps {
  defaultSourceYear: number;
  selectedBranchId: number | null;
  onClose: () => void;
  onCompleted: (targetYear: number) => void;
}

type AllocationMode = 'SAME_ALLOCATION' | 'CARRY_OVER_ONLY' | 'ALLOCATION_PLUS_CARRY_OVER';

export function BudgetRolloverModal({
  defaultSourceYear,
  selectedBranchId,
  onClose,
  onCompleted,
}: BudgetRolloverModalProps) {
  const { tr } = useI18n();
  const { runLocked, isKeyLocked } = useActionLock();

  const [sourceYear, setSourceYear] = useState(defaultSourceYear);
  const [targetYear, setTargetYear] = useState(defaultSourceYear + 1);
  const [allocationMode, setAllocationMode] = useState<AllocationMode>('SAME_ALLOCATION');
  const [carryOverRemaining, setCarryOverRemaining] = useState(false);
  const [closeSourceBudgets, setCloseSourceBudgets] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<BudgetRolloverResult | null>(null);

  const isBusy = isKeyLocked('budget-rollover');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    await runLocked(async () => {
      try {
        const res = await fetch('/api/v1/payments/budgets/rollover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceYear,
            targetYear,
            branchId: selectedBranchId ?? null,
            allocationMode,
            carryOverRemaining,
            closeSourceBudgets,
          }),
        });
        const json = (await res.json()) as {
          success: boolean;
          data?: BudgetRolloverResult;
          error?: { message?: string };
        };
        if (!res.ok || !json.success || !json.data) {
          setErrorMsg(
            json.error?.message ??
              tr('Không thể kết chuyển ngân sách sang năm mới.', 'Failed to rollover budgets.'),
          );
          return;
        }
        setResult(json.data);
        onCompleted(json.data.targetYear);
      } catch {
        setErrorMsg(
          tr(
            'Lỗi kết nối máy chủ khi kết chuyển ngân sách.',
            'Server connection error while rolling over budgets.',
          ),
        );
      }
    }, 'budget-rollover');
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <IconArrowsTransferUp size={20} className="text-blue-600" />
            <h3 className="text-base font-semibold text-slate-900">
              {tr('Nhân bản & Kết chuyển Ngân sách sang năm mới', 'Clone & Rollover Budgets to New Year')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label={tr('Đóng', 'Close')}
          >
            <IconX size={18} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6">
          <p className="text-xs text-slate-600">
            {tr(
              'Nhân bản các quỹ ngân sách ACTIVE từ năm nguồn sang năm đích (tự động đổi mã & dịch thời hạn +1 năm). Nếu không đóng gói cũ, người dùng vẫn có thể chọn dùng tiếp số dư thừa của quỹ năm trước.',
              'Clone ACTIVE budgets from source year to target year (auto-updates codes & shifts validity dates +1 year). If source budgets remain open, users can continue spending remaining prior-year balances.',
            )}
          </p>

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {tr('Năm nguồn', 'Source Fiscal Year')}
              </label>
              <input
                type="number"
                min={2020}
                max={2100}
                required
                disabled={isBusy}
                value={sourceYear}
                onChange={(e) => setSourceYear(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {tr('Năm đích', 'Target Fiscal Year')}
              </label>
              <input
                type="number"
                min={2020}
                max={2100}
                required
                disabled={isBusy}
                value={targetYear}
                onChange={(e) => setTargetYear(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {tr('Phương thức cấp hạn mức năm mới', 'New Year Allocation Mode')}
            </label>
            <select
              disabled={isBusy}
              value={allocationMode}
              onChange={(e) => {
                const mode = e.target.value as AllocationMode;
                setAllocationMode(mode);
                if (mode === 'CARRY_OVER_ONLY' || mode === 'ALLOCATION_PLUS_CARRY_OVER') {
                  setCarryOverRemaining(true);
                }
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
            >
              <option value="SAME_ALLOCATION">
                {tr('Giữ nguyên hạn mức năm cũ (cấp mới độc lập)', 'Same Allocation (fresh budget limit)')}
              </option>
              <option value="ALLOCATION_PLUS_CARRY_OVER">
                {tr('Hạn mức năm cũ + Kết chuyển số dư khả dụng còn thừa', 'Same Allocation + Carry Over Remaining Balance')}
              </option>
              <option value="CARRY_OVER_ONLY">
                {tr('Chỉ kết chuyển số dư khả dụng còn thừa sang năm mới', 'Carry Over Remaining Balance Only')}
              </option>
            </select>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
            <label className="flex items-start gap-2.5">
              <input
                type="checkbox"
                checked={
                  carryOverRemaining ||
                  allocationMode === 'CARRY_OVER_ONLY' ||
                  allocationMode === 'ALLOCATION_PLUS_CARRY_OVER'
                }
                disabled={
                  isBusy ||
                  allocationMode === 'CARRY_OVER_ONLY' ||
                  allocationMode === 'ALLOCATION_PLUS_CARRY_OVER'
                }
                onChange={(e) => setCarryOverRemaining(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>
                {tr(
                  'Chuyển toàn bộ số dư khả dụng còn thừa từ quỹ nguồn sang quỹ đích (ghi sổ cái TRANSFER_OUT / TRANSFER_IN)',
                  'Transfer remaining available balance from source to target budget (records TRANSFER_OUT / TRANSFER_IN ledger entries)',
                )}
              </span>
            </label>

            <label className="flex items-start gap-2.5">
              <input
                type="checkbox"
                checked={closeSourceBudgets}
                disabled={isBusy}
                onChange={(e) => setCloseSourceBudgets(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>
                {tr(
                  'Đóng (CLOSED) các quỹ nguồn sau khi kết chuyển (bỏ tích nếu muốn cho phép nhân viên dùng tiếp phần dư quỹ năm cũ)',
                  'Close (CLOSED) source budgets after rollover (leave unchecked to allow spending remaining prior-year funds)',
                )}
              </span>
            </label>
          </div>

          {result && (
            <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
              <div className="flex items-center gap-2 font-semibold text-emerald-800">
                <IconCheck size={16} />
                <span>
                  {tr(
                    `Hoàn tất ${result.sourceYear} → ${result.targetYear}: Tạo mới ${result.createdCount} quỹ (${formatVND(result.totalAllocatedCreated)}), kết chuyển ${formatVND(result.totalCarriedOver)}, bỏ qua trùng ${result.skippedCount}.`,
                    `Completed ${result.sourceYear} → ${result.targetYear}: ${result.createdCount} budgets created (${formatVND(result.totalAllocatedCreated)}), ${formatVND(result.totalCarriedOver)} carried over, ${result.skippedCount} skipped.`,
                  )}
                </span>
              </div>

              {result.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold">
                    <IconAlertTriangle size={14} />
                    <span>{tr('Lưu ý:', 'Notes:')}</span>
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4">
                    {result.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {result ? tr('Đóng', 'Close') : tr('Hủy', 'Cancel')}
            </button>
            <LoadingButton
              type="submit"
              isLoading={isBusy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <IconArrowsTransferUp size={15} />
              <span>{tr('Chạy kết chuyển', 'Run Rollover')}</span>
            </LoadingButton>
          </div>
        </form>
      </div>
    </div>
  );
}
