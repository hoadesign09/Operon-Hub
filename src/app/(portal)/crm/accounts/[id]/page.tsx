'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  IconArrowLeft,
  IconHistory,
  IconPlus,
  IconSend,
  IconUserPlus,
} from '@tabler/icons-react';
import { EntityVersionHistoryDrawer } from '@/components/audit/EntityVersionHistoryDrawer';
import {
  CRM_BTN,
  CRM_CARD,
  CRM_INPUT,
  CRM_LABEL,
  CRM_SELECT_SM,
  CrmBadge,
  CrmErrorBanner,
  crmFetchJson,
  formatCrmDate,
} from '@/components/crm/CrmUiKit';
import {
  getAccountStatusLabel,
  getAccountStatusTone,
  getAccountTierLabel,
  getAccountTierTone,
  getActivityTypeLabel,
  getBuyingRoleLabel,
  getContractStatusLabel,
  getContractStatusTone,
  getDealStatusLabel,
  getQuoteStatusLabel,
  getQuoteStatusTone,
  getSegmentTone,
  getSlaStatusLabel,
  getSlaStatusTone,
  getTicketStatusLabel,
  getTicketStatusTone,
} from '@/components/crm/crm-ui.labels';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { LoadingButton } from '@/components/ui/Loading';
import { SkeletonDetailPage } from '@/components/ui/Skeleton';
import { formatVND } from '@/lib/portable/currency-utils';
import { useActionLock } from '@/lib/portable/use-action-lock';
import { useI18n } from '@/shared/i18n/I18nContext';

interface AccountDetail {
  id: number;
  accountCode: string;
  customerSegment: 'B2B' | 'B2C';
  accountType: 'CORPORATE' | 'INDIVIDUAL';
  name: string;
  taxCode: string | null;
  tier: string;
  status: string;
  phone: string | null;
  email: string | null;
  zaloId: string | null;
  city: string | null;
  billingAddress: string | null;
  ownerName: string | null;
  parentAccountName: string | null;
  subsidiaries: { id: number; accountCode: string; name: string; status: string }[];
  contacts: {
    id: number;
    fullName: string;
    jobTitle: string | null;
    buyingRole: string;
    isPrimary: boolean;
    phone: string | null;
    email: string | null;
  }[];
  metrics: {
    lifetimeValue: number;
    openPipelineValue: number;
    outstandingReceivables: number;
    openDealsCount: number;
    activeContractsCount: number;
    openTicketsCount: number;
  };
  recentDeals: { id: number; dealCode: string; title: string; amount: number; status: string; expectedCloseDate: string | null }[];
  recentQuotes: { id: number; quoteCode: string; title: string; totalAmount: number; status: string; validUntil: string }[];
  recentContracts: { id: number; contractCode: string; title: string; contractValue: number; paidValue: number; status: string; endDate: string | null }[];
  recentActivities: { id: number; activityType: string; subject: string; description: string | null; status: string; createdAt: string }[];
  recentTickets: { id: number; ticketCode: string; subject: string; priority: string; status: string; slaStatus: string }[];
}

