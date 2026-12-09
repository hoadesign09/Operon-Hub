'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  IconPlayerPlay,
  IconPlus,
  IconShieldCheck,
  IconTargetArrow,
  IconTrash,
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
  CrmPageTabs,
  crmFetchJson,
} from '@/components/crm/CrmUiKit';
import {
  getApprovalActionLabel,
  getApprovalActionTone,
  getPeriodTypeLabel,
  getPolicyTypeLabel,
  getSegmentLabel,
  getSegmentTone,
} from '@/components/crm/crm-ui.labels';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { LoadingButton } from '@/components/ui/Loading';
import { SkeletonTable } from '@/components/ui/Skeleton';
import { formatVND } from '@/lib/portable/currency-utils';
import { pickLocalizedText } from '@/lib/portable/i18n-engine';
import { useActionLock } from '@/lib/portable/use-action-lock';
import { useI18n } from '@/shared/i18n/I18nContext';

interface PolicyRow {
  id: number;
  code: string;
  name: string;
  nameEn: string | null;
  policyType: 'QUOTE_DISCOUNT' | 'CONTRACT_VALUE';
  customerSegment: 'ALL' | 'B2B' | 'B2C';
  minDiscountPercent: number | null;
  maxDiscountPercent: number | null;
  minTotalAmount: number | null;
  maxTotalAmount: number | null;
  approvalAction: 'AUTO_APPROVE' | 'REQUIRE_APPROVAL' | 'BLOCK';
  workflowRequestType: string | null;
  priorityOrder: number;
  isActive: boolean;
}

interface TargetRow {
  id: number;
  fiscalYear: number;
  periodType: string;
  periodValue: number;
  customerSegment: 'ALL' | 'B2B' | 'B2C';
  targetRevenue: number;
  note: string | null;
}

