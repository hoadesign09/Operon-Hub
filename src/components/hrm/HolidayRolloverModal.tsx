'use client';

import { useState, type FormEvent } from 'react';
import { IconAlertTriangle, IconCalendarPlus, IconCheck, IconX } from '@tabler/icons-react';
import { LoadingButton } from '@/components/ui/Loading';
import { useActionLock } from '@/lib/portable/use-action-lock';
import { formatDateVN } from '@/lib/portable/date-utils';
import type { HolidayRolloverResult } from '@/modules/hrm/attendance/holidays.service';
import { useI18n } from '@/shared/i18n/I18nContext';

interface HolidayRolloverModalProps {
  defaultSourceYear: number;
  selectedBranchId: number | null;
  onClose: () => void;
  onCompleted: (targetYear: number) => void;
}

export function HolidayRolloverModal({
  defaultSourceYear,
  selectedBranchId,
  onClose,
  onCompleted,
}: HolidayRolloverModalProps) {
  const { tr, ln } = useI18n();
  const { runLocked, isKeyLocked } = useActionLock();

  const [sourceYear, setSourceYear] = useState(defaultSourceYear);
  const [targetYear, setTargetYear] = useState(defaultSourceYear + 1);
  const [includeLunarDrafts, setIncludeLunarDrafts] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<HolidayRolloverResult | null>(null);

  const isBusy = isKeyLocked('holiday-rollover');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    await runLocked(async () => {
      try {
        const res = await fetch('/api/v1/hrm/attendance/holidays/rollover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceYear,
            targetYear,
            branchId: selectedBranchId ?? null,
            includeLunarDrafts,
          }),
        });
        const json = (await res.json()) as {
          success: boolean;
          data?: HolidayRolloverResult;
          error?: { message?: string };
        };
        if (!res.ok || !json.success || !json.data) {
          setErrorMsg(
            json.error?.message ??
              tr('Không thể nhân bản lịch ngày lễ.', 'Failed to rollover holidays.'),
          );
          return;
        }
        setResult(json.data);
        onCompleted(json.data.targetYear);
      } catch {
        setErrorMsg(
          tr(
            'Lỗi kết nối máy chủ khi nhân bản ngày lễ.',
            'Server connection error while rolling over holidays.',
          ),
        );
      }
    }, 'holiday-rollover');
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <IconCalendarPlus size={20} className="text-blue-600" />
            <h3 className="text-base font-semibold text-slate-900">
              {tr('Nhân bản lịch ngày lễ sang năm mới', 'Rollover Holidays to New Year')}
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
              'Hệ thống tự động sao chép ngày lễ Dương lịch cố định (+1 năm, an toàn với năm nhuận) và liệt kê các ngày lễ Âm lịch để HR rà soát cập nhật ngày chính xác.',
              'Fixed solar holidays are cloned automatically (+1 year, leap-year safe), while variable lunar holidays are flagged for HR date review.',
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
                {tr('Năm nguồn', 'Source Year')}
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
                {tr('Năm đích', 'Target Year')}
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

          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={includeLunarDrafts}
              disabled={isBusy}
              onChange={(e) => setIncludeLunarDrafts(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            <span>
              {tr(
                'Tạo luôn bản ghi nháp cho các ngày lễ Âm lịch (để HR chỉnh sửa lại ngày trực tiếp trong bảng)',
                'Also create draft rows for variable lunar holidays (so HR can edit dates directly in the table)',
              )}
            </span>
          </label>

          {result && (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
              <div className="flex items-center gap-2 font-semibold text-emerald-800">
                <IconCheck size={16} />
                <span>
                  {tr(
                    `Đã nhân bản ${result.sourceYear} → ${result.targetYear}: Tạo mới ${result.createdCount}, bỏ qua trùng ${result.skippedCount}.`,
                    `Rollover ${result.sourceYear} → ${result.targetYear} completed: ${result.createdCount} created, ${result.skippedCount} skipped.`,
                  )}
                </span>
              </div>

              {result.lunarHolidaysToReview.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold">
                    <IconAlertTriangle size={15} />
                    <span>
                      {tr(
                        `Có ${result.lunarHolidaysToReview.length} ngày lễ Âm lịch cần HR kiểm tra lại ngày trong năm ${result.targetYear}:`,
                        `${result.lunarHolidaysToReview.length} variable lunar holidays need HR date verification for ${result.targetYear}:`,
                      )}
                    </span>
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4">
                    {result.lunarHolidaysToReview.map((item) => (
                      <li key={item.sourceHolidayId}>
                        <span className="font-medium">{ln(item.name, item.nameEn)}</span> —{' '}
                        {tr('Ngày cũ:', 'Prev:')} {formatDateVN(item.sourceDate)}
                        {item.draftCreated
                          ? tr(' (đã tạo nháp)', ' (draft created)')
                          : tr(' (chưa tạo)', ' (not created)')}
                      </li>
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
              <IconCalendarPlus size={15} />
              <span>{tr('Chạy nhân bản', 'Run Rollover')}</span>
            </LoadingButton>
          </div>
        </form>
      </div>
    </div>
  );
}
