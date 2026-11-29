'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  IconCheck,
  IconChevronDown,
  IconLoader2,
  IconSearch,
  IconUser,
  IconUserPlus,
  IconX,
} from '@tabler/icons-react';
import {
  filterPeopleOptions,
  formatPeopleNameList,
  getPersonInitials,
  normalizePersonSearchText,
  parsePeopleNameList,
  splitHighlightSegments,
} from '@/lib/portable/people-picker-utils';
import type { PeopleLookupEntity, PeopleLookupItem } from '@/modules/users/people-lookup.service';
import { fetchCachedJson } from '@/shared/client/reference-cache';
import { useI18n } from '@/shared/i18n/I18nContext';

export interface PeoplePickerPerson {
  /** Numeric identifier matching the field's target ID (userId, employeeId, or driverId) */
  id: number;
  userId?: number | null;
  employeeId?: number | null;
  code?: string | null;
  fullName: string;
  email?: string | null;
  subtitle?: string | null;
  department?: string | null;
  branch?: string | null;
  badge?: string | null;
  badgeTone?: 'neutral' | 'success' | 'warning' | 'danger';
  disabled?: boolean;
  disabledReason?: string | null;
}

interface LookupApiResponse {
  success: boolean;
  data: PeopleLookupItem[];
}

interface DropdownRect {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

const LOOKUP_CACHE_TTL_MS = 30_000;
const SEARCH_DEBOUNCE_MS = 180;
const DEFAULT_DROPDOWN_MAX_HEIGHT = 280;

function mapLookupItemToPerson(
  item: PeopleLookupItem,
  entity: PeopleLookupEntity,
  locale: 'vi' | 'en',
): PeoplePickerPerson | null {
  const numericId =
    entity === 'employee'
      ? item.employeeId
      : entity === 'user'
        ? item.userId
        : (item.userId ?? item.employeeId);

  if (numericId === null || numericId === undefined) return null;

  const dept = locale === 'en' ? (item.departmentNameEn ?? item.departmentName) : item.departmentName;
  const pos = locale === 'en' ? (item.positionNameEn ?? item.positionName) : item.positionName;
  const branch = locale === 'en' ? (item.branchNameEn ?? item.branchName) : item.branchName;

  const subtitleParts = [pos, dept].filter(Boolean);

  return {
    id: numericId,
    userId: item.userId,
    employeeId: item.employeeId,
    code: item.employeeCode,
    fullName: item.fullName,
    email: item.email,
    subtitle: subtitleParts.length > 0 ? subtitleParts.join(' · ') : null,
    department: dept,
    branch,
  };
}

function buildLookupUrl(params: {
  entity: PeopleLookupEntity;
  q?: string;
  ids?: number[];
  excludeIds?: number[];
  branchId?: number | null;
  departmentId?: number | null;
  includeInactive?: boolean;
  limit?: number;
}): string {
  const sp = new URLSearchParams();
  sp.set('entity', params.entity);
  if (params.q && params.q.trim().length > 0) sp.set('q', params.q.trim());
  if (params.ids && params.ids.length > 0) sp.set('ids', params.ids.join(','));
  if (params.excludeIds && params.excludeIds.length > 0) {
    sp.set('excludeIds', params.excludeIds.join(','));
  }
  if (params.branchId) sp.set('branchId', String(params.branchId));
  if (params.departmentId) sp.set('departmentId', String(params.departmentId));
  if (params.includeInactive) sp.set('includeInactive', 'true');
  sp.set('limit', String(params.limit ?? 15));
  return `/api/v1/core/people/lookup?${sp.toString()}`;
}

function HighlightText({ text, query }: { text: string; query: string }) {
  const segments = useMemo(() => splitHighlightSegments(text, query), [text, query]);
  return (
    <>
      {segments.map((seg, idx) =>
        seg.match ? (
          <mark
            key={idx}
            className="rounded-xs bg-[#DBEAFE] px-0.5 font-semibold text-[#0F2F57] dark:bg-[#1E3A5F] dark:text-[#BAE6FD]"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={idx}>{seg.text}</span>
        ),
      )}
    </>
  );
}

function badgeToneClasses(tone: PeoplePickerPerson['badgeTone']): string {
  switch (tone) {
    case 'success':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'warning':
      return 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
    case 'danger':
      return 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300';
    default:
      return 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
  }
}

function formatPersonTooltip(person: PeoplePickerPerson): string {
  return [person.fullName, person.code, person.email, person.subtitle, person.branch]
    .filter(Boolean)
    .join(' • ');
}

function useDropdownPosition(
  anchorRef: React.RefObject<HTMLDivElement | null>,
  isOpen: boolean,
): DropdownRect | null {
  const [rect, setRect] = useState<DropdownRect | null>(null);

  const recompute = useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const spaceBelow = viewportH - box.bottom - 10;
    const spaceAbove = box.top - 10;
    const preferTop = spaceBelow < 210 && spaceAbove > spaceBelow;
    const available = Math.max(150, Math.min(DEFAULT_DROPDOWN_MAX_HEIGHT, preferTop ? spaceAbove : spaceBelow));
    const width = Math.max(box.width, 280);
    const clampedLeft = Math.max(8, Math.min(box.left, viewportW - width - 8));

    setRect({
      top: preferTop ? box.top - 4 : box.bottom + 4,
      left: clampedLeft,
      width,
      maxHeight: available,
      placement: preferTop ? 'top' : 'bottom',
    });
  }, [anchorRef]);

  useEffect(() => {
    if (!isOpen) return;
    const rafId = window.requestAnimationFrame(recompute);
    const handleScrollOrResize = () => recompute();
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    const el = anchorRef.current;
    let resizeObserver: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => recompute());
      resizeObserver.observe(el);
    }
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      resizeObserver?.disconnect();
    };
  }, [isOpen, recompute, anchorRef]);

  return isOpen ? rect : null;
}

