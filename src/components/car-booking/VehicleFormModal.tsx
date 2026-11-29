'use client';

import { useState, type FormEvent } from 'react';
import { IconAlertTriangle, IconCar, IconCheck, IconLoader2, IconX } from '@tabler/icons-react';
import type { FuelType, VehicleStatus, VehicleType } from '@/config/database';
import type { CompanyDriverItem } from '@/modules/car-booking/drivers.service';
import type { CompanyVehicleItem } from '@/modules/car-booking/vehicles.service';
import { PeoplePicker } from '@/components/ui/PeoplePicker';
import { useI18n } from '@/shared/i18n/I18nContext';
import type { BranchOption } from './CarBookingFormModal';
import {
  FUEL_TYPE_LABELS,
  VEHICLE_STATUS_META,
  VEHICLE_TYPE_LABELS,
} from './car-booking-ui.constants';

interface VehicleFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  branches: BranchOption[];
  drivers: CompanyDriverItem[];
  defaultBranchId: number | null;
  editingVehicle?: CompanyVehicleItem | null;
}

export function VehicleFormModal({
  isOpen,
  onClose,
  onSaved,
  branches,
  drivers,
  defaultBranchId,
  editingVehicle,
}: VehicleFormModalProps) {
  const { locale, tr, ln } = useI18n();
  const isEditing = Boolean(editingVehicle);

  const [branchId, setBranchId] = useState(
    String(editingVehicle?.branchId ?? defaultBranchId ?? branches[0]?.id ?? ''),
  );
  const [plateNumber, setPlateNumber] = useState(editingVehicle?.plateNumber ?? '');
  const [name, setName] = useState(editingVehicle?.name ?? '');
  const [nameEn, setNameEn] = useState(editingVehicle?.nameEn ?? '');
  const [brand, setBrand] = useState(editingVehicle?.brand ?? '');
  const [model, setModel] = useState(editingVehicle?.model ?? '');
  const [manufactureYear, setManufactureYear] = useState(
    editingVehicle?.manufactureYear ? String(editingVehicle.manufactureYear) : '2024',
  );
  const [color, setColor] = useState(editingVehicle?.color ?? '');
  const [vehicleType, setVehicleType] = useState<VehicleType>(
    editingVehicle?.vehicleType ?? 'SUV_7',
  );
  const [seatCapacity, setSeatCapacity] = useState(String(editingVehicle?.seatCapacity ?? 6));
  const [fuelType, setFuelType] = useState<FuelType>(editingVehicle?.fuelType ?? 'GASOLINE');
  const [fuelRate, setFuelRate] = useState(
    editingVehicle?.fuelRatePer100km ? String(editingVehicle.fuelRatePer100km) : '',
  );
  const [currentOdometerKm, setCurrentOdometerKm] = useState(
    String(editingVehicle?.currentOdometerKm ?? 0),
  );
  const [defaultDriverId, setDefaultDriverId] = useState(
    editingVehicle?.defaultDriverId ? String(editingVehicle.defaultDriverId) : '',
  );
  const [registrationExpiryDate, setRegistrationExpiryDate] = useState(
    editingVehicle?.registrationExpiryDate ?? '',
  );
  const [insuranceExpiryDate, setInsuranceExpiryDate] = useState(
    editingVehicle?.insuranceExpiryDate ?? '',
  );
  const [nextMaintenanceDate, setNextMaintenanceDate] = useState(
    editingVehicle?.nextMaintenanceDate ?? '',
  );
  const [nextMaintenanceKm, setNextMaintenanceKm] = useState(
    editingVehicle?.nextMaintenanceKm ? String(editingVehicle.nextMaintenanceKm) : '',
  );
  const [allowSelfDrive, setAllowSelfDrive] = useState(editingVehicle?.allowSelfDrive ?? false);
  const [featuresText, setFeaturesText] = useState(editingVehicle?.features.join(', ') ?? '');
  const [status, setStatus] = useState<VehicleStatus>(editingVehicle?.status ?? 'AVAILABLE');
  const [notes, setNotes] = useState(editingVehicle?.notes ?? '');

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const branchDrivers = drivers.filter((d) => String(d.branchId) === branchId);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSaving) return;
    setErrorMsg('');
    setIsSaving(true);

    try {
      const payload = {
        branchId: Number(branchId),
        defaultDriverId: defaultDriverId ? Number(defaultDriverId) : null,
        plateNumber: plateNumber.trim().toUpperCase(),
        name: name.trim(),
        nameEn: nameEn.trim() || null,
        brand: brand.trim(),
        model: model.trim(),
        manufactureYear: manufactureYear ? Number(manufactureYear) : null,
        color: color.trim() || null,
        vehicleType,
        seatCapacity: Number(seatCapacity) || 4,
        fuelType,
        fuelRatePer100km: fuelRate ? Number(fuelRate) : null,
        currentOdometerKm: Number(currentOdometerKm) || 0,
        registrationExpiryDate: registrationExpiryDate || null,
        insuranceExpiryDate: insuranceExpiryDate || null,
        nextMaintenanceKm: nextMaintenanceKm ? Number(nextMaintenanceKm) : null,
        nextMaintenanceDate: nextMaintenanceDate || null,
        allowSelfDrive,
        features: featuresText
          .split(',')
          .map((f) => f.trim())
          .filter(Boolean),
        status,
        notes: notes.trim() || null,
      };

      const url = isEditing
        ? `/api/v1/car-booking/vehicles/${editingVehicle!.id}`
        : '/api/v1/car-booking/vehicles';

      const res = await fetch(url, {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setErrorMsg(
          json?.error?.message ?? tr('Không thể lưu thông tin phương tiện.', 'Failed to save vehicle.'),
        );
        return;
      }
      onSaved();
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
      aria-labelledby="veh-form-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded border border-[#CFD6DF] bg-white">
        <div className="flex items-center justify-between border-b border-[#163D6B] bg-[#1D4E89] px-5 py-3 text-white">
          <div className="flex items-center gap-2">
            <IconCar size={17} />
            <h2 id="veh-form-title" className="text-sm font-bold">
              {isEditing
                ? tr(`Chỉnh sửa phương tiện (${editingVehicle?.plateNumber})`, `Edit Vehicle (${editingVehicle?.plateNumber})`)
                : tr('Thêm phương tiện mới vào đội xe', 'Add New Fleet Vehicle')}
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

        <form onSubmit={(e) => void handleSubmit(e)} className="precision-scroll flex-1 space-y-3.5 overflow-y-auto p-5 text-xs">
          {errorMsg && (
            <div className="flex items-start gap-2 rounded border border-rose-300 bg-rose-50 px-3 py-2 text-rose-800">
              <IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {isEditing &&
            editingVehicle &&
            editingVehicle.upcomingTripsCount > 0 &&
            status !== 'AVAILABLE' && (
              <div className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-amber-800">
                <IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>
                  {tr(
                    `Cảnh báo: Xe này hiện đang có ${editingVehicle.upcomingTripsCount} chuyến đã điều phối/đang chạy. Chuyển trạng thái sẽ không tự hủy các chuyến cũ — vui lòng đổi xe thay thế nếu cần.`,
                    `Warning: This vehicle has ${editingVehicle.upcomingTripsCount} active/dispatched trip(s). Changing status will not auto-cancel them — please reassign another vehicle if needed.`,
                  )}
                </span>
              </div>
            )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label htmlFor="veh-branch" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Chi nhánh *', 'Branch *')}
              </label>
              <select
                id="veh-branch"
                name="branchId"
                required
                value={branchId}
                onChange={(e) => {
                  setBranchId(e.target.value);
                  setDefaultDriverId('');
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
              <label htmlFor="veh-plate" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Biển số xe *', 'License Plate *')}
              </label>
              <input
                id="veh-plate"
                name="plateNumber"
                type="text"
                required
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                placeholder="51A-889.22"
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 font-mono text-xs uppercase text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="veh-status" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Trạng thái *', 'Status *')}
              </label>
              <select
                id="veh-status"
                name="status"
                value={status}
                onChange={(e) => setStatus(e.target.value as VehicleStatus)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                {(Object.keys(VEHICLE_STATUS_META) as VehicleStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {locale === 'en' ? VEHICLE_STATUS_META[k].en : VEHICLE_STATUS_META[k].vi}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="veh-name" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Tên hiển thị (Tiếng Việt) *', 'Display Name (VI) *')}
              </label>
              <input
                id="veh-name"
                name="name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tr('Toyota Camry 2.5Q (Xe Ban Giám đốc)', 'Toyota Camry 2.5Q (Executive Sedan)')}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="veh-name-en" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Tên hiển thị (Tiếng Anh)', 'Display Name (EN)')}
              </label>
              <input
                id="veh-name-en"
                name="nameEn"
                type="text"
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder="Toyota Camry 2.5Q (Executive Sedan)"
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div>
              <label htmlFor="veh-brand" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Hãng xe *', 'Brand *')}
              </label>
              <input
                id="veh-brand"
                name="brand"
                type="text"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Toyota"
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="veh-model" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Dòng xe *', 'Model *')}
              </label>
              <input
                id="veh-model"
                name="model"
                type="text"
                required
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="Camry 2.5Q"
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="veh-year" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Năm SX', 'Year')}
              </label>
              <input
                id="veh-year"
                name="manufactureYear"
                type="number"
                min={1990}
                max={2040}
                value={manufactureYear}
                onChange={(e) => setManufactureYear(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="veh-color" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Màu sắc', 'Color')}
              </label>
              <input
                id="veh-color"
                name="color"
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder={tr('Đen / Trắng', 'Black / White')}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div>
              <label htmlFor="veh-type" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Phân loại xe *', 'Vehicle Type *')}
              </label>
              <select
                id="veh-type"
                name="vehicleType"
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-900"
              >
                {(Object.keys(VEHICLE_TYPE_LABELS) as VehicleType[]).map((k) => (
                  <option key={k} value={k}>
                    {locale === 'en' ? VEHICLE_TYPE_LABELS[k].en : VEHICLE_TYPE_LABELS[k].vi}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="veh-seats" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Số chỗ chở khách *', 'Passenger Seats *')}
              </label>
              <input
                id="veh-seats"
                name="seatCapacity"
                type="number"
                min={1}
                max={50}
                required
                value={seatCapacity}
                onChange={(e) => setSeatCapacity(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="veh-fuel" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Nhiên liệu', 'Fuel Type')}
              </label>
              <select
                id="veh-fuel"
                name="fuelType"
                value={fuelType}
                onChange={(e) => setFuelType(e.target.value as FuelType)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-900"
              >
                {(Object.keys(FUEL_TYPE_LABELS) as FuelType[]).map((k) => (
                  <option key={k} value={k}>
                    {locale === 'en' ? FUEL_TYPE_LABELS[k].en : FUEL_TYPE_LABELS[k].vi}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="veh-odo" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Công-tơ-mét (km)', 'Odometer (km)')}
              </label>
              <input
                id="veh-odo"
                name="currentOdometerKm"
                type="number"
                min={0}
                value={currentOdometerKm}
                onChange={(e) => setCurrentOdometerKm(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label htmlFor="veh-driver" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Tài xế phụ trách mặc định', 'Default Driver')}
              </label>
              <PeoplePicker
                id="veh-driver"
                size="sm"
                value={defaultDriverId ? Number(defaultDriverId) : null}
                localOptions={branchDrivers.map((d) => ({
                  id: d.id,
                  code: d.driverCode,
                  fullName: d.fullName,
                  subtitle: `${d.phone} · ${tr('Bằng', 'Class')} ${d.licenseClass}`,
                }))}
                onChange={(id) => setDefaultDriverId(id ? String(id) : '')}
                placeholder={tr('Tìm tài xế mặc định...', 'Search default driver...')}
              />
            </div>
            <div>
              <label htmlFor="veh-rate" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Định mức (L/100km)', 'Fuel Rate (L/100km)')}
              </label>
              <input
                id="veh-rate"
                name="fuelRatePer100km"
                type="number"
                step="0.1"
                min={0}
                value={fuelRate}
                onChange={(e) => setFuelRate(e.target.value)}
                placeholder="7.5"
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
              />
            </div>
            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800">
                <input
                  id="veh-self-drive"
                  name="allowSelfDrive"
                  type="checkbox"
                  checked={allowSelfDrive}
                  onChange={(e) => setAllowSelfDrive(e.target.checked)}
                />
                <span>{tr('Cho phép nhân viên tự lái', 'Allow employee self-drive')}</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded border border-[#CFD6DF] bg-[#F8F9FB] p-3 md:grid-cols-4">
            <div>
              <label htmlFor="veh-reg-exp" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Hạn đăng kiểm', 'Registration Expiry')}
              </label>
              <input
                id="veh-reg-exp"
                name="registrationExpiryDate"
                type="date"
                value={registrationExpiryDate}
                onChange={(e) => setRegistrationExpiryDate(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="veh-ins-exp" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Hạn bảo hiểm', 'Insurance Expiry')}
              </label>
              <input
                id="veh-ins-exp"
                name="insuranceExpiryDate"
                type="date"
                value={insuranceExpiryDate}
                onChange={(e) => setInsuranceExpiryDate(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="veh-maint-date" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Ngày bảo dưỡng tới', 'Next Service Date')}
              </label>
              <input
                id="veh-maint-date"
                name="nextMaintenanceDate"
                type="date"
                value={nextMaintenanceDate}
                onChange={(e) => setNextMaintenanceDate(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="veh-maint-km" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Mốc bảo dưỡng (km)', 'Next Service (km)')}
              </label>
              <input
                id="veh-maint-km"
                name="nextMaintenanceKm"
                type="number"
                min={0}
                value={nextMaintenanceKm}
                onChange={(e) => setNextMaintenanceKm(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 font-mono text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="veh-features" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Trang bị / Tiện ích (phẩy ngăn cách)', 'Features (comma-separated)')}
              </label>
              <input
                id="veh-features"
                name="features"
                type="text"
                value={featuresText}
                onChange={(e) => setFeaturesText(e.target.value)}
                placeholder={tr('Wi-Fi, ETC tự động, Camera 360', 'Wi-Fi, Auto Toll Tag, 360 Camera')}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="veh-notes" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Ghi chú quản trị', 'Notes')}
              </label>
              <input
                id="veh-notes"
                name="notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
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
              className="inline-flex items-center gap-1.5 rounded bg-[#1D4E89] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#163D6B] disabled:opacity-60"
            >
              {isSaving ? <IconLoader2 size={14} className="animate-spin" /> : <IconCheck size={14} />}
              <span>{isEditing ? tr('Lưu phương tiện', 'Save Vehicle') : tr('Thêm phương tiện', 'Add Vehicle')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
