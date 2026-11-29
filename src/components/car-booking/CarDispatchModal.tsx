'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { IconAlertTriangle, IconLoader2, IconSteeringWheel, IconX } from '@tabler/icons-react';
import { formatDateTimeVN } from '@/lib/portable/date-utils';
import type {
  AvailabilityDriverItem,
  AvailabilityVehicleItem,
  CarBookingListItem,
} from '@/modules/car-booking/car-bookings.service';
import { fetchCachedJson } from '@/shared/client/reference-cache';
import { PeoplePicker } from '@/components/ui/PeoplePicker';
import { useI18n } from '@/shared/i18n/I18nContext';

interface CarDispatchModalProps {
  booking: CarBookingListItem | null;
  onClose: () => void;
  onDispatched: () => void;
}

export function CarDispatchModal({ booking, onClose, onDispatched }: CarDispatchModalProps) {
  const { locale, tr, ln } = useI18n();
  const [vehicleId, setVehicleId] = useState(booking?.vehicleId ? String(booking.vehicleId) : '');
  const [driverId, setDriverId] = useState(booking?.driverId ? String(booking.driverId) : '');
  const [dispatchNote, setDispatchNote] = useState(booking?.dispatchNote ?? '');
  const [vehicles, setVehicles] = useState<AvailabilityVehicleItem[]>([]);
  const [drivers, setDrivers] = useState<AvailabilityDriverItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!booking) return;

    let active = true;
    const params = new URLSearchParams({
      branchId: String(booking.branchId),
      startTime: booking.startTime,
      endTime: booking.endTime,
      passengerCount: String(booking.passengerCount),
      driveMode: booking.driveMode,
      excludeBookingId: String(booking.id),
    });

    fetchCachedJson<{
      success?: boolean;
      data?: { vehicles?: AvailabilityVehicleItem[]; drivers?: AvailabilityDriverItem[] };
    }>(`/api/v1/car-booking/availability?${params.toString()}`, { ttlMs: 3_000 })
      .then((json) => {
        if (active && json?.success && json.data) {
          setVehicles(json.data.vehicles ?? []);
          setDrivers(json.data.drivers ?? []);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [booking]);

  if (!booking) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!booking || isSaving) return;
    setErrorMsg('');

    if (!vehicleId) {
      setErrorMsg(tr('Vui lòng chọn phương tiện điều phối.', 'Please select a vehicle.'));
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch(`/api/v1/car-booking/bookings/${booking.id}/dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vehicleId: Number(vehicleId),
          driverId: booking.driveMode === 'SELF_DRIVE' ? null : driverId ? Number(driverId) : null,
          dispatchNote: dispatchNote.trim() || null,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setErrorMsg(
          json?.error?.message ?? tr('Không thể điều phối chuyến đi.', 'Failed to dispatch trip.'),
        );
        return;
      }
      onDispatched();
      onClose();
    } catch {
      setErrorMsg(tr('Lỗi kết nối máy chủ.', 'Network error.'));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cb-dispatch-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded border border-[#CFD6DF] bg-white">
        <div className="flex items-center justify-between border-b border-[#163D6B] bg-[#1D4E89] px-5 py-3 text-white">
          <div className="flex items-center gap-2">
            <IconSteeringWheel size={17} />
            <h2 id="cb-dispatch-title" className="text-sm font-bold">
              {tr(`Điều phối xe & tài xế — ${booking.bookingCode}`, `Dispatch Vehicle & Driver — ${booking.bookingCode}`)}
            </h2>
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

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 p-5 text-xs">
          <div className="rounded border border-[#CFD6DF] bg-[#F8F9FB] p-3">
            <p className="font-bold text-slate-900">{booking.purpose}</p>
            <p className="mt-1 text-slate-600">
              {booking.pickupLocation} → {booking.destination}
            </p>
            <p className="mt-1 font-mono text-[11px] text-slate-700">
              {formatDateTimeVN(booking.startTime)} → {formatDateTimeVN(booking.endTime)} ·{' '}
              {booking.passengerCount} {tr('khách', 'pax')}
            </p>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded border border-rose-300 bg-rose-50 px-3 py-2 text-rose-800">
              <IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label htmlFor="disp-vehicle" className="mb-1 block text-[11px] font-semibold text-slate-700">
              {tr('Phương tiện khả dụng *', 'Available Vehicle *')}
            </label>
            <select
              id="disp-vehicle"
              name="vehicleId"
              required
              disabled={isLoading}
              value={vehicleId}
              onChange={(e) => {
                const nextV = e.target.value;
                setVehicleId(nextV);
                const found = vehicles.find((v) => String(v.id) === nextV);
                if (found?.defaultDriverId && booking.driveMode === 'WITH_DRIVER') {
                  setDriverId(String(found.defaultDriverId));
                }
              }}
              className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
            >
              <option value="">
                {isLoading ? tr('Đang kiểm tra lịch trống...', 'Checking availability...') : tr('— Chọn xe —', '— Select vehicle —')}
              </option>
              {vehicles.map((v) => {
                const reasonText =
                  locale === 'en' ? (v.unavailableReasonEn ?? v.unavailableReason) : v.unavailableReason;
                return (
                  <option key={v.id} value={v.id} disabled={!v.isAvailable}>
                    {v.plateNumber} · {ln(v.name, v.nameEn)} ({v.seatCapacity} {tr('chỗ', 'seats')})
                    {!v.isAvailable && reasonText ? ` — [${reasonText}]` : ` — [${tr('Trống', 'Free')}]`}
                  </option>
                );
              })}
            </select>
          </div>

          {booking.driveMode === 'WITH_DRIVER' && (
            <div>
              <label htmlFor="disp-driver" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Tài xế phụ trách *', 'Assigned Driver *')}
              </label>
              <PeoplePicker
                id="disp-driver"
                size="sm"
                required
                disabled={isLoading}
                value={driverId ? Number(driverId) : null}
                localOptions={drivers.map((d) => {
                  const reasonText =
                    locale === 'en' ? (d.unavailableReasonEn ?? d.unavailableReason) : d.unavailableReason;
                  return {
                    id: d.id,
                    code: d.driverCode,
                    fullName: d.fullName,
                    subtitle: `${d.phone} · ${tr('Bằng', 'Class')} ${d.licenseClass}`,
                    badge: d.isAvailable ? tr('Rảnh', 'Free') : tr('Bận', 'Busy'),
                    badgeTone: d.isAvailable ? 'success' : 'danger',
                    disabled: !d.isAvailable,
                    disabledReason: !d.isAvailable ? reasonText : null,
                  };
                })}
                onChange={(id) => setDriverId(id ? String(id) : '')}
                placeholder={tr('Nhập tên hoặc mã tài xế để điều phối...', 'Search driver by name or code...')}
              />
            </div>
          )}

          <div>
            <label htmlFor="disp-note" className="mb-1 block text-[11px] font-semibold text-slate-700">
              {tr('Ghi chú điều phối', 'Dispatch Note')}
            </label>
            <textarea
              id="disp-note"
              name="dispatchNote"
              rows={2}
              value={dispatchNote}
              onChange={(e) => setDispatchNote(e.target.value)}
              placeholder={tr('VD: Nhắc tài xế đón trước 15 phút tại sảnh A...', 'e.g., Arrive 15m early at Lobby A...')}
              className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-[#CFD6DF] pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded border border-[#CFD6DF] bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {tr('Đóng', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={isSaving || isLoading}
              className="inline-flex items-center gap-1.5 rounded bg-[#1D4E89] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#163D6B] disabled:opacity-60"
            >
              {isSaving ? <IconLoader2 size={14} className="animate-spin" /> : <IconSteeringWheel size={14} />}
              <span>{tr('Xác nhận điều xe', 'Confirm Dispatch')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
