'use client';

import { useState } from 'react';
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowRight,
  IconArrowsTransferUp,
  IconCalendarHeart,
  IconCheck,
  IconClipboardCheck,
  IconSparkles,
  IconUmbrella,
  IconX,
} from '@tabler/icons-react';
import { LoadingButton } from '@/components/ui/Loading';
import { formatVND } from '@/lib/portable/currency-utils';
import { useActionLock } from '@/lib/portable/use-action-lock';
import type { FiscalYearReadinessView } from '@/modules/fiscal-years/fiscal-years.service';
import type { HolidayRolloverResult } from '@/modules/hrm/attendance/holidays.service';
import type { BudgetRolloverResult } from '@/modules/payments/budgets.service';
import { useI18n } from '@/shared/i18n/I18nContext';

interface YearEndRolloverWizardProps {
  targetYear: number;
  readiness: FiscalYearReadinessView | null;
  onClose: () => void;
  onStepCompleted: () => void;
}

type WizardStep = 1 | 2 | 3 | 4;

export function YearEndRolloverWizard({
  targetYear,
  readiness,
  onClose,
  onStepCompleted,
}: YearEndRolloverWizardProps) {
  const { tr } = useI18n();
  const { runLocked, isKeyLocked } = useActionLock();

  const sourceYear = targetYear - 1;
  const [step, setStep] = useState<WizardStep>(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Step 2: Holidays
  const [includeLunarDrafts, setIncludeLunarDrafts] = useState(false);
  const [holidayResult, setHolidayResult] = useState<HolidayRolloverResult | null>(null);

  // Step 3: Leave Balances
  const [includeCarryOver, setIncludeCarryOver] = useState(true);
  const [includeSeniorityBonus, setIncludeSeniorityBonus] = useState(true);
  const [carryOverExpiryDate, setCarryOverExpiryDate] = useState('');
  const [leaveResult, setLeaveResult] = useState<{
    year: number;
    createdCount: number;
    skippedCount: number;
  } | null>(null);

  // Step 4: Budgets
  const [allocationMode, setAllocationMode] = useState<
    'SAME_ALLOCATION' | 'ALLOCATION_PLUS_CARRY_OVER' | 'CARRY_OVER_ONLY'
  >('SAME_ALLOCATION');
  const [carryOverRemaining, setCarryOverRemaining] = useState(false);
  const [closeSourceBudgets, setCloseSourceBudgets] = useState(false);
  const [budgetResult, setBudgetResult] = useState<BudgetRolloverResult | null>(null);

  async function handleRunHolidays() {
    setErrorMsg(null);
    await runLocked(async () => {
      try {
        const res = await fetch('/api/v1/hrm/attendance/holidays/rollover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceYear,
            targetYear,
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
        setHolidayResult(json.data);
        onStepCompleted();
      } catch {
        setErrorMsg(tr('Lỗi kết nối máy chủ.', 'Server connection error.'));
      }
    }, 'wizard-holidays');
  }

  async function handleRunLeaveBalances() {
    setErrorMsg(null);
    await runLocked(async () => {
      try {
        const res = await fetch('/api/v1/hrm/requests/leave-balances/initialize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            year: targetYear,
            includeCarryOver,
            includeSeniorityBonus,
            carryOverExpiryDate: carryOverExpiryDate.trim() || null,
          }),
        });
        const json = (await res.json()) as {
          success: boolean;
          data?: { year: number; createdCount: number; skippedCount: number };
          error?: { message?: string };
        };
        if (!res.ok || !json.success || !json.data) {
          setErrorMsg(
            json.error?.message ??
              tr('Không thể khởi tạo quỹ phép năm mới.', 'Failed to initialize leave balances.'),
          );
          return;
        }
        setLeaveResult(json.data);
        onStepCompleted();
      } catch {
        setErrorMsg(tr('Lỗi kết nối máy chủ.', 'Server connection error.'));
      }
    }, 'wizard-leaves');
  }

  async function handleRunBudgets() {
    setErrorMsg(null);
    await runLocked(async () => {
      try {
        const res = await fetch('/api/v1/payments/budgets/rollover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceYear,
            targetYear,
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
              tr('Không thể kết chuyển ngân sách.', 'Failed to rollover budgets.'),
          );
          return;
        }
        setBudgetResult(json.data);
        onStepCompleted();
      } catch {
        setErrorMsg(tr('Lỗi kết nối máy chủ.', 'Server connection error.'));
      }
    }, 'wizard-budgets');
  }

  const stepsMeta = [
    { id: 1 as const, label: tr('1. Rà soát tồn đọng', '1. Audit Pending'), icon: IconClipboardCheck },
    { id: 2 as const, label: tr('2. Ngày lễ', '2. Holidays'), icon: IconCalendarHeart },
    { id: 3 as const, label: tr('3. Quỹ phép', '3. Leave Balances'), icon: IconUmbrella },
    { id: 4 as const, label: tr('4. Ngân sách', '4. Budgets'), icon: IconArrowsTransferUp },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <IconSparkles size={20} className="text-blue-600" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {tr(
                  `Trình hướng dẫn Chuyển năm (${sourceYear} → ${targetYear})`,
                  `Year-End Rollover Wizard (${sourceYear} → ${targetYear})`,
                )}
              </h3>
              <p className="text-xs text-slate-500">
                {tr(
                  'Tất cả các bước đều an toàn chạy lại nhiều lần (idempotent) và lưu vết vào Nhật ký Chuyển năm.',
                  'All steps are safe to re-run (idempotent) and recorded in the Rollover Audit Log.',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label={tr('Đóng', 'Close')}
          >
            <IconX size={18} />
          </button>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-4 gap-2 border-b border-slate-100 bg-slate-50 px-6 py-3">
          {stepsMeta.map((s) => {
            const Icon = s.icon;
            const active = step === s.id;
            const done =
              (s.id === 2 && Boolean(holidayResult)) ||
              (s.id === 3 && Boolean(leaveResult)) ||
              (s.id === 4 && Boolean(budgetResult));
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setStep(s.id);
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : done
                      ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      : 'bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                {done && !active ? <IconCheck size={14} /> : <Icon size={14} />}
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="text-sm font-semibold text-slate-900">
                {tr(
                  `Tình trạng hồ sơ tồn đọng năm ${sourceYear} & mức độ sẵn sàng năm ${targetYear}`,
                  `Pending items from ${sourceYear} & readiness for ${targetYear}`,
                )}
              </div>
              {readiness ? (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="text-slate-500">
                      {tr(`Bảng công ${sourceYear} chưa khóa`, `Unlocked ${sourceYear} timesheets`)}
                    </div>
                    <div className="mt-1 text-xl font-bold text-slate-900">
                      {readiness.previousYearPending.unlockedAttendanceSummariesCount}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="text-slate-500">
                      {tr(`Kỳ lương ${sourceYear} chưa chi trả`, `Unpaid ${sourceYear} payroll periods`)}
                    </div>
                    <div className="mt-1 text-xl font-bold text-slate-900">
                      {readiness.previousYearPending.unpaidPayrollPeriodsCount}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="text-slate-500">
                      {tr(`Phiếu duyệt ${sourceYear} đang chờ`, `Pending ${sourceYear} approvals`)}
                    </div>
                    <div className="mt-1 text-xl font-bold text-slate-900">
                      {readiness.previousYearPending.pendingApprovalsCount}
                    </div>
                  </div>
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5">
                    <div className="text-blue-700">
                      {tr(`Quỹ ngân sách ${sourceYear} còn ACTIVE`, `Active ${sourceYear} budgets`)}
                    </div>
                    <div className="mt-1 text-xl font-bold text-blue-900">
                      {readiness.previousYearPending.activeCarryableBudgetsCount}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  {tr('Đang tải dữ liệu sẵn sàng...', 'Loading readiness checklist...')}
                </p>
              )}
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <IconAlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span>
                  {tr(
                    'Các đơn chờ duyệt, dự án đang chạy và quỹ ngân sách ACTIVE từ năm cũ vẫn tiếp tục hoạt động bình thường xuyên năm.',
                    'Pending approvals, active projects, and ACTIVE prior-year budgets continue operating smoothly across calendar years.',
                  )}
                </span>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="text-sm font-semibold text-slate-900">
                {tr(
                  `Nhân bản lịch Ngày lễ từ ${sourceYear} sang ${targetYear}`,
                  `Clone Public Holidays from ${sourceYear} to ${targetYear}`,
                )}
              </div>
              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={includeLunarDrafts}
                  onChange={(e) => setIncludeLunarDrafts(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>
                  {tr(
                    'Tạo bản ghi nháp cho ngày lễ Âm lịch (để HR chỉnh sửa trực tiếp trong /hrm/attendance)',
                    'Create draft entries for variable lunar holidays (so HR can adjust dates in /hrm/attendance)',
                  )}
                </span>
              </label>

              <LoadingButton
                type="button"
                isLoading={isKeyLocked('wizard-holidays')}
                onClick={() => void handleRunHolidays()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <IconCalendarHeart size={15} />
                <span>{tr(`Nhân bản Ngày lễ sang ${targetYear}`, `Rollover Holidays to ${targetYear}`)}</span>
              </LoadingButton>

              {holidayResult && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800">
                  {tr(
                    `Đã tạo ${holidayResult.createdCount} ngày lễ mới, bỏ qua ${holidayResult.skippedCount} trùng lặp, có ${holidayResult.lunarHolidaysToReview.length} ngày lễ Âm lịch cần rà soát.`,
                    `Created ${holidayResult.createdCount} holidays, skipped ${holidayResult.skippedCount}, ${holidayResult.lunarHolidaysToReview.length} lunar holidays flagged for review.`,
                  )}
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="text-sm font-semibold text-slate-900">
                {tr(
                  `Khởi tạo Quỹ phép năm ${targetYear} cho nhân sự đang làm việc`,
                  `Initialize ${targetYear} Leave Balances for active employees`,
                )}
              </div>
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                <label className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={includeCarryOver}
                    onChange={(e) => setIncludeCarryOver(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>
                    {tr(
                      `Kết chuyển phép tồn năm ${sourceYear} (theo hạn mức từng loại phép)`,
                      `Carry over unused ${sourceYear} leave days (up to each leave type cap)`,
                    )}
                  </span>
                </label>
                <label className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={includeSeniorityBonus}
                    onChange={(e) => setIncludeSeniorityBonus(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>
                    {tr(
                      'Tự động cộng thưởng phép thâm niên (+1 ngày / mỗi 5 năm)',
                      'Automatically add seniority bonus (+1 day per 5 years of service)',
                    )}
                  </span>
                </label>
                <div className="pt-1">
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    {tr(
                      'Hạn sử dụng phép tồn kết chuyển (tùy chọn — bỏ trống nếu dùng cả năm)',
                      'Carry-over expiry date (optional — leave blank for full year)',
                    )}
                  </label>
                  <input
                    type="date"
                    value={carryOverExpiryDate}
                    onChange={(e) => setCarryOverExpiryDate(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <LoadingButton
                type="button"
                isLoading={isKeyLocked('wizard-leaves')}
                onClick={() => void handleRunLeaveBalances()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <IconUmbrella size={15} />
                <span>{tr(`Khởi tạo Quỹ phép ${targetYear}`, `Initialize ${targetYear} Leave Balances`)}</span>
              </LoadingButton>

              {leaveResult && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800">
                  {tr(
                    `Đã tạo mới ${leaveResult.createdCount} bản ghi quỹ phép năm ${leaveResult.year}, bỏ qua ${leaveResult.skippedCount} bản ghi đã tồn tại.`,
                    `Created ${leaveResult.createdCount} leave balances for ${leaveResult.year}, skipped ${leaveResult.skippedCount} existing rows.`,
                  )}
                </div>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="text-sm font-semibold text-slate-900">
                {tr(
                  `Nhân bản / Kết chuyển Quỹ Ngân sách ${sourceYear} → ${targetYear}`,
                  `Clone / Rollover Budget Funds ${sourceYear} → ${targetYear}`,
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  {tr('Phương thức cấp hạn mức', 'Allocation Mode')}
                </label>
                <select
                  value={allocationMode}
                  onChange={(e) => {
                    const mode = e.target.value as
                      | 'SAME_ALLOCATION'
                      | 'ALLOCATION_PLUS_CARRY_OVER'
                      | 'CARRY_OVER_ONLY';
                    setAllocationMode(mode);
                    if (mode !== 'SAME_ALLOCATION') setCarryOverRemaining(true);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-500"
                >
                  <option value="SAME_ALLOCATION">
                    {tr('Giữ nguyên hạn mức năm cũ (cấp mới độc lập)', 'Same Allocation (fresh limit)')}
                  </option>
                  <option value="ALLOCATION_PLUS_CARRY_OVER">
                    {tr('Hạn mức năm cũ + Kết chuyển số dư khả dụng', 'Same Allocation + Carry Over Remaining')}
                  </option>
                  <option value="CARRY_OVER_ONLY">
                    {tr('Chỉ kết chuyển số dư khả dụng còn thừa', 'Carry Over Remaining Only')}
                  </option>
                </select>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                <label className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={carryOverRemaining || allocationMode !== 'SAME_ALLOCATION'}
                    disabled={allocationMode !== 'SAME_ALLOCATION'}
                    onChange={(e) => setCarryOverRemaining(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>
                    {tr(
                      'Kết chuyển số dư khả dụng từ quỹ nguồn sang quỹ năm mới',
                      'Transfer remaining available balance to new-year budgets',
                    )}
                  </span>
                </label>
                <label className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={closeSourceBudgets}
                    onChange={(e) => setCloseSourceBudgets(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>
                    {tr(
                      `Đóng (CLOSED) các quỹ nguồn năm ${sourceYear} sau kết chuyển (bỏ tích để tiếp tục dùng phần dư năm cũ)`,
                      `Close ${sourceYear} source budgets (leave unchecked to continue spending prior-year remainder)`,
                    )}
                  </span>
                </label>
              </div>

              <LoadingButton
                type="button"
                isLoading={isKeyLocked('wizard-budgets')}
                onClick={() => void handleRunBudgets()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <IconArrowsTransferUp size={15} />
                <span>{tr(`Kết chuyển Ngân sách sang ${targetYear}`, `Rollover Budgets to ${targetYear}`)}</span>
              </LoadingButton>

              {budgetResult && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800">
                  {tr(
                    `Đã tạo ${budgetResult.createdCount} quỹ mới (${formatVND(budgetResult.totalAllocatedCreated)}), kết chuyển ${formatVND(budgetResult.totalCarriedOver)}, bỏ qua ${budgetResult.skippedCount}.`,
                    `Created ${budgetResult.createdCount} budgets (${formatVND(budgetResult.totalAllocatedCreated)}), carried over ${formatVND(budgetResult.totalCarriedOver)}, skipped ${budgetResult.skippedCount}.`,
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1) as WizardStep)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <IconArrowLeft size={14} />
            <span>{tr('Quay lại', 'Back')}</span>
          </button>

          <div className="flex items-center gap-2">
            {step < 4 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(4, s + 1) as WizardStep)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <span>{tr('Bước tiếp theo', 'Next Step')}</span>
                <IconArrowRight size={14} />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <IconCheck size={14} />
                <span>{tr('Hoàn tất', 'Finish')}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