export default function CrmAccount360Page() {
  const params = useParams<{ id: string }>();
  const accountId = Number(params.id);
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const { hasPermission } = usePortalAuth();
  const { isKeyLocked, runLocked } = useActionLock();

  const [detail, setDetail] = useState<AccountDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'timeline' | 'deals' | 'quotes' | 'contracts' | 'tickets'>('timeline');
  const [historyOpen, setHistoryOpen] = useState(false);

  // Quick log bar
  const [quickNote, setQuickNote] = useState('');
  const [quickType, setQuickType] = useState<'NOTE' | 'CALL' | 'MEETING'>('NOTE');

  // Add contact modal
  const [contactOpen, setContactOpen] = useState(false);
  const [ctName, setCtName] = useState('');
  const [ctTitle, setCtTitle] = useState('');
  const [ctRole, setCtRole] = useState('DECISION_MAKER');
  const [ctPhone, setCtPhone] = useState('');
  const [ctEmail, setCtEmail] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!Number.isInteger(accountId) || accountId <= 0) return;
    setLoading(true);
    setError(null);
    try {
      const res = await crmFetchJson<AccountDetail>(`/api/v1/crm/accounts/${accountId}`);
      setDetail(res.data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : isEn ? 'Failed to load account' : 'Không tải được hồ sơ khách hàng.');
    } finally {
      setLoading(false);
    }
  }, [accountId, isEn]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDetail();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDetail]);

  const handleQuickLog = async () => {
    if (!quickNote.trim()) return;
    await runLocked(async () => {
      try {
        await crmFetchJson('/api/v1/crm/activities', {
          method: 'POST',
          body: JSON.stringify({
            activityType: quickType,
            subject: quickNote.trim().slice(0, 180),
            description: quickNote.trim(),
            status: 'COMPLETED',
            accountId,
          }),
        });
        setQuickNote('');
        await loadDetail();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : isEn ? 'Failed to log activity' : 'Không thể ghi nhận hoạt động.');
      }
    }, 'quick-log');
  };

  const handleAddContact = async () => {
    if (!ctName.trim()) {
      setContactError(isEn ? 'Full name is required.' : 'Vui lòng nhập họ tên người liên hệ.');
      return;
    }
    await runLocked(async () => {
      setContactError(null);
      try {
        await crmFetchJson('/api/v1/crm/contacts', {
          method: 'POST',
          body: JSON.stringify({
            accountId,
            fullName: ctName.trim(),
            jobTitle: ctTitle.trim() || null,
            buyingRole: ctRole,
            phone: ctPhone.trim() || null,
            email: ctEmail.trim() || null,
          }),
        });
        setContactOpen(false);
        setCtName('');
        setCtTitle('');
        setCtPhone('');
        setCtEmail('');
        await loadDetail();
      } catch (e: unknown) {
        setContactError(e instanceof Error ? e.message : isEn ? 'Failed to add contact' : 'Không thể thêm người liên hệ.');
      }
    }, 'add-contact');
  };

  if (loading) return <SkeletonDetailPage />;
  if (error && !detail) return <CrmErrorBanner message={error} onRetry={() => void loadDetail()} />;
  if (!detail) return null;

  return (
    <div className="w-full space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/crm/accounts" className={CRM_BTN.secondary}>
            <IconArrowLeft size={15} />
            {isEn ? 'Back' : 'Danh sách'}
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">{detail.name}</h1>
              <CrmBadge label={detail.customerSegment} tone={getSegmentTone(detail.customerSegment)} />
              <CrmBadge
                label={getAccountTierLabel(detail.tier, isEn)}
                tone={getAccountTierTone(detail.tier)}
              />
              <CrmBadge
                label={getAccountStatusLabel(detail.status, isEn)}
                tone={getAccountStatusTone(detail.status)}
              />
            </div>
            <p className="text-xs text-slate-500">
              {detail.accountCode}
              {detail.taxCode ? ` · MST: ${detail.taxCode}` : ''}
              {detail.ownerName ? ` · ${isEn ? 'Owner' : 'Phụ trách'}: ${detail.ownerName}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className={CRM_BTN.secondary}
          >
            <IconHistory size={15} />
            {isEn ? 'Version History' : 'Lịch sử phiên bản'}
          </button>
          <Link
            href={`/crm/deals?segment=${detail.customerSegment}&accountId=${detail.id}`}
            className={CRM_BTN.primary}
          >
            <IconPlus size={15} />
            {isEn ? 'New Deal' : 'Tạo Cơ hội'}
          </Link>
        </div>
      </div>

      {error && <CrmErrorBanner message={error} onRetry={() => void loadDetail()} />}

      {/* 3-Column Account 360 Layout */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: Identity & Contacts */}
        <div className="space-y-4 xl:col-span-3">
          <div className={`${CRM_CARD} p-4`}>
            <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
              {isEn ? 'Customer Profile' : 'Thông tin định danh'}
            </h2>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{isEn ? 'Phone' : 'SĐT'}:</dt>
                <dd className="font-medium text-slate-800">{detail.phone || '—'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Email:</dt>
                <dd className="truncate font-medium text-slate-800">{detail.email || '—'}</dd>
              </div>
              {detail.zaloId && (
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Zalo:</dt>
                  <dd className="font-medium text-cyan-700">{detail.zaloId}</dd>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{isEn ? 'City' : 'Tỉnh/TP'}:</dt>
                <dd className="font-medium text-slate-800">{detail.city || '—'}</dd>
              </div>
              {detail.billingAddress && (
                <div>
                  <dt className="text-slate-500">{isEn ? 'Address' : 'Địa chỉ'}:</dt>
                  <dd className="mt-0.5 text-slate-700">{detail.billingAddress}</dd>
                </div>
              )}
            </dl>
          </div>

          {/* Contacts */}
          <div className={`${CRM_CARD} p-4`}>
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                {isEn ? `Contacts (${detail.contacts.length})` : `Người liên hệ (${detail.contacts.length})`}
              </h2>
              {hasPermission('crm.accounts.write') && detail.customerSegment === 'B2B' && (
                <button
                  type="button"
                  onClick={() => {
                    setContactError(null);
                    setContactOpen(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
                >
                  <IconUserPlus size={14} />
                  {isEn ? 'Add' : 'Thêm'}
                </button>
              )}
            </div>
            <div className="mt-3 space-y-2.5">
              {detail.contacts.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  {isEn ? 'No contacts added yet.' : 'Chưa có người liên hệ nào.'}
                </p>
              ) : (
                detail.contacts.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-slate-900">{c.fullName}</span>
                      {c.isPrimary && <CrmBadge label={isEn ? 'Primary' : 'Chính'} tone="blue" />}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {c.jobTitle ? `${c.jobTitle} · ` : ''}
                      {getBuyingRoleLabel(c.buyingRole, isEn)}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-600">
                      {c.phone || '—'} · {c.email || '—'}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Center: Quick-Log Timeline & Related Records */}
        <div className="space-y-4 xl:col-span-6">
          {/* Inline 1-Line Quick Log Bar */}
          {hasPermission('crm.activities.write') && (
            <div className={`${CRM_CARD} p-3.5`}>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={quickType}
                  onChange={(e) => setQuickType(e.target.value as 'NOTE' | 'CALL' | 'MEETING')}
                  className={CRM_SELECT_SM}
                  aria-label={isEn ? 'Activity type' : 'Loại hoạt động'}
                >
                  <option value="NOTE">{isEn ? 'Note' : 'Ghi chú'}</option>
                  <option value="CALL">{isEn ? 'Call Log' : 'Cuộc gọi'}</option>
                  <option value="MEETING">{isEn ? 'Meeting' : 'Gặp mặt'}</option>
                </select>
                <input
                  type="text"
                  value={quickNote}
                  onChange={(e) => setQuickNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                      void handleQuickLog();
                    }
                  }}
                  placeholder={
                    isEn
                      ? 'Quick log call summary or note... (Ctrl+Enter to save)'
                      : 'Ghi nhanh kết quả cuộc gọi / chăm sóc... (Ctrl+Enter để lưu)'
                  }
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-500"
                />
                <LoadingButton
                  type="button"
                  isLoading={isKeyLocked('quick-log')}
                  icon={<IconSend size={14} />}
                  onClick={() => void handleQuickLog()}
                  className={CRM_BTN.primary}
                >
                  {isEn ? 'Log' : 'Lưu'}
                </LoadingButton>
              </div>
            </div>
          )}

          {/* Tabs */}
          <div className={CRM_CARD}>
            <div className="flex flex-wrap gap-1 border-b border-slate-200 px-3 pt-2">
              {(
                [
                  { key: 'timeline', label: isEn ? `Timeline (${detail.recentActivities.length})` : `Hoạt động (${detail.recentActivities.length})` },
                  { key: 'deals', label: isEn ? `Deals (${detail.recentDeals.length})` : `Cơ hội (${detail.recentDeals.length})` },
                  { key: 'quotes', label: isEn ? `Quotes (${detail.recentQuotes.length})` : `Báo giá (${detail.recentQuotes.length})` },
                  { key: 'contracts', label: isEn ? `Contracts (${detail.recentContracts.length})` : `Hợp đồng (${detail.recentContracts.length})` },
                  { key: 'tickets', label: isEn ? `Tickets (${detail.recentTickets.length})` : `CSKH (${detail.recentTickets.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                    activeTab === tab.key
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="p-4">
              {activeTab === 'timeline' && (
                <div className="space-y-3">
                  {detail.recentActivities.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      {isEn ? 'No activity history yet.' : 'Chưa có lịch sử tương tác nào.'}
                    </p>
                  ) : (
                    detail.recentActivities.map((a) => (
                      <div key={a.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <CrmBadge label={getActivityTypeLabel(a.activityType, isEn)} tone="blue" />
                            <span className="font-semibold text-slate-900">{a.subject}</span>
                          </div>
                          <span className="text-[11px] tabular-nums text-slate-400">
                            {formatCrmDate(a.createdAt)}
                          </span>
                        </div>
                        {a.description && <p className="mt-1.5 text-slate-600">{a.description}</p>}
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'deals' && (
                <div className="space-y-2">
                  {detail.recentDeals.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      {isEn ? 'No opportunities yet.' : 'Chưa có cơ hội bán hàng nào.'}
                    </p>
                  ) : (
                    detail.recentDeals.map((d) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-slate-400">{d.dealCode}</span> ·{' '}
                          <span className="font-semibold text-slate-900">{d.title}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-semibold tabular-nums text-blue-600">
                            {formatVND(d.amount)}
                          </span>
                          <CrmBadge
                            label={getDealStatusLabel(d.status, isEn)}
                            tone={d.status === 'WON' ? 'emerald' : d.status === 'LOST' ? 'rose' : 'blue'}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'quotes' && (
                <div className="space-y-2">
                  {detail.recentQuotes.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      {isEn ? 'No quotations yet.' : 'Chưa có báo giá nào.'}
                    </p>
                  ) : (
                    detail.recentQuotes.map((q) => (
                      <div
                        key={q.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-slate-400">{q.quoteCode}</span> ·{' '}
                          <span className="font-semibold text-slate-900">{q.title}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-semibold tabular-nums">{formatVND(q.totalAmount)}</span>
                          <CrmBadge
                            label={getQuoteStatusLabel(q.status, isEn)}
                            tone={getQuoteStatusTone(q.status)}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'contracts' && (
                <div className="space-y-2">
                  {detail.recentContracts.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      {isEn ? 'No contracts yet.' : 'Chưa có hợp đồng nào.'}
                    </p>
                  ) : (
                    detail.recentContracts.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-slate-400">{c.contractCode}</span> ·{' '}
                          <span className="font-semibold text-slate-900">{c.title}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-semibold tabular-nums text-emerald-600">
                            {formatVND(c.paidValue)} / {formatVND(c.contractValue)}
                          </span>
                          <CrmBadge
                            label={getContractStatusLabel(c.status, isEn)}
                            tone={getContractStatusTone(c.status)}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'tickets' && (
                <div className="space-y-2">
                  {detail.recentTickets.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      {isEn ? 'No support tickets yet.' : 'Chưa có yêu cầu hỗ trợ nào.'}
                    </p>
                  ) : (
                    detail.recentTickets.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-slate-400">{t.ticketCode}</span> ·{' '}
                          <span className="font-semibold text-slate-900">{t.subject}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <CrmBadge
                            label={getSlaStatusLabel(t.slaStatus, isEn)}
                            tone={getSlaStatusTone(t.slaStatus)}
                          />
                          <CrmBadge
                            label={getTicketStatusLabel(t.status, isEn)}
                            tone={getTicketStatusTone(t.status)}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Financial Health */}
        <div className="space-y-3 xl:col-span-3">
          <div className={`${CRM_CARD} p-4`}>
            <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
              {isEn ? '360° Financial Health' : 'Sức khỏe Tài chính 360°'}
            </h2>
            <div className="mt-3 space-y-3">
              <div>
                <p className="text-xs text-slate-500">
                  {isEn ? 'Lifetime Value (LTV)' : 'Tổng doanh thu đã ký (LTV)'}
                </p>
                <p className="text-lg font-bold tabular-nums text-emerald-600">
                  {formatVND(detail.metrics.lifetimeValue)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{isEn ? 'Open Pipeline' : 'Cơ hội đang mở'}</p>
                <p className="text-lg font-bold tabular-nums text-blue-600">
                  {formatVND(detail.metrics.openPipelineValue)}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    ({detail.metrics.openDealsCount})
                  </span>
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">
                  {isEn ? 'Outstanding Receivables' : 'Công nợ còn phải thu'}
                </p>
                <p className="text-lg font-bold tabular-nums text-amber-600">
                  {formatVND(detail.metrics.outstandingReceivables)}
                </p>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-xs">
                <span className="text-slate-500">{isEn ? 'Active Contracts' : 'Hợp đồng hiệu lực'}</span>
                <span className="font-bold tabular-nums">{detail.metrics.activeContractsCount}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-500">{isEn ? 'Open Support Tickets' : 'Ticket CSKH đang mở'}</span>
                <span className="font-bold tabular-nums">{detail.metrics.openTicketsCount}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add Contact Modal */}
      {contactOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className={`w-full max-w-md overflow-hidden ${CRM_CARD} shadow-2xl`}>
            <div className="border-b border-slate-200 bg-[#F8F9FB] px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">
                {isEn ? 'Add Contact' : 'Thêm Người liên hệ'}
              </h3>
            </div>
            <div className="space-y-3 p-5">
              {contactError && <CrmErrorBanner message={contactError} />}
              <div>
                <label className={CRM_LABEL}>{isEn ? 'Full Name *' : 'Họ tên *'}</label>
                <input
                  type="text"
                  value={ctName}
                  onChange={(e) => setCtName(e.target.value)}
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>{isEn ? 'Job Title' : 'Chức danh'}</label>
                <input
                  type="text"
                  value={ctTitle}
                  onChange={(e) => setCtTitle(e.target.value)}
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>{isEn ? 'Buying Role' : 'Vai trò quyết định'}</label>
                <select
                  value={ctRole}
                  onChange={(e) => setCtRole(e.target.value)}
                  className={CRM_INPUT}
                >
                  <option value="DECISION_MAKER">{getBuyingRoleLabel('DECISION_MAKER', isEn)}</option>
                  <option value="CHAMPION">{getBuyingRoleLabel('CHAMPION', isEn)}</option>
                  <option value="INFLUENCER">{getBuyingRoleLabel('INFLUENCER', isEn)}</option>
                  <option value="TECHNICAL_EVALUATOR">{getBuyingRoleLabel('TECHNICAL_EVALUATOR', isEn)}</option>
                  <option value="FINANCE_BUYER">{getBuyingRoleLabel('FINANCE_BUYER', isEn)}</option>
                  <option value="END_USER">{getBuyingRoleLabel('END_USER', isEn)}</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={CRM_LABEL}>{isEn ? 'Phone' : 'Số điện thoại'}</label>
                  <input
                    type="text"
                    value={ctPhone}
                    onChange={(e) => setCtPhone(e.target.value)}
                    className={CRM_INPUT}
                  />
                </div>
                <div>
                  <label className={CRM_LABEL}>Email</label>
                  <input
                    type="email"
                    value={ctEmail}
                    onChange={(e) => setCtEmail(e.target.value)}
                    className={CRM_INPUT}
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-[#F1F4F8] px-5 py-3">
              <button type="button" onClick={() => setContactOpen(false)} className={CRM_BTN.secondary}>
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <LoadingButton
                type="button"
                isLoading={isKeyLocked('add-contact')}
                onClick={() => void handleAddContact()}
                className={CRM_BTN.primary}
              >
                {isEn ? 'Save' : 'Lưu'}
              </LoadingButton>
            </div>
          </div>
        </div>
      )}

      <EntityVersionHistoryDrawer
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        entityType="crm_accounts"
        entityId={detail.id}
        title={`${detail.accountCode} — ${detail.name}`}
      />
    </div>
  );
}
