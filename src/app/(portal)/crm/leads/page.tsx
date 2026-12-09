'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  IconAlertTriangle,
  IconArrowRight,
  IconDownload,
  IconFlame,
  IconPlus,
  IconSearch,
  IconTrash,
  IconUpload,
  IconUsers,
} from '@tabler/icons-react';
import {
  CRM_BTN,
  CRM_CARD,
  CRM_INPUT,
  CRM_LABEL,
  CrmBadge,
  CrmDrawer,
  CrmEmptyState,
  CrmErrorBanner,
  CrmSegmentSwitch,
  crmFetchJson,
  formatCrmDate,
  type CrmSegmentValue,
} from '@/components/crm/CrmUiKit';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { LoadingButton } from '@/components/ui/Loading';
import { SkeletonKpiGrid, SkeletonTable } from '@/components/ui/Skeleton';
import { formatVND } from '@/lib/portable/currency-utils';
import { useActionLock } from '@/lib/portable/use-action-lock';
import { useI18n } from '@/shared/i18n/I18nContext';

interface LeadRow {
  id: number;
  leadCode: string;
  customerSegment: CrmSegmentValue;
  fullName: string;
  companyName: string | null;
  jobTitle: string | null;
  phone: string | null;
  email: string | null;
  zaloId: string | null;
  taxCode: string | null;
  sourceCode: string | null;
  rating: 'COLD' | 'WARM' | 'HOT';
  leadScore: number;
  estimatedBudget: number | null;
  status: 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'CONVERTED' | 'DISQUALIFIED';
  ownerName: string | null;
  convertedAccountId: number | null;
  convertedDealId: number | null;
  version: number;
  createdAt: string;
}

interface LeadSummary {
  total: number;
  newCount: number;
  contactedCount: number;
  qualifiedCount: number;
  convertedCount: number;
  hotCount: number;
  conversionRate: number;
}

interface DuplicateHit {
  entityType: string;
  entityId: number;
  code: string | null;
  name: string;
  matchedBy: string;
}

