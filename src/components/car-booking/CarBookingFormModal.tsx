'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  IconAlertTriangle,
  IconCar,
  IconCheck,
  IconLoader2,
  IconSend,
  IconSteeringWheel,
  IconX,
} from '@tabler/icons-react';
import type {
  CarBookingPriority,
  CarDriveMode,
  CarTripScope,
  CarTripType,
  VehicleType,
} from '@/config/database';
import type {
  AvailabilityDriverItem,
  AvailabilityVehicleItem,
  CarBookingListItem,
} from '@/modules/car-booking/car-bookings.service';
import { fetchCachedJson } from '@/shared/client/reference-cache';
import { PeoplePicker, PeopleRosterPicker } from '@/components/ui/PeoplePicker';
import { useI18n } from '@/shared/i18n/I18nContext';
import {
  DRIVE_MODE_LABELS,
  PRIORITY_META,
  TRIP_SCOPE_LABELS,
  TRIP_TYPE_LABELS,
  VEHICLE_TYPE_LABELS,
} from './car-booking-ui.constants';

export interface BranchOption {
  id: number;
  code: string;
  name: string;
  nameEn?: string | null;
}

interface CarBookingFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  branches: BranchOption[];
  defaultBranchId: number | null;
  canDispatch: boolean;
  editingBooking?: CarBookingListItem | null;
  presetDate?: string | null;
  presetVehicleId?: number | null;
}

