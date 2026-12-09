'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  IconAlertTriangle,
  IconBriefcase,
  IconDownload,
  IconLayoutKanban,
  IconList,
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
  CrmTabGroup,
  crmFetchJson,
  formatCrmDate,
  type CrmSegmentValue,
} from '@/components/crm/CrmUiKit';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { LoadingButton } from '@/components/ui/Loading';
import { SkeletonCardGrid } from '@/components/ui/Skeleton';
import { formatVND } from '@/lib/portable/currency-utils';
import { pickLocalizedText } from '@/lib/portable/i18n-engine';
import { useActionLock } from '@/lib/portable/use-action-lock';
import { useI18n } from '@/shared/i18n/I18nContext';

interface PipelineStage {
  id: number;
  code: string;
  name: string;
  nameEn: string | null;
  stageType: 'OPEN' | 'WON' | 'LOST';
  winProbability: number;
  rottingDays: number | null;
  colorHex: string;
  sortOrder: number;
}

interface Pipeline {
  id: number;
  code: string;
  customerSegment: CrmSegmentValue;
  name: string;
  nameEn: string | null;
  stages: PipelineStage[];
}

interface DealItem {
  id: number;
  dealCode: string;
  customerSegment: CrmSegmentValue;
  pipelineId: number;
  stageId: number;
  stageName: string;
  stageType: 'OPEN' | 'WON' | 'LOST';
  accountId: number;
  accountName: string;
  ownerName: string | null;
  title: string;
  amount: number;
  weightedAmount: number;
  winProbability: number;
  expectedCloseDate: string | null;
  status: 'OPEN' | 'WON' | 'LOST';
  isRotting: boolean;
  daysSinceActivity: number;
  version: number;
}

interface AccountOption {
  id: number;
  accountCode: string;
  name: string;
}

