'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  IconCheck,
  IconDownload,
  IconFileCheck,
  IconFolderPlus,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconSend,
} from '@tabler/icons-react';
import {
  CRM_BTN,
  CRM_CARD,
  CRM_INPUT,
  CRM_LABEL,
  CRM_SELECT_SM,
  CrmBadge,
  CrmDrawer,
  CrmEmptyState,
  CrmErrorBanner,
  CrmSegmentSwitch,
  crmFetchJson,
  formatCrmDate,
  type CrmSegmentValue,
} from '@/components/crm/CrmUiKit';
import {
  getContractStatusLabel,
  getContractStatusTone,
} from '@/components/crm/crm-ui.labels';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { LoadingButton } from '@/components/ui/Loading';
import { SkeletonTable } from '@/components/ui/Skeleton';
import { formatVND } from '@/lib/portable/currency-utils';
import { useActionLock } from '@/lib/portable/use-action-lock';
import { useI18n } from '@/shared/i18n/I18nContext';

interface ContractRow {
  id: number;
  contractCode: string;
  customerSegment: CrmSegmentValue;
  accountId: number;
  accountName: string;
  title: string;
  contractType: string;
  status: string;
  startDate: string;
  endDate: string | null;
  contractValue: number;
  paidValue: number;
  remainingValue: number;
  linkedProjectId: number | null;
}

interface AccountOption {
  id: number;
  accountCode: string;
  name: string;
}

