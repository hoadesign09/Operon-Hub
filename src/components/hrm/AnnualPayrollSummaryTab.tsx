'use client';

import { useEffect, useRef, useState } from 'react';
import { IconFileSpreadsheet, IconRefresh, IconSearch } from '@tabler/icons-react';
import { SkeletonTable } from '@/components/ui/Skeleton';
import { formatVND } from '@/lib/portable/currency-utils';
import type { AnnualPayrollSummaryResult } from '@/modules/hrm/payroll/payroll.service';
import { useI18n } from '@/shared/i18n/I18nContext';

interface AnnualPayrollSummaryTabProps {
  year: number;
  selectedBranchId: number | null;
  canExport: boolean;
  availableYears: number[];
  onYearChange: (year: number) => void;
}

export function AnnualPayrollSummaryTab({
  year,
  selectedBranchId,
  canExport,
  availableYears,
  onYearChange,
}: AnnualPayrollSummaryTabProps) {
  const { tr, ln } = useI18n();
  const trRef = useRef(tr);
  useEffect(() => {
    trRef.current = tr;
  }, [tr]);

  const [includeApproved, setIncludeApproved] = useState(true);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const [data, setData] = useState<AnnualPayrollSummaryResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      year: String(year),
      includeApproved: includeApproved ? 'true' : 'false',
    });
    if (selectedBranchId) {
      params.set('branchId', String(selectedBranchId));
    }
    if (search) {
      params.set('search', search);
    }

    fetch(`/api/v1/hrm/payroll/annual-summary?${params.toString()}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const json = (await res.json()) as {
          success: boolean;
          data?: AnnualPayrollSummaryResult;
          error?: { message?: string };
        };
        if (!res.ok || !json.success || !json.data) {
          throw new Error(
            json.error?.message ??
              trRef.current(
                'Không thể tải báo cáo tổng hợp thu nhập & thuế TNCN năm.',
                'Failed to load annual payroll & PIT summary.',
              ),
          );
        }
        setData(json.data);
        setErrorMsg(null);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : trRef.current(
                'Lỗi tải báo cáo tổng hợp năm.',
                'Error loading annual summary report.',
              ),
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [year, selectedBranchId, includeApproved, search, reloadTick]);

  const exportParams = new URLSearchParams({
    year: String(year),
    includeApproved: includeApproved ? 'true' : 'false',
  });
  if (selectedBranchId) {
    exportParams.set('branchId', String(selectedBranchId));
  }
  if (search) {
    exportParams.set('search', search);
  }
  const exportHref = `/api/v1/hrm/payroll/annual-summary/export?${exportParams.toString()}`;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <span>{tr('Năm quyết toán:', 'Tax Year:')}</span>
            <select
              value={year}
              onChange={(e) => {
                onYearChange(Number(e.target.value));
                setIsLoading(true);
              }}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800 outline-none focus:border-blue-500"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>

          <div className="relative">
            <IconSearch
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setIsLoading(true);
              }}
              placeholder={tr('Tìm mã NV, họ tên, MST...', 'Search code, name, tax ID...')}
              className="w-56 rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs text-slate-800 outline-none focus:border-blue-500"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={includeApproved}
              onChange={(e) => {
                setIncludeApproved(e.target.checked);
                setIsLoading(true);
              }}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            <span>{tr('Gồm kỳ Đã duyệt (APPROVED)', 'Include Approved periods')}</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setIsLoading(true);
              setReloadTick((t) => t + 1);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <IconRefresh size={15} />
            <span>{tr('Làm mới', 'Refresh')}</span>
          </button>

          {canExport && (
            <a
              href={exportHref}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <IconFileSpreadsheet size={15} />
              <span>{tr('Xuất Excel quyết toán', 'Export Annual Excel')}</span>
            </a>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      {data && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-medium text-slate-500">
              {tr('Nhân sự có thu nhập', 'Employees Paid')}
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {data.totals.employeeCount}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {tr(
                `${data.totals.totalPayslips} phiếu lương trong năm ${data.year}`,
                `${data.totals.totalPayslips} payslips in ${data.year}`,
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-medium text-slate-500">
              {tr('Tổng thu nhập Gross', 'Total Gross Income')}
            </div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {formatVND(data.totals.totalGross)}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-medium text-slate-500">
              {tr('Thuế TNCN đã khấu trừ', 'Total PIT Withheld')}
            </div>
            <div className="mt-1 text-xl font-bold text-amber-700">
              {formatVND(data.totals.totalPit)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {tr('BH NLĐ:', 'Emp. Insurance:')} {formatVND(data.totals.totalInsuranceEmp)}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-medium text-slate-500">
              {tr('Tổng Thực lĩnh (Net)', 'Total Net Payout')}
            </div>
            <div className="mt-1 text-xl font-bold text-emerald-700">
              {formatVND(data.totals.totalNet)}
            </div>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {isLoading ? (
          <SkeletonTable
            rows={6}
            columns={9}
            showToolbar={false}
            showPagination={false}
            className="rounded-none border-0"
          />
        ) : errorMsg ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-rose-700">{errorMsg}</p>
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {tr(
              `Chưa có dữ liệu kỳ lương Đã duyệt / Đã chi trả trong năm ${year}.`,
              `No approved or paid payroll periods found for ${year}.`,
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">{tr('Nhân viên', 'Employee')}</th>
                  <th className="px-4 py-3 font-semibold">{tr('MST / BHXH', 'Tax / SI ID')}</th>
                  <th className="px-4 py-3 font-semibold">{tr('Phòng ban', 'Department')}</th>
                  <th className="px-4 py-3 text-center font-semibold">{tr('Số tháng', 'Months')}</th>
                  <th className="px-4 py-3 text-right font-semibold">{tr('Tổng Gross', 'Total Gross')}</th>
                  <th className="px-4 py-3 text-right font-semibold">{tr('Tổng BH NV', 'Emp. Ins.')}</th>
                  <th className="px-4 py-3 text-right font-semibold">{tr('TN tính thuế', 'Taxable Inc.')}</th>
                  <th className="px-4 py-3 text-right font-semibold">{tr('Thuế TNCN', 'PIT')}</th>
                  <th className="px-4 py-3 text-right font-semibold">{tr('Tổng Net', 'Total Net')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((row) => (
                  <tr key={row.employeeId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{row.employeeName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{row.employeeCode}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                      <div>{row.taxCode ?? '-'}</div>
                      <div className="text-slate-400">{row.socialInsuranceNo ?? '-'}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{ln(row.departmentName, row.departmentNameEn)}</div>
                      <div className="text-[11px] text-slate-400">
                        {ln(row.branchName, row.branchNameEn)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center font-semibold text-slate-700">
                      {row.monthsPaid}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-900">
                      {formatVND(row.totalGross)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-600">
                      {formatVND(row.totalInsuranceEmp)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700">
                      {formatVND(row.totalTaxableIncome)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-amber-700">
                      {formatVND(row.totalPit)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700">
                      {formatVND(row.totalNet)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