function DraggableDealCard({
  deal,
  isEn,
  canDrag,
}: {
  deal: DealItem;
  isEn: boolean;
  canDrag: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `deal-${deal.id}`,
    data: { deal },
    disabled: !canDrag,
  });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(canDrag ? listeners : {})}
      {...(canDrag ? attributes : {})}
      className={`rounded-xl border bg-white p-3 transition-colors ${
        isDragging ? 'z-30 opacity-80 ring-2 ring-blue-500' : 'hover:border-blue-300'
      } ${deal.isRotting ? 'border-amber-300' : 'border-slate-200'} ${
        canDrag ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-mono text-[11px] font-medium text-slate-400">{deal.dealCode}</span>
        {deal.isRotting && (
          <span
            className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
            title={isEn ? 'Inactive deal' : 'Cơ hội đang nguội'}
          >
            <IconAlertTriangle size={11} />
            {deal.daysSinceActivity}d
          </span>
        )}
      </div>
      <p className="mt-1 line-clamp-2 text-sm font-semibold text-slate-900">{deal.title}</p>
      <Link
        href={`/crm/accounts/${deal.accountId}`}
        onClick={(e) => e.stopPropagation()}
        className="mt-0.5 block truncate text-xs text-blue-600 hover:underline"
      >
        {deal.accountName}
      </Link>
      <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
        <span className="font-bold tabular-nums text-slate-900">{formatVND(deal.amount)}</span>
        <span className="text-[11px] tabular-nums text-slate-500">
          {deal.expectedCloseDate ? formatCrmDate(deal.expectedCloseDate) : '—'}
        </span>
      </div>
      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
        <span className="truncate">{deal.ownerName || '—'}</span>
        <span className="tabular-nums">{deal.winProbability}%</span>
      </div>
    </div>
  );
}

function StageColumn({
  stage,
  deals,
  locale,
  canDrag,
}: {
  stage: PipelineStage;
  deals: DealItem[];
  locale: 'vi' | 'en';
  canDrag: boolean;
}) {
  const isEn = locale === 'en';
  const { setNodeRef, isOver } = useDroppable({ id: `stage-${stage.id}`, data: { stage } });
  const totalAmount = deals.reduce((s, d) => s + d.amount, 0);
  const weightedAmount = deals.reduce((s, d) => s + d.weightedAmount, 0);

  return (
    <div
      ref={setNodeRef}
      className={`flex min-h-[420px] min-w-[240px] flex-1 flex-col rounded-xl border p-2.5 transition-colors ${
        isOver ? 'border-blue-500 bg-blue-50/50' : 'border-slate-200 bg-slate-50'
      }`}
    >
      <div className="mb-2.5 border-b border-slate-200 pb-2">
        <div className="flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: stage.colorHex }}
          />
          <span className="truncate text-xs font-bold text-slate-800">
            {pickLocalizedText(locale, stage.name, stage.nameEn)}
          </span>
          <span className="ml-auto rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-slate-700">
            {deals.length}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-1 text-[11px] tabular-nums text-slate-500">
          <span className="font-semibold text-slate-700">{formatVND(totalAmount)}</span>
          {stage.stageType === 'OPEN' && (
            <span className="text-slate-400">
              {isEn ? 'W:' : 'Dự báo:'} {formatVND(weightedAmount)}
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-1 flex-col space-y-2.5">
        {deals.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-white/60 p-4 text-center text-[11px] text-slate-400">
            {isEn ? 'Drop deals here' : 'Kéo cơ hội vào đây'}
          </div>
        ) : (
          deals.map((d) => (
            <DraggableDealCard key={d.id} deal={d} isEn={isEn} canDrag={canDrag} />
          ))
        )}
      </div>
    </div>
  );
}

function CrmDealsContent() {
  const searchParams = useSearchParams();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const { selectedBranchId, selectedYear, hasPermission } = usePortalAuth();
  const { isKeyLocked, runLocked } = useActionLock();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const initialSegmentParam = searchParams.get('segment');
  const initialAccountParam = searchParams.get('accountId');
  const [segment, setSegment] = useState<CrmSegmentValue>(
    initialSegmentParam === 'B2C' ? 'B2C' : 'B2B',
  );
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [searchInput, setSearchInput] = useState('');
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [selectedPipelineId, setSelectedPipelineId] = useState<number | null>(null);
  const [deals, setDeals] = useState<DealItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create Deal Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [formTitle, setFormTitle] = useState('');
  const [formAccountId, setFormAccountId] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formCloseDate, setFormCloseDate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Lost Reason Modal
  const [pendingLost, setPendingLost] = useState<{ deal: DealItem; stageId: number } | null>(null);
  const [lostReason, setLostReason] = useState('PRICE_TOO_HIGH');
  const [lostNote, setLostNote] = useState('');

  const deepLinkHandledRef = useRef(false);

  const loadPipelinesAndDeals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const plRes = await crmFetchJson<Pipeline[]>(`/api/v1/crm/pipelines?segment=${segment}`);
      setPipelines(plRes.data);
      const activePl =
        plRes.data.find((p) => p.id === selectedPipelineId) ?? plRes.data[0] ?? null;
      const activePlId = activePl?.id ?? null;
      if (activePlId !== selectedPipelineId) {
        setSelectedPipelineId(activePlId);
      }

      const qs = new URLSearchParams();
      qs.set('segment', segment);
      qs.set('limit', '100');
      if (activePlId) qs.set('pipelineId', String(activePlId));
      if (selectedBranchId) qs.set('branchId', String(selectedBranchId));
      if (selectedYear !== null) qs.set('year', String(selectedYear));

      const dealRes = await crmFetchJson<DealItem[]>(`/api/v1/crm/deals?${qs.toString()}`);
      setDeals(dealRes.data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : isEn ? 'Failed to load pipeline' : 'Không tải được dữ liệu Pipeline.');
    } finally {
      setLoading(false);
    }
  }, [segment, selectedPipelineId, selectedBranchId, selectedYear, isEn]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPipelinesAndDeals();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadPipelinesAndDeals]);

  const activePipeline = useMemo(
    () => pipelines.find((p) => p.id === selectedPipelineId) ?? pipelines[0] ?? null,
    [pipelines, selectedPipelineId],
  );

  const openCreateDrawer = useCallback(
    async (preselectAccountId?: string) => {
      setFormError(null);
      setDrawerOpen(true);
      try {
        const accRes = await crmFetchJson<AccountOption[]>(
          `/api/v1/crm/accounts?segment=${segment}&limit=100`,
        );
        setAccounts(accRes.data);
        if (preselectAccountId) {
          setFormAccountId(preselectAccountId);
        } else if (accRes.data[0] && !formAccountId) {
          setFormAccountId(String(accRes.data[0].id));
        }
      } catch {
        setAccounts([]);
      }
    },
    [segment, formAccountId],
  );

  const canWrite = hasPermission('crm.deals.write');
  const canExport = hasPermission('crm.export');

  // Handle deep-link from Account 360° (/crm/deals?segment=B2B&accountId=123)
  useEffect(() => {
    if (deepLinkHandledRef.current || !initialAccountParam || !canWrite) return;
    deepLinkHandledRef.current = true;
    void openCreateDrawer(initialAccountParam);
  }, [initialAccountParam, canWrite, openCreateDrawer]);

  const filteredDeals = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q) return deals;
    return deals.filter(
      (d) =>
        d.dealCode.toLowerCase().includes(q) ||
        d.title.toLowerCase().includes(q) ||
        d.accountName.toLowerCase().includes(q),
    );
  }, [deals, searchInput]);

  const handleCreateDeal = async () => {
    await runLocked(async () => {
      setFormError(null);
      try {
        await crmFetchJson('/api/v1/crm/deals', {
          method: 'POST',
          body: JSON.stringify({
            customerSegment: segment,
            branchId: selectedBranchId || undefined,
            pipelineId: activePipeline?.id,
            accountId: Number(formAccountId),
            title: formTitle.trim(),
            amount: formAmount ? Number(formAmount) : 0,
            expectedCloseDate: formCloseDate || null,
          }),
        });
        setDrawerOpen(false);
        setFormTitle('');
        setFormAmount('');
        setFormCloseDate('');
        await loadPipelinesAndDeals();
      } catch (e: unknown) {
        setFormError(e instanceof Error ? e.message : isEn ? 'Create failed' : 'Không thể tạo cơ hội.');
      }
    }, 'create-deal');
  };

  const executeMoveStage = async (
    deal: DealItem,
    stageId: number,
    extra?: { lostReasonCode?: string; lostNote?: string },
  ) => {
    await runLocked(async () => {
      try {
        await crmFetchJson(`/api/v1/crm/deals/${deal.id}/move`, {
          method: 'PATCH',
          body: JSON.stringify({
            stageId,
            version: deal.version,
            ...(extra ?? {}),
          }),
        });
        await loadPipelinesAndDeals();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : isEn ? 'Failed to move deal' : 'Chuyển giai đoạn thất bại.');
      }
    }, `move-deal-${deal.id}`);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const deal = active.data.current?.deal as DealItem | undefined;
    const targetStage = over.data.current?.stage as PipelineStage | undefined;
    if (!deal || !targetStage || deal.stageId === targetStage.id) return;

    if (targetStage.stageType === 'LOST') {
      setPendingLost({ deal, stageId: targetStage.id });
      setLostNote('');
      return;
    }
    void executeMoveStage(deal, targetStage.id);
  };

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isEn ? 'Sales Pipeline & Opportunities' : 'Phễu Bán hàng & Cơ hội (Pipeline)'}
          </h1>
          <p className="text-sm text-slate-500">
            {segment === 'B2B'
              ? isEn
                ? 'Dedicated B2B pipelines with weighted forecast & rotting alerts.'
                : 'Phễu B2B Doanh nghiệp độc lập — kéo-thả Kanban, dự báo có trọng số & cảnh báo Deal nguội.'
              : isEn
                ? 'Fast-track B2C pipeline optimized for rapid individual closing.'
                : 'Phễu B2C Cá nhân độc lập — tối ưu tốc độ tư vấn & chốt đơn nhanh.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CrmSegmentSwitch
            value={segment}
            onChange={(next) => {
              setSegment(next);
              setSelectedPipelineId(null);
            }}
          />
          {pipelines.length > 1 && (
            <select
              value={activePipeline?.id ?? ''}
              onChange={(e) => setSelectedPipelineId(Number(e.target.value))}
              className={CRM_SELECT_SM}
              aria-label={isEn ? 'Select pipeline' : 'Chọn quy trình'}
            >
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>
                  {pickLocalizedText(locale, p.name, p.nameEn)}
                </option>
              ))}
            </select>
          )}
          <CrmTabGroup
            value={viewMode}
            onChange={setViewMode}
            iconOnly
            options={[
              { key: 'kanban', label: 'Kanban', title: 'Kanban', icon: <IconLayoutKanban size={15} /> },
              { key: 'list', label: isEn ? 'List' : 'Danh sách', title: isEn ? 'List' : 'Danh sách', icon: <IconList size={15} /> },
            ]}
          />
          {canExport && (
            <a
              href={`/api/v1/crm/deals/export?segment=${segment}${activePipeline ? `&pipelineId=${activePipeline.id}` : ''}`}
              className={CRM_BTN.secondary}
            >
              <IconDownload size={15} />
              {isEn ? 'Export Excel' : 'Xuất Excel'}
            </a>
          )}
          {canWrite && (
            <button
              type="button"
              onClick={() => void openCreateDrawer()}
              className={CRM_BTN.primary}
            >
              <IconPlus size={15} />
              {isEn ? 'New Deal' : 'Thêm Cơ hội'}
            </button>
          )}
        </div>
      </div>

      {/* Search & Quick Summary Bar */}
      <div className={`flex flex-wrap items-center justify-between gap-3 ${CRM_CARD} p-3`}>
        <div className="text-xs text-slate-600">
          {isEn ? 'Showing' : 'Hiển thị'}{' '}
          <b className="tabular-nums text-slate-900">{filteredDeals.length}</b>{' '}
          {isEn ? 'opportunities' : 'cơ hội'}
          {activePipeline && (
            <span className="ml-2 text-slate-400">
              · {pickLocalizedText(locale, activePipeline.name, activePipeline.nameEn)}
            </span>
          )}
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
            placeholder={isEn ? 'Search code, title, account...' : 'Tìm mã, tên cơ hội, khách hàng...'}
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-9 text-xs text-slate-800 outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {error && <CrmErrorBanner message={error} onRetry={() => void loadPipelinesAndDeals()} />}

      {loading ? (
        <SkeletonCardGrid count={6} />
      ) : !activePipeline ? (
        <CrmEmptyState
          icon={<IconBriefcase size={20} />}
          title={isEn ? 'No pipeline configured' : 'Chưa có Pipeline nào'}
          description={
            isEn
              ? 'Please configure a pipeline in CRM Settings.'
              : 'Vui lòng cấu hình quy trình bán hàng trong mục Cấu hình CRM.'
          }
        />
      ) : viewMode === 'kanban' ? (
        <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
          <div className="precision-scroll flex gap-3 overflow-x-auto pb-3">
            {activePipeline.stages.map((stage) => (
              <StageColumn
                key={stage.id}
                stage={stage}
                deals={filteredDeals.filter((d) => d.stageId === stage.id)}
                locale={locale}
                canDrag={canWrite}
              />
            ))}
          </div>
        </DndContext>
      ) : filteredDeals.length === 0 ? (
        <CrmEmptyState
          icon={<IconBriefcase size={20} />}
          title={isEn ? `No ${segment} opportunities yet` : `Chưa có Cơ hội ${segment} nào`}
          description={
            isEn
              ? 'Create a new opportunity or convert a qualified Lead to start tracking pipeline revenue.'
              : 'Tạo cơ hội mới hoặc chuyển đổi 1-Click từ Lead để bắt đầu theo dõi doanh số dự báo.'
          }
          action={
            canWrite ? (
              <button
                type="button"
                onClick={() => void openCreateDrawer()}
                className={CRM_BTN.primary}
              >
                <IconPlus size={15} />
                {isEn ? 'New Deal' : 'Thêm Cơ hội'}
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
                <th className="px-4 py-3">{isEn ? 'Opportunity' : 'Cơ hội'}</th>
                <th className="px-4 py-3">{isEn ? 'Account' : 'Khách hàng'}</th>
                <th className="px-4 py-3">{isEn ? 'Stage' : 'Giai đoạn'}</th>
                <th className="px-4 py-3 text-right">{isEn ? 'Value' : 'Giá trị'}</th>
                <th className="px-4 py-3 text-right">{isEn ? 'Weighted' : 'Dự báo'}</th>
                <th className="px-4 py-3">{isEn ? 'Close Date' : 'Dự kiến chốt'}</th>
              </tr>
            </thead>
            <tbody>
              {filteredDeals.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">{d.dealCode}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">{d.title}</td>
                  <td className="px-4 py-3 text-xs">
                    <Link href={`/crm/accounts/${d.accountId}`} className="font-medium text-blue-600 hover:underline">
                      {d.accountName}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <CrmBadge
                      label={d.stageName}
                      tone={d.status === 'WON' ? 'emerald' : d.status === 'LOST' ? 'rose' : 'blue'}
                    />
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                    {formatVND(d.amount)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                    {formatVND(d.weightedAmount)} ({d.winProbability}%)
                  </td>
                  <td className="px-4 py-3 text-xs tabular-nums text-slate-600">
                    {formatCrmDate(d.expectedCloseDate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Deal Drawer */}
      <CrmDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={isEn ? `Create ${segment} Opportunity` : `Tạo Cơ hội ${segment}`}
        footer={
          <>
            <button type="button" onClick={() => setDrawerOpen(false)} className={CRM_BTN.secondary}>
              {isEn ? 'Cancel' : 'Hủy'}
            </button>
            <LoadingButton
              type="button"
              isLoading={isKeyLocked('create-deal')}
              onClick={() => void handleCreateDeal()}
              className={CRM_BTN.primary}
            >
              {isEn ? 'Create Deal' : 'Lưu Cơ hội'}
            </LoadingButton>
          </>
        }
      >
        {formError && <CrmErrorBanner message={formError} />}
        <div>
          <label className={CRM_LABEL}>{isEn ? 'Customer Account *' : 'Khách hàng *'}</label>
          <select
            value={formAccountId}
            onChange={(e) => setFormAccountId(e.target.value)}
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
          <label className={CRM_LABEL}>{isEn ? 'Opportunity Title *' : 'Tên Cơ hội *'}</label>
          <input
            type="text"
            value={formTitle}
            onChange={(e) => setFormTitle(e.target.value)}
            className={CRM_INPUT}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={CRM_LABEL}>
              {isEn ? 'Estimated Value (VND)' : 'Giá trị dự kiến (₫)'}
            </label>
            <input
              type="number"
              min="0"
              value={formAmount}
              onChange={(e) => setFormAmount(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
          <div>
            <label className={CRM_LABEL}>
              {isEn ? 'Expected Close Date' : 'Ngày dự kiến chốt'}
            </label>
            <input
              type="date"
              value={formCloseDate}
              onChange={(e) => setFormCloseDate(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
        </div>
      </CrmDrawer>

      {/* Mandatory Lost Reason Modal */}
      {pendingLost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className={`w-full max-w-md overflow-hidden ${CRM_CARD} shadow-2xl`}>
            <div className="border-b border-slate-200 bg-[#F8F9FB] px-5 py-3.5">
              <h3 className="text-sm font-bold text-rose-600">
                {isEn ? 'Close Deal as Lost' : 'Đóng Cơ hội — Thua (Lost)'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {isEn
                  ? 'Please select a Lost Reason for Win/Loss analytics.'
                  : 'Bắt buộc chọn lý do thua để phục vụ phân tích hiệu quả kinh doanh.'}
              </p>
            </div>
            <div className="space-y-3 p-5">
              <div>
                <label className={CRM_LABEL}>{isEn ? 'Lost Reason *' : 'Lý do thua *'}</label>
                <select
                  value={lostReason}
                  onChange={(e) => setLostReason(e.target.value)}
                  className={CRM_INPUT}
                >
                  <option value="PRICE_TOO_HIGH">{isEn ? 'Price Above Budget' : 'Giá cao hơn ngân sách'}</option>
                  <option value="COMPETITOR_WON">{isEn ? 'Lost to Competitor' : 'Chọn đối thủ cạnh tranh'}</option>
                  <option value="NO_BUDGET_TIMING">{isEn ? 'Budget Frozen' : 'Tạm hoãn kế hoạch / ngân sách'}</option>
                  <option value="MISSING_FEATURE">{isEn ? 'Missing Requirement' : 'Chưa đáp ứng yêu cầu kỹ thuật'}</option>
                  <option value="NO_RESPONSE">{isEn ? 'Unresponsive' : 'Khách không phản hồi'}</option>
                </select>
              </div>
              <div>
                <label className={CRM_LABEL}>
                  {isEn ? 'Details / Competitor' : 'Ghi chú chi tiết / đối thủ'}
                </label>
                <textarea
                  rows={3}
                  value={lostNote}
                  onChange={(e) => setLostNote(e.target.value)}
                  placeholder={isEn ? 'Additional notes / competitor...' : 'Ghi chú chi tiết / đối thủ...'}
                  className={CRM_INPUT}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-[#F1F4F8] px-5 py-3">
              <button type="button" onClick={() => setPendingLost(null)} className={CRM_BTN.secondary}>
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <LoadingButton
                type="button"
                isLoading={isKeyLocked(`move-deal-${pendingLost.deal.id}`)}
                onClick={async () => {
                  await executeMoveStage(pendingLost.deal, pendingLost.stageId, {
                    lostReasonCode: lostReason,
                    lostNote: lostNote.trim() || undefined,
                  });
                  setPendingLost(null);
                }}
                className={CRM_BTN.danger}
              >
                {isEn ? 'Confirm Lost' : 'Xác nhận Đóng Thua'}
              </LoadingButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CrmDealsPage() {
  return (
    <Suspense fallback={<SkeletonCardGrid count={6} />}>
      <CrmDealsContent />
    </Suspense>
  );
}
