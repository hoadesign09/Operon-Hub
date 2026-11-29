'use client';

import { useState, type FormEvent } from 'react';
import { IconAlertTriangle, IconCheck, IconGauge, IconLoader2, IconPlayerPlay, IconX } from '@tabler/icons-react';
import { formatVND } from '@/lib/portable/currency-utils';
import type { CarBookingListItem } from '@/modules/car-booking/car-bookings.service';
import { useI18n } from '@/shared/i18n/I18nContext';

interface TripStartCompleteModalProps {
  booking: CarBookingListItem | null;
  onClose: () => void;
  onUpdated: () => void;
}

function nowDatetimeLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function TripStartCompleteModal({
  booking,
  onClose,
  onUpdated,
}: TripStartCompleteModalProps) {
  const { tr } = useI18n();
  const isCompleteMode = booking?.status === 'IN_PROGRESS';

  const [actualTime, setActualTime] = useState(() => nowDatetimeLocal());
  const [odometerKm, setOdometerKm] = useState(() =>
    booking
      ? booking.status === 'IN_PROGRESS'
        ? String(booking.startOdometerKm ?? booking.vehicleCurrentOdometerKm ?? 0)
        : String(booking.vehicleCurrentOdometerKm ?? 0)
      : '',
  );
  const [fuelCost, setFuelCost] = useState('0');
  const [tollCost, setTollCost] = useState('0');
  const [parkingCost, setParkingCost] = useState('0');
  const [otherCost, setOtherCost] = useState('0');
  const [tripNotes, setTripNotes] = useState(booking?.tripNotes ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!booking) return null;

  const startOdo = booking.startOdometerKm ?? 0;
  const endOdoNum = Number(odometerKm) || 0;
  const computedDistance = isCompleteMode ? Math.max(0, endOdoNum - startOdo) : 0;
  const computedTotalCost =
    (Number(fuelCost) || 0) +
    (Number(tollCost) || 0) +
    (Number(parkingCost) || 0) +
    (Number(otherCost) || 0);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!booking || isSaving) return;
    setErrorMsg('');

    if (isCompleteMode && endOdoNum < startOdo) {
      setErrorMsg(
        tr(
          `Số công-tơ-mét kết thúc phải >= ${startOdo.toLocaleString('vi-VN')} km.`,
          `Ending odometer must be >= ${startOdo.toLocaleString('en-US')} km.`,
        ),
      );
      return;
    }

    setIsSaving(true);
    try {
      const endpoint = isCompleteMode
        ? `/api/v1/car-booking/bookings/${booking.id}/complete`
        : `/api/v1/car-booking/bookings/${booking.id}/start`;

      const body = isCompleteMode
        ? {
            actualEndTime: actualTime,
            endOdometerKm: endOdoNum,
            fuelCost: Number(fuelCost) || 0,
            tollCost: Number(tollCost) || 0,
            parkingCost: Number(parkingCost) || 0,
            otherCost: Number(otherCost) || 0,
            tripNotes: tripNotes.trim() || null,
          }
        : {
            actualStartTime: actualTime,
            startOdometerKm: Number(odometerKm) || 0,
            tripNotes: tripNotes.trim() || null,
          };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setErrorMsg(
          json?.error?.message ??
            tr('Không thể cập nhật trạng thái chuyến đi.', 'Failed to update trip status.'),
        );
        return;
      }
      onUpdated();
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
      aria-labelledby="trip-op-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded border border-[#CFD6DF] bg-white">
        <div className="flex items-center justify-between border-b border-[#163D6B] bg-[#1D4E89] px-5 py-3 text-white">
          <div className="flex items-center gap-2">
            <IconGauge size={17} />
            <h2 id="trip-op-title" className="text-sm font-bold">
              {isCompleteMode
                ? tr(`Chốt hoàn thành & Công-tơ-mét — ${booking.bookingCode}`, `Complete Trip & Odometer — ${booking.bookingCode}`)
                : tr(`Xác nhận xuất phát — ${booking.bookingCode}`, `Start Trip — ${booking.bookingCode}`)}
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
            <p className="font-bold text-slate-900">
              {booking.vehiclePlateNumber ?? '—'} · {booking.purpose}
            </p>
            {isCompleteMode && (
              <p className="mt-1 font-mono text-[11px] text-slate-600">
                {tr('Km lúc xuất phát:', 'Start Odometer:')}{' '}
                <strong>{startOdo.toLocaleString('vi-VN')} km</strong>
              </p>
            )}
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded border border-rose-300 bg-rose-50 px-3 py-2 text-rose-800">
              <IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="trip-time" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {isCompleteMode ? tr('Giờ về thực tế *', 'Actual End Time *') : tr('Giờ xuất phát thực tế *', 'Actual Start Time *')}
              </label>
              <input
                id="trip-time"
                name="actualTime"
                type="datetime-local"
                required
                value={actualTime}
                onChange={(e) => setActualTime(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="trip-odo" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {isCompleteMode ? tr('Công-tơ-mét kết thúc (km) *', 'End Odometer (km) *') : tr('Công-tơ-mét xuất phát (km) *', 'Start Odometer (km) *')}
              </label>
              <input
                id="trip-odo"
                name="odometerKm"
                type="number"
                min={isCompleteMode ? startOdo : 0}
                required
                value={odometerKm}
                onChange={(e) => setOdometerKm(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
              />
            </div>
          </div>

          {isCompleteMode && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="trip-fuel" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    {tr('Chi phí xăng / nhiên liệu (VNĐ)', 'Fuel Cost (VND)')}
                  </label>
                  <input
                    id="trip-fuel"
                    name="fuelCost"
                    type="number"
                    min={0}
                    value={fuelCost}
                    onChange={(e) => setFuelCost(e.target.value)}
                    className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="trip-toll" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    {tr('Phí cầu đường / BOT (VNĐ)', 'Toll / Highway (VND)')}
                  </label>
                  <input
                    id="trip-toll"
                    name="tollCost"
                    type="number"
                    min={0}
                    value={tollCost}
                    onChange={(e) => setTollCost(e.target.value)}
                    className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="trip-park" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    {tr('Phí gửi xe / bến bãi (VNĐ)', 'Parking Cost (VND)')}
                  </label>
                  <input
                    id="trip-park"
                    name="parkingCost"
                    type="number"
                    min={0}
                    value={parkingCost}
                    onChange={(e) => setParkingCost(e.target.value)}
                    className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="trip-other" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    {tr('Chi phí khác (VNĐ)', 'Other Cost (VND)')}
                  </label>
                  <input
                    id="trip-other"
                    name="otherCost"
                    type="number"
                    min={0}
                    value={otherCost}
                    onChange={(e) => setOtherCost(e.target.value)}
                    className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                <span>
                  {tr('Quãng đường thực chạy:', 'Actual Distance:')}{' '}
                  <strong className="font-mono">{computedDistance.toLocaleString('vi-VN')} km</strong>
                </span>
                <span>
                  {tr('Tổng chi phí:', 'Total Cost:')}{' '}
                  <strong className="font-mono">{formatVND(computedTotalCost)}</strong>
                </span>
              </div>
            </>
          )}

          <div>
            <label htmlFor="trip-notes" className="mb-1 block text-[11px] font-semibold text-slate-700">
              {tr('Ghi chú vận hành / Tình trạng xe', 'Trip / Vehicle Condition Notes')}
            </label>
            <textarea
              id="trip-notes"
              name="tripNotes"
              rows={2}
              value={tripNotes}
              onChange={(e) => setTripNotes(e.target.value)}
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
              {tr('Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {isSaving ? (
                <IconLoader2 size={14} className="animate-spin" />
              ) : isCompleteMode ? (
                <IconCheck size={14} />
              ) : (
                <IconPlayerPlay size={14} />
              )}
              <span>
                {isCompleteMode ? tr('Hoàn thành chuyến đi', 'Complete Trip') : tr('Bắt đầu chuyến đi', 'Start Trip')}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
