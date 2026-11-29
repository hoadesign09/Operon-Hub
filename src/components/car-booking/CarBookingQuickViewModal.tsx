'use client';

import Link from 'next/link';
import {
  IconCar,
  IconClock,
  IconExternalLink,
  IconFileTypePdf,
  IconHistory,
  IconMapPin,
  IconPhone,
  IconSteeringWheel,
  IconUsers,
  IconX,
} from '@tabler/icons-react';
import { formatDateTimeVN } from '@/lib/portable/date-utils';
import type { CarBookingListItem } from '@/modules/car-booking/car-bookings.service';
import { useI18n } from '@/shared/i18n/I18nContext';
import {
  CAR_BOOKING_STATUS_META,
  DRIVE_MODE_LABELS,
  TRIP_SCOPE_LABELS,
  TRIP_TYPE_LABELS,
} from './car-booking-ui.constants';

interface CarBookingQuickViewModalProps {
  booking: CarBookingListItem | null;
  canExport: boolean;
  onClose: () => void;
  onDispatch: (booking: CarBookingListItem) => void;
  onStartOrComplete: (booking: CarBookingListItem) => void;
  onOpenHistory: (booking: CarBookingListItem) => void;
}

export function CarBookingQuickViewModal({
  booking,
  canExport,
  onClose,
  onDispatch,
  onStartOrComplete,
  onOpenHistory,
}: CarBookingQuickViewModalProps) {
  const { locale, tr, ln } = useI18n();
  if (!booking) return null;

  const statusMeta = CAR_BOOKING_STATUS_META[booking.status];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cb-quick-view-title"
    >
      <div className="w-full max-w-xl overflow-hidden rounded border border-[#CFD6DF] bg-white">
        <div className="flex items-center justify-between border-b border-[#163D6B] bg-[#1D4E89] px-5 py-3 text-white">
          <div className="flex items-center gap-2">
            <IconCar size={17} />
            <h2 id="cb-quick-view-title" className="font-mono text-sm font-bold">
              {booking.bookingCode}
            </h2>
            <span className={`rounded border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeCls}`}>
              {locale === 'en' ? statusMeta.en : statusMeta.vi}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Đóng', 'Close')}
            className="rounded p-1 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <IconX size={16} />
          </button>
        </div>

        <div className="space-y-3 p-5 text-xs">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 uppercase">
              {tr('Mục đích chuyến đi', 'Trip Purpose')}
            </p>
            <p className="mt-0.5 text-sm font-bold text-slate-900">{booking.purpose}</p>
          </div>

          <div className="grid grid-cols-1 gap-2 rounded border border-[#CFD6DF] bg-[#F8F9FB] p-3 sm:grid-cols-2">
            <div className="flex items-start gap-2">
              <IconMapPin size={14} className="mt-0.5 shrink-0 text-[#1D4E89]" />
              <div>
                <p className="text-[10px] font-bold text-slate-500 uppercase">{tr('Điểm đón', 'Pickup')}</p>
                <p className="font-medium text-slate-800">{booking.pickupLocation}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <IconMapPin size={14} className="mt-0.5 shrink-0 text-emerald-700" />
              <div>
                <p className="text-[10px] font-bold text-slate-500 uppercase">{tr('Điểm đến', 'Destination')}</p>
                <p className="font-medium text-slate-800">{booking.destination}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <IconClock size={14} className="mt-0.5 shrink-0 text-slate-500" />
              <div>
                <p className="text-[10px] font-bold text-slate-500 uppercase">{tr('Lịch trình', 'Schedule')}</p>
                <p className="font-mono text-[11px] text-slate-800">
                  {formatDateTimeVN(booking.startTime)} → {formatDateTimeVN(booking.endTime)}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <IconUsers size={14} className="mt-0.5 shrink-0 text-slate-500" />
              <div>
                <p className="text-[10px] font-bold text-slate-500 uppercase">
                  {tr('Người đề nghị & Khách', 'Requester & Pax')}
                </p>
                <p className="text-slate-800">
                  {booking.requesterName} · <strong>{booking.passengerCount}</strong> {tr('khách', 'pax')}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded border border-[#CFD6DF] p-2.5">
              <p className="font-bold text-slate-500 uppercase">{tr('Phương tiện', 'Vehicle')}</p>
              {booking.vehiclePlateNumber ? (
                <>
                  <p className="mt-0.5 font-mono text-xs font-bold text-[#1D4E89]">
                    {booking.vehiclePlateNumber}
                  </p>
                  <p className="text-slate-600">{ln(booking.vehicleName ?? '', booking.vehicleNameEn)}</p>
                </>
              ) : (
                <p className="mt-0.5 text-slate-500 italic">{tr('Chưa gán xe', 'Unassigned')}</p>
              )}
            </div>
            <div className="rounded border border-[#CFD6DF] p-2.5">
              <p className="font-bold text-slate-500 uppercase">{tr('Tài xế / Chế độ', 'Driver / Mode')}</p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {booking.driveMode === 'SELF_DRIVE'
                  ? locale === 'en'
                    ? DRIVE_MODE_LABELS.SELF_DRIVE.en
                    : DRIVE_MODE_LABELS.SELF_DRIVE.vi
                  : booking.driverName ?? tr('Chưa gán tài xế', 'Unassigned')}
              </p>
              {booking.driverPhone && (
                <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-slate-600">
                  <IconPhone size={12} />
                  {booking.driverPhone}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
            <span className="rounded border border-[#CFD6DF] bg-[#F8F9FB] px-2 py-0.5">
              {locale === 'en' ? TRIP_SCOPE_LABELS[booking.tripScope].en : TRIP_SCOPE_LABELS[booking.tripScope].vi}
            </span>
            <span className="rounded border border-[#CFD6DF] bg-[#F8F9FB] px-2 py-0.5">
              {locale === 'en' ? TRIP_TYPE_LABELS[booking.tripType].en : TRIP_TYPE_LABELS[booking.tripType].vi}
            </span>
            {booking.branchName && (
              <span className="rounded border border-[#CFD6DF] bg-[#F8F9FB] px-2 py-0.5">
                {ln(booking.branchName, booking.branchNameEn)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#CFD6DF] pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenHistory(booking)}
                className="inline-flex items-center gap-1 rounded border border-[#CFD6DF] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <IconHistory size={14} />
                <span>{tr('Lịch sử phiên bản', 'Versions')}</span>
              </button>
              {canExport && (
                <a
                  href={`/api/v1/car-booking/bookings/${booking.id}/pdf`}
                  className="inline-flex items-center gap-1 rounded border border-[#CFD6DF] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <IconFileTypePdf size={14} className="text-rose-600" />
                  <span>{tr('In Lệnh điều xe', 'Dispatch PDF')}</span>
                </a>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {booking.canDispatch && (
                <button
                  type="button"
                  onClick={() => onDispatch(booking)}
                  className="inline-flex items-center gap-1 rounded border border-[#1D4E89] bg-[#E6EEF8] px-3 py-1.5 text-xs font-semibold text-[#1D4E89] hover:bg-blue-100"
                >
                  <IconSteeringWheel size={14} />
                  <span>{booking.status === 'DISPATCHED' ? tr('Đổi xe/tài xế', 'Reassign') : tr('Điều xe', 'Dispatch')}</span>
                </button>
              )}
              {(booking.canStart || booking.canComplete) && (
                <button
                  type="button"
                  onClick={() => onStartOrComplete(booking)}
                  className="inline-flex items-center gap-1 rounded bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <span>{booking.canStart ? tr('Xuất phát', 'Start Trip') : tr('Hoàn thành & Chốt Km', 'Complete Trip')}</span>
                </button>
              )}
              <Link
                href={`/services/car-booking/${booking.id}`}
                onClick={onClose}
                className="inline-flex items-center gap-1 rounded bg-[#1D4E89] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#163D6B]"
              >
                <span>{tr('Mở hồ sơ đầy đủ', 'Open Dossier')}</span>
                <IconExternalLink size={13} />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
