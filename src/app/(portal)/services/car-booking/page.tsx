'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  IconAlertTriangle,
  IconCalendar,
  IconCar,
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconEdit,
  IconEye,
  IconFileTypePdf,
  IconGauge,
  IconHistory,
  IconId,
  IconList,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconStarFilled,
  IconSteeringWheel,
  IconTool,
  IconTrash,
  IconUser,
  IconX,
} from '@tabler/icons-react';
import type { CarBookingStatus, CarTripScope } from '@/config/database';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import {
  SkeletonCalendarGrid,
  SkeletonKpiGrid,
  SkeletonTable,
} from '@/components/ui/Skeleton';
import { formatVND } from '@/lib/portable/currency-utils';
import { formatDateTimeVN, formatDateVN } from '@/lib/portable/date-utils';
import type { PaginationMeta } from '@/lib/portable/pagination';
import type { CarBookingSummaryStats } from '@/modules/car-booking/car-booking-reports.service';
import type { CarBookingListItem } from '@/modules/car-booking/car-bookings.service';
import type { CompanyDriverItem } from '@/modules/car-booking/drivers.service';
import type { CompanyVehicleItem } from '@/modules/car-booking/vehicles.service';
import {
  fetchCachedJson,
  invalidateReferenceCache,
} from '@/shared/client/reference-cache';
import { useI18n } from '@/shared/i18n/I18nContext';
import type { BranchOption } from '@/components/car-booking/CarBookingFormModal';
import {
  CAR_BOOKING_STATUS_META,
  COMPLIANCE_ALERT_META,
  DRIVER_STATUS_META,
  FUEL_TYPE_LABELS,
  TRIP_SCOPE_LABELS,
  VEHICLE_STATUS_META,
  VEHICLE_TYPE_LABELS,
} from '@/components/car-booking/car-booking-ui.constants';

const CarBookingFormModal = dynamic(
  () => import('@/components/car-booking/CarBookingFormModal').then((m) => m.CarBookingFormModal),
  { ssr: false },
);
const CarBookingQuickViewModal = dynamic(
  () =>
    import('@/components/car-booking/CarBookingQuickViewModal').then(
      (m) => m.CarBookingQuickViewModal,
    ),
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
const VehicleFormModal = dynamic(
  () => import('@/components/car-booking/VehicleFormModal').then((m) => m.VehicleFormModal),
  { ssr: false },
);
const VehicleMaintenanceModal = dynamic(
  () =>
    import('@/components/car-booking/VehicleMaintenanceModal').then(
      (m) => m.VehicleMaintenanceModal,
    ),
  { ssr: false },
);
const DriverFormModal = dynamic(
  () => import('@/components/car-booking/DriverFormModal').then((m) => m.DriverFormModal),
  { ssr: false },
);
const EntityVersionHistoryDrawer = dynamic(
  () =>
    import('@/components/audit/EntityVersionHistoryDrawer').then(
      (m) => m.EntityVersionHistoryDrawer,
    ),
  { ssr: false },
);

const ERR_LOAD_FLEET = '__ERR_LOAD_FLEET__';
const ERR_LOAD_BOOKINGS = '__ERR_LOAD_BOOKINGS__';
const ERR_NETWORK = '__ERR_NETWORK__';

type MainTab = 'calendar' | 'bookings' | 'mine' | 'vehicles' | 'drivers';
type CalendarMode = 'day' | 'week' | 'month';

const TIMELINE_START_HOUR = 6;
const TIMELINE_END_HOUR = 22;
const TIMELINE_HOURS = Array.from(
  { length: TIMELINE_END_HOUR - TIMELINE_START_HOUR },
  (_, i) => TIMELINE_START_HOUR + i,
);

const WEEKDAY_HEADERS = [
  { vi: 'T2', en: 'Mon' },
  { vi: 'T3', en: 'Tue' },
  { vi: 'T4', en: 'Wed' },
  { vi: 'T5', en: 'Thu' },
  { vi: 'T6', en: 'Fri' },
  { vi: 'T7', en: 'Sat' },
  { vi: 'CN', en: 'Sun' },
];

function toIsoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getMonday(base: Date): Date {
  const copy = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const day = copy.getDay();
  copy.setDate(copy.getDate() + (day === 0 ? -6 : 1 - day));
  return copy;
}

function addDays(base: Date, delta: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta);
}

function buildMonthGrid(base: Date): Date[] {
  const first = new Date(base.getFullYear(), base.getMonth(), 1);
  const start = getMonday(first);
  return Array.from({ length: 42 }, (_, idx) => addDays(start, idx));
}

function overlapsDay(startIso: string, endIso: string, dayStr: string): boolean {
  const dayStart = new Date(`${dayStr}T00:00:00`).getTime();
  const dayEnd = new Date(`${dayStr}T23:59:59`).getTime();
  const s = new Date(startIso).getTime();
  const e = new Date(endIso).getTime();
  return !Number.isNaN(s) && !Number.isNaN(e) && s <= dayEnd && e >= dayStart;
}

