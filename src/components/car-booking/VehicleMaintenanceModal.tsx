'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { IconAlertTriangle, IconLoader2, IconPlus, IconTool, IconX } from '@tabler/icons-react';
import type { VehicleMaintenanceLogType } from '@/config/database';
import { formatVND } from '@/lib/portable/currency-utils';
import { formatDateVN } from '@/lib/portable/date-utils';
import type {
  CompanyVehicleItem,
  VehicleMaintenanceLogItem,
} from '@/modules/car-booking/vehicles.service';
import {
  fetchCachedJson,
  invalidateReferenceCache,
} from '@/shared/client/reference-cache';
import { useI18n } from '@/shared/i18n/I18nContext';
import { MAINTENANCE_LOG_TYPE_LABELS } from './car-booking-ui.constants';

interface VehicleMaintenanceModalProps {
  vehicle: CompanyVehicleItem | null;
  canManage: boolean;
  onClose: () => void;
  onLogged: () => void;
}

export function VehicleMaintenanceModal({
  vehicle,
  canManage,
  onClose,
  onLogged,
}: VehicleMaintenanceModalProps) {
  const { locale, tr } = useI18n();
  const [logs, setLogs] = useState<VehicleMaintenanceLogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [logType, setLogType] = useState<VehicleMaintenanceLogType>('MAINTENANCE');
  const [serviceDate, setServiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [odometerKm, setOdometerKm] = useState(
    vehicle ? String(vehicle.currentOdometerKm) : '',
  );
  const [cost, setCost] = useState('0');
  const [vendorName, setVendorName] = useState('');
  const [description, setDescription] = useState('');
  const [nextDueDate, setNextDueDate] = useState('');
  const [nextDueKm, setNextDueKm] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!vehicle) return;

    let active = true;
    fetchCachedJson<{ success?: boolean; data?: VehicleMaintenanceLogItem[] }>(
      `/api/v1/car-booking/vehicles/${vehicle.id}/maintenance`,
      { ttlMs: 3_000 },
    )
      .then((json) => {
        if (active && json?.success) {
          setLogs(json.data ?? []);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [vehicle]);

  if (!vehicle) return null;

  async function handleAddLog(e: FormEvent) {
    e.preventDefault();
    if (!vehicle || isSaving) return;
    setErrorMsg('');
    setIsSaving(true);

    try {
      const res = await fetch(`/api/v1/car-booking/vehicles/${vehicle.id}/maintenance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          logType,
          serviceDate,
          odometerKm: odometerKm ? Number(odometerKm) : null,
          cost: Number(cost) || 0,
          vendorName: vendorName.trim() || null,
          description: description.trim(),
          nextDueDate: nextDueDate || null,
          nextDueKm: nextDueKm ? Number(nextDueKm) : null,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setErrorMsg(
          json?.error?.message ?? tr('Không thể ghi nhận nhật ký bảo dưỡng.', 'Failed to log maintenance.'),
        );
        return;
      }
      invalidateReferenceCache(`/api/v1/car-booking/vehicles/${vehicle.id}/maintenance`);
      setLogs((prev) => [json.data, ...prev]);
      setDescription('');
      setCost('0');
      setVendorName('');
      setNextDueDate('');
      setNextDueKm('');
      onLogged();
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
      aria-labelledby="veh-maint-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded border border-[#CFD6DF] bg-white">
        <div className="flex items-center justify-between border-b border-[#163D6B] bg-[#1D4E89] px-5 py-3 text-white">
          <div className="flex items-center gap-2">
            <IconTool size={17} />
            <h2 id="veh-maint-title" className="text-sm font-bold">
              {tr(`Sổ Bảo dưỡng & Đăng kiểm — ${vehicle.plateNumber}`, `Maintenance & Compliance Log — ${vehicle.plateNumber}`)}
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

        <div className="precision-scroll flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {canManage && (
            <form
              onSubmit={(e) => void handleAddLog(e)}
              className="space-y-3 rounded border border-[#CFD6DF] bg-[#F8F9FB] p-3.5"
            >
              <p className="text-[11px] font-bold tracking-wide text-slate-800 uppercase">
                {tr('Ghi nhận mới (Tự cập nhật công-tơ-mét & hạn xe)', 'Log New Record (Auto-updates vehicle expiry & odometer)')}
              </p>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded border border-rose-300 bg-rose-50 px-3 py-2 text-rose-800">
                  <IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                <div>
                  <label htmlFor="ml-type" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    {tr('Loại *', 'Type *')}
                  </label>
                  <select
                    id="ml-type"
                    name="logType"
                    value={logType}
                    onChange={(e) => setLogType(e.target.value as VehicleMaintenanceLogType)}
                    className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs"
                  >
                    {(Object.keys(MAINTENANCE_LOG_TYPE_LABELS) as VehicleMaintenanceLogType[]).map((k) => (
                      <option key={k} value={k}>
                        {locale === 'en' ? MAINTENANCE_LOG_TYPE_LABELS[k].en : MAINTENANCE_LOG_TYPE_LABELS[k].vi}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ml-date" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    {tr('Ngày thực hiện *', 'Service Date *')}
                  </label>
                  <input
                    id="ml-date"
                    name="serviceDate"
                    type="date"
                    required
                    value={serviceDate}
                    onChange={(e) => setServiceDate(e.target.value)}
                    className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="ml-odo" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    {tr('Số Km hiện tại', 'Odometer (km)')}
                  </label>
                  <input
                    id="ml-odo"
                    name="odometerKm"
                    type="number"
                    min={0}
                    value={odometerKm}
                    onChange={(e) => setOdometerKm(e.target.value)}
                    className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="ml-cost" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    {tr('Chi phí (VNĐ)', 'Cost (VND)')}
                  </label>
                  <input
                    id="ml-cost"
                    name="cost"
                    type="number"
                    min={0}
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                    className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                <div>
                  <label htmlFor="ml-vendor" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    {tr('Đơn vị / Gara thực hiện', 'Vendor / Garage')}
                  </label>
                  <input
                    id="ml-vendor"
                    name="vendorName"
                    type="text"
                    value={vendorName}
                    onChange={(e) => setVendorName(e.target.value)}
                    placeholder={tr('Toyota Đông Sài Gòn / Trung tâm Đăng kiểm', 'Authorized Garage / Inspection Center')}
                    className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="ml-next-date" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    {tr('Hạn mới / Kỳ tới', 'Next Due Date')}
                  </label>
                  <input
                    id="ml-next-date"
                    name="nextDueDate"
                    type="date"
                    value={nextDueDate}
                    onChange={(e) => setNextDueDate(e.target.value)}
                    className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="ml-next-km" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    {tr('Mốc Km bảo dưỡng tới', 'Next Service Km')}
                  </label>
                  <input
                    id="ml-next-km"
                    name="nextDueKm"
                    type="number"
                    min={0}
                    value={nextDueKm}
                    onChange={(e) => setNextDueKm(e.target.value)}
                    className="w-full rounded border border-[#BFC8D4] bg-white px-2 py-1.5 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label htmlFor="ml-desc" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    {tr('Nội dung thực hiện *', 'Work Description *')}
                  </label>
                  <input
                    id="ml-desc"
                    name="description"
                    type="text"
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={tr('Thay nhớt, lọc gió, gia hạn bảo hiểm vật chất 12 tháng...', 'Oil change, filter replacement, 12-month insurance renewal...')}
                    className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded bg-[#1D4E89] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#163D6B] disabled:opacity-60"
                >
                  {isSaving ? <IconLoader2 size={14} className="animate-spin" /> : <IconPlus size={14} />}
                  <span>{tr('Ghi sổ', 'Add Entry')}</span>
                </button>
              </div>
            </form>
          )}

          {/* History Table */}
          <div className="overflow-x-auto rounded border border-[#CFD6DF]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[#CFD6DF] bg-[#F1F4F8] text-[11px] font-bold text-slate-700 uppercase">
                <tr>
                  <th className="px-3 py-2">{tr('Ngày', 'Date')}</th>
                  <th className="px-3 py-2">{tr('Loại', 'Type')}</th>
                  <th className="px-3 py-2">{tr('Nội dung & Gara', 'Description & Vendor')}</th>
                  <th className="px-3 py-2 text-right">{tr('Km', 'Odometer')}</th>
                  <th className="px-3 py-2 text-right">{tr('Chi phí', 'Cost')}</th>
                  <th className="px-3 py-2">{tr('Hạn kế tiếp', 'Next Due')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                      {tr('Đang tải sổ bảo dưỡng...', 'Loading maintenance logs...')}
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                      {tr('Chưa có lịch sử bảo dưỡng hoặc đăng kiểm nào.', 'No maintenance records yet.')}
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id}>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px]">
                        {formatDateVN(log.serviceDate)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-semibold text-slate-800">
                        {locale === 'en'
                          ? MAINTENANCE_LOG_TYPE_LABELS[log.logType].en
                          : MAINTENANCE_LOG_TYPE_LABELS[log.logType].vi}
                      </td>
                      <td className="px-3 py-2">
                        <p className="text-slate-900">{log.description}</p>
                        {log.vendorName && (
                          <p className="text-[11px] text-slate-500">{log.vendorName}</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono">
                        {log.odometerKm !== null ? `${log.odometerKm.toLocaleString('vi-VN')} km` : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-semibold text-slate-900">
                        {formatVND(log.cost)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-600">
                        {log.nextDueDate ? formatDateVN(log.nextDueDate) : '—'}
                        {log.nextDueKm ? ` / ${log.nextDueKm.toLocaleString('vi-VN')} km` : ''}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