function useRemotePeopleSearch(params: {
  enabled: boolean;
  isOpen: boolean;
  query: string;
  entity: PeopleLookupEntity;
  branchId?: number | null;
  departmentId?: number | null;
  excludeIds?: number[];
  includeInactive?: boolean;
  limit?: number;
  locale: 'vi' | 'en';
}) {
  const {
    enabled,
    isOpen,
    query,
    entity,
    branchId,
    departmentId,
    excludeIds,
    includeInactive,
    limit = 15,
    locale,
  } = params;

  const [results, setResults] = useState<PeoplePickerPerson[]>([]);
  const [loadedQuery, setLoadedQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const seqRef = useRef(0);
  const excludeKey = excludeIds?.join(',') ?? '';

  useEffect(() => {
    if (!enabled || !isOpen) return;
    let active = true;
    const seq = ++seqRef.current;
    const delay = query.trim().length === 0 ? 0 : SEARCH_DEBOUNCE_MS;

    const timer = window.setTimeout(async () => {
      if (!active) return;
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const parsedExclude = excludeKey
          ? excludeKey.split(',').map((s) => Number(s)).filter((n) => Number.isInteger(n) && n > 0)
          : undefined;
        const url = buildLookupUrl({
          entity,
          q: query,
          excludeIds: parsedExclude,
          branchId,
          departmentId,
          includeInactive,
          limit,
        });
        const json = await fetchCachedJson<LookupApiResponse>(url, { ttlMs: LOOKUP_CACHE_TTL_MS });
        if (!active || seq !== seqRef.current) return;
        const mapped = (json.data ?? [])
          .map((item) => mapLookupItemToPerson(item, entity, locale))
          .filter((p): p is PeoplePickerPerson => p !== null);
        setResults(mapped);
        setLoadedQuery(query.trim());
      } catch (err) {
        if (!active || seq !== seqRef.current) return;
        setErrorMessage(err instanceof Error ? err.message : 'Lookup failed');
        setResults([]);
        setLoadedQuery(query.trim());
      } finally {
        if (active && seq === seqRef.current) {
          setIsLoading(false);
        }
      }
    }, delay);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    enabled,
    isOpen,
    query,
    entity,
    branchId,
    departmentId,
    excludeKey,
    includeInactive,
    limit,
    locale,
  ]);

  const isQueryStale = query.trim() !== loadedQuery;
  return { results, isLoading, errorMessage, isQueryStale };
}

function useHydratedPeopleMap(params: {
  enabled: boolean;
  selectedIds: number[];
  entity: 'user' | 'employee';
  seedPeople: PeoplePickerPerson[];
  locale: 'vi' | 'en';
}) {
  const { enabled, selectedIds, entity, seedPeople, locale } = params;
  const [fetchedMap, setFetchedMap] = useState<Record<number, PeoplePickerPerson>>({});

  const seedMap = useMemo(() => {
    const map: Record<number, PeoplePickerPerson> = {};
    for (const p of seedPeople) {
      map[p.id] = p;
    }
    return map;
  }, [seedPeople]);

  const missingIdsKey = useMemo(() => {
    if (!enabled) return '';
    const missing = selectedIds.filter((id) => id > 0 && !seedMap[id] && !fetchedMap[id]);
    return missing.sort((a, b) => a - b).join(',');
  }, [enabled, selectedIds, seedMap, fetchedMap]);

  useEffect(() => {
    if (!enabled || !missingIdsKey) return;
    let active = true;
    const missingIds = missingIdsKey.split(',').map(Number).filter((n) => n > 0);
    const url = buildLookupUrl({
      entity,
      ids: missingIds,
      includeInactive: true,
      limit: Math.max(missingIds.length, 15),
    });

    fetchCachedJson<LookupApiResponse>(url, { ttlMs: LOOKUP_CACHE_TTL_MS })
      .then((json) => {
        if (!active) return;
        const mapped: Record<number, PeoplePickerPerson> = {};
        for (const item of json.data ?? []) {
          const person = mapLookupItemToPerson(item, entity, locale);
          if (person) {
            mapped[person.id] = person;
          }
        }
        if (Object.keys(mapped).length > 0) {
          setFetchedMap((prev) => ({ ...prev, ...mapped }));
        }
      })
      .catch(() => {
        // Fallback chip displays ID cleanly if hydration fails
      });

    return () => {
      active = false;
    };
  }, [enabled, missingIdsKey, entity, locale]);

  const rememberPerson = useCallback((person: PeoplePickerPerson) => {
    setFetchedMap((prev) => (prev[person.id]?.fullName === person.fullName ? prev : { ...prev, [person.id]: person }));
  }, []);

  const getPerson = useCallback(
    (id: number): PeoplePickerPerson | undefined => seedMap[id] ?? fetchedMap[id],
    [seedMap, fetchedMap],
  );

  return { getPerson, rememberPerson };
}