export default function CarBookingPage() {
  const { locale, tr, ln } = useI18n();
  const { hasPermission, selectedBranchId, selectedYear } = usePortalAuth();

  const canCreate = hasPermission('car_booking.create');
  const canDispatch = hasPermission('car_booking.dispatch');
  const canManage = hasPermission('car_booking.manage');
  const canExport = hasPermission('car_booking.export');

  const [activeTab, setActiveTab] = useState<MainTab>('calendar');
  const [calendarMode, setCalendarMode] = useState<CalendarMode>('day');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());

  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [manualBranchFilter, setManualBranchFilter] = useState<string | null>(null);
  const branchFilter =
    manualBranchFilter !== null
      ? manualBranchFilter
      : selectedBranchId
        ? String(selectedBranchId)
        : '';
  const setBranchFilter = useCallback((value: string) => {
    setManualBranchFilter(value);
  }, []);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [scopeFilter, setScopeFilter] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [pendingDispatchOnly, setPendingDispatchOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [reloadTick, setReloadTick] = useState(0);

  const [summary, setSummary] = useState<CarBookingSummaryStats | null>(null);
  const [isSummaryLoading, setIsSummaryLoading] = useState(true);

  const [bookings, setBookings] = useState<CarBookingListItem[]>([]);
  const [bookingsMeta, setBookingsMeta] = useState<PaginationMeta | null>(null);
  const [vehicles, setVehicles] = useState<CompanyVehicleItem[]>([]);
  const [drivers, setDrivers] = useState<CompanyDriverItem[]>([]);
  const [viewState, setViewState] = useState<'loading' | 'success' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');

  // Modal & Drawer states
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [editingBooking, setEditingBooking] = useState<CarBookingListItem | null>(null);
  const [presetDate, setPresetDate] = useState<string | null>(null);
  const [presetVehicleId, setPresetVehicleId] = useState<number | null>(null);
  const [quickViewBooking, setQuickViewBooking] = useState<CarBookingListItem | null>(null);
  const [dispatchingBooking, setDispatchingBooking] = useState<CarBookingListItem | null>(null);
  const [operatingBooking, setOperatingBooking] = useState<CarBookingListItem | null>(null);

  const [isVehicleModalOpen, setIsVehicleModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<CompanyVehicleItem | null>(null);
  const [maintenanceVehicle, setMaintenanceVehicle] = useState<CompanyVehicleItem | null>(null);
  const [deletingVehicle, setDeletingVehicle] = useState<CompanyVehicleItem | null>(null);

  const [isDriverModalOpen, setIsDriverModalOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<CompanyDriverItem | null>(null);
  const [deletingDriver, setDeletingDriver] = useState<CompanyDriverItem | null>(null);

  const [cancellingBooking, setCancellingBooking] = useState<CarBookingListItem | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [isDeletingResource, setIsDeletingResource] = useState(false);

  const [historyTarget, setHistoryTarget] = useState<{
    entityType: string;
    entityId: string;
    entityCode?: string;
    entityLabel?: string;
  } | null>(null);

  const isFirstSearchMount = useRef(true);

  // Debounce search with initial mount guard (prevents stuck aria-busy)
  useEffect(() => {
    if (isFirstSearchMount.current) {
      isFirstSearchMount.current = false;
      return;
    }
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  // Load branches reference (cached 60s)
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

  // Load KPI summary (single-flight deduplicated — zero StrictMode canceled fetches)
  useEffect(() => {
    let active = true;
    const sumParams = new URLSearchParams();
    if (branchFilter) sumParams.set('branchId', branchFilter);
    if (selectedYear !== null) sumParams.set('year', String(selectedYear));
    const qs = sumParams.toString() ? `?${sumParams.toString()}` : '';
    const url = `/api/v1/car-booking/summary${qs}`;

    fetchCachedJson<{ success?: boolean; data?: CarBookingSummaryStats }>(url, {
      ttlMs: 5_000,
    })
      .then((json) => {
        if (active && json?.success && json.data) {
          setSummary(json.data);
        }
      })
      .catch(() => {
        // Non-blocking KPI refresh
      })
      .finally(() => {
        if (active) setIsSummaryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [branchFilter, selectedYear, reloadTick]);

  const fleetSearch = activeTab === 'vehicles' || activeTab === 'drivers' ? debouncedSearch : '';
  const isFleetTab = activeTab === 'vehicles' || activeTab === 'drivers';

  // Load vehicles & drivers directory (single-flight + decoupled from non-fleet tab switches)
  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams({ limit: '100' });
    if (branchFilter) qs.set('branchId', branchFilter);
    if (fleetSearch) qs.set('search', fleetSearch);

    const vehiclesUrl = `/api/v1/car-booking/vehicles?${qs.toString()}`;
    const driversUrl = `/api/v1/car-booking/drivers?${qs.toString()}`;
    const cacheOpts = { ttlMs: 15_000 };

    Promise.all([
      fetchCachedJson<{ success?: boolean; data?: CompanyVehicleItem[]; error?: { message?: string } }>(
        vehiclesUrl,
        cacheOpts,
      ),
      fetchCachedJson<{ success?: boolean; data?: CompanyDriverItem[]; error?: { message?: string } }>(
        driversUrl,
        cacheOpts,
      ),
    ])
      .then(([vJson, dJson]) => {
        if (!active) return;
        const fleetFailed = !vJson?.success || !dJson?.success;
        if (vJson?.success) setVehicles(vJson.data ?? []);
        if (dJson?.success) setDrivers(dJson.data ?? []);
        if (isFleetTab) {
          if (fleetFailed) {
            setErrorMsg(vJson?.error?.message ?? dJson?.error?.message ?? ERR_LOAD_FLEET);
            setViewState('error');
          } else {
            setErrorMsg('');
            setViewState('success');
          }
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (isFleetTab) {
          setErrorMsg(err instanceof Error && err.message ? err.message : ERR_LOAD_FLEET);
          setViewState('error');
        }
      });

    return () => {
      active = false;
    };
  }, [branchFilter, fleetSearch, isFleetTab, reloadTick]);

  const calendarRange = useMemo(() => {
    if (calendarMode === 'day') {
      const iso = toIsoDate(anchorDate);
      return { from: iso, to: iso };
    }
    if (calendarMode === 'week') {
      const mon = getMonday(anchorDate);
      return { from: toIsoDate(mon), to: toIsoDate(addDays(mon, 6)) };
    }
    const grid = buildMonthGrid(anchorDate);
    return { from: toIsoDate(grid[0]), to: toIsoDate(grid[grid.length - 1]) };
  }, [calendarMode, anchorDate]);

  // Load bookings for calendar / bookings / mine tabs (single-flight deduplicated)
  useEffect(() => {
    if (isFleetTab) {
      return;
    }
    let active = true;
    const params = new URLSearchParams();
    if (branchFilter) params.set('branchId', branchFilter);

    if (activeTab === 'calendar') {
      params.set('calendar', '1');
      params.set('fromDate', calendarRange.from);
      params.set('toDate', calendarRange.to);
      if (vehicleFilter) params.set('vehicleId', vehicleFilter);
      if (statusFilter) params.set('status', statusFilter);
    } else {
      params.set('page', String(page));
      params.set('limit', '20');
      if (activeTab === 'mine') params.set('mineOnly', '1');
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (statusFilter) params.set('status', statusFilter);
      if (scopeFilter) params.set('tripScope', scopeFilter);
      if (vehicleFilter) params.set('vehicleId', vehicleFilter);
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);
      if (selectedYear !== null && !fromDate && !toDate) params.set('year', String(selectedYear));
      if (pendingDispatchOnly && activeTab === 'bookings') {
        params.set('pendingDispatchOnly', '1');
      }
    }

    const bookingsUrl = `/api/v1/car-booking/bookings?${params.toString()}`;
    fetchCachedJson<{
      success?: boolean;
      data?: CarBookingListItem[];
      meta?: PaginationMeta;
      error?: { message?: string };
    }>(bookingsUrl, {
      ttlMs: 3_000,
    })
      .then((json) => {
        if (!active) return;
        if (!json?.success) {
          setErrorMsg(json?.error?.message ?? ERR_LOAD_BOOKINGS);
          setViewState('error');
          return;
        }
        setErrorMsg('');
        setBookings(json.data ?? []);
        setBookingsMeta(json.meta ?? null);
        setViewState('success');
      })
      .catch((err: unknown) => {
        if (!active) return;
        setErrorMsg(err instanceof Error && err.message ? err.message : ERR_NETWORK);
        setViewState('error');
      });

    return () => {
      active = false;
    };
  }, [
    activeTab,
    isFleetTab,
    branchFilter,
    selectedYear,
    calendarRange.from,
    calendarRange.to,
    page,
    debouncedSearch,
    statusFilter,
    scopeFilter,
    vehicleFilter,
    fromDate,
    toDate,
    pendingDispatchOnly,
    reloadTick,
  ]);

  const triggerReload = useCallback(() => {
    invalidateReferenceCache('/api/v1/car-booking');
    setReloadTick((t) => t + 1);
  }, []);

  function openNewBooking(dateIso?: string, vehId?: number) {
    setEditingBooking(null);
    setPresetDate(dateIso ?? null);
    setPresetVehicleId(vehId ?? null);
    setIsBookingModalOpen(true);
  }

  async function handleConfirmCancel() {
    if (!cancellingBooking || cancelReason.trim().length < 5 || isCancelling) return;
    setIsCancelling(true);
    try {
      const res = await fetch(`/api/v1/car-booking/bookings/${cancellingBooking.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cancelReason: cancelReason.trim() }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setCancellingBooking(null);
        setCancelReason('');
        triggerReload();
      } else {
        setErrorMsg(json?.error?.message ?? tr('Không thể hủy phiếu.', 'Failed to cancel booking.'));
      }
    } finally {
      setIsCancelling(false);
    }
  }

  async function handleDeleteVehicle() {
    if (!deletingVehicle || isDeletingResource) return;
    setIsDeletingResource(true);
    try {
      const res = await fetch(`/api/v1/car-booking/vehicles/${deletingVehicle.id}`, {
        method: 'DELETE',
      });
      const json = await res.json().catch(() => null);
      setDeletingVehicle(null);
      if (!res.ok || !json?.success) {
        setErrorMsg(json?.error?.message ?? tr('Không thể lưu trữ xe.', 'Cannot archive vehicle.'));
        return;
      }
      triggerReload();
    } catch {
      setDeletingVehicle(null);
      setErrorMsg(tr('Lỗi kết nối khi lưu trữ xe.', 'Network error archiving vehicle.'));
    } finally {
      setIsDeletingResource(false);
    }
  }

  async function handleDeleteDriver() {
    if (!deletingDriver || isDeletingResource) return;
    setIsDeletingResource(true);
    try {
      const res = await fetch(`/api/v1/car-booking/drivers/${deletingDriver.id}`, {
        method: 'DELETE',
      });
      const json = await res.json().catch(() => null);
      setDeletingDriver(null);
      if (!res.ok || !json?.success) {
        setErrorMsg(json?.error?.message ?? tr('Không thể lưu trữ tài xế.', 'Cannot archive driver.'));
        return;
      }
      triggerReload();
    } catch {
      setDeletingDriver(null);
      setErrorMsg(tr('Lỗi kết nối khi lưu trữ tài xế.', 'Network error archiving driver.'));
    } finally {
      setIsDeletingResource(false);
    }
  }

  const exportUrl = useMemo(() => {
    const p = new URLSearchParams();
    if (branchFilter) p.set('branchId', branchFilter);
    if (statusFilter) p.set('status', statusFilter);
    if (scopeFilter) p.set('tripScope', scopeFilter);
    if (vehicleFilter) p.set('vehicleId', vehicleFilter);
    if (fromDate) p.set('fromDate', fromDate);
    if (toDate) p.set('toDate', toDate);
    if (selectedYear !== null && !fromDate && !toDate) p.set('year', String(selectedYear));
    if (debouncedSearch) p.set('search', debouncedSearch);
    if (activeTab === 'mine') p.set('mineOnly', '1');
    if (pendingDispatchOnly && activeTab === 'bookings') p.set('pendingDispatchOnly', '1');
    const qs = p.toString();
    return `/api/v1/car-booking/bookings/export${qs ? `?${qs}` : ''}`;
  }, [
    branchFilter,
    selectedYear,
    statusFilter,
    scopeFilter,
    vehicleFilter,
    fromDate,
    toDate,
    debouncedSearch,
    activeTab,
    pendingDispatchOnly,
  ]);

  const calendarTitle = useMemo(() => {
    if (calendarMode === 'day') {
      return formatDateVN(anchorDate);
    }
    if (calendarMode === 'week') {
      const mon = getMonday(anchorDate);
      return `${formatDateVN(mon)} — ${formatDateVN(addDays(mon, 6))}`;
    }
    return locale === 'en'
      ? anchorDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      : `Tháng ${anchorDate.getMonth() + 1} / ${anchorDate.getFullYear()}`;
  }, [calendarMode, anchorDate, locale]);

  function stepCalendar(delta: number) {
    if (calendarMode === 'day') {
      setAnchorDate((d) => addDays(d, delta));
    } else if (calendarMode === 'week') {
      setAnchorDate((d) => addDays(d, delta * 7));
    } else {
      setAnchorDate((d) => new Date(d.getFullYear(), d.getMonth() + delta, 1));
    }
  }

  const weekDays = useMemo(() => {
    const mon = getMonday(anchorDate);
    return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  }, [anchorDate]);

  const monthDays = useMemo(() => buildMonthGrid(anchorDate), [anchorDate]);
  const todayIso = toIsoDate(new Date());

  return (
    <div className="w-full space-y-4">
      {/* Classic Precision Grid Steel Header */}
      <section className="rounded border border-[#163D6B] bg-[#1D4E89] px-5 py-4 text-white">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-xs border border-white/25 bg-white/10 px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase">
              <IconCar size={13} />
              <span>{tr('Đội xe & Hành chính Vận hành', 'Fleet & Workplace Operations')}</span>
            </div>
            <h1 className="mt-1.5 text-lg font-bold tracking-tight text-white">
              {tr('Đặt xe Công tác & Điều phối Đội xe', 'Company Car Booking & Fleet Dispatch')}
            </h1>
            <p className="mt-0.5 text-xs text-white/80">
              {tr(
                'Đặt xe công ty theo lịch trống thời gian thực, điều phối tài xế chống trùng lịch, chốt công-tơ-mét & chi phí chuyến đi.',
                'Reserve company vehicles with live conflict prevention, driver dispatch, approval routing, and odometer/cost tracking.',
              )}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 xl:flex-nowrap">
            {branches.length > 1 && (
              <select
                id="cb-global-branch"
                name="branchFilter"
                aria-label={tr('Lọc theo chi nhánh', 'Filter by branch')}
                value={branchFilter}
                onChange={(e) => {
                  setBranchFilter(e.target.value);
                  setPage(1);
                }}
                className="max-w-[155px] truncate rounded border border-white/30 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
              >
                <option value="">{tr('Tất cả chi nhánh', 'All Branches')}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {ln(b.name, b.nameEn)}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={triggerReload}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-white/30 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
            >
              <IconRefresh size={14} className="shrink-0" />
              <span>{tr('Làm mới', 'Refresh')}</span>
            </button>

            {canExport && (
              <a
                href={exportUrl}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-white/30 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
              >
                <IconDownload size={14} className="shrink-0" />
                <span>{tr('Xuất Excel', 'Export Excel')}</span>
              </a>
            )}

            {canCreate && (
              <button
                type="button"
                onClick={() => openNewBooking()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded bg-white px-3 py-1.5 text-xs font-bold text-[#1D4E89] hover:bg-slate-100"
              >
                <IconPlus size={15} className="shrink-0" />
                <span>{tr('Đặt xe công tác', 'New Car Booking')}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Classic 5-Column ERP KPI Strip */}
      {isSummaryLoading && !summary ? (
        <SkeletonKpiGrid count={5} />
      ) : (
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded border border-[#CFD6DF] bg-white px-3.5 py-2.5">
            <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
              {tr('Chuyến tháng này', 'Trips This Month')}
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
              {summary?.monthTotal ?? 0}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {tr('Tổng phiếu khởi hành trong tháng', 'Total trips scheduled this month')}
            </p>
          </div>

          <div className="rounded border border-[#CFD6DF] bg-white px-3.5 py-2.5">
            <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
              {tr('Chờ duyệt / Chờ điều xe', 'Pending Approval / Dispatch')}
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-amber-700 tabular-nums">
              {summary?.pendingApprovalCount ?? 0}
              <span className="mx-1 text-slate-400">/</span>
              <span className="text-[#1D4E89]">{summary?.pendingDispatchCount ?? 0}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {tr('Phiếu đang chờ xử lý', 'Bookings awaiting action')}
            </p>
          </div>

          <div className="rounded border border-[#CFD6DF] bg-white px-3.5 py-2.5">
            <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
              {tr('Lịch chạy hôm nay', 'Active Today')}
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-blue-700 tabular-nums">
              {summary?.activeTripsToday ?? 0}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {tr('Chuyến đã điều xe / đang chạy', 'Dispatched / in-progress today')}
            </p>
          </div>

          <div className="rounded border border-[#CFD6DF] bg-white px-3.5 py-2.5">
            <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
              {tr('Đội xe sẵn sàng', 'Fleet Readiness')}
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums">
              {summary?.availableVehicles ?? 0}
              <span className="text-sm font-normal text-slate-500">/{summary?.totalVehicles ?? 0}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {(summary?.complianceAlertsCount ?? 0) > 0 ? (
                <span className="font-semibold text-amber-700">
                  {tr(`${summary?.complianceAlertsCount} cảnh báo hạn xe/GPLX`, `${summary?.complianceAlertsCount} compliance alerts`)}
                </span>
              ) : (
                tr(`${summary?.availableDrivers ?? 0}/${summary?.totalDrivers ?? 0} tài xế sẵn sàng`, `${summary?.availableDrivers ?? 0}/${summary?.totalDrivers ?? 0} drivers ready`)
              )}
            </p>
          </div>

          <div className="col-span-2 rounded border border-[#CFD6DF] bg-white px-3.5 py-2.5 lg:col-span-1">
            <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
              {tr('Km & Chi phí tháng', 'Month Km & Cost')}
            </p>
            <p className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
              {(summary?.monthDistanceKm ?? 0).toLocaleString('vi-VN')} km
            </p>
            <p className="mt-0.5 font-mono text-[11px] font-semibold text-[#1D4E89]">
              {formatVND(summary?.monthTotalCost ?? 0)}
            </p>
          </div>
        </section>
      )}

      {/* Classic Bordered Tab Bar */}
      <div className="rounded border border-[#CFD6DF] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CFD6DF] bg-[#F8F9FB] px-3 pt-2">
          <div className="flex flex-wrap items-center gap-1" role="tablist">
            {(
              [
                { key: 'calendar', icon: IconCalendar, vi: 'Lịch điều xe', en: 'Fleet Calendar' },
                {
                  key: 'bookings',
                  icon: IconList,
                  vi: 'Danh sách & Điều phối',
                  en: 'Bookings & Dispatch',
                  badge: summary?.pendingDispatchCount ?? 0,
                },
                { key: 'mine', icon: IconUser, vi: 'Chuyến đi của tôi', en: 'My Bookings' },
                {
                  key: 'vehicles',
                  icon: IconCar,
                  vi: 'Đội xe & Bảo dưỡng',
                  en: 'Fleet & Maintenance',
                  badge: summary?.complianceAlertsCount ?? 0,
                },
                { key: 'drivers', icon: IconId, vi: 'Tài xế', en: 'Drivers' },
              ] as Array<{ key: MainTab; icon: typeof IconCar; vi: string; en: string; badge?: number }>
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setActiveTab(tab.key);
                    setViewState('loading');
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-t border-x border-t px-3 py-2 text-xs font-semibold transition ${
                    isActive
                      ? '-mb-px border-[#CFD6DF] bg-white text-[#1D4E89]'
                      : 'border-transparent bg-transparent text-slate-600 hover:bg-slate-200/50 hover:text-slate-900'
                  }`}
                >
                  <Icon size={14} />
                  <span>{locale === 'en' ? tab.en : tab.vi}</span>
                  {tab.badge && tab.badge > 0 ? (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-200">
                      {tab.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 pb-1.5">
            {activeTab === 'vehicles' && canManage && (
              <button
                type="button"
                onClick={() => {
                  setEditingVehicle(null);
                  setIsVehicleModalOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded bg-[#1D4E89] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#163D6B]"
              >
                <IconPlus size={14} />
                <span>{tr('Thêm phương tiện', 'Add Vehicle')}</span>
              </button>
            )}
            {activeTab === 'drivers' && canManage && (
              <button
                type="button"
                onClick={() => {
                  setEditingDriver(null);
                  setIsDriverModalOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded bg-[#1D4E89] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#163D6B]"
              >
                <IconPlus size={14} />
                <span>{tr('Thêm tài xế', 'Add Driver')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Global Error Banner */}
        {errorMsg && (
          <div className="mx-4 mt-3 flex items-center justify-between rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            <span className="flex items-center gap-1.5">
              <IconAlertTriangle size={14} />
              {errorMsg === ERR_LOAD_FLEET
                ? tr('Không thể tải dữ liệu đội xe / tài xế.', 'Failed to load fleet data.')
                : errorMsg === ERR_LOAD_BOOKINGS
                  ? tr('Không thể tải danh sách đặt xe.', 'Failed to load car bookings.')
                  : errorMsg === ERR_NETWORK
                    ? tr('Lỗi kết nối máy chủ.', 'Network error.')
                    : errorMsg}
            </span>
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                triggerReload();
              }}
              className="rounded border border-rose-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
            >
              {tr('Thử lại', 'Retry')}
            </button>
          </div>
        )}

        {/* TAB 1: FLEET CALENDAR (DAY TIMELINE / WEEK / MONTH) */}
        {activeTab === 'calendar' && (
          <div className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => stepCalendar(-1)}
                  aria-label={tr('Kỳ trước', 'Previous period')}
                  className="rounded border border-[#CFD6DF] bg-white p-1.5 text-slate-700 hover:bg-slate-50"
                >
                  <IconChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setAnchorDate(new Date())}
                  className="rounded border border-[#CFD6DF] bg-white px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  {tr('Hôm nay', 'Today')}
                </button>
                <button
                  type="button"
                  onClick={() => stepCalendar(1)}
                  aria-label={tr('Kỳ sau', 'Next period')}
                  className="rounded border border-[#CFD6DF] bg-white p-1.5 text-slate-700 hover:bg-slate-50"
                >
                  <IconChevronRight size={15} />
                </button>
                <span className="ml-2 text-sm font-bold text-slate-900">{calendarTitle}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  id="cal-vehicle-filter"
                  name="calendarVehicle"
                  aria-label={tr('Lọc theo xe', 'Filter by vehicle')}
                  value={vehicleFilter}
                  onChange={(e) => setVehicleFilter(e.target.value)}
                  className="rounded border border-[#BFC8D4] bg-white px-2.5 py-1 text-xs text-slate-800"
                >
                  <option value="">{tr('Tất cả xe', 'All Vehicles')}</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plateNumber} — {ln(v.name, v.nameEn)}
                    </option>
                  ))}
                </select>

                <select
                  id="cal-status-filter"
                  name="calendarStatus"
                  aria-label={tr('Lọc theo trạng thái', 'Filter by status')}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded border border-[#BFC8D4] bg-white px-2.5 py-1 text-xs text-slate-800"
                >
                  <option value="">{tr('Tất cả trạng thái', 'All Statuses')}</option>
                  {(Object.keys(CAR_BOOKING_STATUS_META) as CarBookingStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {locale === 'en' ? CAR_BOOKING_STATUS_META[s].en : CAR_BOOKING_STATUS_META[s].vi}
                    </option>
                  ))}
                </select>

                <div className="inline-flex overflow-hidden rounded border border-[#CFD6DF]">
                  {(
                    [
                      { k: 'day', vi: 'Ngày (Theo xe)', en: 'Day (By Fleet)' },
                      { k: 'week', vi: 'Tuần', en: 'Week' },
                      { k: 'month', vi: 'Tháng', en: 'Month' },
                    ] as Array<{ k: CalendarMode; vi: string; en: string }>
                  ).map((m) => (
                    <button
                      key={m.k}
                      type="button"
                      onClick={() => setCalendarMode(m.k)}
                      className={`px-2.5 py-1 text-xs font-semibold ${
                        calendarMode === m.k
                          ? 'bg-[#1D4E89] text-white'
                          : 'bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {locale === 'en' ? m.en : m.vi}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {viewState === 'loading' ? (
              <SkeletonCalendarGrid />
            ) : calendarMode === 'day' ? (
              /* DAY MODE: Classic Resource Fleet Timeline (Vehicle rows x Hour columns 06:00-22:00) */
              <div className="overflow-x-auto rounded border border-[#CFD6DF]">
                <table className="w-full min-w-[980px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#CFD6DF] bg-[#F1F4F8] text-[11px] font-bold text-slate-700">
                      <th className="w-56 border-r border-[#CFD6DF] px-3 py-2 text-left">
                        {tr('Phương tiện / Tài xế', 'Vehicle / Driver')}
                      </th>
                      {TIMELINE_HOURS.map((h) => (
                        <th
                          key={h}
                          className="border-r border-[#E2E7EE] px-1 py-2 text-center font-mono text-[10px] last:border-r-0"
                        >
                          {String(h).padStart(2, '0')}:00
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#CFD6DF]">
                    {vehicles
                      .filter((v) => !vehicleFilter || String(v.id) === vehicleFilter)
                      .map((v) => {
                        const dayIso = toIsoDate(anchorDate);
                        const dayStartMs = new Date(`${dayIso}T${String(TIMELINE_START_HOUR).padStart(2, '0')}:00:00`).getTime();
                        const totalSpanMs = (TIMELINE_END_HOUR - TIMELINE_START_HOUR) * 3600 * 1000;
                        const rowTrips = bookings.filter(
                          (b) => b.vehicleId === v.id && overlapsDay(b.startTime, b.endTime, dayIso),
                        );

                        return (
                          <tr key={v.id}>
                            <td className="border-r border-[#CFD6DF] bg-[#F8F9FB] px-3 py-2 align-top">
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-mono text-xs font-bold text-[#1D4E89]">
                                  {v.plateNumber}
                                </span>
                                <span className="rounded border border-[#CFD6DF] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                  {v.seatCapacity} {tr('chỗ', 'st')}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-[11px] font-medium text-slate-800" title={ln(v.name, v.nameEn)}>
                                {ln(v.name, v.nameEn)}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {v.defaultDriverName ?? tr('Chưa gán tài xế cố định', 'No default driver')}
                              </p>
                            </td>
                            <td colSpan={TIMELINE_HOURS.length} className="relative h-16 p-0">
                              {/* Grid backdrop cells */}
                              <div className="grid h-full grid-cols-16">
                                {TIMELINE_HOURS.map((h) => (
                                  <button
                                    key={h}
                                    type="button"
                                    disabled={!canCreate}
                                    onClick={() => openNewBooking(dayIso, v.id)}
                                    title={tr(`Đặt xe ${v.plateNumber} ngày ${formatDateVN(dayIso)}`, `Book ${v.plateNumber} on ${formatDateVN(dayIso)}`)}
                                    className="h-full border-r border-slate-200/70 transition hover:bg-blue-50/70 last:border-r-0 dark:border-slate-800 dark:hover:bg-blue-950/40"
                                  />
                                ))}
                              </div>

                              {/* Trip bars */}
                              {rowTrips
                                .filter((trip) => {
                                  const rawStart = new Date(trip.startTime).getTime();
                                  const rawEnd = new Date(trip.endTime).getTime();
                                  return rawEnd > dayStartMs && rawStart < dayStartMs + totalSpanMs;
                                })
                                .map((trip) => {
                                  const sMs = Math.max(dayStartMs, new Date(trip.startTime).getTime());
                                  const eMs = Math.min(dayStartMs + totalSpanMs, new Date(trip.endTime).getTime());
                                  const leftPct = Math.max(0, ((sMs - dayStartMs) / totalSpanMs) * 100);
                                  const widthPct = Math.max(4, ((eMs - sMs) / totalSpanMs) * 100);
                                  const meta = CAR_BOOKING_STATUS_META[trip.status];
                                  return (
                                    <button
                                      key={trip.id}
                                      type="button"
                                      onClick={() => setQuickViewBooking(trip)}
                                      style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                                      className={`absolute top-1.5 bottom-1.5 z-10 flex flex-col justify-center overflow-hidden rounded border px-2 text-left text-[10px] transition hover:brightness-95 ${meta.barCls}`}
                                      title={`${trip.bookingCode} · ${trip.purpose}`}
                                    >
                                      <span className="truncate font-mono font-bold">
                                        {trip.bookingCode} · {trip.requesterName}
                                      </span>
                                      <span className="truncate opacity-85">{trip.destination}</span>
                                    </button>
                                  );
                                })}
                            </td>
                          </tr>
                        );
                      })}

                    {/* Unassigned trips row */}
                    {bookings.some(
                      (b) => !b.vehicleId && overlapsDay(b.startTime, b.endTime, toIsoDate(anchorDate)),
                    ) && (
                      <tr>
                        <td className="border-r border-[#CFD6DF] bg-amber-50/60 px-3 py-2 text-[11px] font-bold text-amber-900">
                          {tr('Chờ điều phối xe', 'Unassigned / Pending Dispatch')}
                        </td>
                        <td colSpan={TIMELINE_HOURS.length} className="p-2">
                          <div className="flex flex-wrap gap-1.5">
                            {bookings
                              .filter(
                                (b) => !b.vehicleId && overlapsDay(b.startTime, b.endTime, toIsoDate(anchorDate)),
                              )
                              .map((trip) => (
                                <button
                                  key={trip.id}
                                  type="button"
                                  onClick={() => setQuickViewBooking(trip)}
                                  className={`rounded border px-2 py-1 text-left text-[11px] font-semibold ${CAR_BOOKING_STATUS_META[trip.status].badgeCls}`}
                                >
                                  {trip.bookingCode} · {trip.purpose}
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : calendarMode === 'week' ? (
              /* WEEK MODE */
              <div className="grid grid-cols-1 gap-2 md:grid-cols-7">
                {weekDays.map((day, idx) => {
                  const iso = toIsoDate(day);
                  const dayTrips = bookings.filter((b) => overlapsDay(b.startTime, b.endTime, iso));
                  const isToday = iso === todayIso;
                  return (
                    <div
                      key={iso}
                      className={`flex min-h-[220px] flex-col rounded border ${
                        isToday
                          ? 'border-[#1D4E89] bg-blue-50/40 dark:border-blue-500 dark:bg-blue-950/30'
                          : 'border-[#CFD6DF] bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between border-b border-[#CFD6DF] bg-[#F1F4F8] px-2.5 py-1.5 text-xs">
                        <span className="font-bold text-slate-700">
                          {locale === 'en' ? WEEKDAY_HEADERS[idx].en : WEEKDAY_HEADERS[idx].vi}{' '}
                          {formatDateVN(day).slice(0, 5)}
                        </span>
                        {canCreate && (
                          <button
                            type="button"
                            onClick={() => openNewBooking(iso)}
                            aria-label={tr('Đặt xe ngày này', 'Book this day')}
                            className="rounded border border-[#CFD6DF] bg-white px-1 text-[10px] font-bold text-[#1D4E89] hover:bg-[#E6EEF8]"
                          >
                            +
                          </button>
                        )}
                      </div>
                      <div className="flex-1 space-y-1.5 p-2">
                        {dayTrips.length === 0 ? (
                          <p className="py-4 text-center text-[11px] text-slate-400">—</p>
                        ) : (
                          dayTrips.map((trip) => (
                            <button
                              key={trip.id}
                              type="button"
                              onClick={() => setQuickViewBooking(trip)}
                              className={`block w-full rounded border px-2 py-1.5 text-left text-[11px] ${CAR_BOOKING_STATUS_META[trip.status].barCls}`}
                            >
                              <p className="truncate font-mono text-[10px] font-bold">
                                {trip.vehiclePlateNumber ?? trip.bookingCode}
                              </p>
                              <p className="truncate font-semibold">{trip.purpose}</p>
                              <p className="truncate text-[10px] opacity-80">{trip.destination}</p>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* MONTH MODE */
              <div className="overflow-hidden rounded border border-[#CFD6DF]">
                <div className="grid grid-cols-7 border-b border-[#CFD6DF] bg-[#F1F4F8] text-center text-[11px] font-bold text-slate-700">
                  {WEEKDAY_HEADERS.map((w) => (
                    <div key={w.en} className="border-r border-[#CFD6DF] py-1.5 last:border-r-0">
                      {locale === 'en' ? w.en : w.vi}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7">
                  {monthDays.map((day) => {
                    const iso = toIsoDate(day);
                    const inMonth = day.getMonth() === anchorDate.getMonth();
                    const isToday = iso === todayIso;
                    const dayTrips = bookings.filter((b) => overlapsDay(b.startTime, b.endTime, iso));

                    return (
                      <div
                        key={iso}
                        className={`min-h-[96px] border-r border-b border-[#E2E7EE] p-1.5 ${
                          !inMonth
                            ? 'bg-[#F8F9FB] text-slate-400'
                            : isToday
                              ? 'bg-blue-50/50 dark:bg-blue-950/35'
                              : 'bg-white'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between">
                          <span
                            className={`font-mono text-[11px] font-bold ${
                              isToday ? 'rounded bg-[#1D4E89] px-1.5 text-white' : ''
                            }`}
                          >
                            {day.getDate()}
                          </span>
                          {canCreate && inMonth && (
                            <button
                              type="button"
                              onClick={() => openNewBooking(iso)}
                              aria-label={tr(`Đặt xe ngày ${iso}`, `Book on ${iso}`)}
                              className="text-[11px] font-bold text-slate-400 hover:text-[#1D4E89]"
                            >
                              +
                            </button>
                          )}
                        </div>
                        <div className="space-y-1">
                          {dayTrips.slice(0, 3).map((trip) => (
                            <button
                              key={trip.id}
                              type="button"
                              onClick={() => setQuickViewBooking(trip)}
                              className={`block w-full truncate rounded border px-1.5 py-0.5 text-left text-[10px] font-semibold ${CAR_BOOKING_STATUS_META[trip.status].barCls}`}
                            >
                              {trip.vehiclePlateNumber ?? trip.bookingCode} · {trip.purpose}
                            </button>
                          ))}
                          {dayTrips.length > 3 && (
                            <button
                              type="button"
                              onClick={() => {
                                setAnchorDate(day);
                                setCalendarMode('day');
                              }}
                              className="text-[10px] font-bold text-[#1D4E89] hover:underline"
                            >
                              +{dayTrips.length - 3} {tr('chuyến khác', 'more')}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2 & 3: BOOKINGS LIST & DISPATCH QUEUE / MY BOOKINGS */}
        {(activeTab === 'bookings' || activeTab === 'mine') && (
          <div className="space-y-3 p-4">
            {/* Compact Filter Toolbar */}
            <div className="grid grid-cols-1 gap-2 md:grid-cols-7">
              <div className="relative md:col-span-2">
                <IconSearch
                  size={14}
                  className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="cb-search"
                  name="search"
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={tr('Tìm mã phiếu, mục đích, điểm đến, biển số...', 'Search code, purpose, destination, plate...')}
                  className="w-full rounded border border-[#BFC8D4] bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-900"
                />
              </div>

              <select
                id="cb-filter-status"
                name="statusFilter"
                aria-label={tr('Lọc trạng thái', 'Filter status')}
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPendingDispatchOnly(false);
                  setPage(1);
                }}
                className="rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="">{tr('Tất cả trạng thái', 'All Statuses')}</option>
                {(Object.keys(CAR_BOOKING_STATUS_META) as CarBookingStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {locale === 'en' ? CAR_BOOKING_STATUS_META[s].en : CAR_BOOKING_STATUS_META[s].vi}
                  </option>
                ))}
              </select>

              <select
                id="cb-filter-scope"
                name="scopeFilter"
                aria-label={tr('Lọc phạm vi chuyến', 'Filter scope')}
                value={scopeFilter}
                onChange={(e) => {
                  setScopeFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="">{tr('Tất cả phạm vi', 'All Scopes')}</option>
                {(Object.keys(TRIP_SCOPE_LABELS) as CarTripScope[]).map((k) => (
                  <option key={k} value={k}>
                    {locale === 'en' ? TRIP_SCOPE_LABELS[k].en : TRIP_SCOPE_LABELS[k].vi}
                  </option>
                ))}
              </select>

              <select
                id="cb-filter-vehicle"
                name="vehicleFilter"
                aria-label={tr('Lọc phương tiện', 'Filter vehicle')}
                value={vehicleFilter}
                onChange={(e) => {
                  setVehicleFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="">{tr('Tất cả xe', 'All Vehicles')}</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plateNumber}
                  </option>
                ))}
              </select>

              <input
                id="cb-filter-from"
                name="fromDate"
                type="date"
                aria-label={tr('Từ ngày', 'From date')}
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-800"
              />

              <input
                id="cb-filter-to"
                name="toDate"
                type="date"
                aria-label={tr('Đến ngày', 'To date')}
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="rounded border border-[#BFC8D4] bg-white px-2 py-1.5 text-xs text-slate-800"
              />
            </div>

            {activeTab === 'bookings' && canDispatch && (
              <div className="flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-2 font-semibold text-[#1D4E89]">
                  <input
                    id="cb-pending-dispatch"
                    name="pendingDispatchOnly"
                    type="checkbox"
                    checked={pendingDispatchOnly}
                    onChange={(e) => {
                      setPendingDispatchOnly(e.target.checked);
                      if (e.target.checked) setStatusFilter('');
                      setPage(1);
                    }}
                  />
                  <span>{tr('Chỉ hiện phiếu Đã duyệt đang chờ điều phối xe', 'Show Approved tickets awaiting vehicle dispatch only')}</span>
                </label>
              </div>
            )}

            {viewState === 'loading' ? (
              <SkeletonTable rows={6} columns={8} />
            ) : bookings.length === 0 ? (
              <div className="rounded border border-dashed border-[#CFD6DF] bg-[#F8F9FB] px-6 py-10 text-center text-xs text-slate-500">
                <p>{tr('Không có phiếu đặt xe nào phù hợp với bộ lọc.', 'No car bookings match your criteria.')}</p>
                {canCreate && (
                  <button
                    type="button"
                    onClick={() => openNewBooking()}
                    className="mt-3 inline-flex items-center gap-1.5 rounded bg-[#1D4E89] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#163D6B]"
                  >
                    <IconPlus size={14} />
                    <span>{tr('Tạo phiếu đặt xe đầu tiên', 'Create Car Booking')}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto rounded border border-[#CFD6DF]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-[#CFD6DF] bg-[#F1F4F8] text-[11px] font-bold text-slate-700 uppercase">
                    <tr>
                      <th className="px-2.5 py-2">{tr('Mã phiếu', 'Code')}</th>
                      <th className="px-2.5 py-2">{tr('Hành trình & Mục đích', 'Route & Purpose')}</th>
                      <th className="px-2.5 py-2">{tr('Thời gian đi – về', 'Schedule')}</th>
                      <th className="px-2.5 py-2">{tr('Người đặt', 'Requester')}</th>
                      <th className="px-2.5 py-2">{tr('Xe & Tài xế', 'Vehicle & Driver')}</th>
                      <th className="px-2.5 py-2">{tr('Trạng thái', 'Status')}</th>
                      <th className="px-2.5 py-2 text-right">{tr('Km / Chi phí', 'Km / Cost')}</th>
                      <th className="px-2.5 py-2 text-right">{tr('Thao tác', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {bookings.map((b) => {
                      const st = CAR_BOOKING_STATUS_META[b.status];
                      return (
                        <tr key={b.id}>
                          <td className="whitespace-nowrap px-2.5 py-2 align-top">
                            <Link
                              href={`/services/car-booking/${b.id}`}
                              className="font-mono font-bold text-[#1D4E89] hover:underline"
                            >
                              {b.bookingCode}
                            </Link>
                            <p className="mt-0.5 text-[10px] text-slate-500">
                              {locale === 'en' ? TRIP_SCOPE_LABELS[b.tripScope].en : TRIP_SCOPE_LABELS[b.tripScope].vi}
                            </p>
                          </td>
                          <td className="max-w-[230px] px-2.5 py-2 align-top">
                            <p className="truncate font-semibold text-slate-900" title={b.purpose}>
                              {b.purpose}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-slate-600" title={`${b.pickupLocation} → ${b.destination}`}>
                              {b.pickupLocation} → {b.destination}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 align-top font-mono text-[11px] text-slate-700">
                            <p>{formatDateTimeVN(b.startTime)}</p>
                            <p className="text-slate-500">{formatDateTimeVN(b.endTime)}</p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 align-top">
                            <p className="font-semibold text-slate-900">{b.requesterName}</p>
                            <p className="text-[11px] text-slate-500">
                              {b.passengerCount} {tr('khách', 'pax')}
                              {b.departmentName ? ` · ${ln(b.departmentName, b.departmentNameEn)}` : ''}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 align-top">
                            {b.vehiclePlateNumber ? (
                              <>
                                <p className="font-mono font-bold text-[#1D4E89]">{b.vehiclePlateNumber}</p>
                                <p className="text-[11px] text-slate-600">
                                  {b.driveMode === 'SELF_DRIVE'
                                    ? tr('Tự lái', 'Self-Drive')
                                    : b.driverName ?? tr('Chưa gán tài xế', 'No driver')}
                                </p>
                              </>
                            ) : (
                              <span className="text-[11px] text-slate-400 italic">
                                {tr('Chưa điều xe', 'Unassigned')}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 align-top">
                            <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold ${st.badgeCls}`}>
                              <span className={`h-1.5 w-1.5 rounded-full ${st.dotCls}`} />
                              {locale === 'en' ? st.en : st.vi}
                            </span>
                            {b.serviceRating && (
                              <p className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-600">
                                <IconStarFilled size={11} /> {b.serviceRating}/5
                              </p>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right align-top font-mono text-[11px]">
                            <p className="font-semibold text-slate-900">
                              {b.actualDistanceKm !== null ? `${b.actualDistanceKm.toLocaleString('vi-VN')} km` : '—'}
                            </p>
                            <p className="text-slate-600">{b.totalCost > 0 ? formatVND(b.totalCost) : '—'}</p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right align-top">
                            <div className="inline-flex items-center gap-1">
                              <Link
                                href={`/services/car-booking/${b.id}`}
                                title={tr('Xem hồ sơ chi tiết', 'View dossier')}
                                className="rounded border border-[#CFD6DF] bg-white p-1 text-slate-700 hover:bg-slate-100"
                              >
                                <IconEye size={14} />
                              </Link>
                              {b.canDispatch && (
                                <button
                                  type="button"
                                  onClick={() => setDispatchingBooking(b)}
                                  title={tr('Điều xe & Tài xế', 'Dispatch vehicle & driver')}
                                  className="rounded border border-[#BDD2EC] bg-[#E6EEF8] p-1 text-[#1D4E89] hover:bg-blue-100"
                                >
                                  <IconSteeringWheel size={14} />
                                </button>
                              )}
                              {(b.canStart || b.canComplete) && (
                                <button
                                  type="button"
                                  onClick={() => setOperatingBooking(b)}
                                  title={b.canStart ? tr('Xác nhận xuất phát', 'Start trip') : tr('Chốt hoàn thành', 'Complete trip')}
                                  className="rounded border border-emerald-300 bg-emerald-50 p-1 text-emerald-700 hover:bg-emerald-100"
                                >
                                  <IconGauge size={14} />
                                </button>
                              )}
                              {canExport && (
                                <a
                                  href={`/api/v1/car-booking/bookings/${b.id}/pdf`}
                                  title={tr('Tải Lệnh điều xe PDF', 'Download Dispatch PDF')}
                                  className="rounded border border-[#CFD6DF] bg-white p-1 text-rose-600 hover:bg-rose-50"
                                >
                                  <IconFileTypePdf size={14} />
                                </a>
                              )}
                              {b.canCancel && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCancellingBooking(b);
                                    setCancelReason('');
                                  }}
                                  title={tr('Hủy chuyến đi', 'Cancel trip')}
                                  className="rounded border border-rose-200 bg-white p-1 text-rose-600 hover:bg-rose-50"
                                >
                                  <IconX size={14} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination */}
            {bookingsMeta && bookingsMeta.totalPages > 1 && (
              <div className="flex items-center justify-between pt-1 text-xs text-slate-600">
                <span>
                  {tr(
                    `Trang ${bookingsMeta.page} / ${bookingsMeta.totalPages} (${bookingsMeta.total} phiếu)`,
                    `Page ${bookingsMeta.page} of ${bookingsMeta.totalPages} (${bookingsMeta.total} items)`,
                  )}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-[#CFD6DF] bg-white px-2.5 py-1 font-semibold disabled:opacity-40"
                  >
                    {tr('Trước', 'Prev')}
                  </button>
                  <button
                    type="button"
                    disabled={page >= bookingsMeta.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded border border-[#CFD6DF] bg-white px-2.5 py-1 font-semibold disabled:opacity-40"
                  >
                    {tr('Sau', 'Next')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: FLEET VEHICLES & MAINTENANCE */}
        {activeTab === 'vehicles' && (
          <div className="space-y-3 p-4">
            <div className="relative max-w-sm">
              <IconSearch
                size={14}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
              />
              <input
                id="veh-search"
                name="vehicleSearch"
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={tr('Tìm biển số, tên xe, hãng xe...', 'Search plate, name, brand...')}
                className="w-full rounded border border-[#BFC8D4] bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-900"
              />
            </div>

            {viewState === 'loading' ? (
              <SkeletonTable rows={5} columns={8} />
            ) : vehicles.length === 0 ? (
              <div className="rounded border border-dashed border-[#CFD6DF] bg-[#F8F9FB] px-6 py-10 text-center text-xs text-slate-500">
                {tr('Chưa có phương tiện nào trong danh mục đội xe.', 'No vehicles registered yet.')}
              </div>
            ) : (
              <div className="overflow-x-auto rounded border border-[#CFD6DF]">
                <table className="w-full min-w-[960px] border-collapse text-left text-xs">
                  <thead className="border-b border-[#CFD6DF] bg-[#F1F4F8] text-[11px] font-bold text-slate-700 uppercase">
                    <tr>
                      <th className="px-3 py-2">{tr('Biển số & Xe', 'Plate & Vehicle')}</th>
                      <th className="px-3 py-2">{tr('Loại / Số chỗ / Nhiên liệu', 'Type / Seats / Fuel')}</th>
                      <th className="px-3 py-2">{tr('Tài xế mặc định', 'Default Driver')}</th>
                      <th className="px-3 py-2 text-right">{tr('Công-tơ-mét', 'Odometer')}</th>
                      <th className="px-3 py-2">{tr('Hạn Đăng kiểm / BH / Bảo dưỡng', 'Compliance & Service')}</th>
                      <th className="px-3 py-2">{tr('Trạng thái', 'Status')}</th>
                      <th className="px-3 py-2 text-right">{tr('Thao tác', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {vehicles.map((v) => {
                      const st = VEHICLE_STATUS_META[v.status];
                      const comp = COMPLIANCE_ALERT_META[v.compliance.level];
                      return (
                        <tr key={v.id}>
                          <td className="px-3 py-2 align-top">
                            <p className="font-mono font-bold text-[#1D4E89]">{v.plateNumber}</p>
                            <p className="font-semibold text-slate-900">{ln(v.name, v.nameEn)}</p>
                            <p className="text-[11px] text-slate-500">
                              {v.brand} {v.model} {v.manufactureYear ? `(${v.manufactureYear})` : ''} · {v.branchCode}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 align-top text-[11px]">
                            <p className="font-semibold text-slate-800">
                              {locale === 'en' ? VEHICLE_TYPE_LABELS[v.vehicleType].en : VEHICLE_TYPE_LABELS[v.vehicleType].vi}
                            </p>
                            <p className="text-slate-600">
                              {v.seatCapacity} {tr('chỗ khách', 'pax')} ·{' '}
                              {locale === 'en' ? FUEL_TYPE_LABELS[v.fuelType].en : FUEL_TYPE_LABELS[v.fuelType].vi}
                              {v.allowSelfDrive ? ` · ${tr('Cho tự lái', 'Self-drive OK')}` : ''}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 align-top text-[11px]">
                            <p className="font-medium text-slate-800">{v.defaultDriverName ?? '—'}</p>
                            {v.defaultDriverPhone && (
                              <p className="font-mono text-slate-500">{v.defaultDriverPhone}</p>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right align-top font-mono">
                            <p className="font-bold text-slate-900">
                              {v.currentOdometerKm.toLocaleString('vi-VN')} km
                            </p>
                            {v.nextMaintenanceKm && (
                              <p className="text-[10px] text-slate-500">
                                {tr('Kỳ tới:', 'Next:')} {v.nextMaintenanceKm.toLocaleString('vi-VN')} km
                              </p>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 align-top text-[11px]">
                            <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold ${comp.badgeCls}`}>
                              {locale === 'en' ? comp.en : comp.vi}
                            </span>
                            <p className="mt-1 font-mono text-[10px] text-slate-600">
                              {tr('ĐK:', 'Reg:')} {v.registrationExpiryDate ? formatDateVN(v.registrationExpiryDate) : '—'} ·{' '}
                              {tr('BH:', 'Ins:')} {v.insuranceExpiryDate ? formatDateVN(v.insuranceExpiryDate) : '—'}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 align-top">
                            <span className={`inline-block rounded border px-2 py-0.5 text-[10px] font-bold ${st.badgeCls}`}>
                              {locale === 'en' ? st.en : st.vi}
                            </span>
                            <p className="mt-1 text-[10px] text-slate-500">
                              {v.upcomingTripsCount} {tr('chuyến sắp tới', 'active trips')}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right align-top">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setMaintenanceVehicle(v)}
                                title={tr('Sổ bảo dưỡng & đăng kiểm', 'Maintenance log')}
                                className="rounded border border-[#CFD6DF] bg-white p-1 text-slate-700 hover:bg-slate-100"
                              >
                                <IconTool size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setHistoryTarget({
                                    entityType: 'company_vehicles',
                                    entityId: String(v.id),
                                    entityCode: v.plateNumber,
                                    entityLabel: v.name,
                                  })
                                }
                                title={tr('Lịch sử phiên bản', 'Version history')}
                                className="rounded border border-[#CFD6DF] bg-white p-1 text-slate-700 hover:bg-slate-100"
                              >
                                <IconHistory size={14} />
                              </button>
                              {canManage && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingVehicle(v);
                                      setIsVehicleModalOpen(true);
                                    }}
                                    title={tr('Chỉnh sửa xe', 'Edit vehicle')}
                                    className="rounded border border-[#CFD6DF] bg-white p-1 text-[#1D4E89] hover:bg-[#E6EEF8]"
                                  >
                                    <IconEdit size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeletingVehicle(v)}
                                    title={tr('Lưu trữ xe', 'Archive vehicle')}
                                    className="rounded border border-rose-200 bg-white p-1 text-rose-600 hover:bg-rose-50"
                                  >
                                    <IconTrash size={14} />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: DRIVERS */}
        {activeTab === 'drivers' && (
          <div className="space-y-3 p-4">
            <div className="relative max-w-sm">
              <IconSearch
                size={14}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
              />
              <input
                id="drv-search"
                name="driverSearch"
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={tr('Tìm mã, họ tên, SĐT, số GPLX...', 'Search code, name, phone, license...')}
                className="w-full rounded border border-[#BFC8D4] bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-900"
              />
            </div>

            {viewState === 'loading' ? (
              <SkeletonTable rows={4} columns={7} />
            ) : drivers.length === 0 ? (
              <div className="rounded border border-dashed border-[#CFD6DF] bg-[#F8F9FB] px-6 py-10 text-center text-xs text-slate-500">
                {tr('Chưa có hồ sơ tài xế nào.', 'No drivers registered yet.')}
              </div>
            ) : (
              <div className="overflow-x-auto rounded border border-[#CFD6DF]">
                <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                  <thead className="border-b border-[#CFD6DF] bg-[#F1F4F8] text-[11px] font-bold text-slate-700 uppercase">
                    <tr>
                      <th className="px-3 py-2">{tr('Mã & Họ tên', 'Code & Name')}</th>
                      <th className="px-3 py-2">{tr('Số điện thoại', 'Phone')}</th>
                      <th className="px-3 py-2">{tr('Giấy phép lái xe', 'Driver License')}</th>
                      <th className="px-3 py-2">{tr('Hạn GPLX', 'License Expiry')}</th>
                      <th className="px-3 py-2 text-right">{tr('Chuyến tháng này', 'Month Trips')}</th>
                      <th className="px-3 py-2">{tr('Trạng thái', 'Status')}</th>
                      <th className="px-3 py-2 text-right">{tr('Thao tác', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {drivers.map((d) => {
                      const st = DRIVER_STATUS_META[d.status];
                      const comp = COMPLIANCE_ALERT_META[d.compliance.level];
                      return (
                        <tr key={d.id}>
                          <td className="px-3 py-2 align-top">
                            <p className="font-mono text-[11px] font-bold text-[#1D4E89]">{d.driverCode}</p>
                            <p className="font-semibold text-slate-900">{d.fullName}</p>
                            <p className="text-[11px] text-slate-500">{d.branchCode}</p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 align-top font-mono text-slate-800">
                            {d.phone}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 align-top font-mono text-[11px]">
                            <span className="rounded border border-[#CFD6DF] bg-[#F8F9FB] px-1.5 py-0.5 font-bold text-slate-800">
                              {d.licenseClass}
                            </span>{' '}
                            <span className="text-slate-700">{d.licenseNumber}</span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 align-top">
                            <span className="font-mono text-[11px] text-slate-800">
                              {formatDateVN(d.licenseExpiryDate)}
                            </span>
                            <div className="mt-0.5">
                              <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold ${comp.badgeCls}`}>
                                {locale === 'en' ? comp.en : comp.vi}
                              </span>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right align-top font-mono font-bold text-slate-900">
                            {d.monthTripsCount}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 align-top">
                            <span className={`inline-block rounded border px-2 py-0.5 text-[10px] font-bold ${st.badgeCls}`}>
                              {locale === 'en' ? st.en : st.vi}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right align-top">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setHistoryTarget({
                                    entityType: 'company_drivers',
                                    entityId: String(d.id),
                                    entityCode: d.driverCode,
                                    entityLabel: d.fullName,
                                  })
                                }
                                title={tr('Lịch sử phiên bản', 'Version history')}
                                className="rounded border border-[#CFD6DF] bg-white p-1 text-slate-700 hover:bg-slate-100"
                              >
                                <IconHistory size={14} />
                              </button>
                              {canManage && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingDriver(d);
                                      setIsDriverModalOpen(true);
                                    }}
                                    title={tr('Chỉnh sửa tài xế', 'Edit driver')}
                                    className="rounded border border-[#CFD6DF] bg-white p-1 text-[#1D4E89] hover:bg-[#E6EEF8]"
                                  >
                                    <IconEdit size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeletingDriver(d)}
                                    title={tr('Lưu trữ tài xế', 'Archive driver')}
                                    className="rounded border border-rose-200 bg-white p-1 text-rose-600 hover:bg-rose-50"
                                  >
                                    <IconTrash size={14} />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Conditional Lazy-Loaded Modals */}
      {isBookingModalOpen && (
        <CarBookingFormModal
          key={editingBooking?.id ?? `new-${presetDate ?? ''}-${presetVehicleId ?? ''}`}
          isOpen={isBookingModalOpen}
          onClose={() => setIsBookingModalOpen(false)}
          onSaved={triggerReload}
          branches={branches}
          defaultBranchId={branchFilter ? Number(branchFilter) : selectedBranchId}
          canDispatch={canDispatch}
          editingBooking={editingBooking}
          presetDate={presetDate}
          presetVehicleId={presetVehicleId}
        />
      )}

      {quickViewBooking && (
        <CarBookingQuickViewModal
          key={quickViewBooking.id}
          booking={quickViewBooking}
          canExport={canExport}
          onClose={() => setQuickViewBooking(null)}
          onDispatch={(b) => {
            setQuickViewBooking(null);
            setDispatchingBooking(b);
          }}
          onStartOrComplete={(b) => {
            setQuickViewBooking(null);
            setOperatingBooking(b);
          }}
          onOpenHistory={(b) => {
            setQuickViewBooking(null);
            setHistoryTarget({
              entityType: 'car_bookings',
              entityId: String(b.id),
              entityCode: b.bookingCode,
              entityLabel: b.purpose,
            });
          }}
        />
      )}

      {dispatchingBooking && (
        <CarDispatchModal
          key={`${dispatchingBooking.id}-${dispatchingBooking.status}`}
          booking={dispatchingBooking}
          onClose={() => setDispatchingBooking(null)}
          onDispatched={triggerReload}
        />
      )}

      {operatingBooking && (
        <TripStartCompleteModal
          key={`${operatingBooking.id}-${operatingBooking.status}`}
          booking={operatingBooking}
          onClose={() => setOperatingBooking(null)}
          onUpdated={triggerReload}
        />
      )}

      {isVehicleModalOpen && (
        <VehicleFormModal
          key={editingVehicle?.id ?? 'new-vehicle'}
          isOpen={isVehicleModalOpen}
          onClose={() => setIsVehicleModalOpen(false)}
          onSaved={triggerReload}
          branches={branches}
          drivers={drivers}
          defaultBranchId={branchFilter ? Number(branchFilter) : selectedBranchId}
          editingVehicle={editingVehicle}
        />
      )}

      {maintenanceVehicle && (
        <VehicleMaintenanceModal
          key={maintenanceVehicle.id}
          vehicle={maintenanceVehicle}
          canManage={canManage}
          onClose={() => setMaintenanceVehicle(null)}
          onLogged={triggerReload}
        />
      )}

      {isDriverModalOpen && (
        <DriverFormModal
          key={editingDriver?.id ?? 'new-driver'}
          isOpen={isDriverModalOpen}
          onClose={() => setIsDriverModalOpen(false)}
          onSaved={triggerReload}
          branches={branches}
          defaultBranchId={branchFilter ? Number(branchFilter) : selectedBranchId}
          editingDriver={editingDriver}
        />
      )}

      {historyTarget && (
        <EntityVersionHistoryDrawer
          isOpen={Boolean(historyTarget)}
          onClose={() => setHistoryTarget(null)}
          entityType={historyTarget.entityType}
          entityId={historyTarget.entityId}
          title={
            historyTarget.entityCode
              ? `${historyTarget.entityCode}${historyTarget.entityLabel ? ` — ${historyTarget.entityLabel}` : ''}`
              : historyTarget.entityLabel
          }
        />
      )}

      {/* Cancel Booking Dialog */}
      {cancellingBooking && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cb-cancel-title"
        >
          <div className="w-full max-w-md overflow-hidden rounded border border-[#CFD6DF] bg-white">
            <div className="border-b border-[#CFD6DF] bg-[#F8F9FB] px-4 py-3">
              <h3 id="cb-cancel-title" className="text-sm font-bold text-slate-900">
                {tr(`Hủy phiếu đặt xe ${cancellingBooking.bookingCode}`, `Cancel Booking ${cancellingBooking.bookingCode}`)}
              </h3>
            </div>
            <div className="space-y-3 p-4 text-xs">
              <p className="text-slate-600">
                {tr(
                  'Phiếu sẽ chuyển sang trạng thái Đã hủy (không xóa dữ liệu) và giải phóng ngay lịch xe / tài xế.',
                  'The booking will be marked Cancelled (immutable record) and release vehicle/driver schedule immediately.',
                )}
              </p>
              <div>
                <label htmlFor="cb-cancel-reason" className="mb-1 block text-[11px] font-semibold text-slate-700">
                  {tr('Lý do hủy chuyến (tối thiểu 5 ký tự) *', 'Cancellation Reason (min 5 chars) *')}
                </label>
                <textarea
                  id="cb-cancel-reason"
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="w-full rounded border border-[#BFC8D4] bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCancellingBooking(null)}
                  className="rounded border border-[#CFD6DF] bg-white px-3 py-1.5 font-semibold text-slate-700"
                >
                  {tr('Đóng', 'Close')}
                </button>
                <button
                  type="button"
                  disabled={cancelReason.trim().length < 5 || isCancelling}
                  onClick={() => void handleConfirmCancel()}
                  className="rounded bg-rose-600 px-3.5 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {tr('Xác nhận hủy chuyến', 'Confirm Cancel')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deletingVehicle)}
        title={tr('Lưu trữ phương tiện', 'Archive Vehicle')}
        description={tr(
          `Xác nhận chuyển xe "${deletingVehicle?.plateNumber ?? ''}" sang trạng thái ngưng hoạt động?`,
          `Archive vehicle "${deletingVehicle?.plateNumber ?? ''}"?`,
        )}
        confirmLabel={tr('Lưu trữ', 'Archive')}
        cancelLabel={tr('Hủy', 'Cancel')}
        variant="danger"
        onConfirm={() => void handleDeleteVehicle()}
        onCancel={() => setDeletingVehicle(null)}
      />

      <ConfirmModal
        isOpen={Boolean(deletingDriver)}
        title={tr('Lưu trữ hồ sơ tài xế', 'Archive Driver')}
        description={tr(
          `Xác nhận chuyển tài xế "${deletingDriver?.fullName ?? ''}" sang trạng thái ngưng hoạt động?`,
          `Archive driver "${deletingDriver?.fullName ?? ''}"?`,
        )}
        confirmLabel={tr('Lưu trữ', 'Archive')}
        cancelLabel={tr('Hủy', 'Cancel')}
        variant="danger"
        onConfirm={() => void handleDeleteDriver()}
        onCancel={() => setDeletingDriver(null)}
      />
    </div>
  );
}
