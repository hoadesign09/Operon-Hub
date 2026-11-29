import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { PortalAuthProvider, type ClientAuthUser } from '@/components/portal/PortalAuthContext';
import { PortalShell } from '@/layouts/PortalShell';
import { loadAuthContext } from '@/modules/auth/auth.service';
import { ACCESS_TOKEN_COOKIE, verifyAccessToken } from '@/modules/auth/jwt';
import { getAuthorizedModules, type PortalModuleDefinition } from '@/modules/registry';

async function loadInitialPortalSession(): Promise<{
  initialUser: ClientAuthUser | null;
  initialModules: PortalModuleDefinition[];
}> {
  try {
    const cookieStore = await cookies();
    const accessToken = cookieStore.get(ACCESS_TOKEN_COOKIE)?.value;
    if (!accessToken) {
      return { initialUser: null, initialModules: [] };
    }

    const payload = await verifyAccessToken(accessToken);
    if (!payload) {
      return { initialUser: null, initialModules: [] };
    }

    const auth = await loadAuthContext(payload.userId);
    if (!auth || auth.status !== 'ACTIVE') {
      return { initialUser: null, initialModules: [] };
    }

    const modules = getAuthorizedModules(auth.permissions, auth.isSuperAdmin);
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
    };
  } catch {
    return { initialUser: null, initialModules: [] };
  }
}

export default async function PortalGroupLayout({ children }: { children: ReactNode }) {
  const { initialUser, initialModules } = await loadInitialPortalSession();

  return (
    <PortalAuthProvider initialUser={initialUser} initialModules={initialModules}>
      <PortalShell>{children}</PortalShell>
    </PortalAuthProvider>
  );
}