export default function CrmLeadsPage() {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const { user, selectedBranchId, selectedYear, hasPermission } = usePortalAuth();
  const { isKeyLocked, runLocked } = useActionLock();

  const [segment, setSegment] = useState<CrmSegmentValue>('B2B');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [ratingFilter, setRatingFilter] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<LeadRow[]>([]);
  const [summary, setSummary] = useState<LeadSummary | null>(null);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Quick Create Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [formFullName, setFormFullName] = useState('');
  const [formCompany, setFormCompany] = useState('');
  const [formJobTitle, setFormJobTitle] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formZalo, setFormZalo] = useState('');
  const [formTaxCode, setFormTaxCode] = useState('');
  const [formSource, setFormSource] = useState('WEBSITE');
  const [formBudget, setFormBudget] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [dupHits, setDupHits] = useState<DuplicateHit[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  // Convert Modal
  const [convertTarget, setConvertTarget] = useState<LeadRow | null>(null);
  const [convertCreateDeal, setConvertCreateDeal] = useState(true);
  const [convertDealTitle, setConvertDealTitle] = useState('');
  const [convertDealAmount, setConvertDealAmount] = useState('');

  // Delete Confirm Modal
  const [deleteTarget, setDeleteTarget] = useState<LeadRow | null>(null);

  // Import Modal
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<{
    totalRows: number;
    validCount: number;
    duplicateCount: number;
    errorCount: number;
    createdCount: number;
    errors: { rowNumber: number; message: string }[];
    duplicates: { rowNumber: number; fullName: string; reason: string }[];
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadLeads = useCallback(async () => {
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
      if (ratingFilter) qs.set('rating', ratingFilter);
      if (debouncedSearch) qs.set('search', debouncedSearch);
      if (selectedBranchId) qs.set('branchId', String(selectedBranchId));
      if (selectedYear !== null) qs.set('year', String(selectedYear));

      const res = await crmFetchJson<{ items: LeadRow[]; summary: LeadSummary }>(
        `/api/v1/crm/leads?${qs.toString()}`,
        { signal: ctrl.signal },
      );
      setItems(res.data.items);
      setSummary(res.data.summary);
      setTotalPages(Math.max(1, Number(res.meta?.totalPages ?? 1)));
    } catch (e: unknown) {
      if ((e as Error)?.name === 'AbortError') return;
      setError(e instanceof Error ? e.message : isEn ? 'Failed to load leads' : 'Không tải được danh sách Lead.');
    } finally {
      setLoading(false);
    }
  }, [segment, page, statusFilter, ratingFilter, debouncedSearch, selectedBranchId, selectedYear, isEn]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLeads();
    }, 0);
    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [loadLeads]);

  const runDuplicateCheck = async () => {
    if (!formPhone.trim() && !formEmail.trim() && !formTaxCode.trim()) {
      setDupHits([]);
      return;
    }
    try {
      const res = await crmFetchJson<{ duplicates: DuplicateHit[] }>(
        '/api/v1/crm/leads/check-duplicate',
        {
          method: 'POST',
          body: JSON.stringify({
            phone: formPhone.trim() || null,
            email: formEmail.trim() || null,
            taxCode: segment === 'B2B' ? formTaxCode.trim() || null : null,
          }),
        },
      );
      setDupHits(res.data.duplicates);
    } catch {
      setDupHits([]);
    }
  };

  const resetDrawer = () => {
    setFormFullName('');
    setFormCompany('');
    setFormJobTitle('');
    setFormPhone('');
    setFormEmail('');
    setFormZalo('');
    setFormTaxCode('');
    setFormSource(segment === 'B2C' ? 'ZALO_OA' : 'WEBSITE');
    setFormBudget('');
    setFormNotes('');
    setShowAdvanced(false);
    setDupHits([]);
    setFormError(null);
  };

  const handleCreateLead = async () => {
    await runLocked(async () => {
      setFormError(null);
      try {
        await crmFetchJson('/api/v1/crm/leads', {
          method: 'POST',
          body: JSON.stringify({
            customerSegment: segment,
            branchId: selectedBranchId || undefined,
            fullName: formFullName.trim(),
            companyName: segment === 'B2B' ? formCompany.trim() : null,
            jobTitle: formJobTitle.trim() || null,
            phone: formPhone.trim() || null,
            email: formEmail.trim() || null,
            zaloId: formZalo.trim() || null,
            taxCode: segment === 'B2B' ? formTaxCode.trim() || null : null,
            sourceCode: formSource,
            estimatedBudget: formBudget ? Number(formBudget) : null,
            notes: formNotes.trim() || null,
          }),
        });
        setDrawerOpen(false);
        resetDrawer();
        await loadLeads();
      } catch (e: unknown) {
        setFormError(e instanceof Error ? e.message : isEn ? 'Failed to create lead' : 'Không thể tạo Lead.');
      }
    }, 'create-lead');
  };

  const handleConvertLead = async () => {
    if (!convertTarget) return;
    await runLocked(async () => {
      try {
        await crmFetchJson(`/api/v1/crm/leads/${convertTarget.id}/convert`, {
          method: 'POST',
          body: JSON.stringify({
            createDeal: convertCreateDeal,
            dealTitle: convertDealTitle.trim() || undefined,
            dealAmount: convertDealAmount ? Number(convertDealAmount) : undefined,
          }),
        });
        setConvertTarget(null);
        await loadLeads();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : isEn ? 'Convert failed' : 'Chuyển đổi Lead thất bại.');
      }
    }, 'convert-lead');
  };

  const handleConfirmDeleteLead = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    await runLocked(async () => {
      try {
        await crmFetchJson(`/api/v1/crm/leads/${id}`, { method: 'DELETE' });
        setDeleteTarget(null);
        await loadLeads();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : isEn ? 'Delete failed' : 'Không thể lưu trữ Lead.');
      }
    }, `del-lead-${id}`);
  };

  const handleImportSubmit = async (commit: boolean) => {
    if (!importFile) return;
    await runLocked(async () => {
      const fd = new FormData();
      fd.append('file', importFile);
      fd.append('segment', segment);
      fd.append('commit', String(commit));
      try {
        const res = await crmFetchJson<typeof importPreview>('/api/v1/crm/leads/import', {
          method: 'POST',
          body: fd,
        });
        setImportPreview(res.data);
        if (commit && res.data && res.data.createdCount > 0) {
          await loadLeads();
        }
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : isEn ? 'Import failed' : 'Import thất bại.');
      }
    }, 'import-leads');
  };

  const canWrite = hasPermission('crm.leads.write');
  const canDelete = hasPermission('crm.leads.delete');
  const canImport = hasPermission('crm.import');
  const canExport = hasPermission('crm.export');

  const exportUrl = `/api/v1/crm/leads/export?segment=${segment}${statusFilter ? `&status=${statusFilter}` : ''}${selectedBranchId ? `&branchId=${selectedBranchId}` : ''}`;

  const statusTone = (st: LeadRow['status']) => {
    if (st === 'CONVERTED') return 'emerald' as const;
    if (st === 'QUALIFIED') return 'blue' as const;
    if (st === 'CONTACTED') return 'cyan' as const;
    if (st === 'DISQUALIFIED') return 'rose' as const;
    return 'amber' as const;
  };

  const statusLabel = (st: LeadRow['status']) => {
    const map: Record<LeadRow['status'], { vi: string; en: string }> = {
      NEW: { vi: 'Mới tiếp nhận', en: 'New' },
      CONTACTED: { vi: 'Đã liên hệ', en: 'Contacted' },
      QUALIFIED: { vi: 'Đủ điều kiện', en: 'Qualified' },
      CONVERTED: { vi: 'Đã chuyển đổi', en: 'Converted' },
      DISQUALIFIED: { vi: 'Không phù hợp', en: 'Disqualified' },
    };
    return isEn ? map[st].en : map[st].vi;
  };

  return (
    <div className="w-full space-y-5">
      {/* Header & Unified B2B / B2C Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isEn ? 'CRM Leads Management' : 'Quản lý Khách hàng Tiềm năng (Leads)'}
          </h1>
          <p className="text-sm text-slate-500">
            {segment === 'B2B'
              ? isEn
                ? 'Independent B2B Corporate pipeline — company profile, tax ID & 1-click conversion.'
                : 'Không gian B2B Doanh nghiệp độc lập — hồ sơ công ty, MST, chấm điểm & chuyển đổi 1-Click.'
              : isEn
                ? 'Independent B2C Individual pipeline — fast intake via Phone/Zalo & rapid qualification.'
                : 'Không gian B2C Cá nhân độc lập — tiếp nhận nhanh qua SĐT/Zalo & tư vấn chốt đơn tốc độ cao.'}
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
          {canImport && (
            <button
              type="button"
              onClick={() => {
                setImportPreview(null);
                setImportFile(null);
                setImportOpen(true);
              }}
              className={CRM_BTN.secondary}
            >
              <IconUpload size={15} />
              {isEn ? 'Import Excel' : 'Nhập Excel'}
            </button>
          )}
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
                resetDrawer();
                setDrawerOpen(true);
              }}
              className={CRM_BTN.primary}
            >
              <IconPlus size={15} />
              {segment === 'B2B'
                ? isEn
                  ? 'New B2B Lead'
                  : 'Thêm Lead B2B'
                : isEn
                  ? 'New B2C Lead'
                  : 'Thêm Lead B2C'}
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      {loading && !summary ? (
        <SkeletonKpiGrid count={4} />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className={`${CRM_CARD} p-4`}>
            <p className="text-xs font-medium text-slate-500">
              {isEn ? `Total ${segment} Leads` : `Tổng Lead ${segment}`}
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
              {summary?.total ?? 0}
            </p>
          </div>
          <div className={`${CRM_CARD} p-4`}>
            <p className="text-xs font-medium text-slate-500">
              {isEn ? 'New / Qualified' : 'Mới / Đủ điều kiện'}
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-blue-600">
              {summary?.newCount ?? 0}{' '}
              <span className="text-sm text-slate-400">/ {summary?.qualifiedCount ?? 0}</span>
            </p>
          </div>
          <div className={`${CRM_CARD} p-4`}>
            <p className="text-xs font-medium text-slate-500">
              {isEn ? 'Hot Leads (Active)' : 'Lead Nóng (HOT)'}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold tabular-nums text-rose-600">
              <IconFlame size={20} />
              {summary?.hotCount ?? 0}
            </p>
          </div>
          <div className={`${CRM_CARD} p-4`}>
            <p className="text-xs font-medium text-slate-500">
              {isEn ? 'Conversion Rate' : 'Tỷ lệ Chuyển đổi'}
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-600">
              {summary?.conversionRate ?? 0}%
            </p>
          </div>
        </div>
      )}

      {/* Quick Filter Chips & Search */}
      <div className={`flex flex-wrap items-center justify-between gap-3 ${CRM_CARD} p-3`}>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: '', label: isEn ? 'All' : 'Tất cả' },
            { key: 'NEW', label: isEn ? 'New' : 'Mới' },
            { key: 'CONTACTED', label: isEn ? 'Contacted' : 'Đã liên hệ' },
            { key: 'QUALIFIED', label: isEn ? 'Qualified' : 'Đủ điều kiện' },
            { key: 'CONVERTED', label: isEn ? 'Converted' : 'Đã chuyển đổi' },
          ].map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => {
                setStatusFilter(chip.key);
                setPage(1);
              }}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                statusFilter === chip.key
                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {chip.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setRatingFilter(ratingFilter === 'HOT' ? '' : 'HOT');
              setPage(1);
            }}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
              ratingFilter === 'HOT'
                ? 'border-rose-600 bg-rose-600 text-white'
                : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
            }`}
          >
            <IconFlame size={13} />
            HOT
          </button>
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
            placeholder={
              segment === 'B2B'
                ? isEn
                  ? 'Search code, company, phone, tax ID...'
                  : 'Tìm mã, công ty, SĐT, MST...'
                : isEn
                  ? 'Search code, name, phone, email...'
                  : 'Tìm mã, họ tên, SĐT, email...'
            }
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-9 text-xs text-slate-800 outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {error && <CrmErrorBanner message={error} onRetry={() => void loadLeads()} />}

      {/* Table */}
      {loading ? (
        <SkeletonTable rows={6} columns={7} />
      ) : items.length === 0 ? (
        <CrmEmptyState
          icon={<IconUsers size={20} />}
          title={
            segment === 'B2B'
              ? isEn
                ? 'No B2B leads yet'
                : 'Chưa có Lead B2B nào'
              : isEn
                ? 'No B2C leads yet'
                : 'Chưa có Lead B2C nào'
          }
          description={
            isEn
              ? 'Create your first lead or import from Excel to start qualifying opportunities.'
              : 'Tạo Lead đầu tiên hoặc nhập nhanh từ Excel để bắt đầu chăm sóc và chuyển đổi cơ hội.'
          }
          action={
            canWrite ? (
              <button
                type="button"
                onClick={() => {
                  resetDrawer();
                  setDrawerOpen(true);
                }}
                className={CRM_BTN.primary}
              >
                <IconPlus size={15} />
                {isEn ? 'Create Lead' : 'Tạo Lead mới'}
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className={`overflow-x-auto ${CRM_CARD}`}>
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="px-4 py-3">{isEn ? 'Code' : 'Mã'}</th>
                <th className="px-4 py-3">
                  {segment === 'B2B'
                    ? isEn
                      ? 'Company & Contact'
                      : 'Công ty & Liên hệ'
                    : isEn
                      ? 'Customer'
                      : 'Khách hàng Cá nhân'}
                </th>
                <th className="px-4 py-3">{isEn ? 'Channels' : 'Kênh liên lạc'}</th>
                <th className="px-4 py-3">{isEn ? 'Score' : 'Điểm'}</th>
                <th className="px-4 py-3 text-right">{isEn ? 'Est. Budget' : 'Ngân sách'}</th>
                <th className="px-4 py-3">{isEn ? 'Status' : 'Trạng thái'}</th>
                <th className="px-4 py-3">{isEn ? 'Owner' : 'Phụ trách'}</th>
                <th className="px-4 py-3 text-right">{isEn ? 'Actions' : 'Thao tác'}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                    <div>{row.leadCode}</div>
                    <div className="text-[11px] font-normal text-slate-400">
                      {formatCrmDate(row.createdAt)}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {segment === 'B2B' ? (
                      <>
                        <div className="max-w-xs truncate font-semibold text-slate-900">
                          {row.companyName || row.fullName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {row.fullName}
                          {row.jobTitle ? ` · ${row.jobTitle}` : ''}
                          {row.taxCode ? ` · MST: ${row.taxCode}` : ''}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-semibold text-slate-900">{row.fullName}</div>
                        {row.zaloId && (
                          <div className="text-xs text-cyan-700">Zalo: {row.zaloId}</div>
                        )}
                      </>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <div>{row.phone || '—'}</div>
                    <div className="max-w-[180px] truncate text-slate-400">{row.email || '—'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <CrmBadge
                      label={`${row.rating} · ${row.leadScore}`}
                      tone={row.rating === 'HOT' ? 'rose' : row.rating === 'WARM' ? 'amber' : 'slate'}
                    />
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-800">
                    {row.estimatedBudget ? formatVND(row.estimatedBudget) : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <CrmBadge label={statusLabel(row.status)} tone={statusTone(row.status)} />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {row.ownerName || user?.fullName || '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {row.status === 'CONVERTED' && row.convertedAccountId ? (
                        <Link
                          href={`/crm/accounts/${row.convertedAccountId}`}
                          className={CRM_BTN.subtleEmerald}
                        >
                          {isEn ? 'Account 360°' : 'Hồ sơ 360°'}
                          <IconArrowRight size={13} />
                        </Link>
                      ) : (
                        canWrite &&
                        row.status !== 'DISQUALIFIED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setConvertTarget(row);
                              setConvertCreateDeal(true);
                              setConvertDealTitle(
                                `${isEn ? 'Opportunity' : 'Cơ hội'} ${row.companyName || row.fullName}`,
                              );
                              setConvertDealAmount(row.estimatedBudget ? String(row.estimatedBudget) : '');
                            }}
                            className={CRM_BTN.subtle}
                          >
                            {isEn ? 'Convert' : 'Chuyển đổi'}
                            <IconArrowRight size={13} />
                          </button>
                        )
                      )}
                      {canDelete && row.status !== 'CONVERTED' && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(row)}
                          disabled={isKeyLocked(`del-lead-${row.id}`)}
                          className={CRM_BTN.iconDanger}
                          aria-label={isEn ? 'Archive Lead' : 'Lưu trữ Lead'}
                          title={isEn ? 'Archive Lead' : 'Lưu trữ Lead'}
                        >
                          <IconTrash size={15} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2.5 text-xs text-slate-500">
              <span>
                {isEn ? `Page ${page} / ${totalPages}` : `Trang ${page} / ${totalPages}`}
              </span>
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

      {/* Slide-Over Quick Create Drawer */}
      <CrmDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        maxWidthClass="max-w-lg"
        title={
          segment === 'B2B'
            ? isEn
              ? 'Create B2B Corporate Lead'
              : 'Tạo Lead B2B Doanh nghiệp'
            : isEn
              ? 'Create B2C Individual Lead'
              : 'Tạo Lead B2C Cá nhân'
        }
        subtitle={
          isEn
            ? 'Auto duplicate detection & instant lead scoring.'
            : 'Tự động phát hiện trùng SĐT/Email/MST và chấm điểm Lead.'
        }
        footer={
          <>
            <button type="button" onClick={() => setDrawerOpen(false)} className={CRM_BTN.secondary}>
              {isEn ? 'Cancel' : 'Hủy'}
            </button>
            <LoadingButton
              type="button"
              isLoading={isKeyLocked('create-lead')}
              onClick={() => void handleCreateLead()}
              className={CRM_BTN.primary}
            >
              {isEn ? 'Save Lead' : 'Lưu Lead'}
            </LoadingButton>
          </>
        }
      >
        {formError && <CrmErrorBanner message={formError} />}

        {dupHits.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <div className="flex items-center gap-1.5 font-semibold">
              <IconAlertTriangle size={15} />
              {isEn ? 'Possible duplicates detected:' : 'Phát hiện dữ liệu có thể bị trùng:'}
            </div>
            <ul className="mt-1 list-disc pl-5">
              {dupHits.slice(0, 4).map((d, idx) => (
                <li key={idx}>
                  [{d.entityType}] {d.name} ({d.matchedBy})
                </li>
              ))}
            </ul>
          </div>
        )}

        {segment === 'B2B' && (
          <div>
            <label className={CRM_LABEL}>
              {isEn ? 'Company Name *' : 'Tên công ty / Tổ chức *'}
            </label>
            <input
              type="text"
              value={formCompany}
              onChange={(e) => setFormCompany(e.target.value)}
              placeholder={isEn ? 'e.g. Acme Vietnam JSC' : 'VD: Công ty Cổ phần Công nghệ ABC'}
              className={CRM_INPUT}
            />
          </div>
        )}

        <div>
          <label className={CRM_LABEL}>
            {segment === 'B2B'
              ? isEn
                ? 'Contact Full Name *'
                : 'Họ tên người liên hệ *'
              : isEn
                ? 'Customer Full Name *'
                : 'Họ tên khách hàng *'}
          </label>
          <input
            type="text"
            value={formFullName}
            onChange={(e) => setFormFullName(e.target.value)}
            className={CRM_INPUT}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Phone' : 'Số điện thoại'}</label>
            <input
              type="text"
              value={formPhone}
              onChange={(e) => setFormPhone(e.target.value)}
              onBlur={() => void runDuplicateCheck()}
              placeholder="0901234567"
              className={CRM_INPUT}
            />
          </div>
          <div>
            <label className={CRM_LABEL}>Email</label>
            <input
              type="email"
              value={formEmail}
              onChange={(e) => setFormEmail(e.target.value)}
              onBlur={() => void runDuplicateCheck()}
              className={CRM_INPUT}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Lead Source' : 'Nguồn tiếp cận'}</label>
            <select
              value={formSource}
              onChange={(e) => setFormSource(e.target.value)}
              className={CRM_INPUT}
            >
              <option value="WEBSITE">Website</option>
              <option value="ZALO_OA">Zalo OA</option>
              <option value="SOCIAL">Social Ads</option>
              <option value="REFERRAL">{isEn ? 'Referral' : 'Giới thiệu'}</option>
              <option value="PARTNER">{isEn ? 'Partner' : 'Đối tác'}</option>
              <option value="EVENT">{isEn ? 'Event' : 'Hội thảo'}</option>
              <option value="INBOUND_CALL">Hotline</option>
              <option value="COLD_OUTREACH">Outbound</option>
            </select>
          </div>
          <div>
            <label className={CRM_LABEL}>
              {isEn ? 'Est. Budget (VND)' : 'Ngân sách dự kiến (₫)'}
            </label>
            <input
              type="number"
              min="0"
              value={formBudget}
              onChange={(e) => setFormBudget(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
        </div>

        {/* Progressive Disclosure for Extended Info */}
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="text-xs font-semibold text-blue-600 hover:underline"
        >
          {showAdvanced
            ? isEn
              ? 'Hide additional details'
              : 'Thu gọn thông tin bổ sung'
            : isEn
              ? '+ Additional details (Tax ID, Zalo, Job Title, Notes)'
              : '+ Thông tin bổ sung (MST, Zalo, Chức danh, Ghi chú)'}
        </button>

        {showAdvanced && (
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="grid grid-cols-2 gap-3">
              {segment === 'B2B' ? (
                <>
                  <div>
                    <label className={CRM_LABEL}>{isEn ? 'Tax ID' : 'Mã số thuế'}</label>
                    <input
                      type="text"
                      value={formTaxCode}
                      onChange={(e) => setFormTaxCode(e.target.value)}
                      onBlur={() => void runDuplicateCheck()}
                      className={CRM_INPUT}
                    />
                  </div>
                  <div>
                    <label className={CRM_LABEL}>{isEn ? 'Job Title' : 'Chức danh'}</label>
                    <input
                      type="text"
                      value={formJobTitle}
                      onChange={(e) => setFormJobTitle(e.target.value)}
                      className={CRM_INPUT}
                    />
                  </div>
                </>
              ) : (
                <div className="col-span-2">
                  <label className={CRM_LABEL}>
                    {isEn ? 'Zalo ID / Zalo Phone' : 'Zalo ID / SĐT Zalo'}
                  </label>
                  <input
                    type="text"
                    value={formZalo}
                    onChange={(e) => setFormZalo(e.target.value)}
                    className={CRM_INPUT}
                  />
                </div>
              )}
            </div>
            <div>
              <label className={CRM_LABEL}>{isEn ? 'Notes' : 'Ghi chú nhu cầu'}</label>
              <textarea
                rows={3}
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                className={CRM_INPUT}
              />
            </div>
          </div>
        )}
      </CrmDrawer>

      {/* 1-Click Convert Lead Modal */}
      {convertTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className={`w-full max-w-md overflow-hidden ${CRM_CARD} shadow-2xl`}>
            <div className="border-b border-slate-200 bg-[#F8F9FB] px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">
                {isEn ? 'Convert Lead (1-Click)' : 'Chuyển đổi Lead 1-Click'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {isEn
                  ? `Will create a ${convertTarget.customerSegment} Account, Primary Contact, and transfer all activity history.`
                  : `Tự động tạo Hồ sơ Khách hàng ${convertTarget.customerSegment}, Người liên hệ chính và chuyển toàn bộ lịch sử chăm sóc.`}
              </p>
            </div>
            <div className="space-y-3 p-5">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={convertCreateDeal}
                  onChange={(e) => setConvertCreateDeal(e.target.checked)}
                />
                {isEn ? 'Also create a Sales Opportunity (Deal)' : 'Tạo đồng thời Cơ hội bán hàng (Deal)'}
              </label>
              {convertCreateDeal && (
                <>
                  <div>
                    <label className={CRM_LABEL}>{isEn ? 'Deal Title' : 'Tên Cơ hội'}</label>
                    <input
                      type="text"
                      value={convertDealTitle}
                      onChange={(e) => setConvertDealTitle(e.target.value)}
                      className={CRM_INPUT}
                    />
                  </div>
                  <div>
                    <label className={CRM_LABEL}>
                      {isEn ? 'Expected Value (VND)' : 'Giá trị dự kiến (₫)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={convertDealAmount}
                      onChange={(e) => setConvertDealAmount(e.target.value)}
                      className={CRM_INPUT}
                    />
                  </div>
                </>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-[#F1F4F8] px-5 py-3">
              <button type="button" onClick={() => setConvertTarget(null)} className={CRM_BTN.secondary}>
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <LoadingButton
                type="button"
                isLoading={isKeyLocked('convert-lead')}
                onClick={() => void handleConvertLead()}
                className={CRM_BTN.primary}
              >
                {isEn ? 'Confirm Convert' : 'Xác nhận Chuyển đổi'}
              </LoadingButton>
            </div>
          </div>
        </div>
      )}

      {/* Import Excel Modal */}
      {importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className={`w-full max-w-lg overflow-hidden ${CRM_CARD} shadow-2xl`}>
            <div className="border-b border-slate-200 bg-[#F8F9FB] px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">
                {isEn ? `Import ${segment} Leads from Excel` : `Nhập hàng loạt Lead ${segment} từ Excel`}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {isEn
                  ? 'Columns: full_name, company_name (B2B), phone, email, tax_code, source_code, estimated_budget, notes.'
                  : 'Các cột hỗ trợ: Họ tên, Công ty (B2B), SĐT, Email, Zalo, MST, Nguồn, Ngân sách, Ghi chú.'}
              </p>
            </div>
            <div className="space-y-4 p-5">
              <input
                type="file"
                accept=".xlsx"
                onChange={(e) => {
                  setImportFile(e.target.files?.[0] ?? null);
                  setImportPreview(null);
                }}
                className="block w-full text-xs text-slate-700"
              />
              {importPreview && (
                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div>
                    {isEn ? 'Total:' : 'Tổng dòng:'} <b>{importPreview.totalRows}</b> ·{' '}
                    {isEn ? 'Valid:' : 'Hợp lệ:'}{' '}
                    <b className="text-emerald-600">{importPreview.validCount}</b> ·{' '}
                    {isEn ? 'Duplicates:' : 'Trùng:'}{' '}
                    <b className="text-amber-600">{importPreview.duplicateCount}</b> ·{' '}
                    {isEn ? 'Errors:' : 'Lỗi:'}{' '}
                    <b className="text-rose-600">{importPreview.errorCount}</b>
                    {importPreview.createdCount > 0 && (
                      <span className="ml-2 font-bold text-emerald-700">
                        ({isEn ? 'Imported:' : 'Đã nhập:'} {importPreview.createdCount})
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-[#F1F4F8] px-5 py-3">
              <button type="button" onClick={() => setImportOpen(false)} className={CRM_BTN.secondary}>
                {isEn ? 'Close' : 'Đóng'}
              </button>
              <LoadingButton
                type="button"
                disabled={!importFile}
                isLoading={isKeyLocked('import-leads')}
                onClick={() => void handleImportSubmit(false)}
                className={CRM_BTN.subtle}
              >
                {isEn ? 'Preview' : 'Kiểm tra trước'}
              </LoadingButton>
              <LoadingButton
                type="button"
                disabled={!importFile || !importPreview || importPreview.validCount === 0}
                isLoading={isKeyLocked('import-leads')}
                onClick={() => void handleImportSubmit(true)}
                className={CRM_BTN.primary}
              >
                {isEn ? 'Commit Import' : 'Xác nhận Nhập'}
              </LoadingButton>
            </div>
          </div>
        </div>
      )}

      {/* Archive / Delete Confirm Modal */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title={isEn ? 'Archive Lead' : 'Xác nhận lưu trữ Lead'}
        description={
          deleteTarget
            ? isEn
              ? `Are you sure you want to archive lead "${deleteTarget.leadCode} — ${deleteTarget.companyName || deleteTarget.fullName}"?`
              : `Bạn có chắc muốn lưu trữ Lead "${deleteTarget.leadCode} — ${deleteTarget.companyName || deleteTarget.fullName}"?`
            : ''
        }
        confirmLabel={isEn ? 'Archive' : 'Lưu trữ'}
        variant="danger"
        isProcessing={deleteTarget ? isKeyLocked(`del-lead-${deleteTarget.id}`) : false}
        onConfirm={() => void handleConfirmDeleteLead()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
