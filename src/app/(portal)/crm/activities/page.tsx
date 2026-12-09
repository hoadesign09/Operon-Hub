'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconCalendarEvent,
  IconCheck,
  IconHeadset,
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
  CrmPageTabs,
  CrmSegmentSwitch,
  crmFetchJson,
  formatCrmDate,
  type CrmSegmentFilterValue,
} from '@/components/crm/CrmUiKit';
import {
  getActivityStatusLabel,
  getActivityTypeLabel,
  getSegmentTone,
  getSlaStatusLabel,
  getSlaStatusTone,
  getTicketCategoryLabel,
  getTicketPriorityLabel,
  getTicketPriorityTone,
  getTicketStatusLabel,
  getTicketStatusTone,
} from '@/components/crm/crm-ui.labels';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { LoadingButton } from '@/components/ui/Loading';
import { SkeletonTable } from '@/components/ui/Skeleton';
import { useActionLock } from '@/lib/portable/use-action-lock';
import { useI18n } from '@/shared/i18n/I18nContext';

interface ActivityRow {
  id: number;
  activityType: string;
  subject: string;
  description: string | null;
  status: string;
  dueAt: string | null;
  accountName: string | null;
  assigneeName: string | null;
  createdAt: string;
}

interface TicketRow {
  id: number;
  ticketCode: string;
  customerSegment: 'B2B' | 'B2C';
  accountName: string;
  ownerName: string | null;
  subject: string;
  categoryCode: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  status: string;
  slaStatus: string;
  csatScore: number | null;
  createdAt: string;
}

interface AccountOption {
  id: number;
  accountCode: string;
  name: string;
}

