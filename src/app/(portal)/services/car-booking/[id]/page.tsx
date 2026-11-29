'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconCar,
  IconCheck,
  IconChecklist,
  IconClock,
  IconEdit,
  IconFileTypePdf,
  IconGauge,
  IconHistory,
  IconLoader2,
  IconMapPin,
  IconPhone,
  IconRefresh,
  IconSend,
  IconStar,
  IconStarFilled,
  IconSteeringWheel,
  IconTrash,
  IconUser,
  IconX,
} from '@tabler/icons-react';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { SkeletonDetailPage } from '@/components/ui/Skeleton';
import { formatVND } from '@/lib/portable/currency-utils';
import { formatDateTimeVN } from '@/lib/portable/date-utils';
import type { CarBookingDetailResult } from '@/modules/car-booking/car-bookings.service';
import {
  fetchCachedJson,
  invalidateReferenceCache,
} from '@/shared/client/reference-cache';
import { useI18n } from '@/shared/i18n/I18nContext';
import type { BranchOption } from '@/components/car-booking/CarBookingFormModal';
import {
  ACTIVITY_ACTION_LABELS,
  CAR_BOOKING_STATUS_META,
  DRIVE_MODE_LABELS,
  PRIORITY_META,
  TRIP_SCOPE_LABELS,
  TRIP_TYPE_LABELS,
  VEHICLE_TYPE_LABELS,
} from '@/components/car-booking/car-booking-ui.constants';

const CarBookingFormModal = dynamic(
  () => import('@/components/car-booking/CarBookingFormModal').then((m) => m.CarBookingFormModal),
  { ssr: false },
);
const CarDispatchModal = dynamic(
  () => import('@/components/car-booking/CarDispatchModal').then((m) => m.CarDispatchModal),
  { ssr: false },
);
const TripStartCompleteModal = dynamic(
  () =>
    import('@/components/car-booking/TripStartCompleteModal').then(
      (m) => m.TripStartCompleteModal,
    ),
  { ssr: false },
);
const EntityVersionHistoryDrawer = dynamic(
  () =>
    import('@/components/audit/EntityVersionHistoryDrawer').then(
      (m) => m.EntityVersionHistoryDrawer,
    ),
  { ssr: false },
);