function toDatetimeLocalValue(isoOrDate: string | Date): string {
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function buildDefaultSlot(presetDate?: string | null): { start: string; end: string } {
  if (presetDate && /^\d{4}-\d{2}-\d{2}$/.test(presetDate)) {
    return {
      start: `${presetDate}T08:30`,
      end: `${presetDate}T11:30`,
    };
  }
  const now = new Date();
  const start = new Date(now.getTime() + 60 * 60 * 1000);
  start.setMinutes(start.getMinutes() >= 30 ? 30 : 0, 0, 0);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  return {
    start: toDatetimeLocalValue(start),
    end: toDatetimeLocalValue(end),
  };
}

export function CarBookingFormModal({
  isOpen,
  onClose,
  onSaved,
  branches,
  defaultBranchId,
  canDispatch,
  editingBooking,
  presetDate,
  presetVehicleId,
}: CarBookingFormModalProps) {
  const { locale, tr, ln } = useI18n();
  const isEditing = Boolean(editingBooking);

  const initialSlot = buildDefaultSlot(presetDate);
  const [branchId, setBranchId] = useState<string>(
    String(editingBooking?.branchId ?? defaultBranchId ?? branches[0]?.id ?? ''),
  );
  const [startTime, setStartTime] = useState(
    editingBooking ? toDatetimeLocalValue(editingBooking.startTime) : initialSlot.start,
  );
  const [endTime, setEndTime] = useState(
    editingBooking ? toDatetimeLocalValue(editingBooking.endTime) : initialSlot.end,
  );
  const [purpose, setPurpose] = useState(editingBooking?.purpose ?? '');
  const [pickupLocation, setPickupLocation] = useState(editingBooking?.pickupLocation ?? '');
  const [destination, setDestination] = useState(editingBooking?.destination ?? '');
  const [waypointsText, setWaypointsText] = useState(editingBooking?.waypoints.join(', ') ?? '');
  const [tripScope, setTripScope] = useState<CarTripScope>(
    editingBooking?.tripScope ?? 'INNER_CITY',
  );
  const [tripType, setTripType] = useState<CarTripType>(editingBooking?.tripType ?? 'ROUND_TRIP');
  const [driveMode, setDriveMode] = useState<CarDriveMode>(
    editingBooking?.driveMode ?? 'WITH_DRIVER',
  );
  const [priority, setPriority] = useState<CarBookingPriority>(
    editingBooking?.priority ?? 'NORMAL',
  );
  const [passengerCount, setPassengerCount] = useState<string>(
    String(editingBooking?.passengerCount ?? 2),
  );
  const [passengersSummary, setPassengersSummary] = useState(
    editingBooking?.passengersSummary ?? '',
  );
  const [estimatedDistanceKm, setEstimatedDistanceKm] = useState(
    editingBooking?.estimatedDistanceKm ? String(editingBooking.estimatedDistanceKm) : '',
  );
  const [requestedVehicleType, setRequestedVehicleType] = useState<string>(
    editingBooking?.requestedVehicleType ?? '',
  );
  const [vehicleId, setVehicleId] = useState<string>(
    editingBooking?.vehicleId
      ? String(editingBooking.vehicleId)
      : presetVehicleId
        ? String(presetVehicleId)
        : '',
  );
  const [driverId, setDriverId] = useState<string>(
    editingBooking?.driverId ? String(editingBooking.driverId) : '',
  );
  const [notes, setNotes] = useState(editingBooking?.notes ?? '');
  const [dispatchNote, setDispatchNote] = useState(editingBooking?.dispatchNote ?? '');

  const [availVehicles, setAvailVehicles] = useState<AvailabilityVehicleItem[]>([]);
  const [availDrivers, setAvailDrivers] = useState<AvailabilityDriverItem[]>([]);
  const [isCheckingAvail, setIsCheckingAvail] = useState(false);

  const formRef = useRef<HTMLFormElement | null>(null);
  const [submitMode, setSubmitMode] = useState<'draft' | 'submit' | 'dispatch'>('submit');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!isOpen || !branchId || !startTime || !endTime) {
      return;
    }
    const startMs = new Date(startTime).getTime();
    const endMs = new Date(endTime).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      return;
    }

    let active = true;
    const params = new URLSearchParams({
      branchId,
      startTime,
      endTime,
      passengerCount: passengerCount || '1',
      driveMode,
    });
    if (requestedVehicleType) {
      params.set('vehicleType', requestedVehicleType);
    }
    if (editingBooking?.id) {
      params.set('excludeBookingId', String(editingBooking.id));
    }

    const url = `/api/v1/car-booking/availability?${params.toString()}`;
    const checkAvailability = async () => {
      await Promise.resolve();
      if (!active) return;
      setIsCheckingAvail(true);
      try {
        const json = await fetchCachedJson<{
          success?: boolean;
          data?: { vehicles?: AvailabilityVehicleItem[]; drivers?: AvailabilityDriverItem[] };
        }>(url, { ttlMs: 3_000 });
        if (active && json?.success && json.data) {
          setAvailVehicles(json.data.vehicles ?? []);
          setAvailDrivers(json.data.drivers ?? []);
        }
      } catch {
        if (active) {
          setAvailVehicles([]);
        }
      } finally {
        if (active) {
          setIsCheckingAvail(false);
        }
      }
    };

    void checkAvailability();
    return () => {
      active = false;
    };
  }, [
    isOpen,
    branchId,
    startTime,
    endTime,
    passengerCount,
    driveMode,
    requestedVehicleType,
    editingBooking?.id,
  ]);

  if (!isOpen) {
    return null;
  }

  async function handleSubmit(e: FormEvent, mode: 'draft' | 'submit' | 'dispatch') {
    e.preventDefault();
    if (isSubmitting) return;
    if (formRef.current && !formRef.current.reportValidity()) {
      return;
    }
    setSubmitMode(mode);
    setErrorMessage('');

    const parsedBranchId = Number(branchId);
    if (!Number.isInteger(parsedBranchId) || parsedBranchId <= 0) {
      setErrorMessage(tr('Vui lòng chọn chi nhánh.', 'Please select a branch.'));
      return;
    }

    if (mode === 'dispatch' && !vehicleId) {
      setErrorMessage(
        tr(
          'Điều xe trực tiếp bắt buộc chọn một phương tiện khả dụng.',
          'Direct dispatch requires selecting an available vehicle.',
        ),
      );
      return;
    }

    const waypoints = waypointsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: Record<string, unknown> = {
      branchId: parsedBranchId,
      vehicleId: vehicleId ? Number(vehicleId) : null,
      driverId: driveMode === 'SELF_DRIVE' ? null : driverId ? Number(driverId) : null,
      requestedVehicleType: requestedVehicleType || null,
      driveMode,
      tripScope,
      tripType,
      priority,
      purpose: purpose.trim(),
      pickupLocation: pickupLocation.trim(),
      destination: destination.trim(),
      waypoints,
      startTime,
      endTime,
      passengerCount: Number(passengerCount) || 1,
      passengersSummary: passengersSummary.trim() || null,
      estimatedDistanceKm: estimatedDistanceKm ? Number(estimatedDistanceKm) : null,
      notes: notes.trim() || null,
      dispatchNote: dispatchNote.trim() || null,
    };

    if (!isEditing) {
      payload.submitImmediately = mode === 'submit';
      payload.autoDispatch = mode === 'dispatch';
    }

    setIsSubmitting(true);
    try {
      const url = isEditing
        ? `/api/v1/car-booking/bookings/${editingBooking!.id}`
        : '/api/v1/car-booking/bookings';
      const res = await fetch(url, {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setErrorMessage(
          json?.error?.message ??
            tr('Không thể lưu phiếu đặt xe. Vui lòng kiểm tra lại thông tin.', 'Failed to save booking.'),
        );
        return;
      }
      onSaved();
      onClose();
    } catch {
      setErrorMessage(tr('Lỗi kết nối máy chủ. Vui lòng thử lại.', 'Network error. Please retry.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  const availableCount = availVehicles.filter((v) => v.isAvailable).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="car-booking-form-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded border border-[#CFD6DF] bg-white">
        {/* Classic Steel Header */}
        <div className="flex items-center justify-between border-b border-[#163D6B] bg-[#1D4E89] px-5 py-3 text-white">
          <div className="flex items-center gap-2">
            <IconCar size={18} />
            <h2 id="car-booking-form-title" className="text-sm font-bold">
              {isEditing
                ? tr(
                    `Chỉnh sửa phiếu đặt xe (${editingBooking?.bookingCode})`,
                    `Edit Car Booking (${editingBooking?.bookingCode})`,
                  )
                : tr('Tạo phiếu Đặt xe Công tác', 'Create Company Car Booking')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Đóng hộp thoại', 'Close modal')}
            className="rounded p-1 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <IconX size={16} />
          </button>
        </div>

        <form
          ref={formRef}
          onSubmit={(e) => void handleSubmit(e, isEditing ? 'draft' : submitMode)}
          className="precision-scroll flex-1 space-y-4 overflow-y-auto p-5"
        >
          {errorMessage && (
            <div className="flex items-start gap-2 rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <IconAlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Row 1: Branch + Time Window */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label htmlFor="cb-branch" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Chi nhánh *', 'Branch *')}
              </label>
              <select
                id="cb-branch"
                name="branchId"
                required
                value={branchId}
                onChange={(e) => {
                  setBranchId(e.target.value);
                  setVehicleId('');
                  setDriverId('');
                }}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {ln(b.name, b.nameEn)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="cb-start" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Thời gian khởi hành *', 'Departure Time *')}
              </label>
              <input
                id="cb-start"
                name="startTime"
                type="datetime-local"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="cb-end" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Thời gian dự kiến về *', 'Expected Return *')}
              </label>
              <input
                id="cb-end"
                name="endTime"
                type="datetime-local"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>

          {/* Row 2: Purpose */}
          <div>
            <label htmlFor="cb-purpose" className="mb-1 block text-[11px] font-semibold text-slate-700">
              {tr('Mục đích chuyến đi *', 'Trip Purpose *')}
            </label>
            <input
              id="cb-purpose"
              name="purpose"
              type="text"
              required
              maxLength={255}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder={tr(
                'VD: Đưa đón đối tác tại Sân bay Tân Sơn Nhất / Khảo sát nhà máy tại Bình Dương',
                'e.g., Airport transfer for client delegation / Site visit at industrial park',
              )}
              className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
            />
          </div>

          {/* Row 3: Pickup & Destination */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="cb-pickup" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Điểm đón *', 'Pickup Location *')}
              </label>
              <input
                id="cb-pickup"
                name="pickupLocation"
                type="text"
                required
                maxLength={255}
                value={pickupLocation}
                onChange={(e) => setPickupLocation(e.target.value)}
                placeholder={tr('Trụ sở chính HQ — Quận 1', 'HQ Office — District 1')}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="cb-dest" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Điểm đến *', 'Destination *')}
              </label>
              <input
                id="cb-dest"
                name="destination"
                type="text"
                required
                maxLength={255}
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder={tr('KCN VSIP II, Bình Dương / Sân bay...', 'VSIP II Industrial Park / Airport...')}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>

          {/* Row 4: Classification */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div>
              <label htmlFor="cb-scope" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Phạm vi chuyến', 'Trip Scope')}
              </label>
              <select
                id="cb-scope"
                name="tripScope"
                value={tripScope}
                onChange={(e) => setTripScope(e.target.value as CarTripScope)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-900"
              >
                {(Object.keys(TRIP_SCOPE_LABELS) as CarTripScope[]).map((k) => (
                  <option key={k} value={k}>
                    {locale === 'en' ? TRIP_SCOPE_LABELS[k].en : TRIP_SCOPE_LABELS[k].vi}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="cb-type" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Loại hành trình', 'Trip Type')}
              </label>
              <select
                id="cb-type"
                name="tripType"
                value={tripType}
                onChange={(e) => setTripType(e.target.value as CarTripType)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-900"
              >
                {(Object.keys(TRIP_TYPE_LABELS) as CarTripType[]).map((k) => (
                  <option key={k} value={k}>
                    {locale === 'en' ? TRIP_TYPE_LABELS[k].en : TRIP_TYPE_LABELS[k].vi}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="cb-mode" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Hình thức lái', 'Drive Mode')}
              </label>
              <select
                id="cb-mode"
                name="driveMode"
                value={driveMode}
                onChange={(e) => {
                  const next = e.target.value as CarDriveMode;
                  setDriveMode(next);
                  if (next === 'SELF_DRIVE') {
                    setDriverId('');
                  }
                }}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-900"
              >
                {(Object.keys(DRIVE_MODE_LABELS) as CarDriveMode[]).map((k) => (
                  <option key={k} value={k}>
                    {locale === 'en' ? DRIVE_MODE_LABELS[k].en : DRIVE_MODE_LABELS[k].vi}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="cb-priority" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Độ ưu tiên', 'Priority')}
              </label>
              <select
                id="cb-priority"
                name="priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as CarBookingPriority)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-900"
              >
                {(Object.keys(PRIORITY_META) as CarBookingPriority[]).map((k) => (
                  <option key={k} value={k}>
                    {locale === 'en' ? PRIORITY_META[k].en : PRIORITY_META[k].vi}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 5: Passengers & Distance & Waypoints */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label htmlFor="cb-pax" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Số hành khách *', 'Passengers *')}
              </label>
              <input
                id="cb-pax"
                name="passengerCount"
                type="number"
                min={1}
                max={50}
                required
                value={passengerCount}
                onChange={(e) => setPassengerCount(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="cb-estkm" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Quãng đường dự kiến (km)', 'Est. Distance (km)')}
              </label>
              <input
                id="cb-estkm"
                name="estimatedDistanceKm"
                type="number"
                min={0}
                max={50000}
                value={estimatedDistanceKm}
                onChange={(e) => setEstimatedDistanceKm(e.target.value)}
                placeholder={tr('VD: 45', 'e.g. 45')}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="cb-vtype" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Loại xe mong muốn', 'Preferred Vehicle Type')}
              </label>
              <select
                id="cb-vtype"
                name="requestedVehicleType"
                value={requestedVehicleType}
                onChange={(e) => setRequestedVehicleType(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-900"
              >
                <option value="">{tr('— Bất kỳ xe phù hợp —', '— Any suitable vehicle —')}</option>
                {(Object.keys(VEHICLE_TYPE_LABELS) as VehicleType[]).map((k) => (
                  <option key={k} value={k}>
                    {locale === 'en' ? VEHICLE_TYPE_LABELS[k].en : VEHICLE_TYPE_LABELS[k].vi}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="cb-pax-summary" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Danh sách người đi cùng', 'Passenger Roster')}
              </label>
              <PeopleRosterPicker
                entity="all"
                allowExternal
                size="sm"
                maxLength={500}
                value={passengersSummary}
                onChange={(serialized) => setPassengersSummary(serialized)}
                placeholder={tr(
                  'Nhập tên nhân sự từ danh bạ hoặc khách ngoài...',
                  'Search directory or type external guest...',
                )}
              />
            </div>
            <div>
              <label htmlFor="cb-waypoints" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Điểm dừng trung gian (ngăn cách dấu phẩy)', 'Waypoints (comma-separated)')}
              </label>
              <input
                id="cb-waypoints"
                name="waypoints"
                type="text"
                value={waypointsText}
                onChange={(e) => setWaypointsText(e.target.value)}
                placeholder={tr('VD: Kho Bình Tân, Nhà máy Long An', 'e.g., Warehouse A, Plant B')}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>

          {/* Live Fleet Availability Panel */}
          <div className="rounded border border-[#CFD6DF] bg-[#F8F9FB] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-800 uppercase">
                <IconCar size={14} className="text-[#1D4E89]" />
                {tr('Kiểm tra xe khả dụng thời gian thực (đệm 15 phút)', 'Live Fleet Availability (15m buffer)')}
              </span>
              <span className="text-[11px] font-semibold text-slate-600">
                {isCheckingAvail
                  ? tr('Đang kiểm tra...', 'Checking...')
                  : tr(`${availableCount}/${availVehicles.length} xe trống`, `${availableCount}/${availVehicles.length} available`)}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label htmlFor="cb-vehicle" className="mb-1 block text-[11px] font-semibold text-slate-700">
                  {tr('Chọn xe đề xuất / điều phối', 'Select Vehicle (Optional / Dispatch)')}
                </label>
                <select
                  id="cb-vehicle"
                  name="vehicleId"
                  value={vehicleId}
                  onChange={(e) => {
                    const nextV = e.target.value;
                    setVehicleId(nextV);
                    const matched = availVehicles.find((v) => String(v.id) === nextV);
                    if (matched?.defaultDriverId && driveMode === 'WITH_DRIVER' && !driverId) {
                      setDriverId(String(matched.defaultDriverId));
                    }
                  }}
                  className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-900"
                >
                  <option value="">
                    {tr('— Để Hành chính điều phối sau —', '— Let Admin dispatch later —')}
                  </option>
                  {availVehicles.map((v) => {
                    const reasonText =
                      locale === 'en' ? (v.unavailableReasonEn ?? v.unavailableReason) : v.unavailableReason;
                    return (
                      <option key={v.id} value={v.id} disabled={!v.isAvailable}>
                        {v.plateNumber} · {ln(v.name, v.nameEn)} ({v.seatCapacity} {tr('chỗ', 'seats')})
                        {!v.isAvailable && reasonText
                          ? ` — [${reasonText}]`
                          : v.softPendingCount > 0
                            ? ` — [${v.softPendingCount} ${tr('phiếu chờ duyệt', 'pending')}]`
                            : ` — [${tr('Trống', 'Free')}]`}
                      </option>
                    );
                  })}
                </select>
              </div>

              {canDispatch && driveMode === 'WITH_DRIVER' && (
                <div>
                  <label htmlFor="cb-driver" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    {tr('Tài xế phân công (Điều xe)', 'Assigned Driver (Dispatch)')}
                  </label>
                  <PeoplePicker
                    id="cb-driver"
                    size="sm"
                    value={driverId ? Number(driverId) : null}
                    localOptions={availDrivers.map((d) => {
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
                    placeholder={tr(
                      'Tìm tài xế (để trống dùng tài xế mặc định của xe)...',
                      'Search driver (blank uses vehicle default)...',
                    )}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Notes */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="cb-notes" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Ghi chú yêu cầu đặc biệt', 'Special Notes')}
              </label>
              <textarea
                id="cb-notes"
                name="notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={tr('VD: Chuẩn bị biển đón khách, lấy hóa đơn cầu đường...', 'e.g., Welcome placard, keep toll receipts...')}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            {canDispatch && (
              <div>
                <label htmlFor="cb-dispatch-note" className="mb-1 block text-[11px] font-semibold text-slate-700">
                  {tr('Ghi chú điều phối (nếu điều xe ngay)', 'Dispatch Note (if direct dispatch)')}
                </label>
                <textarea
                  id="cb-dispatch-note"
                  name="dispatchNote"
                  rows={2}
                  value={dispatchNote}
                  onChange={(e) => setDispatchNote(e.target.value)}
                  className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
            )}
          </div>

          {/* Footer Action Bar */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#CFD6DF] pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded border border-[#CFD6DF] bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {tr('Hủy bỏ', 'Cancel')}
            </button>

            {isEditing ? (
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center gap-1.5 rounded bg-[#1D4E89] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#163D6B] disabled:opacity-60"
              >
                {isSubmitting ? <IconLoader2 size={14} className="animate-spin" /> : <IconCheck size={14} />}
                <span>{tr('Lưu thay đổi', 'Save Changes')}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={(e) => void handleSubmit(e, 'draft')}
                  className="inline-flex items-center gap-1.5 rounded border border-[#CFD6DF] bg-[#F8F9FB] px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                >
                  {isSubmitting && submitMode === 'draft' && <IconLoader2 size={14} className="animate-spin" />}
                  <span>{tr('Lưu nháp', 'Save Draft')}</span>
                </button>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={(e) => void handleSubmit(e, 'submit')}
                  className="inline-flex items-center gap-1.5 rounded bg-[#1D4E89] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#163D6B] disabled:opacity-60"
                >
                  {isSubmitting && submitMode === 'submit' ? (
                    <IconLoader2 size={14} className="animate-spin" />
                  ) : (
                    <IconSend size={14} />
                  )}
                  <span>{tr('Tạo & Gửi duyệt', 'Create & Submit')}</span>
                </button>

                {canDispatch && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={(e) => void handleSubmit(e, 'dispatch')}
                    className="inline-flex items-center gap-1.5 rounded border border-emerald-700 bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {isSubmitting && submitMode === 'dispatch' ? (
                      <IconLoader2 size={14} className="animate-spin" />
                    ) : (
                      <IconSteeringWheel size={14} />
                    )}
                    <span>{tr('Điều xe ngay', 'Direct Dispatch')}</span>
                  </button>
                )}
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