function PersonAvatar({
  fullName,
  size = 'md',
  isExternal = false,
}: {
  fullName: string;
  size?: 'xs' | 'md';
  isExternal?: boolean;
}) {
  const initials = getPersonInitials(fullName);
  const cls =
    size === 'xs'
      ? 'h-4 w-4 text-[9px] font-bold'
      : 'h-7 w-7 text-[11px] font-semibold';
  const tone = isExternal
    ? 'bg-slate-500 text-white dark:bg-slate-600'
    : 'bg-[#1D4E89] text-white dark:bg-[#2362A8]';
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full ${cls} ${tone}`}
    >
      {initials}
    </span>
  );
}

function SharePointDropdownPortal({
  rect,
  listboxId,
  headerLabel,
  isLoading,
  errorMessage,
  emptyLabel,
  footerHint,
  children,
  hasItems,
  onMouseDownInside,
}: {
  rect: DropdownRect | null;
  listboxId: string;
  headerLabel: string;
  isLoading: boolean;
  errorMessage: string | null;
  emptyLabel: string;
  footerHint: string;
  children: ReactNode;
  hasItems: boolean;
  onMouseDownInside?: () => void;
}) {
  if (!rect || typeof document === 'undefined') return null;

  return createPortal(
    <div
      id={listboxId}
      role="listbox"
      onMouseDown={() => onMouseDownInside?.()}
      style={{
        position: 'fixed',
        top: rect.placement === 'bottom' ? rect.top : undefined,
        bottom: rect.placement === 'top' ? window.innerHeight - rect.top : undefined,
        left: rect.left,
        width: rect.width,
        zIndex: 90,
      }}
      className="portal-precision-grid overflow-hidden rounded-sm border border-[#B8C4D4] bg-white shadow-xl dark:border-[#334155] dark:bg-[#161B22]"
    >
      <div className="flex items-center justify-between border-b border-[#E2E7EE] bg-[#F1F4F8] px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:border-[#263040] dark:bg-[#1A222D] dark:text-slate-300">
        <span className="flex items-center gap-1.5 truncate">
          <IconUser className="h-3.5 w-3.5 shrink-0 text-[#1D4E89] dark:text-[#6EA8FE]" />
          {headerLabel}
        </span>
        {isLoading && (
          <IconLoader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#1D4E89] dark:text-[#6EA8FE]" />
        )}
      </div>

      <div
        className="precision-scroll overflow-y-auto divide-y divide-[#EDF0F4] dark:divide-[#1E2632]"
        style={{ maxHeight: rect.maxHeight }}
      >
        {errorMessage ? (
          <div className="px-3 py-3 text-xs text-rose-600 dark:text-rose-400">{errorMessage}</div>
        ) : !hasItems && !isLoading ? (
          <div className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
            {emptyLabel}
          </div>
        ) : (
          children
        )}
      </div>

      <div className="border-t border-[#E2E7EE] bg-[#F8F9FB] px-2.5 py-1 text-[10px] text-slate-500 dark:border-[#263040] dark:bg-[#12171F] dark:text-slate-400">
        {footerHint}
      </div>
    </div>,
    document.body,
  );
}

function DropdownOptionRow({
  person,
  query,
  isHighlighted,
  isSelected,
  onSelect,
  onHover,
}: {
  person: PeoplePickerPerson;
  query: string;
  isHighlighted: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onHover: () => void;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isHighlighted && rowRef.current) {
      rowRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [isHighlighted]);

  const disabled = Boolean(person.disabled);

  return (
    <div
      ref={rowRef}
      role="option"
      aria-selected={isSelected}
      aria-disabled={disabled}
      onMouseEnter={onHover}
      onMouseDown={(e) => {
        e.preventDefault();
        if (!disabled) onSelect();
      }}
      className={`flex items-start gap-2.5 px-2.5 py-2 text-left transition-colors ${
        disabled
          ? 'cursor-not-allowed opacity-55'
          : isHighlighted
            ? 'cursor-pointer bg-[#EDF3FA] dark:bg-[#1D283A]'
            : 'cursor-pointer hover:bg-[#F5F8FC] dark:hover:bg-[#1A2433]'
      }`}
    >
      <div className="mt-0.5">
        <PersonAvatar fullName={person.fullName} size="md" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
            <HighlightText text={person.fullName} query={query} />
          </span>
          {person.code && (
            <span className="shrink-0 rounded-xs border border-slate-200 bg-slate-100 px-1 py-0.5 font-mono text-[10px] leading-none text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <HighlightText text={person.code} query={query} />
            </span>
          )}
          {person.badge && (
            <span
              className={`ml-auto shrink-0 rounded-xs border px-1.5 py-0.5 text-[10px] font-medium ${badgeToneClasses(
                person.badgeTone,
              )}`}
            >
              {person.badge}
            </span>
          )}
          {isSelected && (
            <IconCheck className="ml-auto h-3.5 w-3.5 shrink-0 text-[#1D4E89] dark:text-[#6EA8FE]" />
          )}
        </div>
        {(person.email || person.subtitle || person.disabledReason) && (
          <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
            {person.email && (
              <span>
                <HighlightText text={person.email} query={query} />
              </span>
            )}
            {person.email && person.subtitle && <span className="mx-1">·</span>}
            {person.subtitle && (
              <span>
                <HighlightText text={person.subtitle} query={query} />
              </span>
            )}
            {person.disabledReason && (
              <span className="ml-1.5 text-rose-600 dark:text-rose-400">
                ({person.disabledReason})
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 1. PeoplePicker — Single ID Selector (SharePoint On-Premise Style)
// ============================================================================

export interface PeoplePickerProps {
  value: number | null;
  onChange: (id: number | null, person: PeoplePickerPerson | null) => void;
  /** Target DB entity when querying /api/v1/core/people/lookup (ignored if localOptions provided) */
  entity?: 'user' | 'employee';
  /** Optional constrained pool (e.g. project members, assignable IT staff, company drivers) */
  localOptions?: PeoplePickerPerson[];
  /** Optional pre-hydrated person to display immediately before lookup resolves */
  initialPerson?: PeoplePickerPerson | null;
  branchId?: number | null;
  departmentId?: number | null;
  excludeIds?: number[];
  includeInactive?: boolean;
  placeholder?: string;
  emptyText?: string;
  clearable?: boolean;
  disabled?: boolean;
  required?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  id?: string;
  ariaLabel?: string;
}

export function PeoplePicker({
  value,
  onChange,
  entity = 'employee',
  localOptions,
  initialPerson,
  branchId,
  departmentId,
  excludeIds,
  includeInactive = false,
  placeholder,
  emptyText,
  clearable = true,
  disabled = false,
  required = false,
  size = 'md',
  className = '',
  id,
  ariaLabel,
}: PeoplePickerProps) {
  const { locale, tr } = useI18n();
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const isLocal = localOptions !== undefined;

  const seedPeople = useMemo(() => {
    const list: PeoplePickerPerson[] = [];
    if (localOptions) list.push(...localOptions);
    if (initialPerson) list.push(initialPerson);
    return list;
  }, [localOptions, initialPerson]);

  const selectedIds = useMemo(() => (value && value > 0 ? [value] : []), [value]);

  const { getPerson, rememberPerson } = useHydratedPeopleMap({
    enabled: !isLocal,
    selectedIds,
    entity,
    seedPeople,
    locale,
  });

  const remote = useRemotePeopleSearch({
    enabled: !isLocal,
    isOpen,
    query,
    entity,
    branchId,
    departmentId,
    excludeIds,
    includeInactive,
    limit: 15,
    locale,
  });

  const options = useMemo(() => {
    if (!isLocal) return remote.results;
    const excludeSet = new Set(excludeIds ?? []);
    const base = (localOptions ?? []).filter((p) => !excludeSet.has(p.id));
    return filterPeopleOptions(base, query, 25);
  }, [isLocal, localOptions, excludeIds, query, remote.results]);

  const selectedPerson = value && value > 0 ? getPerson(value) : undefined;
  const clampedActiveIndex = options.length > 0 ? Math.min(activeIndex, options.length - 1) : 0;
  const dropdownRect = useDropdownPosition(containerRef, isOpen && !disabled);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      const listboxEl = document.getElementById(listboxId);
      if (listboxEl?.contains(target)) return;
      setIsOpen(false);
      setQuery('');
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, listboxId]);

  const selectPerson = (person: PeoplePickerPerson) => {
    if (person.disabled) return;
    rememberPerson(person);
    onChange(person.id, person);
    setQuery('');
    setIsOpen(false);
  };

  const clearSelection = () => {
    if (disabled) return;
    onChange(null, null);
    setQuery('');
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(0);
      } else {
        setActiveIndex((prev) => (options.length > 0 ? (prev + 1) % options.length : 0));
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (isOpen && options.length > 0) {
        setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
      }
      return;
    }
    if (e.key === 'Enter' && isOpen) {
      e.preventDefault();
      const target = options[clampedActiveIndex];
      if (target && !target.disabled) {
        selectPerson(target);
      }
      return;
    }
    if (e.key === 'Escape') {
      setIsOpen(false);
      setQuery('');
      return;
    }
    if (e.key === 'Backspace' && query === '' && value !== null && clearable) {
      e.preventDefault();
      clearSelection();
    }
  };

  const defaultPlaceholder =
    placeholder ?? tr('Nhập tên, email hoặc mã NV để chọn...', 'Type name, email or code to pick...');
  const sizeWellCls = size === 'sm' ? 'min-h-[30px] px-2 py-0.5 text-xs' : 'min-h-[38px] px-2.5 py-1.5 text-sm';

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <div
        data-people-picker-well
        onClick={() => {
          if (disabled) return;
          setIsOpen(true);
          inputRef.current?.focus();
        }}
        className={`flex w-full flex-wrap items-center gap-1.5 rounded-sm border border-[#BFC8D4] bg-white transition-colors dark:border-[#384454] dark:bg-[#12171F] ${sizeWellCls} ${
          disabled ? 'cursor-not-allowed bg-slate-100 opacity-70 dark:bg-[#161B22]' : 'cursor-text'
        }`}
      >
        {value !== null && value > 0 && !query && (
          <span
            title={selectedPerson ? formatPersonTooltip(selectedPerson) : `#${value}`}
            className="inline-flex max-w-full items-center gap-1.5 rounded-xs border border-[#B8CEE6] bg-[#EDF3FA] px-1.5 py-0.5 text-xs font-medium text-[#1D4E89] dark:border-[#2F5D99] dark:bg-[#16273D] dark:text-[#93C5FD]"
          >
            <PersonAvatar fullName={selectedPerson?.fullName ?? `#${value}`} size="xs" />
            <span className="truncate">
              {selectedPerson ? selectedPerson.fullName : `#${value}`}
            </span>
            {selectedPerson?.code && (
              <span className="hidden font-mono text-[10px] opacity-75 sm:inline">
                ({selectedPerson.code})
              </span>
            )}
            {clearable && !disabled && (
              <button
                type="button"
                aria-label={tr('Bỏ chọn', 'Clear selection')}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  clearSelection();
                }}
                className="ml-0.5 rounded-xs p-0.5 text-[#1D4E89]/70 hover:bg-[#1D4E89]/15 hover:text-[#1D4E89] dark:text-[#93C5FD]/80 dark:hover:bg-[#6EA8FE]/20"
              >
                <IconX className="h-3 w-3" />
              </button>
            )}
          </span>
        )}

        <input
          ref={inputRef}
          id={id}
          type="text"
          data-people-picker-input
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          disabled={disabled}
          value={query}
          onFocus={() => {
            if (!disabled) setIsOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={value !== null && value > 0 ? tr('Gõ để đổi...', 'Type to change...') : defaultPlaceholder}
          className="min-w-[80px] flex-1 border-0 bg-transparent p-0 text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
          style={{ boxShadow: 'none', border: 'none' }}
        />

        <span className="ml-auto flex shrink-0 items-center gap-1 text-slate-400">
          {!isLocal && remote.isLoading ? (
            <IconLoader2 className="h-3.5 w-3.5 animate-spin text-[#1D4E89]" />
          ) : (
            <IconChevronDown
              className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`}
            />
          )}
        </span>
      </div>

      {/* Native form required check bridge */}
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value !== null && value > 0 ? String(value) : ''}
          onChange={() => {}}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-0 w-full opacity-0"
        />
      )}

      <SharePointDropdownPortal
        rect={dropdownRect}
        listboxId={listboxId}
        headerLabel={
          query.trim()
            ? tr(`Kết quả tìm kiếm (${options.length})`, `Directory matches (${options.length})`)
            : tr(`Danh bạ nhân sự (${options.length})`, `People directory (${options.length})`)
        }
        isLoading={!isLocal && remote.isLoading}
        errorMessage={!isLocal ? remote.errorMessage : null}
        emptyLabel={
          emptyText ??
          tr('Không tìm thấy nhân sự phù hợp.', 'No matching people found.')
        }
        footerHint={tr('↑↓ di chuyển · Enter chọn · Esc đóng', '↑↓ navigate · Enter select · Esc close')}
        hasItems={options.length > 0}
      >
        {options.map((person, idx) => (
          <DropdownOptionRow
            key={person.id}
            person={person}
            query={query}
            isHighlighted={idx === clampedActiveIndex}
            isSelected={value === person.id}
            onHover={() => setActiveIndex(idx)}
            onSelect={() => selectPerson(person)}
          />
        ))}
      </SharePointDropdownPortal>
    </div>
  );
}

// ============================================================================
// 2. MultiPeoplePicker — Multiple IDs Selector (SharePoint On-Premise Style)
// ============================================================================

export interface MultiPeoplePickerProps {
  value: number[];
  onChange: (ids: number[], people: PeoplePickerPerson[]) => void;
  entity?: 'user' | 'employee';
  localOptions?: PeoplePickerPerson[];
  initialPeople?: PeoplePickerPerson[];
  branchId?: number | null;
  departmentId?: number | null;
  excludeIds?: number[];
  includeInactive?: boolean;
  maxItems?: number;
  showQuickActions?: boolean;
  placeholder?: string;
  emptyText?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  ariaLabel?: string;
}

export function MultiPeoplePicker({
  value,
  onChange,
  entity = 'employee',
  localOptions,
  initialPeople,
  branchId,
  departmentId,
  excludeIds,
  includeInactive = false,
  maxItems,
  showQuickActions = false,
  placeholder,
  emptyText,
  disabled = false,
  size = 'md',
  className = '',
  ariaLabel,
}: MultiPeoplePickerProps) {
  const { locale, tr } = useI18n();
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const isLocal = localOptions !== undefined;

  const seedPeople = useMemo(() => {
    const list: PeoplePickerPerson[] = [];
    if (localOptions) list.push(...localOptions);
    if (initialPeople) list.push(...initialPeople);
    return list;
  }, [localOptions, initialPeople]);

  const { getPerson, rememberPerson } = useHydratedPeopleMap({
    enabled: !isLocal,
    selectedIds: value,
    entity,
    seedPeople,
    locale,
  });

  const combinedExclude = useMemo(() => {
    const set = new Set<number>(excludeIds ?? []);
    for (const id of value) set.add(id);
    return Array.from(set);
  }, [excludeIds, value]);

  const remote = useRemotePeopleSearch({
    enabled: !isLocal,
    isOpen,
    query,
    entity,
    branchId,
    departmentId,
    excludeIds: combinedExclude,
    includeInactive,
    limit: 15,
    locale,
  });

  const options = useMemo(() => {
    if (!isLocal) return remote.results;
    const excludeSet = new Set(combinedExclude);
    const base = (localOptions ?? []).filter((p) => !excludeSet.has(p.id));
    return filterPeopleOptions(base, query, 25);
  }, [isLocal, localOptions, combinedExclude, query, remote.results]);

  const clampedActiveIndex = options.length > 0 ? Math.min(activeIndex, options.length - 1) : 0;
  const dropdownRect = useDropdownPosition(containerRef, isOpen && !disabled);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      const listboxEl = document.getElementById(listboxId);
      if (listboxEl?.contains(target)) return;
      setIsOpen(false);
      setQuery('');
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, listboxId]);

  const emitChange = (nextIds: number[], added?: PeoplePickerPerson) => {
    if (added) rememberPerson(added);
    const resolved = nextIds
      .map((id) => (added && added.id === id ? added : getPerson(id)))
      .filter((p): p is PeoplePickerPerson => Boolean(p));
    onChange(nextIds, resolved);
  };

  const addPerson = (person: PeoplePickerPerson) => {
    if (person.disabled) return;
    if (value.includes(person.id)) return;
    if (maxItems && value.length >= maxItems) return;
    emitChange([...value, person.id], person);
    setQuery('');
    setActiveIndex(0);
    inputRef.current?.focus();
  };

  const removePerson = (id: number) => {
    if (disabled) return;
    emitChange(value.filter((item) => item !== id));
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(0);
      } else {
        setActiveIndex((prev) => (options.length > 0 ? (prev + 1) % options.length : 0));
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (isOpen && options.length > 0) {
        setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
      }
      return;
    }
    if (e.key === 'Enter' && isOpen) {
      e.preventDefault();
      const target = options[clampedActiveIndex];
      if (target && !target.disabled) {
        addPerson(target);
      }
      return;
    }
    if (e.key === 'Escape') {
      setIsOpen(false);
      setQuery('');
      return;
    }
    if (e.key === 'Backspace' && query === '' && value.length > 0) {
      e.preventDefault();
      removePerson(value[value.length - 1]);
    }
  };

  const sizeWellCls = size === 'sm' ? 'min-h-[30px] px-2 py-0.5 text-xs' : 'min-h-[38px] px-2.5 py-1.5 text-sm';

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {showQuickActions && isLocal && localOptions && localOptions.length > 0 && (
        <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            {tr('Đã chọn', 'Selected')}: <strong className="text-[#1D4E89] dark:text-[#6EA8FE]">{value.length}</strong> / {localOptions.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                const eligible = localOptions.filter((p) => !p.disabled);
                onChange(
                  eligible.map((p) => p.id),
                  eligible,
                );
              }}
              className="font-medium text-[#1D4E89] hover:underline dark:text-[#6EA8FE]"
            >
              {tr('Chọn tất cả', 'Select all')}
            </button>
            {value.length > 0 && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange([], [])}
                className="font-medium text-slate-500 hover:text-rose-600 hover:underline dark:text-slate-400"
              >
                {tr('Bỏ chọn hết', 'Clear all')}
              </button>
            )}
          </div>
        </div>
      )}

      <div
        data-people-picker-well
        onClick={() => {
          if (disabled) return;
          setIsOpen(true);
          inputRef.current?.focus();
        }}
        className={`flex w-full flex-wrap items-center gap-1.5 rounded-sm border border-[#BFC8D4] bg-white transition-colors dark:border-[#384454] dark:bg-[#12171F] ${sizeWellCls} ${
          disabled ? 'cursor-not-allowed bg-slate-100 opacity-70 dark:bg-[#161B22]' : 'cursor-text'
        }`}
      >
        {value.map((personId) => {
          const person = getPerson(personId);
          return (
            <span
              key={personId}
              title={person ? formatPersonTooltip(person) : `#${personId}`}
              className="inline-flex max-w-[220px] items-center gap-1 rounded-xs border border-[#B8CEE6] bg-[#EDF3FA] px-1.5 py-0.5 text-xs font-medium text-[#1D4E89] dark:border-[#2F5D99] dark:bg-[#16273D] dark:text-[#93C5FD]"
            >
              <PersonAvatar fullName={person?.fullName ?? `#${personId}`} size="xs" />
              <span className="truncate">{person?.fullName ?? `#${personId}`}</span>
              {!disabled && (
                <button
                  type="button"
                  aria-label={tr('Xóa người này', 'Remove person')}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    removePerson(personId);
                  }}
                  className="rounded-xs p-0.5 text-[#1D4E89]/70 hover:bg-[#1D4E89]/15 hover:text-[#1D4E89] dark:text-[#93C5FD]/80 dark:hover:bg-[#6EA8FE]/20"
                >
                  <IconX className="h-3 w-3" />
                </button>
              )}
            </span>
          );
        })}

        <input
          ref={inputRef}
          type="text"
          data-people-picker-input
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          disabled={disabled}
          value={query}
          onFocus={() => {
            if (!disabled) setIsOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            value.length === 0
              ? (placeholder ??
                tr('Nhập tên, email hoặc mã NV để thêm...', 'Type name, email or code to add...'))
              : tr('Thêm người...', 'Add more...')
          }
          className="min-w-[100px] flex-1 border-0 bg-transparent p-0 text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
          style={{ boxShadow: 'none', border: 'none' }}
        />

        {!isLocal && remote.isLoading && (
          <IconLoader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#1D4E89]" />
        )}
      </div>

      <SharePointDropdownPortal
        rect={dropdownRect}
        listboxId={listboxId}
        headerLabel={
          query.trim()
            ? tr(`Kết quả tìm kiếm (${options.length})`, `Directory matches (${options.length})`)
            : tr(`Chọn nhân sự (${options.length})`, `Select people (${options.length})`)
        }
        isLoading={!isLocal && remote.isLoading}
        errorMessage={!isLocal ? remote.errorMessage : null}
        emptyLabel={
          emptyText ??
          tr('Không còn nhân sự phù hợp để thêm.', 'No more matching people to add.')
        }
        footerHint={tr(
          '↑↓ di chuyển · Enter thêm · Backspace xóa người cuối',
          '↑↓ navigate · Enter add · Backspace remove last',
        )}
        hasItems={options.length > 0}
      >
        {options.map((person, idx) => (
          <DropdownOptionRow
            key={person.id}
            person={person}
            query={query}
            isHighlighted={idx === clampedActiveIndex}
            isSelected={false}
            onHover={() => setActiveIndex(idx)}
            onSelect={() => addPerson(person)}
          />
        ))}
      </SharePointDropdownPortal>
    </div>
  );
}

