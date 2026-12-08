'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import type { PortalModuleDefinition } from '@/modules/registry';
import { invalidateReferenceCache } from '@/shared/client/reference-cache';

export interface ClientBranch {
  id: number;
  code: string;
  name: string;
  nameEn?: string | null;
  isHeadquarters: boolean;
}

export interface ClientRole {
  id: number;
  code: string;
  name: string;
  nameEn?: string | null;
  dataScope: 'OWN' | 'DEPARTMENT' | 'BRANCH' | 'ALL';
  branchId: number | null;
}

export interface ClientAuthUser {
  userId: number;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  status: 'ACTIVE' | 'LOCKED';
  roles: ClientRole[];
  permissions: string[];
  dataScope: 'OWN' | 'DEPARTMENT' | 'BRANCH' | 'ALL';
  isSuperAdmin: boolean;
  hasAllBranches: boolean;
  branches: ClientBranch[];
}

export interface ClientFiscalYear {
  id: number;
  year: number;
  code: string;
  name: string;
  nameEn?: string | null;
  startDate: string;
  endDate: string;
  status: 'OPEN' | 'SOFT_CLOSED' | 'LOCKED';
  isDefault: boolean;
}

interface PortalAuthContextValue {
  user: ClientAuthUser | null;
  modules: PortalModuleDefinition[];
  fiscalYears: ClientFiscalYear[];
  defaultFiscalYear: number;
  selectedYear: number | null;
  setSelectedYear: (year: number | null) => void;
  activeFiscalYear: ClientFiscalYear | null;
  refreshFiscalYears: () => Promise<void>;
  isLoading: boolean;
  error: string | null;
  selectedBranchId: number | null;
  setSelectedBranchId: (branchId: number | null) => void;
  hasPermission: (permission: string) => boolean;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
}

const PortalAuthContext = createContext<PortalAuthContextValue | null>(null);

interface MeApiResponse {
  success?: boolean;
  data?: {
    user?: ClientAuthUser;
    modules?: PortalModuleDefinition[];
    fiscalYears?: ClientFiscalYear[];
    defaultFiscalYear?: number;
  };
  error?: { message?: string };
}

const WORKING_YEAR_STORAGE_KEY = 'operon.workingYear';

function readStoredWorkingYear(fallbackYear: number): number | null {
  if (typeof window === 'undefined') {
    return fallbackYear;
  }
  try {
    const raw = window.sessionStorage.getItem(WORKING_YEAR_STORAGE_KEY);
    if (raw === null) {
      return fallbackYear;
    }
    if (raw === 'ALL') {
      return null;
    }
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed >= 2020 && parsed <= 2100) {
      return parsed;
    }
    return fallbackYear;
  } catch {
    return fallbackYear;
  }
}

async function fetchMeWithRefresh(signal: AbortSignal): Promise<{
  status: 'ok' | 'unauthenticated' | 'error';
  user: ClientAuthUser | null;
  modules: PortalModuleDefinition[];
  fiscalYears: ClientFiscalYear[];
  defaultFiscalYear: number | null;
  error: string | null;
}> {
  let response = await fetch('/api/v1/auth/me', {
    method: 'GET',
    cache: 'no-store',
    signal,
  });

  if (response.status === 401) {
    const refreshRes = await fetch('/api/v1/auth/refresh', {
      method: 'POST',
      cache: 'no-store',
      signal,
    });
    if (!refreshRes.ok) {
      return {
        status: 'unauthenticated',
        user: null,
        modules: [],
        fiscalYears: [],
        defaultFiscalYear: null,
        error: null,
      };
    }
    response = await fetch('/api/v1/auth/me', {
      method: 'GET',
      cache: 'no-store',
      signal,
    });
  }

  if (response.status === 401) {
    return {
      status: 'unauthenticated',
      user: null,
      modules: [],
      fiscalYears: [],
      defaultFiscalYear: null,
      error: null,
    };
  }

  const json = (await response.json().catch(() => null)) as MeApiResponse | null;
  if (!response.ok || !json?.success || !json?.data?.user) {
    return {
      status: 'error',
      user: null,
      modules: [],
      fiscalYears: [],
      defaultFiscalYear: null,
      error: json?.error?.message ?? '__SESSION_LOAD_ERROR__',
    };
  }

  return {
    status: 'ok',
    user: json.data.user,
    modules: json.data.modules ?? [],
    fiscalYears: json.data.fiscalYears ?? [],
    defaultFiscalYear: json.data.defaultFiscalYear ?? null,
    error: null,
  };
}

export interface PortalAuthProviderProps {
  children: ReactNode;
  initialUser?: ClientAuthUser | null;
  initialModules?: PortalModuleDefinition[];
  initialFiscalYears?: ClientFiscalYear[];
  initialDefaultFiscalYear?: number | null;
}

