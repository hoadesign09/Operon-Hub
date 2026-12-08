'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconBell,
  IconCheck,
  IconInbox,
  IconRefresh,
} from '@tabler/icons-react';
import { Spinner } from '@/components/ui/Loading';
import { SkeletonListRows } from '@/components/ui/Skeleton';
import { formatDateTimeVN } from '@/lib/portable/date-utils';
import { createTtlCache } from '@/lib/portable/ttl-cache';
import { useActionLock } from '@/lib/portable/use-action-lock';
import { useI18n } from '@/shared/i18n/I18nContext';

const INITIAL_NOTIF_DEDUPE_MS = 3_000;

interface NotificationRow {
  id: number;
  title: string;
  message: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

interface NotificationsResponse {
  success?: boolean;
  data?: {
    items?: NotificationRow[];
    unreadCount?: number;
  };
  error?: { message?: string };
}

const notificationsMountCache = createTtlCache<
  string,
  { ok: boolean; json: NotificationsResponse | null }
>({
  ttlMs: INITIAL_NOTIF_DEDUPE_MS,
  maxEntries: 2,
});

export function NotificationBell() {
  const router = useRouter();
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [viewState, setViewState] = useState<'loading' | 'success' | 'error'>('loading');
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');
  const { isKeyLocked, runLocked } = useActionLock();
  const isMarkingAll = isKeyLocked('mark-all');
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const loadPromise =
      reloadTick === 0
        ? notificationsMountCache.getOrLoad(
            'limit10',
            async () => {
              const res = await fetch('/api/v1/core/notifications?limit=10', {
                cache: 'no-store',
              });
              const json = (await res.json().catch(() => null)) as NotificationsResponse | null;
              return { ok: res.ok, json };
            },
            { shouldCache: (val) => val.ok && Boolean(val.json?.success) },
          )
        : (async () => {
            notificationsMountCache.delete('limit10');
            const res = await fetch('/api/v1/core/notifications?limit=10', {
              cache: 'no-store',
              signal: controller.signal,
            });
            const json = (await res.json().catch(() => null)) as NotificationsResponse | null;
            if (res.ok && json?.success) {
              notificationsMountCache.set('limit10', { ok: true, json });
            }
            return { ok: res.ok, json };
          })();

    loadPromise
      .then(({ ok, json }) => {
        if (!active || controller.signal.aborted) {
          return;
        }
        if (!ok || !json?.success || !json?.data) {
          setErrorMessage(json?.error?.message ?? '');
          setViewState('error');
          return;
        }
        setItems(json.data.items ?? []);
        setUnreadCount(json.data.unreadCount ?? 0);
        setErrorMessage('');
        setViewState('success');
      })
      .catch((err: unknown) => {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setErrorMessage('NETWORK_ERROR');
        setViewState('error');
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [reloadTick]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isOpen]);

  function handleToggle() {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    if (nextOpen) {
      setReloadTick((tick) => tick + 1);
    }
  }

  async function handleClickItem(item: NotificationRow) {
    await runLocked(async () => {
      if (!item.isRead) {
        notificationsMountCache.clear();
        await fetch(`/api/v1/core/notifications/${item.id}/read`, { method: 'PATCH' }).catch(
          () => null,
        );
        setItems((prev) =>
          prev.map((row) => (row.id === item.id ? { ...row, isRead: true } : row)),
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      }
      setIsOpen(false);
      if (item.linkUrl) {
        router.push(item.linkUrl);
      }
    }, `item:${item.id}`);
  }

  async function handleMarkAllRead() {
    await runLocked(async () => {
      const res = await fetch('/api/v1/core/notifications/read-all', { method: 'PATCH' });
      if (res.ok) {
        notificationsMountCache.clear();
        setItems((prev) => prev.map((row) => ({ ...row, isRead: true })));
        setUnreadCount(0);
      }
    }, 'mark-all');
  }

  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);
  const resolvedError =
    errorMessage === 'NETWORK_ERROR'
      ? t('notifications.networkError')
      : errorMessage || t('notifications.loadError');

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={t('notifications.aria')}
        title={t('notifications.aria')}
        className="relative flex h-8 w-8 items-center justify-center rounded border border-[#BFC8D4] bg-white text-slate-700 transition hover:border-[#BDD2EC] hover:bg-[#E6EEF8] hover:text-[#1D4E89]"
      >
        <IconBell size={16} />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex min-w-[16px] items-center justify-center rounded-xs bg-red-600 px-1 py-0.5 text-[9px] font-bold leading-none text-white">
            {badgeText}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-1.5 w-80 overflow-hidden rounded border border-[#BFC8D4] bg-white shadow-lg sm:w-96">
          <div className="flex items-center justify-between border-b border-[#CFD6DF] bg-[#F8F9FB] px-3.5 py-2.5">
            <h3 className="text-xs font-bold text-slate-900">
              {t('notifications.header', { count: unreadCount })}
            </h3>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={isMarkingAll}
                aria-busy={isMarkingAll || undefined}
                data-loading={isMarkingAll ? 'true' : undefined}
                onClick={() => void handleMarkAllRead()}
                className="pg-btn-loading inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4E89] hover:underline disabled:opacity-60"
              >
                {isMarkingAll ? <Spinner size="xs" tone="current" /> : <IconCheck size={13} />}
                <span>{t('notifications.markAllRead')}</span>
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {viewState === 'loading' && (
              <div className="px-4 py-2">
                <SkeletonListRows rows={4} compact showMeta={false} />
              </div>
            )}

            {viewState === 'error' && (
              <div className="p-5 text-center">
                <p className="text-xs text-rose-600">{resolvedError}</p>
                <button
                  type="button"
                  onClick={() => {
                    setViewState('loading');
                    setReloadTick((tick) => tick + 1);
                  }}
                  className="mt-2 inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1 text-xs text-slate-700"
                >
                  <IconRefresh size={13} />
                  <span>{t('common.retry')}</span>
                </button>
              </div>
            )}

            {viewState === 'success' && items.length === 0 && (
              <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
                <IconInbox size={26} className="text-slate-300" />
                <p className="mt-2 text-xs font-medium text-slate-500">
                  {t('notifications.empty')}
                </p>
              </div>
            )}

            {viewState === 'success' && items.length > 0 && (
              <ul className="divide-y divide-slate-100">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={isKeyLocked(`item:${item.id}`)}
                      onClick={() => void handleClickItem(item)}
                      className={`w-full px-4 py-3 text-left transition hover:bg-slate-50 disabled:opacity-65 ${
                        item.isRead ? 'bg-white' : 'bg-blue-50/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">{item.title}</span>
                        {!item.isRead && (
                          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-blue-600" />
                        )}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{item.message}</p>
                      <span className="mt-1 block text-[11px] text-slate-400">
                        {formatDateTimeVN(item.createdAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
