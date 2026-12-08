import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import {
  PortalAuthProvider,
  type ClientAuthUser,
  type ClientFiscalYear,
} from '@/components/portal/PortalAuthContext';
import { PortalShell } from '@/layouts/PortalShell';
import { loadAuthContext } from '@/modules/auth/auth.service';
import { ACCESS_TOKEN_COOKIE, verifyAccessToken } from '@/modules/auth/jwt';
import { listFiscalYears } from '@/modules/fiscal-years/fiscal-years.service';
import { getAuthorizedModules, type PortalModuleDefinition } from '@/modules/registry';

async function loadInitialPortalSession(): Promise<{
  initialUser: ClientAuthUser | null;
  initialModules: PortalModuleDefinition[];
  initialFiscalYears: ClientFiscalYear[];
  initialDefaultFiscalYear: number | null;
}> {
  try {
    const cookieStore = await cookies();
    const accessToken = cookieStore.get(ACCESS_TOKEN_COOKIE)?.value;
    if (!accessToken) {
      return {
        initialUser: null,
        initialModules: [],
        initialFiscalYears: [],
        initialDefaultFiscalYear: null,
      };
    }

    const payload = await verifyAccessToken(accessToken);
    if (!payload) {
      return {
        initialUser: null,
        initialModules: [],
        initialFiscalYears: [],
        initialDefaultFiscalYear: null,
      };
    }

    const auth = await loadAuthContext(payload.userId);
    if (!auth || auth.status !== 'ACTIVE') {
      return {
        initialUser: null,
        initialModules: [],
        initialFiscalYears: [],
        initialDefaultFiscalYear: null,
      };
    }

    const modules = getAuthorizedModules(auth.permissions, auth.isSuperAdmin);
    const { items: fiscalYears, defaultYear } = await listFiscalYears().catch(() => ({
      items: [],
      defaultYear: new Date().getFullYear(),
    }));

    return {
      initialUser: {
        userId: auth.userId,
        email: auth.email,
        fullName: auth.fullName,
        avatarUrl: auth.avatarUrl,
        status: auth.status,
        roles: auth.roles,
        permissions: auth.permissions,
        dataScope: auth.dataScope,
        isSuperAdmin: auth.isSuperAdmin,
        hasAllBranches: auth.hasAllBranches,
        branches: auth.branches,
      },
      initialModules: modules,
      initialFiscalYears: fiscalYears.map((fy) => ({
        id: fy.id,
        year: fy.year,
        code: fy.code,
        name: fy.name,
        nameEn: fy.nameEn,
        startDate: fy.startDate,
        endDate: fy.endDate,
        status: fy.status,
        isDefault: fy.isDefault,
      })),
      initialDefaultFiscalYear: defaultYear,
    };
  } catch {
    return {
      initialUser: null,
      initialModules: [],
      initialFiscalYears: [],
      initialDefaultFiscalYear: null,
    };
  }
}

export default async function PortalGroupLayout({ children }: { children: ReactNode }) {
  const { initialUser, initialModules, initialFiscalYears, initialDefaultFiscalYear } =
    await loadInitialPortalSession();

  return (
    <PortalAuthProvider
      initialUser={initialUser}
      initialModules={initialModules}
      initialFiscalYears={initialFiscalYears}
      initialDefaultFiscalYear={initialDefaultFiscalYear}
    >
      <PortalShell>{children}</PortalShell>
    </PortalAuthProvider>
  );
}