export function PortalAuthProvider({
  children,
  initialUser = null,
  initialModules = [],
  initialFiscalYears = [],
  initialDefaultFiscalYear = null,
}: PortalAuthProviderProps) {
  const router = useRouter();
  const hasInitialSession = initialUser !== null;
  const fallbackYear = initialDefaultFiscalYear ?? new Date().getFullYear();
  const [user, setUser] = useState<ClientAuthUser | null>(initialUser);
  const [modules, setModules] = useState<PortalModuleDefinition[]>(
    hasInitialSession ? initialModules : [],
  );
  const [fiscalYears, setFiscalYears] = useState<ClientFiscalYear[]>(initialFiscalYears);
  const [defaultFiscalYear, setDefaultFiscalYear] = useState<number>(fallbackYear);
  const [selectedYear, setSelectedYearState] = useState<number | null>(() =>
    readStoredWorkingYear(fallbackYear),
  );
  const [isLoading, setIsLoading] = useState<boolean>(!hasInitialSession);
  const [error, setError] = useState<string | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<number | null>(() => {
    if (initialUser && !initialUser.hasAllBranches && initialUser.branches.length > 0) {
      return initialUser.branches[0]?.id ?? null;
    }
    return null;
  });

  const setSelectedYear = useCallback((year: number | null) => {
    setSelectedYearState(year);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(
          WORKING_YEAR_STORAGE_KEY,
          year === null ? 'ALL' : String(year),
        );
      } catch {
        // Ignore storage quota / privacy mode errors
      }
    }
  }, []);

  const refreshFiscalYears = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/core/fiscal-years', { cache: 'no-store' });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: { items?: ClientFiscalYear[]; defaultYear?: number };
      } | null;
      if (res.ok && json?.success && json.data?.items) {
        setFiscalYears(json.data.items);
        if (typeof json.data.defaultYear === 'number') {
          setDefaultFiscalYear(json.data.defaultYear);
        }
      }
    } catch {
      // Keep current cached fiscal years on transient network errors
    }
  }, []);

  const applySessionResult = useCallback(
    (result: {
      status: 'ok' | 'unauthenticated' | 'error';
      user: ClientAuthUser | null;
      modules: PortalModuleDefinition[];
      fiscalYears: ClientFiscalYear[];
      defaultFiscalYear: number | null;
      error: string | null;
    }) => {
      if (result.status === 'unauthenticated') {
        invalidateReferenceCache();
        setUser(null);
        setModules([]);
        setFiscalYears([]);
        setIsLoading(false);
        router.replace('/login');
        return;
      }
      setUser(result.user);
      setModules(result.modules);
      if (result.fiscalYears.length > 0) {
        setFiscalYears(result.fiscalYears);
      }
      if (typeof result.defaultFiscalYear === 'number') {
        setDefaultFiscalYear(result.defaultFiscalYear);
      }
      setError(result.error);
      if (result.user && !result.user.hasAllBranches && result.user.branches.length > 0) {
        setSelectedBranchId((prev) => prev ?? result.user?.branches[0]?.id ?? null);
      }
      setIsLoading(false);
    },
    [router],
  );

  useEffect(() => {
    if (hasInitialSession) {
      return;
    }
    const controller = new AbortController();
    fetchMeWithRefresh(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          applySessionResult(result);
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setError('__AUTH_SERVER_ERROR__');
        setIsLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [applySessionResult, hasInitialSession]);

  const refreshSession = useCallback(async () => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    try {
      const result = await fetchMeWithRefresh(controller.signal);
      applySessionResult(result);
    } catch {
      setError('__AUTH_SERVER_ERROR__');
      setIsLoading(false);
    }
  }, [applySessionResult]);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/v1/auth/logout', { method: 'POST' });
    } finally {
      invalidateReferenceCache();
      setUser(null);
      setModules([]);
      router.replace('/login');
    }
  }, [router]);

  const hasPermission = useCallback(
    (permission: string): boolean => {
      if (!user) {
        return false;
      }
      if (user.isSuperAdmin) {
        return true;
      }
      return user.permissions.includes(permission);
    },
    [user],
  );

  const activeFiscalYear = useMemo<ClientFiscalYear | null>(() => {
    if (selectedYear === null) {
      return null;
    }
    return fiscalYears.find((fy) => fy.year === selectedYear) ?? null;
  }, [fiscalYears, selectedYear]);

  const value = useMemo<PortalAuthContextValue>(
    () => ({
      user,
      modules,
      fiscalYears,
      defaultFiscalYear,
      selectedYear,
      setSelectedYear,
      activeFiscalYear,
      refreshFiscalYears,
      isLoading,
      error,
      selectedBranchId,
      setSelectedBranchId,
      hasPermission,
      refreshSession,
      logout,
    }),
    [
      user,
      modules,
      fiscalYears,
      defaultFiscalYear,
      selectedYear,
      setSelectedYear,
      activeFiscalYear,
      refreshFiscalYears,
      isLoading,
      error,
      selectedBranchId,
      hasPermission,
      refreshSession,
      logout,
    ],
  );

  return <PortalAuthContext.Provider value={value}>{children}</PortalAuthContext.Provider>;
}

export function usePortalAuth(): PortalAuthContextValue {
  const ctx = useContext(PortalAuthContext);
  if (!ctx) {
    throw new Error('usePortalAuth must be used within a PortalAuthProvider.');
  }
  return ctx;
}
