'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Spinner } from '@/components/ui/Loading';
import {
  IconArrowRight,
  IconEdit,
  IconGitBranch,
  IconInbox,
  IconPlus,
  IconRefresh,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { PeoplePicker } from '@/components/ui/PeoplePicker';
import { SkeletonCardGrid } from '@/components/ui/Skeleton';
import { useI18n } from '@/shared/i18n/I18nContext';

type ApproverType = 'DIRECT_MANAGER' | 'ROLE' | 'SPECIFIC_USER';

interface WorkflowStepRow {
  stepOrder: number;
  approverType: ApproverType;
  approverRoleId: number | null;
  approverRoleName?: string | null;
  approverRoleNameEn?: string | null;
  approverUserId: number | null;
  approverUserName?: string | null;
}

interface WorkflowRow {
  id: number;
  moduleCode: 'core' | 'hrm' | 'projects' | 'proposals' | 'it_requests' | 'payments' | 'car_booking' | 'crm';
  requestType: string;
  branchId: number | null;
  branchName: string | null;
  branchNameEn?: string | null;
  name: string;
  nameEn?: string | null;
  description: string | null;
  conditions: { minDays?: number | null; minAmount?: number | null } | null;
  isActive: boolean;
  steps: WorkflowStepRow[];
}

interface RoleOption {
  id: number;
  code: string;
  name: string;
  nameEn?: string | null;
}

interface UserOption {
  id: number;
  fullName: string;
  email: string;
}

interface BranchOption {
  id: number;
  code: string;
  name: string;
  nameEn?: string | null;
}

interface StepDraft {
  approverType: ApproverType;
  approverRoleId: string;
  approverUserId: string;
}

const ERR_LOAD_WORKFLOWS = '__ERR_LOAD_WORKFLOWS__';
const ERR_NETWORK_WORKFLOWS = '__ERR_NETWORK_WORKFLOWS__';

const APPROVER_TYPE_LABELS: Record<ApproverType, { vi: string; en: string }> = {
  DIRECT_MANAGER: { vi: 'Quản lý trực tiếp', en: 'Direct Manager' },
  ROLE: { vi: 'Theo Vai trò', en: 'By Role' },
  SPECIFIC_USER: { vi: 'Người dùng cụ thể', en: 'Specific User' },
};

const WORKFLOW_MODULE_OPTIONS = [
  { value: 'hrm', vi: 'Hành chính Nhân sự (HRM)', en: 'Human Resources (HRM)' },
  { value: 'proposals', vi: 'Đề xuất & Tờ trình', en: 'Proposals' },
  { value: 'it_requests', vi: 'Yêu cầu Hỗ trợ IT', en: 'IT Requests' },
  { value: 'payments', vi: 'Thanh toán & Ngân sách', en: 'Payments & Budgets' },
  { value: 'car_booking', vi: 'Đặt xe Công tác', en: 'Car Booking' },
  { value: 'projects', vi: 'Quản lý Dự án', en: 'Projects' },
  { value: 'crm', vi: 'Quan hệ Khách hàng (CRM)', en: 'CRM' },
  { value: 'core', vi: 'Nền tảng Hệ thống (Core)', en: 'Core Platform' },
] as const;

const WORKFLOW_REQUEST_TYPE_LABELS: Record<string, { vi: string; en: string }> = {
  LEAVE: { vi: 'Nghỉ phép', en: 'Leave' },
  OVERTIME: { vi: 'Tăng ca (OT)', en: 'Overtime' },
  BUSINESS_TRIP: { vi: 'Công tác', en: 'Business Trip' },
  PROPOSAL_STANDARD: { vi: 'Đề xuất tiêu chuẩn', en: 'Standard Proposal' },
  PROPOSAL_HIGH_VALUE: { vi: 'Đề xuất giá trị cao', en: 'High-Value Proposal' },
  IT_ACCESS_SOFTWARE: { vi: 'Cấp quyền & Phần mềm', en: 'Access & Software' },
  IT_HARDWARE: { vi: 'Thiết bị & Phần cứng', en: 'Hardware Request' },
  PAYMENT_STANDARD: { vi: 'Thanh toán tiêu chuẩn', en: 'Standard Payment' },
  PAYMENT_HIGH_VALUE: { vi: 'Thanh toán giá trị cao', en: 'High-Value Payment' },
  CAR_BOOKING: { vi: 'Đặt xe nội thành', en: 'Local Car Booking' },
  CAR_BOOKING_INTER_CITY: { vi: 'Đặt xe đi tỉnh', en: 'Inter-City Car Booking' },
};

function formatWorkflowBadgeLabel(
  modCode: string,
  reqType: string,
  locale: 'vi' | 'en',
): string {
  const mod = WORKFLOW_MODULE_OPTIONS.find((item) => item.value === modCode);
  const req = WORKFLOW_REQUEST_TYPE_LABELS[reqType];
  const modText = mod ? (locale === 'en' ? mod.en : mod.vi) : modCode;
  const reqText = req ? (locale === 'en' ? req.en : req.vi) : reqType;
  return `${modText} • ${reqText}`;
}

export default function WorkflowsSettingsPage() {
  const { locale, tr, ln } = useI18n();
  const { hasPermission } = usePortalAuth();
  const canManage = hasPermission('core.approvals.workflow_manage');

  const [viewState, setViewState] = useState<'loading' | 'success' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState('');
  const [workflows, setWorkflows] = useState<WorkflowRow[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [moduleFilter, setModuleFilter] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingWorkflow, setEditingWorkflow] = useState<WorkflowRow | null>(null);
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [moduleCode, setModuleCode] = useState<
    'core' | 'hrm' | 'projects' | 'proposals' | 'it_requests' | 'payments' | 'car_booking' | 'crm'
  >('hrm');
  const [requestType, setRequestType] = useState('LEAVE');
  const [branchId, setBranchId] = useState('');
  const [description, setDescription] = useState('');
  const [minDays, setMinDays] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [steps, setSteps] = useState<StepDraft[]>([
    { approverType: 'ROLE', approverRoleId: '', approverUserId: '' },
  ]);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [deletingWorkflow, setDeletingWorkflow] = useState<WorkflowRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (moduleFilter) {
      params.set('moduleCode', moduleFilter);
    }

    Promise.all([
      fetch(`/api/v1/approvals/workflows?${params.toString()}`, {
        cache: 'no-store',
        signal: controller.signal,
      }),
      fetch('/api/v1/core/roles', { cache: 'no-store', signal: controller.signal }),
      fetch('/api/v1/core/users?limit=100&status=ACTIVE', {
        cache: 'no-store',
        signal: controller.signal,
      }),
      fetch('/api/v1/core/branches?limit=100&isActive=true', {
        cache: 'no-store',
        signal: controller.signal,
      }),
    ])
      .then(async ([wRes, rRes, uRes, bRes]) => {
        if (controller.signal.aborted) {
          return;
        }
        const [wJson, rJson, uJson, bJson] = await Promise.all([
          wRes.json().catch(() => null),
          rRes.json().catch(() => null),
          uRes.json().catch(() => null),
          bRes.json().catch(() => null),
        ]);

        if (!wRes.ok || !wJson?.success) {
          setErrorMessage(wJson?.error?.message ?? ERR_LOAD_WORKFLOWS);
          setViewState('error');
          return;
        }
        setWorkflows((wJson.data ?? []) as WorkflowRow[]);
        setRoles((rJson?.data ?? []) as RoleOption[]);
        setUsers((uJson?.data ?? []) as UserOption[]);
        setBranches((bJson?.data ?? []) as BranchOption[]);
        setErrorMessage('');
        setViewState('success');
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setErrorMessage(ERR_NETWORK_WORKFLOWS);
        setViewState('error');
      });

    return () => controller.abort();
  }, [moduleFilter, reloadTick]);

  function triggerReload() {
    setViewState('loading');
    setReloadTick((t) => t + 1);
  }

  function openCreateModal() {
    const defaultRoleId = String(roles.find((r) => r.code === 'DEPT_MANAGER')?.id ?? roles[0]?.id ?? '');
    setEditingWorkflow(null);
    setName('');
    setNameEn('');
    setModuleCode('hrm');
    setRequestType('LEAVE');
    setBranchId('');
    setDescription('');
    setMinDays('');
    setMinAmount('');
    setIsActive(true);
    setSteps([{ approverType: 'ROLE', approverRoleId: defaultRoleId, approverUserId: '' }]);
    setFormError('');
    setIsModalOpen(true);
  }

  function openEditModal(wf: WorkflowRow) {
    setEditingWorkflow(wf);
    setName(wf.name);
    setNameEn(wf.nameEn ?? '');
    setModuleCode(wf.moduleCode);
    setRequestType(wf.requestType);
    setBranchId(wf.branchId ? String(wf.branchId) : '');
    setDescription(wf.description ?? '');
    setMinDays(wf.conditions?.minDays !== null && wf.conditions?.minDays !== undefined ? String(wf.conditions.minDays) : '');
    setMinAmount(wf.conditions?.minAmount !== null && wf.conditions?.minAmount !== undefined ? String(wf.conditions.minAmount) : '');
    setIsActive(wf.isActive);
    setSteps(
      wf.steps.length > 0
        ? wf.steps.map((s) => ({
            approverType: s.approverType,
            approverRoleId: s.approverRoleId ? String(s.approverRoleId) : '',
            approverUserId: s.approverUserId ? String(s.approverUserId) : '',
          }))
        : [{ approverType: 'ROLE', approverRoleId: '', approverUserId: '' }],
    );
    setFormError('');
    setIsModalOpen(true);
  }

  function addStep() {
    if (steps.length >= 5) {
      return;
    }
    const defaultRoleId = String(roles[0]?.id ?? '');
    setSteps((prev) => [
      ...prev,
      { approverType: 'ROLE', approverRoleId: defaultRoleId, approverUserId: '' },
    ]);
  }

  function removeStep(index: number) {
    if (steps.length <= 1) {
      return;
    }
    setSteps((prev) => prev.filter((_, idx) => idx !== index));
  }

  function updateStep(index: number, patch: Partial<StepDraft>) {
    setSteps((prev) => prev.map((step, idx) => (idx === index ? { ...step, ...patch } : step)));
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');
    setIsSaving(true);

    try {
      const payload = {
        moduleCode,
        requestType: requestType.trim().toUpperCase(),
        branchId: branchId ? Number(branchId) : null,
        name: name.trim(),
        nameEn: nameEn.trim() || null,
        description: description.trim() || null,
        conditions:
          minDays.trim() || minAmount.trim()
            ? {
                ...(minDays.trim() ? { minDays: Number(minDays) } : {}),
                ...(minAmount.trim() ? { minAmount: Number(minAmount) } : {}),
              }
            : null,
        isActive,
        steps: steps.map((s, idx) => ({
          stepOrder: idx + 1,
          approverType: s.approverType,
          approverRoleId: s.approverRoleId ? Number(s.approverRoleId) : null,
          approverUserId: s.approverUserId ? Number(s.approverUserId) : null,
        })),
      };

      const url = editingWorkflow
        ? `/api/v1/approvals/workflows/${editingWorkflow.id}`
        : '/api/v1/approvals/workflows';
      const method = editingWorkflow ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        error?: { message?: string };
      } | null;

      if (!res.ok || !json?.success) {
        setFormError(
          json?.error?.message ??
            tr('Không thể lưu quy trình duyệt.', 'Unable to save approval workflow.'),
        );
        return;
      }

      setIsModalOpen(false);
      triggerReload();
    } catch {
      setFormError(
        tr(
          'Lỗi kết nối khi lưu quy trình duyệt.',
          'Connection error while saving approval workflow.',
        ),
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingWorkflow) {
      return;
    }
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/v1/approvals/workflows/${deletingWorkflow.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setErrorMessage(
          tr('Không thể xóa quy trình duyệt.', 'Unable to delete approval workflow.'),
        );
        setViewState('error');
      } else {
        triggerReload();
      }
    } finally {
      setIsDeleting(false);
      setDeletingWorkflow(null);
    }
  }

  const resolvedErrorMessage =
    errorMessage === ERR_LOAD_WORKFLOWS
      ? tr('Không thể tải danh sách luồng duyệt.', 'Unable to load approval workflows.')
      : errorMessage === ERR_NETWORK_WORKFLOWS
        ? tr(
            'Lỗi kết nối khi tải danh sách luồng duyệt.',
            'Connection error while loading approval workflows.',
          )
        : errorMessage;

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {tr('Cấu hình Luồng Phê duyệt Đa cấp', 'Approval Workflows')}
          </h1>
          <p className="text-sm text-slate-500">
            {tr(
              'Thiết lập chuỗi duyệt dùng chung cho Nghỉ phép, Tăng ca, Công tác (HRM) và Báo giá (CRM).',
              'Configure multi-level approval chains for Leave, Overtime, Business Trips (HRM), and Quotations (CRM).',
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter(e.target.value);
              setViewState('loading');
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none"
          >
            <option value="">{tr('Tất cả phân hệ', 'All modules')}</option>
            {WORKFLOW_MODULE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {tr(opt.vi, opt.en)}
              </option>
            ))}
          </select>
          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <IconPlus size={17} />
              <span>{tr('Thêm luồng duyệt', 'Add Workflow')}</span>
            </button>
          )}
        </div>
      </div>

      {viewState === 'loading' && (
        <SkeletonCardGrid
          count={3}
          columnsClass="grid-cols-1 gap-3"
          lines={2}
          showBadge
          showFooter
        />
      )}

      {viewState === 'error' && (
        <div className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 p-5">
          <span className="text-sm font-medium text-rose-700">{resolvedErrorMessage}</span>
          <button
            type="button"
            onClick={triggerReload}
            className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-700"
          >
            <IconRefresh size={14} />
            <span>{tr('Thử lại', 'Retry')}</span>
          </button>
        </div>
      )}

      {viewState === 'success' && workflows.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
          <IconInbox size={34} className="text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-slate-800">
            {tr('Chưa có quy trình phê duyệt nào', 'No approval workflows configured')}
          </p>
          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white"
            >
              <IconPlus size={15} />
              <span>{tr('Tạo quy trình đầu tiên', 'Create First Workflow')}</span>
            </button>
          )}
        </div>
      )}

      {viewState === 'success' && workflows.length > 0 && (
        <div className="space-y-3">
          {workflows.map((wf) => (
            <article
              key={wf.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <IconGitBranch size={18} className="text-blue-600" />
                    <h2 className="text-base font-semibold text-slate-900">
                      {ln(wf.name, wf.nameEn)}
                    </h2>
                    <span
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
                      title={`${wf.moduleCode}/${wf.requestType}`}
                    >
                      {formatWorkflowBadgeLabel(wf.moduleCode, wf.requestType, locale)}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        wf.isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {wf.isActive ? tr('Đang áp dụng', 'Active') : tr('Tạm ngưng', 'Inactive')}
                    </span>
                  </div>
                  {wf.description && (
                    <p className="mt-1 text-xs text-slate-600">{wf.description}</p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>
                      {tr('Phạm vi', 'Scope')}:{' '}
                      {wf.branchName
                        ? ln(wf.branchName, wf.branchNameEn)
                        : tr('Toàn công ty', 'Company-wide')}
                    </span>
                    {wf.conditions?.minDays !== undefined && wf.conditions?.minDays !== null && (
                      <span>
                        • {tr('Điều kiện', 'Condition')}: &ge; {wf.conditions.minDays}{' '}
                        {tr('ngày', 'days')}
                      </span>
                    )}
                    {wf.conditions?.minAmount !== undefined && wf.conditions?.minAmount !== null && (
                      <span>
                        • {tr('Ngân sách tối thiểu', 'Min Budget')}: &ge;{' '}
                        {wf.conditions.minAmount.toLocaleString('vi-VN')} ₫
                      </span>
                    )}
                  </div>
                </div>

                {canManage && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(wf)}
                      className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-blue-600"
                      title={tr('Chỉnh sửa', 'Edit')}
                    >
                      <IconEdit size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingWorkflow(wf)}
                      className="rounded-lg p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-600"
                      title={tr('Xóa mềm', 'Soft delete')}
                    >
                      <IconTrash size={16} />
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                {wf.steps.map((step, idx) => (
                  <div key={`${wf.id}-s-${step.stepOrder}`} className="flex items-center gap-2">
                    <span className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800">
                      {tr('Bước', 'Step')} {step.stepOrder}:{' '}
                      {step.approverType === 'ROLE'
                        ? ln(step.approverRoleName, step.approverRoleNameEn) || tr('Vai trò', 'Role')
                        : step.approverType === 'SPECIFIC_USER'
                          ? step.approverUserName ?? tr('Người dùng', 'User')
                          : tr('Quản lý trực tiếp', 'Direct Manager')}
                    </span>
                    {idx < wf.steps.length - 1 && (
                      <IconArrowRight size={14} className="text-slate-400" />
                    )}
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}

      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {editingWorkflow
                  ? tr('Cập nhật Luồng duyệt', 'Edit Approval Workflow')
                  : tr('Tạo Luồng duyệt mới', 'Create Approval Workflow')}
              </h2>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsModalOpen(false)}
                aria-label={tr('Đóng', 'Close')}
                title={tr('Đóng', 'Close')}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <IconX size={18} />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {tr('Tên quy trình (Tiếng Việt) *', 'Workflow Name (Vietnamese) *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {tr('Tên tiếng Anh (tùy chọn)', 'English Name (optional)')}
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Standard Leave Approval Workflow"
                    value={nameEn}
                    onChange={(e) => setNameEn(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {tr('Module *', 'Module *')}
                  </label>
                  <select
                    value={moduleCode}
                    onChange={(e) =>
                      setModuleCode(
                        e.target.value as
                          | 'core'
                          | 'hrm'
                          | 'projects'
                          | 'proposals'
                          | 'it_requests'
                          | 'payments'
                          | 'car_booking'
                          | 'crm',
                      )
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {WORKFLOW_MODULE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {tr(opt.vi, opt.en)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {tr('Loại yêu cầu *', 'Request Type *')}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="LEAVE / OVERTIME"
                    value={requestType}
                    onChange={(e) => setRequestType(e.target.value.toUpperCase())}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {tr('Chi nhánh áp dụng', 'Applicable Branch')}
                  </label>
                  <select
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">{tr('Toàn công ty', 'Company-wide')}</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {ln(b.name, b.nameEn)} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {tr(
                      'Số ngày tối thiểu (tùy chọn)',
                      'Min Days Condition (optional)',
                    )}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    placeholder={tr('VD: 3', 'e.g. 3')}
                    value={minDays}
                    onChange={(e) => setMinDays(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {tr(
                      'Ngân sách tối thiểu VNĐ (tùy chọn)',
                      'Min Amount VND (optional)',
                    )}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1000000"
                    placeholder={tr('VD: 20000000', 'e.g. 20000000')}
                    value={minAmount}
                    onChange={(e) => setMinAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {tr('Mô tả', 'Description')}
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    {tr('Các bước phê duyệt tuần tự', 'Sequential Approval Steps')} ({steps.length}/5)
                  </span>
                  {steps.length < 5 && (
                    <button
                      type="button"
                      onClick={addStep}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
                    >
                      <IconPlus size={14} />
                      <span>{tr('Thêm bước', 'Add Step')}</span>
                    </button>
                  )}
                </div>

                {steps.map((step, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-12 sm:items-center"
                  >
                    <div className="text-xs font-semibold text-slate-700 sm:col-span-2">
                      {tr('Bước', 'Step')} {idx + 1}
                    </div>
                    <select
                      value={step.approverType}
                      onChange={(e) =>
                        updateStep(idx, {
                          approverType: e.target.value as ApproverType,
                        })
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4"
                    >
                      {Object.entries(APPROVER_TYPE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {locale === 'en' ? label.en : label.vi}
                        </option>
                      ))}
                    </select>

                    <div className="sm:col-span-5">
                      {step.approverType === 'ROLE' && (
                        <select
                          required
                          value={step.approverRoleId}
                          onChange={(e) => updateStep(idx, { approverRoleId: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        >
                          <option value="">{tr('-- Chọn vai trò --', '-- Select role --')}</option>
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {ln(r.name, r.nameEn)} ({r.code})
                            </option>
                          ))}
                        </select>
                      )}
                      {step.approverType === 'SPECIFIC_USER' && (
                        <PeoplePicker
                          entity="user"
                          size="sm"
                          required
                          value={step.approverUserId ? Number(step.approverUserId) : null}
                          initialPerson={(() => {
                            const matched = users.find((u) => String(u.id) === step.approverUserId);
                            return matched
                              ? {
                                  id: matched.id,
                                  userId: matched.id,
                                  fullName: matched.fullName,
                                  email: matched.email,
                                }
                              : null;
                          })()}
                          onChange={(id) =>
                            updateStep(idx, { approverUserId: id ? String(id) : '' })
                          }
                          placeholder={tr(
                            'Tìm người duyệt theo tên hoặc email...',
                            'Search approver by name or email...',
                          )}
                        />
                      )}
                      {step.approverType === 'DIRECT_MANAGER' && (
                        <select
                          value={step.approverRoleId}
                          onChange={(e) => updateStep(idx, { approverRoleId: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        >
                          <option value="">
                            {tr('Không cần vai trò dự phòng', 'No fallback role required')}
                          </option>
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {tr('Dự phòng', 'Fallback')}: {ln(r.name, r.nameEn)}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="flex justify-end sm:col-span-1">
                      {steps.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeStep(idx)}
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title={tr('Xóa bước', 'Remove step')}
                        >
                          <IconTrash size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                <span>{tr('Kích hoạt áp dụng ngay', 'Activate immediately')}</span>
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  aria-busy={isSaving || undefined}
                  data-loading={isSaving ? 'true' : undefined}
                  className="pg-btn-loading inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {isSaving && <Spinner size="xs" tone="current" />}
                  <span>
                    {isSaving
                      ? tr('Đang lưu...', 'Saving...')
                      : tr('Lưu luồng duyệt', 'Save Workflow')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deletingWorkflow)}
        title={tr('Xác nhận xóa mềm luồng duyệt', 'Confirm Workflow Deletion')}
        description={tr(
          `Bạn có chắc muốn ngừng áp dụng và ẩn quy trình "${deletingWorkflow?.name ?? ''}"?`,
          `Are you sure you want to deactivate and archive workflow "${deletingWorkflow?.name ?? ''}"?`,
        )}
        confirmLabel={tr('Xóa luồng duyệt', 'Delete Workflow')}
        isProcessing={isDeleting}
        onCancel={() => setDeletingWorkflow(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
