'use client';

import type { ReactNode } from 'react';
import { IconAlertCircle, IconBuilding, IconRefresh, IconUser, IconX } from '@tabler/icons-react';
import type { CrmBadgeTone } from '@/components/crm/crm-ui.labels';
import { useI18n } from '@/shared/i18n/I18nContext';

export type CrmSegmentValue = 'B2B' | 'B2C';
export type CrmSegmentFilterValue = 'ALL' | 'B2B' | 'B2C';

/**
 * Precision Grid (#5) Unified CRM Button, Surface & Input Tokens.
 * All neutral & primary surfaces rely on `globals.css` `.portal-precision-grid`
 * for seamless Light + Dark Mode harmonization (Classic Steel #1D4E89 / #2362A8).
 */
export const CRM_BTN = {
  primary:
    'inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700',
  secondary:
    'inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50',
  subtle:
    'inline-flex items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100',
  subtleEmerald:
    'inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100',
  subtleCyan:
    'inline-flex items-center justify-center gap-1 rounded-lg border border-cyan-200 bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-700 transition-colors hover:bg-cyan-100',
  subtleViolet:
    'inline-flex items-center justify-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700 transition-colors hover:bg-violet-100',
  subtleSlate:
    'inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50',
  danger:
    'inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-700',
  iconClose:
    'rounded-lg border border-transparent p-1.5 text-slate-500 transition-colors hover:border-slate-200 hover:bg-slate-100 hover:text-slate-900',
  iconDanger:
    'rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40',
  pagination:
    'rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40',
} as const;

export const CRM_CARD = 'rounded-xl border border-slate-200 bg-white';
export const CRM_INPUT =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500';
export const CRM_SELECT_SM =
  'rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-blue-500';
export const CRM_LABEL = 'mb-1 block text-xs font-semibold text-slate-700';

interface CrmSegmentSwitchProps<T extends string> {
  value: T;
  onChange: (next: T) => void;
  includeAll?: boolean;
  size?: 'sm' | 'md';
}

export function CrmSegmentSwitch<T extends CrmSegmentFilterValue = CrmSegmentValue>({
  value,
  onChange,
  includeAll = false,
  size = 'md',
}: CrmSegmentSwitchProps<T>) {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const pad = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs';

  const options: { key: CrmSegmentFilterValue; label: string; icon?: ReactNode }[] = [
    ...(includeAll ? [{ key: 'ALL' as const, label: isEn ? 'All (B2B + B2C)' : 'Tổng hợp (B2B + B2C)' }] : []),
    {
      key: 'B2B',
      label: isEn ? 'B2B Corporate' : 'B2B Doanh nghiệp',
      icon: <IconBuilding size={14} />,
    },
    {
      key: 'B2C',
      label: isEn ? 'B2C Individual' : 'B2C Cá nhân',
      icon: <IconUser size={14} />,
    },
  ];

  return (
    <div
      className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5"
      role="tablist"
    >
      {options.map((opt) => {
        const active = value === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.key as T)}
            className={`inline-flex items-center gap-1.5 rounded-lg border font-semibold transition-colors ${pad} ${
              active
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface CrmTabOption<T extends string> {
  key: T;
  label: string;
  icon?: ReactNode;
  title?: string;
}

export function CrmTabGroup<T extends string>({
  value,
  onChange,
  options,
  iconOnly = false,
}: {
  value: T;
  onChange: (next: T) => void;
  options: CrmTabOption<T>[];
  iconOnly?: boolean;
}) {
  return (
    <div
      className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5"
      role="tablist"
    >
      {options.map((opt) => {
        const active = value === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={opt.title ?? opt.label}
            title={opt.title ?? opt.label}
            onClick={() => onChange(opt.key)}
            className={`inline-flex items-center gap-1.5 rounded-lg border font-semibold transition-colors ${
              iconOnly ? 'p-1.5' : 'px-3 py-1.5 text-xs'
            } ${
              active
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            {opt.icon}
            {!iconOnly && <span>{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function CrmPageTabs<T extends string>({
  value,
  onChange,
  options,
  rightSlot,
}: {
  value: T;
  onChange: (next: T) => void;
  options: CrmTabOption<T>[];
  rightSlot?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
      <div className="-mb-px flex flex-wrap items-center gap-1" role="tablist">
        {options.map((opt) => {
          const active = value === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(opt.key)}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                active
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              {opt.icon}
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
      {rightSlot && <div className="pb-2">{rightSlot}</div>}
    </div>
  );
}

export function CrmDrawer({
  isOpen,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-md',
  footer,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  footer: ReactNode;
  children: ReactNode;
}) {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className={`flex h-full w-full ${maxWidthClass} flex-col border-l border-slate-200 bg-white shadow-2xl`}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-[#F8F9FB] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Đóng'}
            className={CRM_BTN.iconClose}
          >
            <IconX size={18} />
          </button>
        </div>
        <div className="precision-scroll flex-1 space-y-4 overflow-y-auto p-5">{children}</div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-[#F1F4F8] px-5 py-3">
          {footer}
        </div>
      </div>
    </div>
  );
}

export function CrmBadge({
  label,
  tone = 'slate',
}: {
  label: string;
  tone?: CrmBadgeTone;
}) {
  const toneClasses: Record<CrmBadgeTone, string> = {
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    rose: 'bg-rose-50 text-rose-700 border-rose-200',
    violet: 'bg-violet-50 text-violet-700 border-violet-200',
    cyan: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  };

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold ${toneClasses[tone] ?? toneClasses.slate}`}
    >
      {label}
    </span>
  );
}

export function CrmErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
      <div className="flex items-center gap-2">
        <IconAlertCircle size={18} className="shrink-0 text-rose-600" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
        >
          <IconRefresh size={14} />
          {isEn ? 'Retry' : 'Thử lại'}
        </button>
      )}
    </div>
  );
}

export function CrmEmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400">
          {icon}
        </div>
      )}
      <p className="text-sm font-bold text-slate-900">{title}</p>
      <p className="mt-1 max-w-lg text-xs leading-relaxed text-slate-500">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function formatCrmDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export async function crmFetchJson<T>(
  url: string,
  options?: RequestInit,
): Promise<{ data: T; meta?: Record<string, unknown> }> {
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(options?.body && !(options.body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(options?.headers ?? {}),
    },
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error?.message || `HTTP ${res.status}`);
  }
  return { data: json.data as T, meta: json.meta };
}