export default function CrmSettingsPage() {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const { selectedYear, hasPermission } = usePortalAuth();
  const { isKeyLocked, runLocked } = useActionLock();

  const activeYear =
    selectedYear !== null ? Number(selectedYear) : new Date().getFullYear();

  const [tab, setTab] = useState<'policies' | 'targets'>('policies');
  const [policies, setPolicies] = useState<PolicyRow[]>([]);
  const [targets, setTargets] = useState<TargetRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Simulator state
  const [simType, setSimType] = useState<'QUOTE_DISCOUNT' | 'CONTRACT_VALUE'>('QUOTE_DISCOUNT');
  const [simSeg, setSimSeg] = useState<'B2B' | 'B2C'>('B2B');
  const [simDisc, setSimDisc] = useState('12');
  const [simAmount, setSimAmount] = useState('150000000');
  const [simResult, setSimResult] = useState<{
    action: string;
    workflowRequestType: string | null;
    matchedPolicyCode: string | null;
    matchedPolicyName: string | null;
    usedFallback: boolean;
  } | null>(null);

  // New Policy Drawer
  const [policyDrawer, setPolicyDrawer] = useState(false);
  const [pCode, setPCode] = useState('');
  const [pName, setPName] = useState('');
  const [pType, setPType] = useState<'QUOTE_DISCOUNT' | 'CONTRACT_VALUE'>('QUOTE_DISCOUNT');
  const [pSeg, setPSeg] = useState<'ALL' | 'B2B' | 'B2C'>('B2B');
  const [pMinDisc, setPMinDisc] = useState('');
  const [pMaxDisc, setPMaxDisc] = useState('');
  const [pMinAmt, setPMinAmt] = useState('');
  const [pMaxAmt, setPMaxAmt] = useState('');
  const [pAction, setPAction] = useState<'AUTO_APPROVE' | 'REQUIRE_APPROVAL' | 'BLOCK'>('REQUIRE_APPROVAL');
  const [pWorkflow, setPWorkflow] = useState('CRM_QUOTE_L1');
  const [pPriority, setPPriority] = useState('25');
  const [policyFormError, setPolicyFormError] = useState<string | null>(null);

  // Delete Policy Confirm Modal
  const [deleteTarget, setDeleteTarget] = useState<PolicyRow | null>(null);

  // New Target form
  const [tSeg, setTSeg] = useState<'ALL' | 'B2B' | 'B2C'>('B2B');
  const [tMonth, setTMonth] = useState('1');
  const [tRevenue, setTRevenue] = useState('500000000');

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [polRes, tgtRes] = await Promise.all([
        crmFetchJson<PolicyRow[]>('/api/v1/crm/policies'),
        crmFetchJson<TargetRow[]>(`/api/v1/crm/targets?year=${activeYear}`),
      ]);
      setPolicies(polRes.data);
      setTargets(tgtRes.data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : isEn ? 'Failed to load settings' : 'Không tải được cấu hình CRM.');
    } finally {
      setLoading(false);
    }
  }, [activeYear, isEn]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadSettings();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadSettings]);

  const handleSimulate = async () => {
    await runLocked(async () => {
      try {
        const res = await crmFetchJson<typeof simResult>('/api/v1/crm/policies/simulate', {
          method: 'POST',
          body: JSON.stringify({
            policyType: simType,
            customerSegment: simSeg,
            discountPercent: Number(simDisc || 0),
            totalAmount: Number(simAmount || 0),
          }),
        });
        setSimResult(res.data);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : isEn ? 'Simulation failed' : 'Chạy mô phỏng quy tắc thất bại.');
      }
    }, 'sim-policy');
  };

  const handleCreatePolicy = async () => {
    await runLocked(async () => {
      setPolicyFormError(null);
      try {
        await crmFetchJson('/api/v1/crm/policies', {
          method: 'POST',
          body: JSON.stringify({
            code: pCode.trim().toUpperCase(),
            name: pName.trim(),
            policyType: pType,
            customerSegment: pSeg,
            minDiscountPercent: pMinDisc !== '' ? Number(pMinDisc) : null,
            maxDiscountPercent: pMaxDisc !== '' ? Number(pMaxDisc) : null,
            minTotalAmount: pMinAmt !== '' ? Number(pMinAmt) : null,
            maxTotalAmount: pMaxAmt !== '' ? Number(pMaxAmt) : null,
            approvalAction: pAction,
            workflowRequestType: pAction === 'REQUIRE_APPROVAL' ? pWorkflow.trim() || null : null,
            priorityOrder: Number(pPriority || 50),
          }),
        });
        setPolicyDrawer(false);
        setPCode('');
        setPName('');
        await loadSettings();
      } catch (e: unknown) {
        setPolicyFormError(e instanceof Error ? e.message : isEn ? 'Create failed' : 'Không thể tạo quy tắc.');
      }
    }, 'create-policy');
  };

  const handleConfirmDeletePolicy = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    await runLocked(async () => {
      try {
        await crmFetchJson(`/api/v1/crm/policies/${id}`, { method: 'DELETE' });
        setDeleteTarget(null);
        await loadSettings();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : isEn ? 'Delete failed' : 'Không thể xóa quy tắc.');
      }
    }, `del-policy-${id}`);
  };

  const handleCreateTarget = async () => {
    await runLocked(async () => {
      try {
        await crmFetchJson('/api/v1/crm/targets', {
          method: 'POST',
          body: JSON.stringify({
            fiscalYear: activeYear,
            periodType: 'MONTH',
            periodValue: Number(tMonth),
            customerSegment: tSeg,
            targetRevenue: Number(tRevenue || 0),
          }),
        });
        await loadSettings();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : isEn ? 'Save target failed' : 'Không thể lưu mục tiêu doanh số.');
      }
    }, 'create-target');
  };

  const canManage = hasPermission('crm.settings.manage');

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isEn ? 'CRM Settings & Dynamic Approval Policies' : 'Cấu hình CRM & Chính sách Ngưỡng duyệt Linh hoạt'}
          </h1>
          <p className="text-sm text-slate-500">
            {isEn
              ? 'Configure custom discount & contract thresholds by B2B/B2C segment, test with live Simulator, and set annual targets.'
              : 'Thiết lập linh hoạt ngưỡng chiết khấu & giá trị hợp đồng theo từng phân khúc B2B/B2C, kiểm thử bằng Simulator & đặt mục tiêu năm.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'policies' && canManage && (
            <button
              type="button"
              onClick={() => {
                setPolicyFormError(null);
                setPolicyDrawer(true);
              }}
              className={CRM_BTN.primary}
            >
              <IconPlus size={15} />
              {isEn ? 'Add Policy Rule' : 'Thêm Quy tắc Ngưỡng'}
            </button>
          )}
        </div>
      </div>

      <CrmPageTabs
        value={tab}
        onChange={setTab}
        options={[
          { key: 'policies', label: isEn ? 'Approval Policies' : 'Ngưỡng duyệt Linh hoạt' },
          { key: 'targets', label: isEn ? `Sales Targets (${activeYear})` : `Mục tiêu Doanh số (${activeYear})` },
        ]}
      />

      {error && <CrmErrorBanner message={error} onRetry={() => void loadSettings()} />}

      {loading ? (
        <SkeletonTable rows={6} columns={6} />
      ) : tab === 'policies' ? (
        <div className="space-y-4">
          {/* Interactive Simulator */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
            <h2 className="text-sm font-bold text-blue-900">
              {isEn ? 'Policy Simulator (Test Thresholds Live)' : 'Trình Mô phỏng Quy tắc (Kiểm thử nhanh Ngưỡng duyệt)'}
            </h2>
            <div className="mt-3 grid grid-cols-1 items-end gap-3 sm:grid-cols-5">
              <div>
                <label className={CRM_LABEL}>{isEn ? 'Policy Type' : 'Loại quy tắc'}</label>
                <select
                  value={simType}
                  onChange={(e) => setSimType(e.target.value as typeof simType)}
                  className={CRM_INPUT}
                >
                  <option value="QUOTE_DISCOUNT">{getPolicyTypeLabel('QUOTE_DISCOUNT', isEn)}</option>
                  <option value="CONTRACT_VALUE">{getPolicyTypeLabel('CONTRACT_VALUE', isEn)}</option>
                </select>
              </div>
              <div>
                <label className={CRM_LABEL}>{isEn ? 'Segment' : 'Phân khúc'}</label>
                <select
                  value={simSeg}
                  onChange={(e) => setSimSeg(e.target.value as typeof simSeg)}
                  className={CRM_INPUT}
                >
                  <option value="B2B">B2B</option>
                  <option value="B2C">B2C</option>
                </select>
              </div>
              <div>
                <label className={CRM_LABEL}>{isEn ? 'Discount (%)' : 'Chiết khấu (%)'}</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={simDisc}
                  onChange={(e) => setSimDisc(e.target.value)}
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>{isEn ? 'Total Value (₫)' : 'Tổng giá trị (₫)'}</label>
                <input
                  type="number"
                  min="0"
                  value={simAmount}
                  onChange={(e) => setSimAmount(e.target.value)}
                  className={CRM_INPUT}
                />
              </div>
              <LoadingButton
                type="button"
                isLoading={isKeyLocked('sim-policy')}
                icon={<IconPlayerPlay size={14} />}
                onClick={() => void handleSimulate()}
                className={`${CRM_BTN.primary} h-[38px] w-full`}
              >
                {isEn ? 'Test Rule' : 'Chạy thử'}
              </LoadingButton>
            </div>
            {simResult && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs">
                <span className="font-semibold text-slate-700">{isEn ? 'Result:' : 'Kết quả:'}</span>
                <CrmBadge
                  label={getApprovalActionLabel(simResult.action, isEn)}
                  tone={getApprovalActionTone(simResult.action)}
                />
                {simResult.workflowRequestType && (
                  <span className="text-slate-700">
                    Workflow: <b className="font-mono">{simResult.workflowRequestType}</b>
                  </span>
                )}
                <span className="text-slate-500">
                  (
                  {simResult.matchedPolicyCode
                    ? `${simResult.matchedPolicyCode} — ${simResult.matchedPolicyName}`
                    : isEn
                      ? 'Fallback default'
                      : 'Mặc định an toàn'}
                  )
                </span>
              </div>
            )}
          </div>

          {/* Policies Table */}
          {policies.length === 0 ? (
            <CrmEmptyState
              icon={<IconShieldCheck size={20} />}
              title={isEn ? 'No approval policies configured' : 'Chưa có Quy tắc Ngưỡng duyệt nào'}
              description={
                isEn
                  ? 'Add discount or contract value rules to automate approval routing.'
                  : 'Thêm quy tắc ngưỡng chiết khấu hoặc giá trị hợp đồng để tự động điều phối duyệt.'
              }
              action={
                canManage ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPolicyFormError(null);
                      setPolicyDrawer(true);
                    }}
                    className={CRM_BTN.primary}
                  >
                    <IconPlus size={15} />
                    {isEn ? 'Add Policy Rule' : 'Thêm Quy tắc Ngưỡng'}
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className={`overflow-x-auto ${CRM_CARD}`}>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th className="px-4 py-3">{isEn ? 'Priority' : 'Ưu tiên'}</th>
                    <th className="px-4 py-3">{isEn ? 'Rule Name' : 'Tên Quy tắc'}</th>
                    <th className="px-4 py-3">{isEn ? 'Segment' : 'Phân khúc'}</th>
                    <th className="px-4 py-3">{isEn ? 'Conditions' : 'Điều kiện khớp'}</th>
                    <th className="px-4 py-3">{isEn ? 'Action' : 'Hành động'}</th>
                    <th className="px-4 py-3 text-right">{isEn ? 'Delete' : 'Xóa'}</th>
                  </tr>
                </thead>
                <tbody>
                  {policies.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-xs font-bold tabular-nums text-slate-700">
                        #{p.priorityOrder}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {pickLocalizedText(locale, p.name, p.nameEn)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          <span className="font-mono">{p.code}</span> · {getPolicyTypeLabel(p.policyType, isEn)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <CrmBadge
                          label={getSegmentLabel(p.customerSegment, isEn)}
                          tone={getSegmentTone(p.customerSegment)}
                        />
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums text-slate-600">
                        <div>
                          CK: {p.minDiscountPercent ?? '0'}% → {p.maxDiscountPercent ?? '∞'}%
                        </div>
                        <div>
                          {isEn ? 'Value:' : 'Giá trị:'}{' '}
                          {p.minTotalAmount !== null ? formatVND(p.minTotalAmount) : '0 ₫'} →{' '}
                          {p.maxTotalAmount !== null ? formatVND(p.maxTotalAmount) : '∞'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <CrmBadge
                          label={getApprovalActionLabel(p.approvalAction, isEn)}
                          tone={getApprovalActionTone(p.approvalAction)}
                        />
                        {p.workflowRequestType && (
                          <div className="mt-1 font-mono text-[11px] text-slate-500">{p.workflowRequestType}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            disabled={isKeyLocked(`del-policy-${p.id}`)}
                            aria-label={isEn ? `Delete rule ${p.code}` : `Xóa quy tắc ${p.code}`}
                            title={isEn ? 'Delete rule' : 'Xóa quy tắc'}
                            className={CRM_BTN.iconDanger}
                          >
                            <IconTrash size={15} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {hasPermission('crm.targets.manage') && (
            <div className={`flex flex-wrap items-end gap-3 ${CRM_CARD} p-4`}>
              <div className="w-36">
                <label className={CRM_LABEL}>{isEn ? 'Segment' : 'Phân khúc'}</label>
                <select
                  value={tSeg}
                  onChange={(e) => setTSeg(e.target.value as typeof tSeg)}
                  className={CRM_INPUT}
                >
                  <option value="ALL">{getSegmentLabel('ALL', isEn)}</option>
                  <option value="B2B">B2B</option>
                  <option value="B2C">B2C</option>
                </select>
              </div>
              <div className="w-36">
                <label className={CRM_LABEL}>{isEn ? 'Month' : 'Tháng'}</label>
                <select
                  value={tMonth}
                  onChange={(e) => setTMonth(e.target.value)}
                  className={CRM_INPUT}
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>
                      T{m}/{activeYear}
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-56">
                <label className={CRM_LABEL}>
                  {isEn ? 'Target Revenue (VND)' : 'Mục tiêu Doanh số (₫)'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={tRevenue}
                  onChange={(e) => setTRevenue(e.target.value)}
                  className={CRM_INPUT}
                />
              </div>
              <LoadingButton
                type="button"
                isLoading={isKeyLocked('create-target')}
                onClick={() => void handleCreateTarget()}
                className={`${CRM_BTN.primary} h-[38px]`}
              >
                {isEn ? 'Save Target' : 'Lưu Mục tiêu'}
              </LoadingButton>
            </div>
          )}

          {targets.length === 0 ? (
            <CrmEmptyState
              icon={<IconTargetArrow size={20} />}
              title={isEn ? `No sales targets for ${activeYear}` : `Chưa có Mục tiêu Doanh số năm ${activeYear}`}
              description={
                isEn
                  ? 'Set monthly revenue targets above to track attainment on the CRM Dashboard.'
                  : 'Nhập mục tiêu doanh số theo tháng ở biểu mẫu phía trên để theo dõi tiến độ trên Dashboard CRM.'
              }
            />
          ) : (
            <div className={`overflow-x-auto ${CRM_CARD}`}>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th className="px-4 py-3">{isEn ? 'Period' : 'Kỳ'}</th>
                    <th className="px-4 py-3">{isEn ? 'Segment' : 'Phân khúc'}</th>
                    <th className="px-4 py-3 text-right">{isEn ? 'Target Revenue' : 'Doanh số Mục tiêu'}</th>
                  </tr>
                </thead>
                <tbody>
                  {targets.map((t) => (
                    <tr key={t.id}>
                      <td className="px-4 py-3 font-medium tabular-nums text-slate-900">
                        {getPeriodTypeLabel(t.periodType, isEn)} {t.periodValue}/{t.fiscalYear}
                      </td>
                      <td className="px-4 py-3">
                        <CrmBadge
                          label={getSegmentLabel(t.customerSegment, isEn)}
                          tone={getSegmentTone(t.customerSegment)}
                        />
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-emerald-600">
                        {formatVND(t.targetRevenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add Policy Rule Drawer */}
      <CrmDrawer
        isOpen={policyDrawer}
        onClose={() => setPolicyDrawer(false)}
        title={isEn ? 'Add Approval Policy Rule' : 'Thêm Quy tắc Ngưỡng duyệt'}
        footer={
          <>
            <button type="button" onClick={() => setPolicyDrawer(false)} className={CRM_BTN.secondary}>
              {isEn ? 'Cancel' : 'Hủy'}
            </button>
            <LoadingButton
              type="button"
              isLoading={isKeyLocked('create-policy')}
              onClick={() => void handleCreatePolicy()}
              className={CRM_BTN.primary}
            >
              {isEn ? 'Save Rule' : 'Lưu Quy tắc'}
            </LoadingButton>
          </>
        }
      >
        {policyFormError && <CrmErrorBanner message={policyFormError} />}
        <div>
          <label className={CRM_LABEL}>{isEn ? 'Rule Code *' : 'Mã quy tắc *'}</label>
          <input
            type="text"
            value={pCode}
            onChange={(e) => setPCode(e.target.value)}
            placeholder="VD: QUOTE_B2B_VIP_15"
            className={CRM_INPUT}
          />
        </div>
        <div>
          <label className={CRM_LABEL}>{isEn ? 'Rule Name *' : 'Tên quy tắc *'}</label>
          <input
            type="text"
            value={pName}
            onChange={(e) => setPName(e.target.value)}
            className={CRM_INPUT}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Policy Type' : 'Loại quy tắc'}</label>
            <select
              value={pType}
              onChange={(e) => setPType(e.target.value as typeof pType)}
              className={CRM_INPUT}
            >
              <option value="QUOTE_DISCOUNT">{getPolicyTypeLabel('QUOTE_DISCOUNT', isEn)}</option>
              <option value="CONTRACT_VALUE">{getPolicyTypeLabel('CONTRACT_VALUE', isEn)}</option>
            </select>
          </div>
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Segment' : 'Phân khúc'}</label>
            <select
              value={pSeg}
              onChange={(e) => setPSeg(e.target.value as typeof pSeg)}
              className={CRM_INPUT}
            >
              <option value="ALL">{getSegmentLabel('ALL', isEn)}</option>
              <option value="B2B">B2B</option>
              <option value="B2C">B2C</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Min Discount (%)' : 'Chiết khấu tối thiểu (%)'}</label>
            <input
              type="number"
              min="0"
              max="100"
              value={pMinDisc}
              onChange={(e) => setPMinDisc(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Max Discount (%)' : 'Chiết khấu tối đa (%)'}</label>
            <input
              type="number"
              min="0"
              max="100"
              value={pMaxDisc}
              onChange={(e) => setPMaxDisc(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Min Amount (₫)' : 'Giá trị tối thiểu (₫)'}</label>
            <input
              type="number"
              min="0"
              value={pMinAmt}
              onChange={(e) => setPMinAmt(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Max Amount (₫)' : 'Giá trị tối đa (₫)'}</label>
            <input
              type="number"
              min="0"
              value={pMaxAmt}
              onChange={(e) => setPMaxAmt(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Action' : 'Hành động áp dụng'}</label>
            <select
              value={pAction}
              onChange={(e) => setPAction(e.target.value as typeof pAction)}
              className={CRM_INPUT}
            >
              <option value="AUTO_APPROVE">{getApprovalActionLabel('AUTO_APPROVE', isEn)}</option>
              <option value="REQUIRE_APPROVAL">{getApprovalActionLabel('REQUIRE_APPROVAL', isEn)}</option>
              <option value="BLOCK">{getApprovalActionLabel('BLOCK', isEn)}</option>
            </select>
          </div>
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Priority (1..999)' : 'Thứ tự ưu tiên (1..999)'}</label>
            <input
              type="number"
              min="1"
              max="999"
              value={pPriority}
              onChange={(e) => setPPriority(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
        </div>
        {pAction === 'REQUIRE_APPROVAL' && (
          <div>
            <label className={CRM_LABEL}>
              {isEn ? 'Workflow Request Type' : 'Mã luồng duyệt (Workflow)'}
            </label>
            <input
              type="text"
              value={pWorkflow}
              onChange={(e) => setPWorkflow(e.target.value)}
              placeholder="VD: CRM_QUOTE_L1"
              className={CRM_INPUT}
            />
          </div>
        )}
      </CrmDrawer>

      {/* Delete Policy Confirm Modal */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title={isEn ? 'Delete Approval Policy' : 'Xác nhận xóa Quy tắc Ngưỡng duyệt'}
        description={
          deleteTarget
            ? isEn
              ? `Are you sure you want to delete rule "${deleteTarget.code} — ${pickLocalizedText(locale, deleteTarget.name, deleteTarget.nameEn)}"?`
              : `Bạn có chắc muốn xóa quy tắc "${deleteTarget.code} — ${pickLocalizedText(locale, deleteTarget.name, deleteTarget.nameEn)}"?`
            : ''
        }
        confirmLabel={isEn ? 'Delete' : 'Xóa quy tắc'}
        variant="danger"
        isProcessing={deleteTarget ? isKeyLocked(`del-policy-${deleteTarget.id}`) : false}
        onConfirm={() => void handleConfirmDeletePolicy()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
