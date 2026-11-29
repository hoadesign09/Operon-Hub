'use client';

import { useState, type FormEvent } from 'react';
import { IconAlertTriangle, IconCheck, IconId, IconLoader2, IconX } from '@tabler/icons-react';
import type { DriverLicenseClass, DriverStatus } from '@/config/database';
import { LICENSE_CLASSES } from '@/modules/car-booking/car-booking.constants';
import type { CompanyDriverItem } from '@/modules/car-booking/drivers.service';
import { PeopleNamePicker } from '@/components/ui/PeoplePicker';
import { useI18n } from '@/shared/i18n/I18nContext';
import type { BranchOption } from './CarBookingFormModal';
import { DRIVER_STATUS_META } from './car-booking-ui.constants';

interface DriverFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  branches: BranchOption[];
  defaultBranchId: number | null;
  editingDriver?: CompanyDriverItem | null;
}

export function DriverFormModal({
  isOpen,
  onClose,
  onSaved,
  branches,
  defaultBranchId,
  editingDriver,
}: DriverFormModalProps) {
  const { locale, tr, ln } = useI18n();
  const isEditing = Boolean(editingDriver);

  const [branchId, setBranchId] = useState(
    String(editingDriver?.branchId ?? defaultBranchId ?? branches[0]?.id ?? ''),
  );
  const [driverCode, setDriverCode] = useState(editingDriver?.driverCode ?? '');
  const [fullName, setFullName] = useState(editingDriver?.fullName ?? '');
  const [phone, setPhone] = useState(editingDriver?.phone ?? '');
  const [licenseNumber, setLicenseNumber] = useState(editingDriver?.licenseNumber ?? '');
  const [licenseClass, setLicenseClass] = useState<DriverLicenseClass>(
    editingDriver?.licenseClass ?? 'B2',
  );
  const [licenseExpiryDate, setLicenseExpiryDate] = useState(
    editingDriver?.licenseExpiryDate ?? '',
  );
  const [status, setStatus] = useState<DriverStatus>(editingDriver?.status ?? 'AVAILABLE');
  const [notes, setNotes] = useState(editingDriver?.notes ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSaving) return;
    setErrorMsg('');
    setIsSaving(true);

    try {
      const payload = {
        branchId: Number(branchId),
        driverCode: driverCode.trim().toUpperCase(),
        fullName: fullName.trim(),
        phone: phone.trim(),
        licenseNumber: licenseNumber.trim(),
        licenseClass,
        licenseExpiryDate,
        status,
        notes: notes.trim() || null,
      };

      const url = isEditing
        ? `/api/v1/car-booking/drivers/${editingDriver!.id}`
        : '/api/v1/car-booking/drivers';

      const res = await fetch(url, {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setErrorMsg(
          json?.error?.message ?? tr('Không thể lưu hồ sơ tài xế.', 'Failed to save driver.'),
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
      aria-labelledby="drv-form-title"
    >
      <div className="w-full max-w-xl overflow-hidden rounded border border-[#CFD6DF] bg-white">
        <div className="flex items-center justify-between border-b border-[#163D6B] bg-[#1D4E89] px-5 py-3 text-white">
          <div className="flex items-center gap-2">
            <IconId size={17} />
            <h2 id="drv-form-title" className="text-sm font-bold">
              {isEditing
                ? tr(`Chỉnh sửa tài xế (${editingDriver?.driverCode})`, `Edit Driver (${editingDriver?.driverCode})`)
                : tr('Thêm tài xế mới', 'Add New Driver')}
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
          {errorMsg && (
            <div className="flex items-start gap-2 rounded border border-rose-300 bg-rose-50 px-3 py-2 text-rose-800">
              <IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="drv-branch" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Chi nhánh *', 'Branch *')}
              </label>
              <select
                id="drv-branch"
                name="branchId"
                required
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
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
              <label htmlFor="drv-code" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Mã tài xế *', 'Driver Code *')}
              </label>
              <input
                id="drv-code"
                name="driverCode"
                type="text"
                required
                value={driverCode}
                onChange={(e) => setDriverCode(e.target.value.toUpperCase())}
                placeholder="DRV-004"
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 font-mono text-xs uppercase text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="drv-name" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Họ và tên *', 'Full Name *')}
              </label>
              <PeopleNamePicker
                entity="all"
                size="sm"
                required
                value={fullName}
                onChange={(name) => setFullName(name)}
                placeholder={tr(
                  'Nhập tên tài xế (gợi ý từ danh bạ)...',
                  'Type driver name (directory suggestions)...',
                )}
              />
            </div>
            <div>
              <label htmlFor="drv-phone" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Số điện thoại *', 'Phone Number *')}
              </label>
              <input
                id="drv-phone"
                name="phone"
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0903 456 789"
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="drv-lic-no" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Số GPLX *', 'License No. *')}
              </label>
              <input
                id="drv-lic-no"
                name="licenseNumber"
                type="text"
                required
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="drv-lic-cls" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Hạng bằng lái *', 'Class *')}
              </label>
              <select
                id="drv-lic-cls"
                name="licenseClass"
                value={licenseClass}
                onChange={(e) => setLicenseClass(e.target.value as DriverLicenseClass)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-900"
              >
                {LICENSE_CLASSES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="drv-lic-exp" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Hạn GPLX *', 'License Expiry *')}
              </label>
              <input
                id="drv-lic-exp"
                name="licenseExpiryDate"
                type="date"
                required
                value={licenseExpiryDate}
                onChange={(e) => setLicenseExpiryDate(e.target.value)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="drv-status" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Trạng thái *', 'Status *')}
              </label>
              <select
                id="drv-status"
                name="status"
                value={status}
                onChange={(e) => setStatus(e.target.value as DriverStatus)}
                className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-900"
              >
                {(Object.keys(DRIVER_STATUS_META) as DriverStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {locale === 'en' ? DRIVER_STATUS_META[k].en : DRIVER_STATUS_META[k].vi}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="drv-notes" className="mb-1 block text-[11px] font-semibold text-slate-700">
                {tr('Ghi chú tuyến chuyên trách', 'Notes / Route Specialty')}
              </label>
              <input
                id="drv-notes"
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
              <span>{isEditing ? tr('Lưu tài xế', 'Save Driver') : tr('Thêm tài xế', 'Add Driver')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