export default function CrmActivitiesPage() {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const { selectedBranchId, hasPermission } = usePortalAuth();
  const { isKeyLocked, runLocked } = useActionLock();

  const [tab, setTab] = useState<'activities' | 'tickets'>('activities');
  const [segment, setSegment] = useState<CrmSegmentFilterValue>('ALL');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [activities, setActivities] = useState<ActivityRow[]>([]);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create Ticket Drawer
  const [ticketDrawer, setTicketDrawer] = useState(false);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [tAccountId, setTAccountId] = useState('');
  const [tSubject, setTSubject] = useState('');
  const [tPriority, setTPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('MEDIUM');
  const [tCategory, setTCategory] = useState('SUPPORT');
  const [tDesc, setTDesc] = useState('');
  const [ticketError, setTicketError] = useState<string | null>(null);

  // Create Activity Drawer
  const [actDrawer, setActDrawer] = useState(false);
  const [aType, setAType] = useState<'CALL' | 'MEETING' | 'TASK' | 'EMAIL' | 'NOTE'>('CALL');
  const [aSubject, setASubject] = useState('');
  const [aDueAt, setADueAt] = useState('');
  const [actError, setActError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qsAct = new URLSearchParams();
      if (selectedBranchId) qsAct.set('branchId', String(selectedBranchId));
      const qsTk = new URLSearchParams();
      if (selectedBranchId) qsTk.set('branchId', String(selectedBranchId));
      if (segment !== 'ALL') qsTk.set('segment', segment);

      const [actRes, tkRes] = await Promise.all([
        crmFetchJson<ActivityRow[]>(`/api/v1/crm/activities?${qsAct.toString()}`),
        crmFetchJson<TicketRow[]>(`/api/v1/crm/tickets?${qsTk.toString()}`),
      ]);
      setActivities(actRes.data);
      setTickets(tkRes.data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : isEn ? 'Load failed' : 'Không tải được dữ liệu.');
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId, segment, isEn]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const filteredActivities = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    return activities.filter((a) => {
      if (statusFilter && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.subject.toLowerCase().includes(q) ||
        (a.accountName ?? '').toLowerCase().includes(q)
      );
    });
  }, [activities, statusFilter, searchInput]);

  const filteredTickets = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.ticketCode.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.accountName.toLowerCase().includes(q)
      );
    });
  }, [tickets, statusFilter, searchInput]);

  const openTicketDrawer = async () => {
    setTicketError(null);
    setTicketDrawer(true);
    try {
      const accRes = await crmFetchJson<AccountOption[]>('/api/v1/crm/accounts?limit=100');
      setAccounts(accRes.data);
      if (accRes.data[0] && !tAccountId) setTAccountId(String(accRes.data[0].id));
    } catch {
      setAccounts([]);
    }
  };

  const handleCompleteActivity = async (id: number) => {
    await runLocked(async () => {
      try {
        await crmFetchJson(`/api/v1/crm/activities/${id}/complete`, { method: 'POST' });
        await loadData();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : isEn ? 'Failed to complete activity' : 'Không thể hoàn tất hoạt động.');
      }
    }, `act-done-${id}`);
  };

  const handleCreateActivity = async () => {
    await runLocked(async () => {
      setActError(null);
      try {
        await crmFetchJson('/api/v1/crm/activities', {
          method: 'POST',
          body: JSON.stringify({
            branchId: selectedBranchId || undefined,
            activityType: aType,
            subject: aSubject.trim(),
            dueAt: aDueAt || null,
            status: 'PLANNED',
          }),
        });
        setActDrawer(false);
        setASubject('');
        setADueAt('');
        await loadData();
      } catch (e: unknown) {
        setActError(e instanceof Error ? e.message : isEn ? 'Failed to schedule activity' : 'Không thể tạo lịch chăm sóc.');
      }
    }, 'create-act');
  };

  const handleCreateTicket = async () => {
    await runLocked(async () => {
      setTicketError(null);
      try {
        await crmFetchJson('/api/v1/crm/tickets', {
          method: 'POST',
          body: JSON.stringify({
            branchId: selectedBranchId || undefined,
            accountId: Number(tAccountId),
            subject: tSubject.trim(),
            priority: tPriority,
            categoryCode: tCategory,
            description: tDesc.trim() || null,
          }),
        });
        setTicketDrawer(false);
        setTSubject('');
        setTDesc('');
        await loadData();
      } catch (e: unknown) {
        setTicketError(e instanceof Error ? e.message : isEn ? 'Failed to create ticket' : 'Không thể tạo Ticket CSKH.');
      }
    }, 'create-ticket');
  };

  const handleTicketStatus = async (id: number, status: string) => {
    await runLocked(async () => {
      try {
        await crmFetchJson(`/api/v1/crm/tickets/${id}/status`, {
          method: 'POST',
          body: JSON.stringify({ status }),
        });
        await loadData();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : isEn ? 'Failed to update ticket' : 'Cập nhật trạng thái Ticket thất bại.');
      }
    }, `tk-status-${id}`);
  };

  const canWriteActivity = hasPermission('crm.activities.write');
  const canWriteTicket = hasPermission('crm.tickets.write');

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isEn ? 'Activities & Customer Support (SLA)' : 'Lịch chăm sóc & Ticket CSKH (SLA)'}
          </h1>
          <p className="text-sm text-slate-500">
            {isEn
              ? 'Track daily calls/meetings and post-sales support tickets with automatic SLA tracking.'
              : 'Theo dõi lịch gọi/họp hàng ngày và xử lý yêu cầu/khiếu nại khách hàng theo chuẩn SLA.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'tickets' && <CrmSegmentSwitch value={segment} onChange={setSegment} includeAll />}
          {tab === 'activities' && canWriteActivity && (
            <button
              type="button"
              onClick={() => {
                setActError(null);
                setActDrawer(true);
              }}
              className={CRM_BTN.primary}
            >
              <IconPlus size={15} />
              {isEn ? 'Schedule Activity' : 'Tạo Lịch chăm sóc'}
            </button>
          )}
          {tab === 'tickets' && canWriteTicket && (
            <button type="button" onClick={() => void openTicketDrawer()} className={CRM_BTN.primary}>
              <IconPlus size={15} />
              {isEn ? 'New Support Ticket' : 'Tạo Ticket CSKH'}
            </button>
          )}
        </div>
      </div>

      <CrmPageTabs
        value={tab}
        onChange={(next) => {
          setTab(next);
          setStatusFilter('');
        }}
        options={[
          { key: 'activities', label: isEn ? `Activities (${activities.length})` : `Hoạt động (${activities.length})` },
          { key: 'tickets', label: isEn ? `Support Tickets (${tickets.length})` : `Tickets CSKH (${tickets.length})` },
        ]}
      />

      {/* Filter & Search Toolbar */}
      <div className={`flex flex-wrap items-center justify-between gap-3 ${CRM_CARD} p-3`}>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={CRM_SELECT_SM}
          aria-label={isEn ? 'Filter by status' : 'Lọc theo trạng thái'}
        >
          <option value="">{isEn ? 'All Statuses' : 'Mọi trạng thái'}</option>
          {tab === 'activities' ? (
            <>
              <option value="PLANNED">{getActivityStatusLabel('PLANNED', isEn)}</option>
              <option value="COMPLETED">{getActivityStatusLabel('COMPLETED', isEn)}</option>
            </>
          ) : (
            <>
              <option value="NEW">{getTicketStatusLabel('NEW', isEn)}</option>
              <option value="IN_PROGRESS">{getTicketStatusLabel('IN_PROGRESS', isEn)}</option>
              <option value="WAITING_CUSTOMER">{getTicketStatusLabel('WAITING_CUSTOMER', isEn)}</option>
              <option value="RESOLVED">{getTicketStatusLabel('RESOLVED', isEn)}</option>
              <option value="CLOSED">{getTicketStatusLabel('CLOSED', isEn)}</option>
            </>
          )}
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
            placeholder={
              tab === 'activities'
                ? isEn
                  ? 'Search subject, customer...'
                  : 'Tìm nội dung, khách hàng...'
                : isEn
                  ? 'Search ticket code, subject, customer...'
                  : 'Tìm mã ticket, tiêu đề, khách hàng...'
            }
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-9 text-xs text-slate-800 outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {error && <CrmErrorBanner message={error} onRetry={() => void loadData()} />}

      {loading ? (
        <SkeletonTable rows={6} columns={6} />
      ) : tab === 'activities' ? (
        filteredActivities.length === 0 ? (
          <CrmEmptyState
            icon={<IconCalendarEvent size={20} />}
            title={isEn ? 'No activities logged' : 'Chưa có hoạt động nào'}
            description={
              isEn
                ? 'Schedule your next call, demo meeting, or follow-up task.'
                : 'Lên lịch gọi điện, họp demo hoặc ghi chú chăm sóc khách hàng.'
            }
            action={
              canWriteActivity ? (
                <button
                  type="button"
                  onClick={() => {
                    setActError(null);
                    setActDrawer(true);
                  }}
                  className={CRM_BTN.primary}
                >
                  <IconPlus size={15} />
                  {isEn ? 'Schedule Activity' : 'Tạo Lịch chăm sóc'}
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className={`overflow-x-auto ${CRM_CARD}`}>
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="px-4 py-3">{isEn ? 'Type' : 'Loại'}</th>
                  <th className="px-4 py-3">{isEn ? 'Subject' : 'Nội dung'}</th>
                  <th className="px-4 py-3">{isEn ? 'Account' : 'Khách hàng'}</th>
                  <th className="px-4 py-3">{isEn ? 'Due Date' : 'Hạn thực hiện'}</th>
                  <th className="px-4 py-3">{isEn ? 'Status' : 'Trạng thái'}</th>
                  <th className="px-4 py-3 text-right">{isEn ? 'Action' : 'Thao tác'}</th>
                </tr>
              </thead>
              <tbody>
                {filteredActivities.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3">
                      <CrmBadge label={getActivityTypeLabel(a.activityType, isEn)} tone="blue" />
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{a.subject}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{a.accountName || '—'}</td>
                    <td className="px-4 py-3 text-xs tabular-nums">{formatCrmDate(a.dueAt)}</td>
                    <td className="px-4 py-3">
                      <CrmBadge
                        label={getActivityStatusLabel(a.status, isEn)}
                        tone={a.status === 'COMPLETED' ? 'emerald' : 'amber'}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {a.status === 'PLANNED' && canWriteActivity && (
                        <LoadingButton
                          type="button"
                          isLoading={isKeyLocked(`act-done-${a.id}`)}
                          icon={<IconCheck size={13} />}
                          onClick={() => void handleCompleteActivity(a.id)}
                          className={CRM_BTN.subtleEmerald}
                        >
                          {isEn ? 'Complete' : 'Hoàn tất'}
                        </LoadingButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : filteredTickets.length === 0 ? (
        <CrmEmptyState
          icon={<IconHeadset size={20} />}
          title={isEn ? 'No support tickets' : 'Chưa có Ticket CSKH nào'}
          description={
            isEn
              ? 'Customer support tickets with SLA tracking will appear here.'
              : 'Các yêu cầu hỗ trợ & khiếu nại khách hàng theo SLA sẽ hiển thị tại đây.'
          }
          action={
            canWriteTicket ? (
              <button type="button" onClick={() => void openTicketDrawer()} className={CRM_BTN.primary}>
                <IconPlus size={15} />
                {isEn ? 'New Support Ticket' : 'Tạo Ticket CSKH'}
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className={`overflow-x-auto ${CRM_CARD}`}>
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="px-4 py-3">{isEn ? 'Ticket' : 'Mã Ticket'}</th>
                <th className="px-4 py-3">{isEn ? 'Subject & Account' : 'Tiêu đề & Khách hàng'}</th>
                <th className="px-4 py-3">{isEn ? 'Priority' : 'Ưu tiên'}</th>
                <th className="px-4 py-3">SLA</th>
                <th className="px-4 py-3">{isEn ? 'Status' : 'Trạng thái'}</th>
                <th className="px-4 py-3 text-right">{isEn ? 'Action' : 'Xử lý'}</th>
              </tr>
            </thead>
            <tbody>
              {filteredTickets.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                    <div className="mb-1">{t.ticketCode}</div>
                    <CrmBadge label={t.customerSegment} tone={getSegmentTone(t.customerSegment)} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{t.subject}</div>
                    <div className="text-xs text-slate-500">{t.accountName}</div>
                  </td>
                  <td className="px-4 py-3">
                    <CrmBadge
                      label={getTicketPriorityLabel(t.priority, isEn)}
                      tone={getTicketPriorityTone(t.priority)}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <CrmBadge
                      label={getSlaStatusLabel(t.slaStatus, isEn)}
                      tone={getSlaStatusTone(t.slaStatus)}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <CrmBadge
                      label={getTicketStatusLabel(t.status, isEn)}
                      tone={getTicketStatusTone(t.status)}
                    />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {hasPermission('crm.tickets.manage') && (
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {t.status === 'NEW' && (
                          <LoadingButton
                            type="button"
                            isLoading={isKeyLocked(`tk-status-${t.id}`)}
                            onClick={() => void handleTicketStatus(t.id, 'IN_PROGRESS')}
                            className={CRM_BTN.subtle}
                          >
                            {isEn ? 'Start' : 'Tiếp nhận'}
                          </LoadingButton>
                        )}
                        {t.status === 'IN_PROGRESS' && (
                          <>
                            <LoadingButton
                              type="button"
                              isLoading={isKeyLocked(`tk-status-${t.id}`)}
                              onClick={() => void handleTicketStatus(t.id, 'WAITING_CUSTOMER')}
                              className={CRM_BTN.subtleCyan}
                            >
                              {isEn ? 'Pause SLA' : 'Chờ KH'}
                            </LoadingButton>
                            <LoadingButton
                              type="button"
                              isLoading={isKeyLocked(`tk-status-${t.id}`)}
                              onClick={() => void handleTicketStatus(t.id, 'RESOLVED')}
                              className={CRM_BTN.subtleEmerald}
                            >
                              {isEn ? 'Resolve' : 'Giải quyết'}
                            </LoadingButton>
                          </>
                        )}
                        {t.status === 'WAITING_CUSTOMER' && (
                          <LoadingButton
                            type="button"
                            isLoading={isKeyLocked(`tk-status-${t.id}`)}
                            onClick={() => void handleTicketStatus(t.id, 'IN_PROGRESS')}
                            className={CRM_BTN.subtle}
                          >
                            {isEn ? 'Resume' : 'Tiếp tục'}
                          </LoadingButton>
                        )}
                        {t.status === 'RESOLVED' && (
                          <LoadingButton
                            type="button"
                            isLoading={isKeyLocked(`tk-status-${t.id}`)}
                            onClick={() => void handleTicketStatus(t.id, 'CLOSED')}
                            className={CRM_BTN.subtleSlate}
                          >
                            {isEn ? 'Close' : 'Đóng'}
                          </LoadingButton>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Activity Drawer */}
      <CrmDrawer
        isOpen={actDrawer}
        onClose={() => setActDrawer(false)}
        title={isEn ? 'Schedule Activity' : 'Tạo Lịch chăm sóc'}
        footer={
          <>
            <button type="button" onClick={() => setActDrawer(false)} className={CRM_BTN.secondary}>
              {isEn ? 'Cancel' : 'Hủy'}
            </button>
            <LoadingButton
              type="button"
              isLoading={isKeyLocked('create-act')}
              onClick={() => void handleCreateActivity()}
              className={CRM_BTN.primary}
            >
              {isEn ? 'Save' : 'Lưu'}
            </LoadingButton>
          </>
        }
      >
        {actError && <CrmErrorBanner message={actError} />}
        <div>
          <label className={CRM_LABEL}>{isEn ? 'Activity Type' : 'Loại hoạt động'}</label>
          <select
            value={aType}
            onChange={(e) => setAType(e.target.value as typeof aType)}
            className={CRM_INPUT}
          >
            <option value="CALL">{isEn ? 'Phone Call' : 'Cuộc gọi'}</option>
            <option value="MEETING">{isEn ? 'Meeting' : 'Gặp mặt / Demo'}</option>
            <option value="EMAIL">Email</option>
            <option value="TASK">{isEn ? 'Follow-up Task' : 'Nhắc việc'}</option>
            <option value="NOTE">{isEn ? 'Note' : 'Ghi chú'}</option>
          </select>
        </div>
        <div>
          <label className={CRM_LABEL}>{isEn ? 'Subject *' : 'Nội dung công việc *'}</label>
          <input
            type="text"
            value={aSubject}
            onChange={(e) => setASubject(e.target.value)}
            className={CRM_INPUT}
          />
        </div>
        <div>
          <label className={CRM_LABEL}>{isEn ? 'Due Date & Time' : 'Thời hạn thực hiện'}</label>
          <input
            type="datetime-local"
            value={aDueAt}
            onChange={(e) => setADueAt(e.target.value)}
            className={CRM_INPUT}
          />
        </div>
      </CrmDrawer>

      {/* Ticket Drawer */}
      <CrmDrawer
        isOpen={ticketDrawer}
        onClose={() => setTicketDrawer(false)}
        title={isEn ? 'Create Support Ticket' : 'Tạo Ticket CSKH'}
        footer={
          <>
            <button type="button" onClick={() => setTicketDrawer(false)} className={CRM_BTN.secondary}>
              {isEn ? 'Cancel' : 'Hủy'}
            </button>
            <LoadingButton
              type="button"
              isLoading={isKeyLocked('create-ticket')}
              onClick={() => void handleCreateTicket()}
              className={CRM_BTN.primary}
            >
              {isEn ? 'Create Ticket' : 'Tạo Ticket'}
            </LoadingButton>
          </>
        }
      >
        {ticketError && <CrmErrorBanner message={ticketError} />}
        <div>
          <label className={CRM_LABEL}>{isEn ? 'Customer Account *' : 'Khách hàng *'}</label>
          <select
            value={tAccountId}
            onChange={(e) => setTAccountId(e.target.value)}
            className={CRM_INPUT}
          >
            <option value="">{isEn ? '-- Select Account --' : '-- Chọn khách hàng --'}</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.accountCode} — {a.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={CRM_LABEL}>{isEn ? 'Ticket Subject *' : 'Tiêu đề yêu cầu *'}</label>
          <input
            type="text"
            value={tSubject}
            onChange={(e) => setTSubject(e.target.value)}
            className={CRM_INPUT}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Priority' : 'Mức độ ưu tiên'}</label>
            <select
              value={tPriority}
              onChange={(e) => setTPriority(e.target.value as typeof tPriority)}
              className={CRM_INPUT}
            >
              <option value="LOW">{getTicketPriorityLabel('LOW', isEn)}</option>
              <option value="MEDIUM">{getTicketPriorityLabel('MEDIUM', isEn)}</option>
              <option value="HIGH">{getTicketPriorityLabel('HIGH', isEn)}</option>
              <option value="URGENT">{getTicketPriorityLabel('URGENT', isEn)}</option>
            </select>
          </div>
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Category' : 'Phân loại'}</label>
            <select
              value={tCategory}
              onChange={(e) => setTCategory(e.target.value)}
              className={CRM_INPUT}
            >
              <option value="SUPPORT">{getTicketCategoryLabel('SUPPORT', isEn)}</option>
              <option value="COMPLAINT">{getTicketCategoryLabel('COMPLAINT', isEn)}</option>
              <option value="WARRANTY">{getTicketCategoryLabel('WARRANTY', isEn)}</option>
              <option value="BILLING">{getTicketCategoryLabel('BILLING', isEn)}</option>
            </select>
          </div>
        </div>
        <div>
          <label className={CRM_LABEL}>{isEn ? 'Description' : 'Mô tả chi tiết'}</label>
          <textarea
            rows={3}
            value={tDesc}
            onChange={(e) => setTDesc(e.target.value)}
            className={CRM_INPUT}
          />
        </div>
      </CrmDrawer>
    </div>
  );
}