export default function CarBookingDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { locale, tr, ln } = useI18n();
  const { hasPermission } = usePortalAuth();
  const canDispatch = hasPermission('car_booking.dispatch');
  const canExport = hasPermission('car_booking.export');

  const bookingId = Number(params?.id);

  const [detail, setDetail] = useState<CarBookingDetailResult | null>(null);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [viewState, setViewState] = useState<'loading' | 'success' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [actionError, setActionError] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDispatchOpen, setIsDispatchOpen] = useState(false);
  const [isOpOpen, setIsOpOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);

  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  // Approval inline action
  const [approvalComment, setApprovalComment] = useState('');
  const [isActingApproval, setIsActingApproval] = useState(false);

  // Service Rating
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingFeedback, setRatingFeedback] = useState('');
  const [isRating, setIsRating] = useState(false);

  const reloadAbortRef = useRef<AbortController | null>(null);

  const loadDetail = useCallback(async () => {
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      setErrorMsg(tr('ID phiếu đặt xe không hợp lệ.', 'Invalid car booking ID.'));
      setViewState('error');
      return;
    }
    invalidateReferenceCache(`/api/v1/car-booking/bookings/${bookingId}`);
    invalidateReferenceCache('/api/v1/car-booking/summary');
    reloadAbortRef.current?.abort();
    const controller = new AbortController();
    reloadAbortRef.current = controller;

    setViewState('loading');
    setErrorMsg('');
    try {
      const res = await fetch(`/api/v1/car-booking/bookings/${bookingId}`, {
        signal: controller.signal,
      });
      const json = await res.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!res.ok || !json?.success) {
        setErrorMsg(
          json?.error?.message ?? tr('Không thể tải hồ sơ phiếu đặt xe.', 'Failed to load dossier.'),
        );
        setViewState('error');
        return;
      }
      setDetail(json.data);
      setViewState('success');
    } catch {
      if (!controller.signal.aborted) {
        setErrorMsg(tr('Lỗi kết nối máy chủ.', 'Network error.'));
        setViewState('error');
      }
    }
  }, [bookingId, tr]);

  useEffect(() => {
    return () => {
      reloadAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      Promise.resolve().then(() => {
        if (active) {
          setErrorMsg('__ERR_INVALID_ID__');
          setViewState('error');
        }
      });
      return () => {
        active = false;
      };
    }

    fetchCachedJson<{
      success?: boolean;
      data?: CarBookingDetailResult;
      error?: { message?: string };
    }>(`/api/v1/car-booking/bookings/${bookingId}`, { ttlMs: 3_000 })
      .then((json) => {
        if (!active) return;
        if (!json?.success || !json.data) {
          setErrorMsg(json?.error?.message ?? '__ERR_LOAD_DETAIL__');
          setViewState('error');
          return;
        }
        setErrorMsg('');
        setDetail(json.data);
        setViewState('success');
      })
      .catch((err: unknown) => {
        if (!active) return;
        setErrorMsg(err instanceof Error && err.message ? err.message : '__ERR_NETWORK__');
        setViewState('error');
      });

    return () => {
      active = false;
    };
  }, [bookingId]);

  useEffect(() => {
    let active = true;
    fetchCachedJson<{ success?: boolean; data?: BranchOption[] }>(
      '/api/v1/core/branches?limit=100&isActive=true',
    )
      .then((json) => {
        if (active && json?.success && Array.isArray(json.data)) {
          setBranches(json.data);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmitForApproval() {
    if (!detail || isBusy) return;
    setActionError('');
    setIsBusy(true);
    try {
      const res = await fetch(`/api/v1/car-booking/bookings/${detail.booking.id}/submit`, {
        method: 'POST',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setActionError(json?.error?.message ?? tr('Không thể gửi duyệt.', 'Failed to submit.'));
        return;
      }
      setDetail(json.data);
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDeleteDraft() {
    if (!detail || isBusy) return;
    setIsBusy(true);
    try {
      const res = await fetch(`/api/v1/car-booking/bookings/${detail.booking.id}`, {
        method: 'DELETE',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setActionError(json?.error?.message ?? tr('Không thể xóa bản nháp.', 'Failed to delete draft.'));
        setIsDeleteConfirmOpen(false);
        return;
      }
      router.push('/services/car-booking');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleCancelBooking() {
    if (!detail || cancelReason.trim().length < 5 || isBusy) return;
    setActionError('');
    setIsBusy(true);
    try {
      const res = await fetch(`/api/v1/car-booking/bookings/${detail.booking.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cancelReason: cancelReason.trim() }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setActionError(json?.error?.message ?? tr('Không thể hủy chuyến.', 'Failed to cancel.'));
        return;
      }
      setDetail(json.data);
      setIsCancelOpen(false);
      setCancelReason('');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleApprovalAction(action: 'APPROVE' | 'REJECT') {
    if (!detail?.approvalDetail || isActingApproval) return;
    if (action === 'REJECT' && approvalComment.trim().length === 0) {
      setActionError(tr('Vui lòng nhập lý do từ chối.', 'Please provide a rejection reason.'));
      return;
    }
    setActionError('');
    setIsActingApproval(true);
    try {
      const res = await fetch(`/api/v1/approvals/${detail.approvalDetail.request.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          comment: approvalComment.trim() || null,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setActionError(json?.error?.message ?? tr('Không thể xử lý phê duyệt.', 'Approval action failed.'));
        return;
      }
      setApprovalComment('');
      await loadDetail();
    } finally {
      setIsActingApproval(false);
    }
  }

  async function handleSubmitRating(e: FormEvent) {
    e.preventDefault();
    if (!detail || isRating) return;
    setIsRating(true);
    setActionError('');
    try {
      const res = await fetch(`/api/v1/car-booking/bookings/${detail.booking.id}/rate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceRating: ratingStars,
          serviceFeedback: ratingFeedback.trim() || null,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setActionError(json?.error?.message ?? tr('Không thể gửi đánh giá.', 'Failed to submit rating.'));
        return;
      }
      setDetail(json.data);
    } finally {
      setIsRating(false);
    }
  }

  if (viewState === 'loading') {
    return <SkeletonDetailPage />;
  }

  if (viewState === 'error' || !detail) {
    const resolvedErr =
      errorMsg === '__ERR_INVALID_ID__'
        ? tr('ID phiếu đặt xe không hợp lệ.', 'Invalid car booking ID.')
        : errorMsg === '__ERR_LOAD_DETAIL__'
          ? tr('Không thể tải hồ sơ phiếu đặt xe.', 'Failed to load dossier.')
          : errorMsg === '__ERR_NETWORK__'
            ? tr('Lỗi kết nối máy chủ.', 'Network error.')
            : errorMsg;
    return (
      <div className="w-full rounded border border-rose-300 bg-white p-8 text-center text-xs">
        <p className="font-semibold text-rose-700">{resolvedErr}</p>
        <div className="mt-4 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => void loadDetail()}
            className="inline-flex items-center gap-1 rounded bg-[#1D4E89] px-3.5 py-1.5 font-semibold text-white"
          >
            <IconRefresh size={14} />
            <span>{tr('Thử lại', 'Retry')}</span>
          </button>
          <Link
            href="/services/car-booking"
            className="inline-flex items-center gap-1 rounded border border-[#CFD6DF] bg-white px-3.5 py-1.5 font-semibold text-slate-700"
          >
            <IconArrowLeft size={14} />
            <span>{tr('Quay lại Đặt xe', 'Back to Car Booking')}</span>
          </Link>
        </div>
      </div>
    );
  }

  const { booking: b, activities, approvalDetail } = detail;
  const st = CAR_BOOKING_STATUS_META[b.status];
  const prio = PRIORITY_META[b.priority];

  return (
    <div className="w-full space-y-4">
      {/* Breadcrumb & Classic Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <Link
          href="/services/car-booking"
          className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-[#1D4E89]"
        >
          <IconArrowLeft size={14} />
          <span>{tr('Quay lại Đặt xe Công tác', 'Back to Company Car Booking')}</span>
        </Link>
        <span className="font-mono text-[11px] text-slate-500">
          {b.branchCode} · {formatDateTimeVN(b.createdAt)}
        </span>
      </div>

      <section className="rounded border border-[#CFD6DF] bg-white">
        <div className="flex flex-col gap-3 border-b border-[#CFD6DF] bg-[#F8F9FB] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-[#1D4E89]">{b.bookingCode}</span>
              <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-bold ${st.badgeCls}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${st.dotCls}`} />
                {locale === 'en' ? st.en : st.vi}
              </span>
              <span className={`rounded border px-2 py-0.5 text-[10px] font-bold ${prio.badgeCls}`}>
                {locale === 'en' ? prio.en : prio.vi}
              </span>
            </div>
            <h1 className="mt-1.5 text-base font-bold text-slate-900">{b.purpose}</h1>
          </div>

          {/* Contextual Action Buttons */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setIsHistoryOpen(true)}
              className="inline-flex items-center gap-1 rounded border border-[#CFD6DF] bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
            >
              <IconHistory size={14} />
              <span>{tr('Lịch sử phiên bản', 'Versions')}</span>
            </button>

            {canExport && (
              <a
                href={`/api/v1/car-booking/bookings/${b.id}/pdf`}
                className="inline-flex items-center gap-1 rounded border border-[#CFD6DF] bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <IconFileTypePdf size={14} className="text-rose-600" />
                <span>{tr('In Lệnh điều xe', 'Dispatch PDF')}</span>
              </a>
            )}

            {b.canEdit && (
              <button
                type="button"
                onClick={() => setIsEditOpen(true)}
                className="inline-flex items-center gap-1 rounded border border-[#CFD6DF] bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <IconEdit size={14} />
                <span>{tr('Chỉnh sửa', 'Edit')}</span>
              </button>
            )}

            {b.canSubmit && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleSubmitForApproval()}
                className="inline-flex items-center gap-1 rounded bg-[#1D4E89] px-3.5 py-1.5 font-semibold text-white hover:bg-[#163D6B] disabled:opacity-60"
              >
                {isBusy ? <IconLoader2 size={14} className="animate-spin" /> : <IconSend size={14} />}
                <span>{tr('Gửi phê duyệt', 'Submit Approval')}</span>
              </button>
            )}

            {b.canDispatch && (
              <button
                type="button"
                onClick={() => setIsDispatchOpen(true)}
                className="inline-flex items-center gap-1 rounded bg-[#1D4E89] px-3.5 py-1.5 font-semibold text-white hover:bg-[#163D6B]"
              >
                <IconSteeringWheel size={14} />
                <span>{b.status === 'DISPATCHED' ? tr('Đổi xe / tài xế', 'Reassign Fleet') : tr('Điều xe ngay', 'Dispatch Vehicle')}</span>
              </button>
            )}

            {(b.canStart || b.canComplete) && (
              <button
                type="button"
                onClick={() => setIsOpOpen(true)}
                className="inline-flex items-center gap-1 rounded bg-emerald-700 px-3.5 py-1.5 font-semibold text-white hover:bg-emerald-800"
              >
                <IconGauge size={14} />
                <span>{b.canStart ? tr('Xác nhận xuất phát', 'Start Trip') : tr('Hoàn thành & Chốt Km', 'Complete Trip')}</span>
              </button>
            )}

            {b.canCancel && (
              <button
                type="button"
                onClick={() => setIsCancelOpen(true)}
                className="inline-flex items-center gap-1 rounded border border-rose-300 bg-rose-50 px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-100"
              >
                <IconX size={14} />
                <span>{tr('Hủy chuyến', 'Cancel')}</span>
              </button>
            )}

            {b.canDelete && (
              <button
                type="button"
                onClick={() => setIsDeleteConfirmOpen(true)}
                className="inline-flex items-center gap-1 rounded border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-50"
              >
                <IconTrash size={14} />
                <span>{tr('Xóa nháp', 'Delete Draft')}</span>
              </button>
            )}
          </div>
        </div>

        {actionError && (
          <div className="mx-5 mt-3 flex items-center gap-2 rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            <IconAlertTriangle size={14} />
            <span>{actionError}</span>
          </div>
        )}

        {/* Main 2-Column Classic Grid */}
        <div className="grid grid-cols-1 gap-4 p-5 lg:grid-cols-12">
          {/* Left 8 columns: Itinerary + Odometer/Cost + Rating + Activities */}
          <div className="space-y-4 lg:col-span-8">
            {/* Itinerary Table */}
            <div className="overflow-hidden rounded border border-[#CFD6DF]">
              <div className="border-b border-[#CFD6DF] bg-[#F1F4F8] px-3.5 py-2 text-[11px] font-bold tracking-wide text-slate-700 uppercase">
                {tr('1. Chi tiết Hành trình & Lịch trình', '1. Itinerary & Schedule')}
              </div>
              <dl className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                <div className="grid grid-cols-3 px-3.5 py-2">
                  <dt className="font-semibold text-slate-600">{tr('Điểm đón', 'Pickup Location')}</dt>
                  <dd className="col-span-2 flex items-start gap-1.5 font-medium text-slate-900">
                    <IconMapPin size={14} className="mt-0.5 shrink-0 text-[#1D4E89]" />
                    <span>{b.pickupLocation}</span>
                  </dd>
                </div>
                <div className="grid grid-cols-3 px-3.5 py-2">
                  <dt className="font-semibold text-slate-600">{tr('Điểm đến', 'Destination')}</dt>
                  <dd className="col-span-2 flex items-start gap-1.5 font-medium text-slate-900">
                    <IconMapPin size={14} className="mt-0.5 shrink-0 text-emerald-700" />
                    <span>{b.destination}</span>
                  </dd>
                </div>
                {b.waypoints.length > 0 && (
                  <div className="grid grid-cols-3 px-3.5 py-2">
                    <dt className="font-semibold text-slate-600">{tr('Điểm dừng trung gian', 'Waypoints')}</dt>
                    <dd className="col-span-2 text-slate-800">{b.waypoints.join(' → ')}</dd>
                  </div>
                )}
                <div className="grid grid-cols-3 px-3.5 py-2">
                  <dt className="font-semibold text-slate-600">{tr('Thời gian dự kiến', 'Scheduled Window')}</dt>
                  <dd className="col-span-2 flex items-center gap-1.5 font-mono text-slate-900">
                    <IconClock size={14} className="text-slate-400" />
                    <span>
                      {formatDateTimeVN(b.startTime)} → {formatDateTimeVN(b.endTime)}
                    </span>
                  </dd>
                </div>
                <div className="grid grid-cols-3 px-3.5 py-2">
                  <dt className="font-semibold text-slate-600">{tr('Phạm vi & Hành trình', 'Scope & Type')}</dt>
                  <dd className="col-span-2 text-slate-800">
                    {locale === 'en' ? TRIP_SCOPE_LABELS[b.tripScope].en : TRIP_SCOPE_LABELS[b.tripScope].vi} ·{' '}
                    {locale === 'en' ? TRIP_TYPE_LABELS[b.tripType].en : TRIP_TYPE_LABELS[b.tripType].vi} ·{' '}
                    {locale === 'en' ? DRIVE_MODE_LABELS[b.driveMode].en : DRIVE_MODE_LABELS[b.driveMode].vi}
                  </dd>
                </div>
                <div className="grid grid-cols-3 px-3.5 py-2">
                  <dt className="font-semibold text-slate-600">{tr('Hành khách', 'Passengers')}</dt>
                  <dd className="col-span-2 text-slate-900">
                    <strong>{b.passengerCount}</strong> {tr('người', 'pax')}
                    {b.passengersSummary ? ` — ${b.passengersSummary}` : ''}
                  </dd>
                </div>
                {b.notes && (
                  <div className="grid grid-cols-3 px-3.5 py-2">
                    <dt className="font-semibold text-slate-600">{tr('Ghi chú yêu cầu', 'Special Notes')}</dt>
                    <dd className="col-span-2 text-slate-700">{b.notes}</dd>
                  </div>
                )}
                {b.rejectionReason && (
                  <div className="grid grid-cols-3 bg-rose-50/70 px-3.5 py-2">
                    <dt className="font-semibold text-rose-700">{tr('Lý do từ chối', 'Rejection Reason')}</dt>
                    <dd className="col-span-2 font-medium text-rose-800">{b.rejectionReason}</dd>
                  </div>
                )}
                {b.cancelReason && (
                  <div className="grid grid-cols-3 bg-slate-50 px-3.5 py-2">
                    <dt className="font-semibold text-slate-600">{tr('Lý do hủy chuyến', 'Cancel Reason')}</dt>
                    <dd className="col-span-2 text-slate-700">
                      {b.cancelReason}
                      {b.cancelledByName ? ` (${b.cancelledByName})` : ''}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {/* Odometer & Cost Settlement Card */}
            <div className="overflow-hidden rounded border border-[#CFD6DF]">
              <div className="border-b border-[#CFD6DF] bg-[#F1F4F8] px-3.5 py-2 text-[11px] font-bold tracking-wide text-slate-700 uppercase">
                {tr('2. Nhật ký Công-tơ-mét & Chi phí Vận hành', '2. Odometer & Operating Costs')}
              </div>
              <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 text-xs sm:grid-cols-4 dark:divide-slate-800">
                <div className="p-3">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">{tr('Km xuất phát', 'Start Odo')}</p>
                  <p className="mt-1 font-mono text-sm font-bold text-slate-900">
                    {b.startOdometerKm !== null ? `${b.startOdometerKm.toLocaleString('vi-VN')} km` : '—'}
                  </p>
                </div>
                <div className="p-3">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">{tr('Km kết thúc', 'End Odo')}</p>
                  <p className="mt-1 font-mono text-sm font-bold text-slate-900">
                    {b.endOdometerKm !== null ? `${b.endOdometerKm.toLocaleString('vi-VN')} km` : '—'}
                  </p>
                </div>
                <div className="p-3">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">{tr('Quãng đường thực chạy', 'Actual Distance')}</p>
                  <p className="mt-1 font-mono text-sm font-bold text-[#1D4E89]">
                    {b.actualDistanceKm !== null ? `${b.actualDistanceKm.toLocaleString('vi-VN')} km` : '—'}
                  </p>
                </div>
                <div className="p-3">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">{tr('Tổng chi phí', 'Total Cost')}</p>
                  <p className="mt-1 font-mono text-sm font-bold text-emerald-700">
                    {formatVND(b.totalCost)}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 border-t border-[#CFD6DF] bg-[#F8F9FB] px-3.5 py-2 text-[11px] text-slate-600 sm:grid-cols-4">
                <span>{tr('Xăng/Dầu:', 'Fuel:')} <strong className="font-mono text-slate-800">{formatVND(b.fuelCost)}</strong></span>
                <span>{tr('Cầu đường/BOT:', 'Toll:')} <strong className="font-mono text-slate-800">{formatVND(b.tollCost)}</strong></span>
                <span>{tr('Gửi xe:', 'Parking:')} <strong className="font-mono text-slate-800">{formatVND(b.parkingCost)}</strong></span>
                <span>{tr('Khác:', 'Other:')} <strong className="font-mono text-slate-800">{formatVND(b.otherCost)}</strong></span>
              </div>
            </div>

            {/* Service Rating Card */}
            {(b.serviceRating !== null || b.canRate) && (
              <div className="rounded border border-[#CFD6DF] bg-white p-3.5 text-xs">
                <p className="text-[11px] font-bold tracking-wide text-slate-700 uppercase">
                  {tr('3. Đánh giá chất lượng phục vụ chuyến đi', '3. Trip Service Rating')}
                </p>
                {b.serviceRating !== null ? (
                  <div className="mt-2 flex flex-col gap-1">
                    <div className="flex items-center gap-1 text-amber-500">
                      {[1, 2, 3, 4, 5].map((star) =>
                        star <= b.serviceRating! ? (
                          <IconStarFilled key={star} size={16} />
                        ) : (
                          <IconStar key={star} size={16} className="text-slate-300" />
                        ),
                      )}
                      <span className="ml-1 font-mono font-bold text-slate-800">{b.serviceRating}/5</span>
                    </div>
                    {b.serviceFeedback && <p className="text-slate-700">{b.serviceFeedback}</p>}
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleSubmitRating(e)} className="mt-2 space-y-2">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRatingStars(star)}
                          aria-label={`${star} stars`}
                          className="p-0.5 text-amber-500"
                        >
                          {star <= ratingStars ? <IconStarFilled size={20} /> : <IconStar size={20} className="text-slate-300" />}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="cb-rating-feedback"
                        name="serviceFeedback"
                        type="text"
                        value={ratingFeedback}
                        onChange={(e) => setRatingFeedback(e.target.value)}
                        placeholder={tr('Nhận xét về thái độ tài xế, đúng giờ, chất lượng xe...', 'Feedback on punctuality, vehicle condition, driver...')}
                        className="flex-1 rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={isRating}
                        className="rounded bg-[#1D4E89] px-3.5 py-1.5 font-semibold text-white hover:bg-[#163D6B] disabled:opacity-60"
                      >
                        {tr('Gửi đánh giá', 'Submit Rating')}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Activity Timeline */}
            <div className="overflow-hidden rounded border border-[#CFD6DF]">
              <div className="border-b border-[#CFD6DF] bg-[#F1F4F8] px-3.5 py-2 text-[11px] font-bold tracking-wide text-slate-700 uppercase">
                {tr('Nhật ký vận hành chuyến đi', 'Trip Activity Timeline')}
              </div>
              <div className="divide-y divide-slate-200 p-3 text-xs dark:divide-slate-800">
                {activities.length === 0 ? (
                  <p className="py-2 text-slate-500">{tr('Chưa có hoạt động nào.', 'No activity yet.')}</p>
                ) : (
                  activities.map((a) => {
                    const label = ACTIVITY_ACTION_LABELS[a.actionType];
                    return (
                      <div key={a.id} className="flex items-start justify-between gap-3 py-2">
                        <div>
                          <p className="font-semibold text-slate-900">
                            {label ? (locale === 'en' ? label.en : label.vi) : a.actionType}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {a.actorName ?? tr('Hệ thống', 'System')}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-slate-500">
                          {formatDateTimeVN(a.createdAt)}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right 4 columns: Fleet Assignment & Requester Info */}
          <div className="space-y-4 lg:col-span-4">
            <div className="overflow-hidden rounded border border-[#CFD6DF]">
              <div className="flex items-center gap-1.5 border-b border-[#CFD6DF] bg-[#F1F4F8] px-3.5 py-2 text-[11px] font-bold tracking-wide text-slate-700 uppercase">
                <IconCar size={14} className="text-[#1D4E89]" />
                <span>{tr('Xe & Tài xế Điều phối', 'Assigned Vehicle & Driver')}</span>
              </div>
              <div className="space-y-3 p-3.5 text-xs">
                <div>
                  <p className="text-[10px] font-bold text-slate-500 uppercase">{tr('Phương tiện', 'Vehicle')}</p>
                  {b.vehiclePlateNumber ? (
                    <>
                      <p className="mt-0.5 font-mono text-sm font-bold text-[#1D4E89]">
                        {b.vehiclePlateNumber}
                      </p>
                      <p className="font-semibold text-slate-900">
                        {ln(b.vehicleName ?? '', b.vehicleNameEn)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {b.vehicleType
                          ? locale === 'en'
                            ? VEHICLE_TYPE_LABELS[b.vehicleType].en
                            : VEHICLE_TYPE_LABELS[b.vehicleType].vi
                          : ''}
                        {b.vehicleSeatCapacity ? ` · ${b.vehicleSeatCapacity} ${tr('chỗ', 'seats')}` : ''}
                      </p>
                    </>
                  ) : (
                    <p className="mt-0.5 text-slate-500 italic">
                      {tr('Chưa gán phương tiện cụ thể', 'No vehicle assigned yet')}
                    </p>
                  )}
                </div>

                <div className="border-t border-slate-200 pt-2.5 dark:border-slate-800">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">{tr('Tài xế phụ trách', 'Driver')}</p>
                  {b.driveMode === 'SELF_DRIVE' ? (
                    <p className="mt-0.5 font-semibold text-slate-900">
                      {tr('Nhân viên tự lái', 'Employee Self-Drive')}
                    </p>
                  ) : b.driverName ? (
                    <>
                      <p className="mt-0.5 font-semibold text-slate-900">
                        {b.driverName} {b.driverCode ? `(${b.driverCode})` : ''}
                      </p>
                      {b.driverPhone && (
                        <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-[#1D4E89]">
                          <IconPhone size={12} />
                          {b.driverPhone}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="mt-0.5 text-slate-500 italic">{tr('Chưa gán tài xế', 'No driver assigned')}</p>
                  )}
                </div>

                {b.dispatchNote && (
                  <div className="rounded border border-[#BDD2EC] bg-[#E6EEF8] p-2.5 text-[11px] text-[#1D4E89]">
                    <p className="font-bold uppercase">{tr('Ghi chú điều xe', 'Dispatch Note')}</p>
                    <p className="mt-0.5">{b.dispatchNote}</p>
                  </div>
                )}

                {b.dispatchedByName && b.dispatchedAt && (
                  <p className="text-[10px] text-slate-500">
                    {tr('Điều phối bởi:', 'Dispatched by:')} {b.dispatchedByName} · {formatDateTimeVN(b.dispatchedAt)}
                  </p>
                )}
              </div>
            </div>

            <div className="overflow-hidden rounded border border-[#CFD6DF]">
              <div className="flex items-center gap-1.5 border-b border-[#CFD6DF] bg-[#F1F4F8] px-3.5 py-2 text-[11px] font-bold tracking-wide text-slate-700 uppercase">
                <IconUser size={14} className="text-[#1D4E89]" />
                <span>{tr('Thông tin Người đề nghị', 'Requester Info')}</span>
              </div>
              <div className="space-y-1.5 p-3.5 text-xs">
                <p className="font-bold text-slate-900">{b.requesterName}</p>
                {b.requesterEmail && <p className="text-slate-600">{b.requesterEmail}</p>}
                <p className="text-slate-600">
                  {tr('Phòng ban:', 'Department:')} {b.departmentName ? ln(b.departmentName, b.departmentNameEn) : '—'}
                </p>
                <p className="text-slate-600">
                  {tr('Chi nhánh:', 'Branch:')} {ln(b.branchName, b.branchNameEn)} ({b.branchCode})
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Full-Width Bottom Approval Workflow Card (Operon Hub Standard) */}
      <section className="w-full overflow-hidden rounded border border-[#CFD6DF] bg-white">
        <div className="flex items-center justify-between border-b border-[#CFD6DF] bg-[#F1F4F8] px-5 py-2.5">
          <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-slate-800 uppercase">
            <IconChecklist size={15} className="text-[#1D4E89]" />
            <span>{tr('Luồng Phê duyệt Tập trung', 'Central Approval Workflow')}</span>
          </div>
          {approvalDetail && (
            <span className="font-mono text-[11px] font-bold text-[#1D4E89]">
              {tr(`Bước ${approvalDetail.request.currentStep}/${approvalDetail.request.totalSteps}`, `Step ${approvalDetail.request.currentStep}/${approvalDetail.request.totalSteps}`)}{' '}
              ·{' '}
              {approvalDetail.request.status === 'PENDING'
                ? tr('Chờ duyệt', 'Pending')
                : approvalDetail.request.status === 'APPROVED'
                  ? tr('Đã phê duyệt', 'Approved')
                  : approvalDetail.request.status === 'REJECTED'
                    ? tr('Từ chối', 'Rejected')
                    : tr('Đã hủy', 'Cancelled')}
            </span>
          )}
        </div>

        <div className="p-5 text-xs">
          {!approvalDetail ? (
            <p className="text-slate-500">
              {b.status === 'DRAFT'
                ? tr(
                    'Phiếu đang ở trạng thái Bản nháp — nhấn "Gửi phê duyệt" để đẩy vào Hệ thống Phê duyệt Tập trung.',
                    'Booking is in Draft — click "Submit Approval" to route via the Central Approval Engine.',
                  )
                : tr(
                    'Phiếu được điều phối trực tiếp không qua quy trình phê duyệt đa cấp.',
                    'This booking was directly dispatched without multi-step approval routing.',
                  )}
            </p>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {approvalDetail.histories.map((h) => (
                  <div key={h.id} className="rounded border border-[#CFD6DF] bg-[#F8F9FB] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {tr(`Bước ${h.stepOrder}`, `Step ${h.stepOrder}`)} ·{' '}
                        {h.action === 'SUBMIT'
                          ? tr('Gửi duyệt', 'Submitted')
                          : h.action === 'APPROVE'
                            ? tr('Phê duyệt', 'Approved')
                            : h.action === 'REJECT'
                              ? tr('Từ chối', 'Rejected')
                              : tr('Hủy bỏ', 'Cancelled')}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {formatDateTimeVN(h.actedAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-700">{h.actorName ?? tr('Hệ thống', 'System')}</p>
                    {h.comment && <p className="mt-1 text-[11px] text-slate-600 italic">{h.comment}</p>}
                  </div>
                ))}
              </div>

              {approvalDetail.canApproveOrReject && (
                <div className="flex flex-col gap-2 rounded border border-[#BDD2EC] bg-blue-50/70 p-3.5 sm:flex-row sm:items-center dark:border-blue-800 dark:bg-blue-950/35">
                  <input
                    id="cb-approval-comment"
                    name="approvalComment"
                    type="text"
                    value={approvalComment}
                    onChange={(e) => setApprovalComment(e.target.value)}
                    placeholder={tr('Nhập ghi chú phê duyệt hoặc lý do từ chối...', 'Enter approval note or rejection reason...')}
                    className="flex-1 rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isActingApproval}
                      onClick={() => void handleApprovalAction('APPROVE')}
                      className="inline-flex items-center gap-1 rounded bg-emerald-700 px-3.5 py-1.5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                    >
                      <IconCheck size={14} />
                      <span>{tr('Phê duyệt', 'Approve')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isActingApproval}
                      onClick={() => void handleApprovalAction('REJECT')}
                      className="inline-flex items-center gap-1 rounded bg-rose-600 px-3.5 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      <IconX size={14} />
                      <span>{tr('Từ chối', 'Reject')}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Lazy-Loaded Modals */}
      {isEditOpen && (
        <CarBookingFormModal
          key={`edit-${b.id}-${b.status}`}
          isOpen={isEditOpen}
          onClose={() => setIsEditOpen(false)}
          onSaved={() => void loadDetail()}
          branches={branches}
          defaultBranchId={b.branchId}
          canDispatch={canDispatch}
          editingBooking={b}
        />
      )}

      {isDispatchOpen && (
        <CarDispatchModal
          key={`dispatch-${b.id}-${b.status}`}
          booking={b}
          onClose={() => setIsDispatchOpen(false)}
          onDispatched={() => void loadDetail()}
        />
      )}

      {isOpOpen && (
        <TripStartCompleteModal
          key={`op-${b.id}-${b.status}`}
          booking={b}
          onClose={() => setIsOpOpen(false)}
          onUpdated={() => void loadDetail()}
        />
      )}

      {isHistoryOpen && (
        <EntityVersionHistoryDrawer
          isOpen={isHistoryOpen}
          onClose={() => setIsHistoryOpen(false)}
          entityType="car_bookings"
          entityId={String(b.id)}
          title={`${b.bookingCode} — ${b.purpose}`}
        />
      )}

      {isCancelOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cb-detail-cancel-title"
        >
          <div className="w-full max-w-md overflow-hidden rounded border border-[#CFD6DF] bg-white">
            <div className="border-b border-[#CFD6DF] bg-[#F8F9FB] px-4 py-3">
              <h3 id="cb-detail-cancel-title" className="text-sm font-bold text-slate-900">
                {tr(`Hủy chuyến ${b.bookingCode}`, `Cancel Trip ${b.bookingCode}`)}
              </h3>
            </div>
            <div className="space-y-3 p-4 text-xs">
              <label htmlFor="cb-detail-cancel-reason" className="block font-semibold text-slate-700">
                {tr('Lý do hủy (tối thiểu 5 ký tự) *', 'Reason (min 5 chars) *')}
              </label>
              <textarea
                id="cb-detail-cancel-reason"
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCancelOpen(false)}
                  className="rounded border border-[#CFD6DF] bg-white px-3 py-1.5 font-semibold text-slate-700"
                >
                  {tr('Đóng', 'Close')}
                </button>
                <button
                  type="button"
                  disabled={cancelReason.trim().length < 5 || isBusy}
                  onClick={() => void handleCancelBooking()}
                  className="rounded bg-rose-600 px-3.5 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {tr('Xác nhận hủy', 'Confirm Cancel')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={isDeleteConfirmOpen}
        title={tr('Xóa bản nháp đặt xe', 'Delete Draft Booking')}
        description={tr(
          `Xác nhận xóa bản nháp ${b.bookingCode}?`,
          `Confirm deleting draft ${b.bookingCode}?`,
        )}
        confirmLabel={tr('Xóa', 'Delete')}
        cancelLabel={tr('Hủy', 'Cancel')}
        variant="danger"
        onConfirm={() => void handleDeleteDraft()}
        onCancel={() => setIsDeleteConfirmOpen(false)}
      />
    </div>
  );
}