export default function CrmContractsPage() {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const { selectedBranchId, selectedYear, hasPermission } = usePortalAuth();
  const { isKeyLocked, runLocked } = useActionLock();

  const [segment, setSegment] = useState<CrmSegmentValue>('B2B');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [items, setItems] = useState<ContractRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [cAccountId, setCAccountId] = useState('');
  const [cTitle, setCTitle] = useState('');
  const [cStartDate, setCStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [cEndDate, setCEndDate] = useState('');
  const [cValue, setCValue] = useState('');
  const [cAutoRenew, setCAutoRenew] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadContracts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      qs.set('segment', segment);
      qs.set('limit', '50');
      if (selectedBranchId) qs.set('branchId', String(selectedBranchId));
      if (selectedYear !== null) qs.set('year', String(selectedYear));
      const res = await crmFetchJson<ContractRow[]>(`/api/v1/crm/contracts?${qs.toString()}`);
      setItems(res.data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : isEn ? 'Failed to load contracts' : 'Không tải được danh sách hợp đồng.');
    } finally {
      setLoading(false);
    }
  }, [segment, selectedBranchId, selectedYear, isEn]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadContracts();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadContracts]);

  const filteredItems = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    return items.filter((c) => {
      if (statusFilter && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.contractCode.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.accountName.toLowerCase().includes(q)
      );
    });
  }, [items, statusFilter, searchInput]);

  const openDrawer = async () => {
    setFormError(null);
    setDrawerOpen(true);
    try {
      const accRes = await crmFetchJson<AccountOption[]>(`/api/v1/crm/accounts?segment=${segment}&limit=100`);
      setAccounts(accRes.data);
      if (accRes.data[0] && !cAccountId) setCAccountId(String(accRes.data[0].id));
    } catch {
      setAccounts([]);
    }
  };

  const handleCreate = async () => {
    await runLocked(async () => {
      setFormError(null);
      try {
        const val = Number(cValue || 0);
        await crmFetchJson('/api/v1/crm/contracts', {
          method: 'POST',
          body: JSON.stringify({
            branchId: selectedBranchId || undefined,
            accountId: Number(cAccountId),
            title: cTitle.trim(),
            startDate: cStartDate,
            endDate: cEndDate || null,
            contractValue: val,
            autoRenew: cAutoRenew,
            milestones:
              val > 0
                ? [
                    {
                      title: isEn ? 'Initial Payment (100%)' : 'Thanh toán theo Hợp đồng (100%)',
                      dueDate: cStartDate,
                      percentOfContract: 100,
                      expectedAmount: val,
                    },
                  ]
                : [],
          }),
        });
        setDrawerOpen(false);
        setCTitle('');
        setCValue('');
        await loadContracts();
      } catch (e: unknown) {
        setFormError(e instanceof Error ? e.message : isEn ? 'Create failed' : 'Tạo hợp đồng thất bại.');
      }
    }, 'create-contract');
  };

  const handleAction = async (key: string, url: string, body?: unknown) => {
    await runLocked(async () => {
      try {
        await crmFetchJson(url, {
          method: 'POST',
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        await loadContracts();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : isEn ? 'Action failed' : 'Thao tác thất bại.');
      }
    }, key);
  };

  const canWrite = hasPermission('crm.contracts.write');
  const canManage = hasPermission('crm.contracts.manage');
  const canExport = hasPermission('crm.export');

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isEn ? 'Commercial Contracts & Billing' : 'Hợp đồng Kinh doanh & Tiến độ Thu tiền'}
          </h1>
          <p className="text-sm text-slate-500">
            {isEn
              ? 'Manage B2B/B2C contracts, milestone billing, renewals & 1-click handoff to Projects.'
              : 'Quản lý hợp đồng B2B/B2C, đợt thanh toán, nhắc gia hạn & bàn giao 1-Click sang Dự án triển khai.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CrmSegmentSwitch value={segment} onChange={setSegment} />
          {canExport && (
            <a
              href={`/api/v1/crm/contracts/export?segment=${segment}${selectedBranchId ? `&branchId=${selectedBranchId}` : ''}`}
              className={CRM_BTN.secondary}
            >
              <IconDownload size={15} />
              {isEn ? 'Export Excel' : 'Xuất Excel'}
            </a>
          )}
          {canWrite && (
            <button type="button" onClick={() => void openDrawer()} className={CRM_BTN.primary}>
              <IconPlus size={15} />
              {isEn ? `New ${segment} Contract` : `Tạo Hợp đồng ${segment}`}
            </button>
          )}
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className={`flex flex-wrap items-center justify-between gap-3 ${CRM_CARD} p-3`}>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={CRM_SELECT_SM}
          aria-label={isEn ? 'Filter by contract status' : 'Lọc theo trạng thái hợp đồng'}
        >
          <option value="">{isEn ? 'All Statuses' : 'Mọi trạng thái'}</option>
          <option value="DRAFT">{getContractStatusLabel('DRAFT', isEn)}</option>
          <option value="PENDING_APPROVAL">{getContractStatusLabel('PENDING_APPROVAL', isEn)}</option>
          <option value="APPROVED">{getContractStatusLabel('APPROVED', isEn)}</option>
          <option value="ACTIVE">{getContractStatusLabel('ACTIVE', isEn)}</option>
          <option value="COMPLETED">{getContractStatusLabel('COMPLETED', isEn)}</option>
        </select>

        <div className="relative w-full sm:w-72">
          <IconSearch
            size={15}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={isEn ? 'Search code, title, customer...' : 'Tìm mã HĐ, tên hợp đồng, khách hàng...'}
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-9 text-xs text-slate-800 outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {error && <CrmErrorBanner message={error} onRetry={() => void loadContracts()} />}

      {loading ? (
        <SkeletonTable rows={6} columns={6} />
      ) : filteredItems.length === 0 ? (
        <CrmEmptyState
          icon={<IconFileCheck size={20} />}
          title={isEn ? `No ${segment} contracts yet` : `Chưa có Hợp đồng ${segment} nào`}
          description={
            isEn
              ? 'Create a contract to track payment milestones and hand off delivery to Projects.'
              : 'Khởi tạo hợp đồng để theo dõi tiến độ thu tiền, gia hạn và bàn giao dự án triển khai.'
          }
          action={
            canWrite ? (
              <button type="button" onClick={() => void openDrawer()} className={CRM_BTN.primary}>
                <IconPlus size={15} />
                {isEn ? `New ${segment} Contract` : `Tạo Hợp đồng ${segment}`}
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className={`overflow-x-auto ${CRM_CARD}`}>
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="px-4 py-3">{isEn ? 'Code' : 'Mã HĐ'}</th>
                <th className="px-4 py-3">{isEn ? 'Contract & Customer' : 'Hợp đồng & Khách hàng'}</th>
                <th className="px-4 py-3">{isEn ? 'Term' : 'Thời hạn'}</th>
                <th className="px-4 py-3 text-right">{isEn ? 'Value / Paid' : 'Giá trị / Đã thu'}</th>
                <th className="px-4 py-3">{isEn ? 'Status' : 'Trạng thái'}</th>
                <th className="px-4 py-3 text-right">{isEn ? 'Actions' : 'Thao tác'}</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                    {c.contractCode}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{c.title}</div>
                    <Link href={`/crm/accounts/${c.accountId}`} className="text-xs text-blue-600 hover:underline">
                      {c.accountName}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-xs tabular-nums text-slate-600">
                    {formatCrmDate(c.startDate)} → {c.endDate ? formatCrmDate(c.endDate) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right text-xs tabular-nums">
                    <div className="font-bold text-slate-900">{formatVND(c.contractValue)}</div>
                    <div className="text-emerald-600">
                      {isEn ? 'Paid:' : 'Đã thu:'} {formatVND(c.paidValue)}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <CrmBadge
                      label={getContractStatusLabel(c.status, isEn)}
                      tone={getContractStatusTone(c.status)}
                    />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      {canWrite && c.status === 'DRAFT' && (
                        <LoadingButton
                          type="button"
                          isLoading={isKeyLocked(`submit-ct-${c.id}`)}
                          icon={<IconSend size={13} />}
                          onClick={() => void handleAction(`submit-ct-${c.id}`, `/api/v1/crm/contracts/${c.id}/submit`)}
                          className={CRM_BTN.subtle}
                        >
                          {isEn ? 'Submit' : 'Trình duyệt'}
                        </LoadingButton>
                      )}
                      {canManage && c.status === 'APPROVED' && (
                        <LoadingButton
                          type="button"
                          isLoading={isKeyLocked(`act-ct-${c.id}`)}
                          icon={<IconCheck size={13} />}
                          onClick={() =>
                            void handleAction(`act-ct-${c.id}`, `/api/v1/crm/contracts/${c.id}/status`, {
                              status: 'ACTIVE',
                            })
                          }
                          className={CRM_BTN.subtleEmerald}
                        >
                          {isEn ? 'Activate' : 'Kích hoạt'}
                        </LoadingButton>
                      )}
                      {canManage && c.status === 'ACTIVE' && !c.linkedProjectId && (
                        <LoadingButton
                          type="button"
                          isLoading={isKeyLocked(`prj-ct-${c.id}`)}
                          icon={<IconFolderPlus size={13} />}
                          onClick={() =>
                            void handleAction(`prj-ct-${c.id}`, `/api/v1/crm/contracts/${c.id}/create-project`)
                          }
                          className={CRM_BTN.subtle}
                          title={isEn ? 'Create Implementation Project' : 'Khởi tạo Dự án Triển khai'}
                        >
                          {isEn ? 'Project' : 'Tạo Dự án'}
                        </LoadingButton>
                      )}
                      {c.linkedProjectId && (
                        <Link href={`/projects/${c.linkedProjectId}`} className={CRM_BTN.subtleViolet}>
                          {isEn ? 'Open Project' : 'Mở Dự án'}
                        </Link>
                      )}
                      {canManage && c.status === 'ACTIVE' && (
                        <LoadingButton
                          type="button"
                          isLoading={isKeyLocked(`ren-ct-${c.id}`)}
                          icon={<IconRefresh size={13} />}
                          onClick={() =>
                            void handleAction(`ren-ct-${c.id}`, `/api/v1/crm/contracts/${c.id}/renew-deal`)
                          }
                          className={CRM_BTN.subtleSlate}
                        >
                          {isEn ? 'Renew' : 'Gia hạn'}
                        </LoadingButton>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Contract Drawer */}
      <CrmDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={isEn ? `Create ${segment} Contract` : `Tạo Hợp đồng ${segment}`}
        footer={
          <>
            <button type="button" onClick={() => setDrawerOpen(false)} className={CRM_BTN.secondary}>
              {isEn ? 'Cancel' : 'Hủy'}
            </button>
            <LoadingButton
              type="button"
              isLoading={isKeyLocked('create-contract')}
              onClick={() => void handleCreate()}
              className={CRM_BTN.primary}
            >
              {isEn ? 'Save Contract' : 'Lưu Hợp đồng'}
            </LoadingButton>
          </>
        }
      >
        {formError && <CrmErrorBanner message={formError} />}
        <div>
          <label className={CRM_LABEL}>{isEn ? 'Customer *' : 'Khách hàng *'}</label>
          <select
            value={cAccountId}
            onChange={(e) => setCAccountId(e.target.value)}
            className={CRM_INPUT}
          >
            <option value="">{isEn ? '-- Select Customer --' : '-- Chọn khách hàng --'}</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.accountCode} — {a.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={CRM_LABEL}>{isEn ? 'Contract Title *' : 'Tên hợp đồng *'}</label>
          <input
            type="text"
            value={cTitle}
            onChange={(e) => setCTitle(e.target.value)}
            className={CRM_INPUT}
          />
        </div>
        <div>
          <label className={CRM_LABEL}>{isEn ? 'Contract Value (VND) *' : 'Giá trị hợp đồng (₫) *'}</label>
          <input
            type="number"
            min="0"
            value={cValue}
            onChange={(e) => setCValue(e.target.value)}
            className={CRM_INPUT}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Start Date' : 'Ngày bắt đầu'}</label>
            <input
              type="date"
              value={cStartDate}
              onChange={(e) => setCStartDate(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
          <div>
            <label className={CRM_LABEL}>{isEn ? 'End Date' : 'Ngày kết thúc'}</label>
            <input
              type="date"
              value={cEndDate}
              onChange={(e) => setCEndDate(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={cAutoRenew}
            onChange={(e) => setCAutoRenew(e.target.checked)}
          />
          {isEn ? 'Auto-renew reminder enabled' : 'Bật nhắc gia hạn tự động'}
        </label>
      </CrmDrawer>
    </div>
  );
}
