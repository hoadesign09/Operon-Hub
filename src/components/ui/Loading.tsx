/**
 * Precision Grid Unified Loading UI Kit
 * Dependencies: React, next/navigation, .pg-spinner / .pg-loading-bar / .pg-loading-overlay in globals.css
 * Purpose: Provide a cohesive, high-density Precision Grid loading visual language across
 * buttons, modals, overlays, inline states, and global route navigation with built-in
 * anti-duplicate-action protection.
 */

'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useI18n } from '@/shared/i18n/I18nContext';

export type SpinnerSize = 'xs' | 'sm' | 'md' | 'lg';
export type SpinnerTone = 'current' | 'primary' | 'muted' | 'white';

const SPINNER_SIZE_CLASS: Record<SpinnerSize, string> = {
  xs: 'h-3 w-3',
  sm: 'h-3.5 w-3.5',
  md: 'h-4 w-4',
  lg: 'h-6 w-6',
};

const SPINNER_TONE_CLASS: Record<SpinnerTone, string> = {
  current: 'text-current',
  primary: 'text-[#1D4E89] dark:text-[#6EA8FE]',
  muted: 'text-slate-500 dark:text-slate-400',
  white: 'text-white',
};

export interface SpinnerProps {
  size?: SpinnerSize;
  tone?: SpinnerTone;
  className?: string;
  label?: string;
}

/**
 * Crisp Precision Grid dual-track SVG spinner.
 * Uses GPU-composited transform animation, inherits button color by default,
 * and respects `prefers-reduced-motion`.
 */
export function Spinner({
  size = 'sm',
  tone = 'current',
  className = '',
  label,
}: SpinnerProps) {
  return (
    <span
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`pg-spinner inline-flex shrink-0 items-center justify-center ${SPINNER_SIZE_CLASS[size]} ${SPINNER_TONE_CLASS[tone]} ${className}`.trim()}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-full w-full"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle
          cx="12"
          cy="12"
          r="9.25"
          stroke="currentColor"
          strokeWidth="2.5"
          className="opacity-22"
        />
        <path
          d="M12 2.75a9.25 9.25 0 0 1 9.25 9.25"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export interface LoadingButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  isLoading?: boolean;
  loadingText?: ReactNode;
  spinnerSize?: SpinnerSize;
  icon?: ReactNode;
  /**
   * Optional async click handler automatically guarded by an internal ref mutex
   * to prevent duplicate actions even on rapid double-clicks.
   */
  onAsyncClick?: (event: MouseEvent<HTMLButtonElement>) => Promise<void> | void;
}

/**
 * Precision Grid action button with synchronized spinner state and built-in
 * anti-duplicate click protection.
 */
export function LoadingButton({
  isLoading = false,
  loadingText,
  spinnerSize = 'sm',
  icon,
  disabled,
  onClick,
  onAsyncClick,
  className = '',
  children,
  type = 'button',
  ...rest
}: LoadingButtonProps) {
  const lockRef = useRef(false);
  const [internalLoading, setInternalLoading] = useState(false);

  const busy = isLoading || internalLoading;

  const handleClick = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      if (busy || lockRef.current) {
        event.preventDefault();
        return;
      }

      if (onAsyncClick) {
        lockRef.current = true;
        setInternalLoading(true);
        Promise.resolve(onAsyncClick(event)).finally(() => {
          lockRef.current = false;
          setInternalLoading(false);
        });
        return;
      }

      onClick?.(event);
    },
    [busy, onAsyncClick, onClick],
  );

  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      data-loading={busy ? 'true' : undefined}
      onClick={handleClick}
      className={`pg-btn-loading inline-flex items-center justify-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-65 ${className}`.trim()}
      {...rest}
    >
      {busy ? <Spinner size={spinnerSize} tone="current" /> : icon}
      <span>{busy && loadingText !== undefined ? loadingText : children}</span>
    </button>
  );
}

export interface InlineLoaderProps {
  label?: string;
  size?: SpinnerSize;
  className?: string;
}

/**
 * Standardized inline loading indicator for dropdowns, panels, and compact sections.
 */
export function InlineLoader({
  label,
  size = 'sm',
  className = '',
}: InlineLoaderProps) {
  const { tr } = useI18n();
  const resolvedLabel = label ?? tr('Đang tải...', 'Loading...');

  return (
    <div
      role="status"
      aria-busy="true"
      className={`inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 ${className}`.trim()}
    >
      <Spinner size={size} tone="primary" />
      <span>{resolvedLabel}</span>
    </div>
  );
}

export interface LoadingOverlayProps {
  visible: boolean;
  label?: string;
  className?: string;
}

/**
 * Precision Grid non-jarring translucent surface overlay for blocking duplicate
 * interactions inside cards, tables, or modals during heavy operations.
 */
export function LoadingOverlay({
  visible,
  label,
  className = '',
}: LoadingOverlayProps) {
  if (!visible) {
    return null;
  }

  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className={`pg-loading-overlay absolute inset-0 z-20 flex items-center justify-center rounded ${className}`.trim()}
    >
      <div className="pg-loading-pill flex items-center gap-2.5 rounded border border-[#CFD6DF] bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-sm dark:border-[#2C3543] dark:bg-[#161B22] dark:text-slate-100">
        <Spinner size="sm" tone="primary" />
        {label && <span>{label}</span>}
      </div>
    </div>
  );
}

/**
 * Subtle 2px Precision Grid Classic Steel top progress bar shown during
 * Next.js client-side route transitions.
 */
export function NavigationProgressBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams?.toString() ?? ''}`;
  const [prevRouteKey, setPrevRouteKey] = useState(routeKey);
  const [isNavigating, setIsNavigating] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (prevRouteKey !== routeKey) {
    setPrevRouteKey(routeKey);
    setIsNavigating(false);
  }

  useEffect(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, [routeKey]);

  useEffect(() => {
    function handleAnchorClick(event: globalThis.MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) {
        return;
      }

      try {
        const nextUrl = new URL(anchor.href, window.location.href);
        if (nextUrl.origin !== window.location.origin) return;
        const currentUrl = new URL(window.location.href);
        if (nextUrl.pathname === currentUrl.pathname && nextUrl.search === currentUrl.search) {
          return;
        }
        setIsNavigating(true);
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
        }
        // Failsafe auto-clear in case navigation is aborted
        timeoutRef.current = setTimeout(() => {
          setIsNavigating(false);
        }, 12000);
      } catch {
        // Ignore malformed URLs
      }
    }

    document.addEventListener('click', handleAnchorClick, true);
    return () => {
      document.removeEventListener('click', handleAnchorClick, true);
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  if (!isNavigating) {
    return null;
  }

  return (
    <div
      role="progressbar"
      aria-label="Loading page"
      aria-busy="true"
      className="pg-nav-progress pointer-events-none fixed inset-x-0 top-0 z-[100] h-[2.5px] overflow-hidden"
    >
      <div className="pg-nav-progress-bar h-full" />
    </div>
  );
}
