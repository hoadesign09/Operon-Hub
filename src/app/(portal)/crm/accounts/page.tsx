'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  IconArrowRight,
  IconBuilding,
  IconDownload,
  IconPlus,
  IconSearch,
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
  getAccountStatusLabel,
  getAccountStatusTone,
  getAccountTierLabel,
  getAccountTierTone,
} from '@/components/crm/crm-ui.labels';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { LoadingButton } from '@/components/ui/Loading';
import { SkeletonTable } from '@/components/ui/Skeleton';
import { useActionLock } from '@/lib/portable/use-action-lock';
import { useI18n } from '@/shared/i18n/I18nContext';

interface AccountRow {
  id: number;
  accountCode: string;
  customerSegment: CrmSegmentValue;
  accountType: 'CORPORATE' | 'INDIVIDUAL';
  name: string;
  taxCode: string | null;
  tier: 'STANDARD' | 'SILVER' | 'GOLD' | 'VIP' | 'STRATEGIC';
  status: 'PROSPECT' | 'ACTIVE' | 'AT_RISK' | 'INACTIVE' | 'BLACKLISTED';
  phone: string | null;
  email: string | null;
  zaloId: string | null;
  city: string | null;
  ownerName: string | null;
  createdAt: string;
}

export default function CrmAccountsPage() {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const { selectedBranchId, hasPermission } = usePortalAuth();
  const { isKeyLocked, runLocked } = useActionLock();

  const [segment, setSegment] = useState<CrmSegmentValue>('B2B');
  const [statusFilter, setStatusFilter] = useState('');
  const [tierFilter, setTierFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<AccountRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [formName, setFormName] = useState('');
  const [formTaxCode, setFormTaxCode] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formZalo, setFormZalo] = useState('');
  const [formCity, setFormCity] = useState('');
  const [formTier, setFormTier] = useState<AccountRow['tier']>('STANDARD');
  const [formStatus, setFormStatus] = useState<AccountRow['status']>('PROSPECT');
  const [formAddress, setFormAddress] = useState('');
  const [formDob, setFormDob] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadAccounts = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      qs.set('segment', segment);
      qs.set('page', String(page));
      qs.set('limit', '20');
      if (statusFilter) qs.set('status', statusFilter);
      if (tierFilter) qs.set('tier', tierFilter);
      if (debouncedSearch) qs.set('search', debouncedSearch);
      if (selectedBranchId) qs.set('branchId', String(selectedBranchId));
      const res = await crmFetchJson<AccountRow[]>(`/api/v1/crm/accounts?${qs.toString()}`, {
        signal: ctrl.signal,
      });
      setItems(res.data);
      setTotalPages(Math.max(1, Number(res.meta?.totalPages ?? 1)));
    } catch (e: unknown) {
      if ((e as Error)?.name === 'AbortError') return;
      setError(e instanceof Error ? e.message : isEn ? 'Failed to load accounts' : 'Không tải được danh sách khách hàng.');
    } finally {
      setLoading(false);
    }
  }, [segment, page, statusFilter, tierFilter, debouncedSearch, selectedBranchId, isEn]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAccounts();
    }, 0);
    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [loadAccounts]);

  const handleCreate = async () => {
    await runLocked(async () => {
      setFormError(null);
      try {
        await crmFetchJson('/api/v1/crm/accounts', {
          method: 'POST',
          body: JSON.stringify({
            customerSegment: segment,
            branchId: selectedBranchId || undefined,
            name: formName.trim(),
            taxCode: segment === 'B2B' ? formTaxCode.trim() || null : null,
            phone: formPhone.trim() || null,
            email: formEmail.trim() || null,
            zaloId: formZalo.trim() || null,
            city: formCity.trim() || null,
            tier: formTier,
            status: formStatus,
            billingAddress: formAddress.trim() || null,
            dateOfBirth: segment === 'B2C' ? formDob || null : null,
          }),
        });
        setDrawerOpen(false);
        setFormName('');
        setFormTaxCode('');
        setFormPhone('');
        setFormEmail('');
        setFormZalo('');
        setFormCity('');
        setFormAddress('');
        setFormDob('');
        await loadAccounts();
      } catch (e: unknown) {
        setFormError(e instanceof Error ? e.message : isEn ? 'Create failed' : 'Tạo khách hàng thất bại.');
      }
    }, 'create-account');
  };

  const canWrite = hasPermission('crm.accounts.write');
  const canExport = hasPermission('crm.export');
  const exportUrl = `/api/v1/crm/accounts/export?segment=${segment}${statusFilter ? `&status=${statusFilter}` : ''}${selectedBranchId ? `&branchId=${selectedBranchId}` : ''}`;

  const createBtnLabel =
    segment === 'B2B'
      ? isEn
        ? 'New B2B Account'
        : 'Thêm Doanh nghiệp B2B'
      : isEn
        ? 'New B2C Customer'
        : 'Thêm Khách cá nhân B2C';

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isEn ? 'Customer Accounts (360°)' : 'Hồ sơ Khách hàng (360°)'}
          </h1>
          <p className="text-sm text-slate-500">
            {segment === 'B2B'
              ? isEn
                ? 'Corporate directory — parent/subsidiary hierarchy, tax IDs & buying-committee contacts.'
                : 'Danh bạ Doanh nghiệp B2B — MST, cây công ty mẹ–con, đa người liên hệ & tổng hợp doanh thu.'
              : isEn
                ? 'Individual B2C directory — personal profile, Zalo/Phone preferences & purchase history.'
                : 'Danh bạ Cá nhân B2C — hồ sơ cá nhân, kênh Zalo/SĐT ưu tiên & lịch sử dịch vụ.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CrmSegmentSwitch
            value={segment}
            onChange={(next) => {
              setSegment(next);
              setPage(1);
            }}
          />
          {canExport && (
            <a href={exportUrl} className={CRM_BTN.secondary}>
              <IconDownload size={15} />
              {isEn ? 'Export Excel' : 'Xuất Excel'}
            </a>
          )}
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setDrawerOpen(true);
              }}
              className={CRM_BTN.primary}
            >
              <IconPlus size={15} />
              {createBtnLabel}
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className={`flex flex-wrap items-center justify-between gap-3 ${CRM_CARD} p-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className={CRM_SELECT_SM}
            aria-label={isEn ? 'Filter by status' : 'Lọc theo trạng thái'}
          >
            <option value="">{isEn ? 'All Statuses' : 'Mọi trạng thái'}</option>
            <option value="PROSPECT">{getAccountStatusLabel('PROSPECT', isEn)}</option>
            <option value="ACTIVE">{getAccountStatusLabel('ACTIVE', isEn)}</option>
            <option value="AT_RISK">{getAccountStatusLabel('AT_RISK', isEn)}</option>
            <option value="INACTIVE">{getAccountStatusLabel('INACTIVE', isEn)}</option>
          </select>
          <select
            value={tierFilter}
            onChange={(e) => {
              setTierFilter(e.target.value);
              setPage(1);
            }}
            className={CRM_SELECT_SM}
            aria-label={isEn ? 'Filter by tier' : 'Lọc theo phân hạng'}
          >
            <option value="">{isEn ? 'All Tiers' : 'Mọi phân hạng'}</option>
            <option value="STANDARD">{getAccountTierLabel('STANDARD', isEn)}</option>
            <option value="SILVER">{getAccountTierLabel('SILVER', isEn)}</option>
            <option value="GOLD">{getAccountTierLabel('GOLD', isEn)}</option>
            <option value="VIP">{getAccountTierLabel('VIP', isEn)}</option>
            <option value="STRATEGIC">{getAccountTierLabel('STRATEGIC', isEn)}</option>
          </select>
        </div>

        <div className="relative w-full sm:w-72">
          <IconSearch
            size={15}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={isEn ? 'Search code, name, tax ID, phone...' : 'Tìm mã KH, tên, MST, SĐT...'}
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-9 text-xs text-slate-800 outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {error && <CrmErrorBanner message={error} onRetry={() => void loadAccounts()} />}

      {loading ? (
        <SkeletonTable rows={6} columns={7} />
      ) : items.length === 0 ? (
        <CrmEmptyState
          icon={<IconBuilding size={20} />}
          title={
            segment === 'B2B'
              ? isEn
                ? 'No B2B accounts found'
                : 'Chưa có Khách hàng Doanh nghiệp B2B'
              : isEn
                ? 'No B2C customers found'
                : 'Chưa có Khách hàng Cá nhân B2C'
          }
          description={
            isEn
              ? 'Create a customer profile directly or convert a qualified Lead.'
              : 'Tạo hồ sơ khách hàng trực tiếp hoặc chuyển đổi 1-Click từ Leads.'
          }
          action={
            canWrite ? (
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setDrawerOpen(true);
                }}
                className={CRM_BTN.primary}
              >
                <IconPlus size={15} />
                {createBtnLabel}
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className={`overflow-x-auto ${CRM_CARD}`}>
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="px-4 py-3">{isEn ? 'Code' : 'Mã KH'}</th>
                <th className="px-4 py-3">
                  {segment === 'B2B' ? (isEn ? 'Company' : 'Doanh nghiệp') : isEn ? 'Customer' : 'Khách hàng'}
                </th>
                <th className="px-4 py-3">{isEn ? 'Contact Info' : 'Liên lạc'}</th>
                <th className="px-4 py-3">{isEn ? 'Tier' : 'Hạng'}</th>
                <th className="px-4 py-3">{isEn ? 'Status' : 'Trạng thái'}</th>
                <th className="px-4 py-3">{isEn ? 'Owner' : 'Phụ trách'}</th>
                <th className="px-4 py-3 text-right">{isEn ? 'Profile' : 'Hồ sơ 360°'}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((acc) => (
                <tr key={acc.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                    <div>{acc.accountCode}</div>
                    <div className="text-[11px] font-normal text-slate-400">
                      {formatCrmDate(acc.createdAt)}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/crm/accounts/${acc.id}`}
                      className="font-semibold text-slate-900 hover:text-blue-600"
                    >
                      {acc.name}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {segment === 'B2B' && acc.taxCode ? `MST: ${acc.taxCode}` : ''}
                      {acc.city ? `${segment === 'B2B' && acc.taxCode ? ' · ' : ''}${acc.city}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <div>{acc.phone || '—'}</div>
                    <div className="max-w-[180px] truncate text-slate-400">{acc.email || '—'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <CrmBadge label={getAccountTierLabel(acc.tier, isEn)} tone={getAccountTierTone(acc.tier)} />
                  </td>
                  <td className="px-4 py-3">
                    <CrmBadge
                      label={getAccountStatusLabel(acc.status, isEn)}
                      tone={getAccountStatusTone(acc.status)}
                    />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{acc.ownerName || '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/crm/accounts/${acc.id}`} className={CRM_BTN.subtle}>
                      {isEn ? 'Open 360°' : 'Xem 360°'}
                      <IconArrowRight size={13} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2.5 text-xs text-slate-500">
              <span>{isEn ? `Page ${page} / ${totalPages}` : `Trang ${page} / ${totalPages}`}</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className={CRM_BTN.pagination}
                >
                  {isEn ? 'Prev' : 'Trước'}
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className={CRM_BTN.pagination}
                >
                  {isEn ? 'Next' : 'Sau'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quick Create Drawer */}
      <CrmDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        maxWidthClass="max-w-lg"
        title={
          segment === 'B2B'
            ? isEn
              ? 'Create B2B Corporate Account'
              : 'Thêm Khách hàng Doanh nghiệp (B2B)'
            : isEn
              ? 'Create B2C Individual Customer'
              : 'Thêm Khách hàng Cá nhân (B2C)'
        }
        footer={
          <>
            <button type="button" onClick={() => setDrawerOpen(false)} className={CRM_BTN.secondary}>
              {isEn ? 'Cancel' : 'Hủy'}
            </button>
            <LoadingButton
              type="button"
              isLoading={isKeyLocked('create-account')}
              onClick={() => void handleCreate()}
              className={CRM_BTN.primary}
            >
              {isEn ? 'Save Account' : 'Lưu Khách hàng'}
            </LoadingButton>
          </>
        }
      >
        {formError && <CrmErrorBanner message={formError} />}
        <div>
          <label className={CRM_LABEL}>
            {segment === 'B2B'
              ? isEn
                ? 'Company Name *'
                : 'Tên Doanh nghiệp *'
              : isEn
                ? 'Full Name *'
                : 'Họ tên Khách hàng *'}
          </label>
          <input
            type="text"
            value={formName}
            onChange={(e) => setFormName(e.target.value)}
            className={CRM_INPUT}
          />
        </div>
        {segment === 'B2B' ? (
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Tax ID' : 'Mã số thuế'}</label>
            <input
              type="text"
              value={formTaxCode}
              onChange={(e) => setFormTaxCode(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={CRM_LABEL}>Zalo ID</label>
              <input
                type="text"
                value={formZalo}
                onChange={(e) => setFormZalo(e.target.value)}
                className={CRM_INPUT}
              />
            </div>
            <div>
              <label className={CRM_LABEL}>{isEn ? 'Date of Birth' : 'Ngày sinh'}</label>
              <input
                type="date"
                value={formDob}
                onChange={(e) => setFormDob(e.target.value)}
                className={CRM_INPUT}
              />
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Phone' : 'Số điện thoại'}</label>
            <input
              type="text"
              value={formPhone}
              onChange={(e) => setFormPhone(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
          <div>
            <label className={CRM_LABEL}>Email</label>
            <input
              type="email"
              value={formEmail}
              onChange={(e) => setFormEmail(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Tier' : 'Phân hạng'}</label>
            <select
              value={formTier}
              onChange={(e) => setFormTier(e.target.value as AccountRow['tier'])}
              className={CRM_INPUT}
            >
              <option value="STANDARD">{getAccountTierLabel('STANDARD', isEn)}</option>
              <option value="SILVER">{getAccountTierLabel('SILVER', isEn)}</option>
              <option value="GOLD">{getAccountTierLabel('GOLD', isEn)}</option>
              <option value="VIP">{getAccountTierLabel('VIP', isEn)}</option>
              <option value="STRATEGIC">{getAccountTierLabel('STRATEGIC', isEn)}</option>
            </select>
          </div>
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Status' : 'Trạng thái'}</label>
            <select
              value={formStatus}
              onChange={(e) => setFormStatus(e.target.value as AccountRow['status'])}
              className={CRM_INPUT}
            >
              <option value="PROSPECT">{getAccountStatusLabel('PROSPECT', isEn)}</option>
              <option value="ACTIVE">{getAccountStatusLabel('ACTIVE', isEn)}</option>
              <option value="AT_RISK">{getAccountStatusLabel('AT_RISK', isEn)}</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'City' : 'Tỉnh / Thành phố'}</label>
            <input
              type="text"
              value={formCity}
              onChange={(e) => setFormCity(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Address' : 'Địa chỉ'}</label>
            <input
              type="text"
              value={formAddress}
              onChange={(e) => setFormAddress(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
        </div>
      </CrmDrawer>
    </div>
  );
}
