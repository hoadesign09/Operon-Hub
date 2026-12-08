'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { IconAlertTriangle, IconPlayerStop, IconStopwatch } from '@tabler/icons-react';
import { Spinner } from '@/components/ui/Loading';
import { createTtlCache } from '@/lib/portable/ttl-cache';
import type { TimeLogItemView } from '@/modules/projects/timelogs.service';
import { useI18n } from '@/shared/i18n/I18nContext';

const ACTIVE_TIMER_POLL_MS = 60_000;
const IDLE_TIMER_POLL_MS = 180_000;
const INITIAL_MOUNT_DEDUPE_MS = 3_000;

interface TimerApiResponse {
  success?: boolean;
  data?: TimeLogItemView | null;
}

const timerMountCache = createTtlCache<string, TimerApiResponse | null>({
  ttlMs: INITIAL_MOUNT_DEDUPE_MS,
  maxEntries: 2,
});

async function fetchActiveTimerPayload(
  forceFresh: boolean,
  signal?: AbortSignal,
): Promise<TimerApiResponse | null> {
  if (!forceFresh) {
    return timerMountCache.getOrLoad('active', async () => {
      const res = await fetch('/api/v1/pm/timelogs/timer', { cache: 'no-store' });
      if (!res.ok) return null;
      return (await res.json().catch(() => null)) as TimerApiResponse | null;
    });
  }

  timerMountCache.delete('active');
  const res = await fetch('/api/v1/pm/timelogs/timer', {
    cache: 'no-store',
    signal,
  });
  if (!res.ok) return null;
  const json = (await res.json().catch(() => null)) as TimerApiResponse | null;
  if (json?.success) {
    timerMountCache.set('active', json);
  }
  return json;
}

function formatElapsed(startedAtIso: string | null, nowMs: number): string {
  if (!startedAtIso) return '00:00';
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(startedAtIso).getTime()) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function QuickTimerWidget() {
  const { tr } = useI18n();
  const [activeTimer, setActiveTimer] = useState<TimeLogItemView | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [stopping, setStopping] = useState(false);

  const inFlightControllerRef = useRef<AbortController | null>(null);
  const lastFetchedAtRef = useRef<number>(0);

  useEffect(() => {
    let active = true;

    async function syncTimer(forceFresh: boolean) {
      let controller: AbortController | null = null;
      if (forceFresh) {
        inFlightControllerRef.current?.abort();
        controller = new AbortController();
        inFlightControllerRef.current = controller;
      }

      try {
        const json = await fetchActiveTimerPayload(forceFresh, controller?.signal);
        lastFetchedAtRef.current = Date.now();
        if (active && !controller?.signal.aborted && json?.success) {
          setActiveTimer(json.data ?? null);
        }
      } catch {
        // Non-blocking widget (ignore abort / transient network error)
      } finally {
        if (controller && inFlightControllerRef.current === controller) {
          inFlightControllerRef.current = null;
        }
      }
    }

    void syncTimer(false);

    const onRefresh = () => {
      void syncTimer(true);
    };
    window.addEventListener('operon-timer-updated', onRefresh);

    return () => {
      active = false;
      window.removeEventListener('operon-timer-updated', onRefresh);
      inFlightControllerRef.current?.abort();
      inFlightControllerRef.current = null;
    };
  }, []);

  const hasActiveTimer = activeTimer !== null;

  useEffect(() => {
    let active = true;
    const pollMs = hasActiveTimer ? ACTIVE_TIMER_POLL_MS : IDLE_TIMER_POLL_MS;

    async function pollTimer() {
      inFlightControllerRef.current?.abort();
      const controller = new AbortController();
      inFlightControllerRef.current = controller;
      try {
        const json = await fetchActiveTimerPayload(true, controller.signal);
        lastFetchedAtRef.current = Date.now();
        if (active && !controller.signal.aborted && json?.success) {
          setActiveTimer(json.data ?? null);
        }
      } catch {
        // Non-blocking widget
      } finally {
        if (inFlightControllerRef.current === controller) {
          inFlightControllerRef.current = null;
        }
      }
    }

    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pollTimer();
      }
    }, pollMs);

    const onVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastFetchedAtRef.current >= pollMs
      ) {
        void pollTimer();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      active = false;
      window.clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [hasActiveTimer]);

  useEffect(() => {
    if (!hasActiveTimer) return;
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [hasActiveTimer]);

  if (!activeTimer) {
    return null;
  }

  async function handleStop() {
    if (!activeTimer || stopping) return;
    setStopping(true);
    try {
      const res = await fetch('/api/v1/pm/timelogs/timer/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logId: activeTimer.id }),
      });
      if (res.ok) {
        setActiveTimer(null);
        window.dispatchEvent(new Event('operon-timer-updated'));
      }
    } finally {
      setStopping(false);
    }
  }

  return (
    <div
      className={`inline-flex h-8 items-center gap-2 rounded border px-2 text-xs font-semibold ${
        activeTimer.exceededWarningHours
          ? 'border-red-300 bg-red-50 text-red-800'
          : 'border-emerald-300 bg-emerald-50 text-emerald-800'
      }`}
    >
      <IconStopwatch size={14} className="animate-pulse" />
      <Link
        href={`/projects/${activeTimer.projectCode}?taskId=${activeTimer.taskId}`}
        className="max-w-[120px] truncate hover:underline"
        title={`${activeTimer.taskKey} — ${activeTimer.taskTitle}`}
      >
        {activeTimer.taskKey}
      </Link>
      <span className="font-mono text-[11px] tabular-nums">
        {formatElapsed(activeTimer.startedAt, nowMs)}
      </span>
      {activeTimer.exceededWarningHours && (
        <span title={tr('Timer đã chạy quá 12 giờ', 'Timer running over 12 hours')}>
          <IconAlertTriangle size={13} className="text-red-600" />
        </span>
      )}
      <button
        type="button"
        disabled={stopping}
        aria-busy={stopping || undefined}
        data-loading={stopping ? 'true' : undefined}
        onClick={() => void handleStop()}
        className="pg-btn-loading inline-flex items-center gap-1 rounded-xs bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-red-700 disabled:opacity-60"
        title={tr('Dừng bấm giờ', 'Stop timer')}
      >
        {stopping ? <Spinner size="xs" tone="current" /> : <IconPlayerStop size={11} />}
        <span>{tr('Dừng', 'Stop')}</span>
      </button>
    </div>
  );
}
