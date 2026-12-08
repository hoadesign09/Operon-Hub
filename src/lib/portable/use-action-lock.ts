/**
 * Synchronous Action Lock Hook (Anti-Duplicate Click / Submit Guard)
 * Dependencies: React (useCallback, useRef, useState)
 * Purpose: Prevent duplicate async executions (double-click, rapid Enter press) using
 * a synchronous ref mutex alongside reactive UI state for disabling controls & showing spinners.
 *
 * Input: None
 * Output: {
 *   isLocked: boolean,
 *   activeKey: string | null,
 *   isKeyLocked: (key: string) => boolean,
 *   runLocked: <T>(action: () => Promise<T>, key?: string) => Promise<T | undefined>
 * }
 *
 * Example:
 *   const { isLocked, isKeyLocked, runLocked } = useActionLock();
 *   const handleApprove = (id: string) => runLocked(() => apiApprove(id), `approve:${id}`);
 */

'use client';

import { useCallback, useRef, useState } from 'react';

export interface ActionLockState {
  /** True whenever any locked action is currently in flight. */
  isLocked: boolean;
  /** The active action key currently in flight, or null if idle. */
  activeKey: string | null;
  /** Returns true if the given key is currently locked in flight. */
  isKeyLocked: (key: string) => boolean;
  /**
   * Executes an async action guarded by a synchronous ref mutex.
   * If a lock is already held (globally when no key is passed, or for the same key),
   * subsequent invocations return `undefined` immediately without running `action`.
   */
  runLocked: <T>(action: () => Promise<T>, key?: string) => Promise<T | undefined>;
}

const DEFAULT_LOCK_KEY = '__default__';

export function useActionLock(): ActionLockState {
  const lockedKeysRef = useRef<Set<string>>(new Set());
  const [activeKeys, setActiveKeys] = useState<string[]>([]);

  const runLocked = useCallback(
    async <T,>(action: () => Promise<T>, key: string = DEFAULT_LOCK_KEY): Promise<T | undefined> => {
      if (lockedKeysRef.current.has(key)) {
        return undefined;
      }

      lockedKeysRef.current.add(key);
      setActiveKeys(Array.from(lockedKeysRef.current));

      try {
        return await action();
      } finally {
        lockedKeysRef.current.delete(key);
        setActiveKeys(Array.from(lockedKeysRef.current));
      }
    },
    [],
  );

  const isKeyLocked = useCallback(
    (key: string) => activeKeys.includes(key),
    [activeKeys],
  );

  const isLocked = activeKeys.length > 0;
  const activeKey = activeKeys.length > 0 ? activeKeys[activeKeys.length - 1] : null;

  return {
    isLocked,
    activeKey,
    isKeyLocked,
    runLocked,
  };
}