// ============================================================================
// 3. PeopleRosterPicker — Multi-Person String Roster (DB Users + Optional External Guests)
//    Ideal for Car Booking passengersSummary (comma-separated string, max 500 chars)
// ============================================================================

export interface PeopleRosterPickerProps {
  value: string;
  onChange: (serialized: string) => void;
  entity?: PeopleLookupEntity;
  allowExternal?: boolean;
  maxLength?: number;
  placeholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function PeopleRosterPicker({
  value,
  onChange,
  entity = 'all',
  allowExternal = true,
  maxLength = 500,
  placeholder,
  disabled = false,
  size = 'md',
  className = '',
}: PeopleRosterPickerProps) {
  const { locale, tr } = useI18n();
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [resolvedByNormName, setResolvedByNormName] = useState<Record<string, PeoplePickerPerson>>({});

  const names = useMemo(() => parsePeopleNameList(value), [value]);
  const selectedNormSet = useMemo(
    () => new Set(names.map((n) => normalizePersonSearchText(n))),
    [names],
  );

  const remote = useRemotePeopleSearch({
    enabled: true,
    isOpen,
    query,
    entity,
    limit: 15,
    locale,
  });

  const filteredOptions = useMemo(
    () => remote.results.filter((p) => !selectedNormSet.has(normalizePersonSearchText(p.fullName))),
    [remote.results, selectedNormSet],
  );

  const trimmedQuery = query.trim();
  const canAddExternal =
    allowExternal &&
    trimmedQuery.length >= 2 &&
    !selectedNormSet.has(normalizePersonSearchText(trimmedQuery));

  const totalActionable = filteredOptions.length + (canAddExternal ? 1 : 0);
  const clampedActiveIndex =
    totalActionable > 0 ? Math.min(activeIndex, totalActionable - 1) : 0;

  const dropdownRect = useDropdownPosition(containerRef, isOpen && !disabled);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      const listboxEl = document.getElementById(listboxId);
      if (listboxEl?.contains(target)) return;
      setIsOpen(false);
      setQuery('');
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, listboxId]);

  const addName = (displayName: string, directoryPerson?: PeoplePickerPerson) => {
    const clean = displayName.trim();
    if (!clean) return;
    if (directoryPerson) {
      const key = normalizePersonSearchText(clean);
      setResolvedByNormName((prev) => ({ ...prev, [key]: directoryPerson }));
    }
    const next = formatPeopleNameList([...names, clean], maxLength);
    onChange(next);
    setQuery('');
    setActiveIndex(0);
    inputRef.current?.focus();
  };

  const removeName = (nameToRemove: string) => {
    if (disabled) return;
    const targetNorm = normalizePersonSearchText(nameToRemove);
    const next = formatPeopleNameList(
      names.filter((n) => normalizePersonSearchText(n) !== targetNorm),
      maxLength,
    );
    onChange(next);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(0);
      } else if (totalActionable > 0) {
        setActiveIndex((prev) => (prev + 1) % totalActionable);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (isOpen && totalActionable > 0) {
        setActiveIndex((prev) => (prev - 1 + totalActionable) % totalActionable);
      }
      return;
    }
    if (e.key === 'Enter' || (e.key === ',' && allowExternal)) {
      if (!trimmedQuery && !isOpen) return;
      e.preventDefault();
      if (isOpen && !remote.isQueryStale && clampedActiveIndex < filteredOptions.length) {
        const person = filteredOptions[clampedActiveIndex];
        if (person) addName(person.fullName, person);
      } else if (canAddExternal) {
        addName(trimmedQuery);
      }
      return;
    }
    if (e.key === 'Escape') {
      setIsOpen(false);
      setQuery('');
      return;
    }
    if (e.key === 'Backspace' && query === '' && names.length > 0) {
      e.preventDefault();
      removeName(names[names.length - 1]);
    }
  };

  const sizeWellCls = size === 'sm' ? 'min-h-[30px] px-2 py-0.5 text-xs' : 'min-h-[38px] px-2.5 py-1.5 text-sm';

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <div
        data-people-picker-well
        onClick={() => {
          if (disabled) return;
          setIsOpen(true);
          inputRef.current?.focus();
        }}
        className={`flex w-full flex-wrap items-center gap-1.5 rounded-sm border border-[#BFC8D4] bg-white transition-colors dark:border-[#384454] dark:bg-[#12171F] ${sizeWellCls} ${
          disabled ? 'cursor-not-allowed bg-slate-100 opacity-70 dark:bg-[#161B22]' : 'cursor-text'
        }`}
      >
        {names.map((name) => {
          const resolved = resolvedByNormName[normalizePersonSearchText(name)];
          const isExternal = !resolved;
          return (
            <span
              key={name}
              title={resolved ? formatPersonTooltip(resolved) : name}
              className={`inline-flex max-w-[230px] items-center gap-1 rounded-xs border px-1.5 py-0.5 text-xs font-medium ${
                resolved
                  ? 'border-[#B8CEE6] bg-[#EDF3FA] text-[#1D4E89] dark:border-[#2F5D99] dark:bg-[#16273D] dark:text-[#93C5FD]'
                  : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <PersonAvatar fullName={name} size="xs" isExternal={isExternal} />
              <span className="truncate">{name}</span>
              {!disabled && (
                <button
                  type="button"
                  aria-label={tr('Xóa người này', 'Remove person')}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeName(name);
                  }}
                  className="rounded-xs p-0.5 opacity-70 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10"
                >
                  <IconX className="h-3 w-3" />
                </button>
              )}
            </span>
          );
        })}

        <input
          ref={inputRef}
          type="text"
          data-people-picker-input
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          disabled={disabled}
          value={query}
          onFocus={() => {
            if (!disabled) setIsOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            names.length === 0
              ? (placeholder ??
                tr(
                  'Nhập tên nhân sự từ danh bạ hoặc khách ngoài...',
                  'Search company directory or type external guest...',
                ))
              : tr('Thêm người đi cùng...', 'Add passenger...')
          }
          className="min-w-[120px] flex-1 border-0 bg-transparent p-0 text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
          style={{ boxShadow: 'none', border: 'none' }}
        />

        {remote.isLoading && (
          <IconLoader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#1D4E89]" />
        )}
      </div>

      <SharePointDropdownPortal
        rect={dropdownRect}
        listboxId={listboxId}
        headerLabel={
          trimmedQuery
            ? tr(`Danh bạ nhân sự (${filteredOptions.length})`, `Directory matches (${filteredOptions.length})`)
            : tr(`Chọn nhân sự nội bộ (${filteredOptions.length})`, `Pick internal colleagues (${filteredOptions.length})`)
        }
        isLoading={remote.isLoading}
        errorMessage={remote.errorMessage}
        emptyLabel={tr('Không tìm thấy nhân sự nội bộ khớp.', 'No matching internal directory user.')}
        footerHint={
          allowExternal
            ? tr(
                'Enter chọn nhân sự hoặc thêm khách ngoài · Backspace xóa',
                'Enter to pick user or add external guest · Backspace to remove',
              )
            : tr('↑↓ di chuyển · Enter chọn · Esc đóng', '↑↓ navigate · Enter select · Esc close')
        }
        hasItems={filteredOptions.length > 0 || canAddExternal}
      >
        {filteredOptions.map((person, idx) => (
          <DropdownOptionRow
            key={`${person.userId ?? 'u'}-${person.employeeId ?? 'e'}-${person.id}`}
            person={person}
            query={query}
            isHighlighted={idx === clampedActiveIndex}
            isSelected={false}
            onHover={() => setActiveIndex(idx)}
            onSelect={() => addName(person.fullName, person)}
          />
        ))}
        {canAddExternal && (
          <div
            role="option"
            aria-selected={false}
            onMouseEnter={() => setActiveIndex(filteredOptions.length)}
            onMouseDown={(e) => {
              e.preventDefault();
              addName(trimmedQuery);
            }}
            className={`flex cursor-pointer items-center gap-2 px-2.5 py-2 text-xs transition-colors ${
              clampedActiveIndex === filteredOptions.length
                ? 'bg-[#EDF3FA] text-[#1D4E89] dark:bg-[#1D283A] dark:text-[#93C5FD]'
                : 'text-slate-700 hover:bg-[#F5F8FC] dark:text-slate-200 dark:hover:bg-[#1A2433]'
            }`}
          >
            <IconUserPlus className="h-4 w-4 shrink-0 text-[#1D4E89] dark:text-[#6EA8FE]" />
            <span className="truncate">
              {tr('Thêm khách ngoài:', 'Add external guest:')}{' '}
              <strong className="font-semibold">&ldquo;{trimmedQuery}&rdquo;</strong>
            </span>
          </div>
        )}
      </SharePointDropdownPortal>
    </div>
  );
}

// ============================================================================
// 4. PeopleNamePicker — Single Person Name Text Input with Live DB Directory Autocomplete
//    Ideal for text fields like Payment Beneficiary (when type === EMPLOYEE)
// ============================================================================

export interface PeopleNamePickerProps {
  value: string;
  onChange: (name: string, person?: PeoplePickerPerson | null) => void;
  entity?: PeopleLookupEntity;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  maxLength?: number;
  size?: 'sm' | 'md';
  className?: string;
}

export function PeopleNamePicker({
  value,
  onChange,
  entity = 'all',
  placeholder,
  disabled = false,
  required = false,
  maxLength = 255,
  size = 'md',
  className = '',
}: PeopleNamePickerProps) {
  const { locale, tr } = useI18n();
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const remote = useRemotePeopleSearch({
    enabled: true,
    isOpen,
    query: value,
    entity,
    limit: 15,
    locale,
  });

  const options = remote.results;
  const clampedActiveIndex = options.length > 0 ? Math.min(activeIndex, options.length - 1) : 0;
  const dropdownRect = useDropdownPosition(containerRef, isOpen && !disabled);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      const listboxEl = document.getElementById(listboxId);
      if (listboxEl?.contains(target)) return;
      setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, listboxId]);

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(0);
      } else if (options.length > 0) {
        setActiveIndex((prev) => (prev + 1) % options.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (isOpen && options.length > 0) {
        setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
      }
      return;
    }
    if (e.key === 'Enter' && isOpen && options[clampedActiveIndex]) {
      e.preventDefault();
      const target = options[clampedActiveIndex];
      onChange(target.fullName, target);
      setIsOpen(false);
      return;
    }
    if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  const sizeWellCls = size === 'sm' ? 'h-[30px] px-2 text-xs' : 'h-[38px] px-2.5 text-sm';

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <div
        data-people-picker-well
        className={`flex w-full items-center gap-1.5 rounded-sm border border-[#BFC8D4] bg-white transition-colors dark:border-[#384454] dark:bg-[#12171F] ${sizeWellCls} ${
          disabled ? 'cursor-not-allowed bg-slate-100 opacity-70 dark:bg-[#161B22]' : ''
        }`}
      >
        <IconSearch className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        <input
          ref={inputRef}
          type="text"
          data-people-picker-input
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          required={required}
          maxLength={maxLength}
          disabled={disabled}
          value={value}
          onFocus={() => {
            if (!disabled) setIsOpen(true);
          }}
          onChange={(e) => {
            onChange(e.target.value, null);
            setActiveIndex(0);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            placeholder ?? tr('Nhập tên để tìm trong danh bạ...', 'Type name to search directory...')
          }
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
          style={{ boxShadow: 'none', border: 'none' }}
        />
        {remote.isLoading ? (
          <IconLoader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#1D4E89]" />
        ) : (
          value &&
          !disabled && (
            <button
              type="button"
              aria-label={tr('Xóa', 'Clear')}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange('', null);
                inputRef.current?.focus();
              }}
              className="rounded-xs p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <IconX className="h-3.5 w-3.5" />
            </button>
          )
        )}
      </div>

      <SharePointDropdownPortal
        rect={dropdownRect}
        listboxId={listboxId}
        headerLabel={tr(
          `Gợi ý từ danh bạ (${options.length})`,
          `Directory suggestions (${options.length})`,
        )}
        isLoading={remote.isLoading}
        errorMessage={remote.errorMessage}
        emptyLabel={tr('Không tìm thấy nhân sự khớp trong danh bạ.', 'No matching directory entry.')}
        footerHint={tr('↑↓ di chuyển · Enter chọn · Esc đóng', '↑↓ navigate · Enter select · Esc close')}
        hasItems={options.length > 0}
      >
        {options.map((person, idx) => (
          <DropdownOptionRow
            key={`${person.userId ?? 'u'}-${person.employeeId ?? 'e'}-${person.id}`}
            person={person}
            query={value}
            isHighlighted={idx === clampedActiveIndex}
            isSelected={normalizePersonSearchText(value) === normalizePersonSearchText(person.fullName)}
            onHover={() => setActiveIndex(idx)}
            onSelect={() => {
              onChange(person.fullName, person);
              setIsOpen(false);
            }}
          />
        ))}
      </SharePointDropdownPortal>
    </div>
  );
}
