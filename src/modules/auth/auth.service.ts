import { getDb, type DataScope } from '@/config/database';
import { getServerEnv } from '@/config/env';
import { hashPassword, verifyPassword } from '@/lib/portable/password-hasher';
import { generateSecureToken, sha256Hex } from '@/lib/portable/token-hash';
import { createTtlCache, type TtlCache } from '@/lib/portable/ttl-cache';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { signAccessToken } from '@/modules/auth/jwt';
import { AppError } from '@/shared/api-response';

const DATA_SCOPE_PRIORITY: Record<DataScope, number> = {
  OWN: 1,
  DEPARTMENT: 2,
  BRANCH: 3,
  ALL: 4,
};

const SUPER_ADMIN_ROLE_CODE = 'SUPER_ADMIN';
export const BRANCH_VIEW_ALL_PERMISSION = 'core.branches.view_all';
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const AUTH_CONTEXT_CACHE_TTL_MS = 30_000;
const ALL_PERMISSIONS_CACHE_TTL_MS = 5 * 60 * 1000;
const AUTH_CONTEXT_CACHE_MAX_ENTRIES = 500;

interface GlobalAuthCacheContainer {
  __operonAuthContextCache?: TtlCache<number, AuthContext | null>;
  __operonAllPermissionsCache?: TtlCache<string, string[]>;
}

const globalAuthCache = globalThis as unknown as GlobalAuthCacheContainer;

function getAuthContextCache(): TtlCache<number, AuthContext | null> {
  if (!globalAuthCache.__operonAuthContextCache) {
    globalAuthCache.__operonAuthContextCache = createTtlCache<number, AuthContext | null>({
      ttlMs: AUTH_CONTEXT_CACHE_TTL_MS,
      maxEntries: AUTH_CONTEXT_CACHE_MAX_ENTRIES,
    });
  }
  return globalAuthCache.__operonAuthContextCache;
}

function getAllPermissionsCache(): TtlCache<string, string[]> {
  if (!globalAuthCache.__operonAllPermissionsCache) {
    globalAuthCache.__operonAllPermissionsCache = createTtlCache<string, string[]>({
      ttlMs: ALL_PERMISSIONS_CACHE_TTL_MS,
      maxEntries: 2,
    });
  }
  return globalAuthCache.__operonAllPermissionsCache;
}

export function invalidateAuthContextCache(userId?: number): void {
  const authCache = getAuthContextCache();
  if (typeof userId === 'number' && Number.isInteger(userId) && userId > 0) {
    authCache.delete(userId);
    return;
  }
  authCache.clear();
  getAllPermissionsCache().clear();
}

export interface AuthBranchSummary {
  id: number;
  code: string;
  name: string;
  nameEn?: string | null;
  isHeadquarters: boolean;
}

export interface AuthRoleSummary {
  id: number;
  code: string;
  name: string;
  nameEn?: string | null;
  dataScope: DataScope;
  branchId: number | null;
}

export interface AuthContext {
  userId: number;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  status: 'ACTIVE' | 'LOCKED';
  roles: AuthRoleSummary[];
  permissions: string[];
  dataScope: DataScope;
  isSuperAdmin: boolean;
  hasAllBranches: boolean;
  branchIds: number[];
  branches: AuthBranchSummary[];
}

export interface SessionMeta {
  userAgent: string | null;
  ipAddress: string | null;
}

export function resolveHighestDataScope(scopes: DataScope[]): DataScope {
  if (scopes.length === 0) {
    return 'OWN';
  }
  return scopes.reduce<DataScope>((highest, current) => {
    return DATA_SCOPE_PRIORITY[current] > DATA_SCOPE_PRIORITY[highest] ? current : highest;
  }, 'OWN');
}

export function hasRequiredPermission(
  auth: Pick<AuthContext, 'isSuperAdmin' | 'permissions'>,
  permission?: string,
): boolean {
  if (!permission) {
    return true;
  }
  if (auth.isSuperAdmin) {
    return true;
  }
  return auth.permissions.includes(permission);
}

async function loadAuthContextUncached(userId: number): Promise<AuthContext | null> {
  const db = getDb();

  const [user, roleRows] = await Promise.all([
    db
      .selectFrom('users')
      .select(['id', 'email', 'full_name', 'avatar_url', 'status'])
      .where('id', '=', userId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst(),
    db
      .selectFrom('user_roles')
      .innerJoin('roles', 'roles.id', 'user_roles.role_id')
      .select([
        'roles.id as role_id',
        'roles.code as role_code',
        'roles.name as role_name',
        'roles.name_en as role_name_en',
        'roles.data_scope as data_scope',
        'user_roles.branch_id as branch_id',
      ])
      .where('user_roles.user_id', '=', userId)
      .where('roles.deleted_at', 'is', null)
      .execute(),
  ]);

  if (!user) {
    return null;
  }

  const roles: AuthRoleSummary[] = roleRows.map((r) => ({
    id: Number(r.role_id),
    code: r.role_code,
    name: r.role_name,
    nameEn: r.role_name_en ?? null,
    dataScope: r.data_scope,
    branchId: r.branch_id !== null ? Number(r.branch_id) : null,
  }));

  const roleIds = Array.from(new Set(roles.map((r) => r.id)));
  const isSuperAdmin = roles.some((r) => r.code === SUPER_ADMIN_ROLE_CODE);
  const roleDataScope = isSuperAdmin
    ? 'ALL'
    : resolveHighestDataScope(roles.map((r) => r.dataScope));

  const permissionsPromise = isSuperAdmin
    ? process.env.VITEST === 'true'
      ? db
          .selectFrom('permissions')
          .select(['code'])
          .execute()
          .then((rows) => rows.map((p) => p.code))
      : getAllPermissionsCache().getOrLoad('all', async () => {
          const allPerms = await db.selectFrom('permissions').select(['code']).execute();
          return allPerms.map((p) => p.code);
        })
    : roleIds.length > 0
      ? db
          .selectFrom('role_permissions')
          .innerJoin('permissions', 'permissions.id', 'role_permissions.permission_id')
          .select(['permissions.code'])
          .where('role_permissions.role_id', 'in', roleIds)
          .distinct()
          .execute()
          .then((rows) => rows.map((p) => p.code))
      : Promise.resolve<string[]>([]);

  const [permissions, primaryEmployee, extraAccessRows] = await Promise.all([
    permissionsPromise,
    db
      .selectFrom('employees')
      .select(['branch_id'])
      .where('user_id', '=', userId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst(),
    db.selectFrom('user_branch_access').select(['branch_id']).where('user_id', '=', userId).execute(),
  ]);

  // Branch isolation: only SUPER_ADMIN or roles holding `core.branches.view_all` see every branch.
  const hasAllBranches = isSuperAdmin || permissions.includes(BRANCH_VIEW_ALL_PERMISSION);
  const dataScope: DataScope =
    !hasAllBranches && roleDataScope === 'ALL' ? 'BRANCH' : roleDataScope;

  const assignedBranchIds = Array.from(
    new Set<number>([
      ...(primaryEmployee ? [Number(primaryEmployee.branch_id)] : []),
      ...extraAccessRows.map((r) => Number(r.branch_id)),
      ...roles.map((r) => r.branchId).filter((id): id is number => id !== null),
    ]),
  );

  const branches: AuthBranchSummary[] =
    !hasAllBranches && assignedBranchIds.length === 0
      ? []
      : await (() => {
          let branchQuery = db
            .selectFrom('branches')
            .select(['id', 'code', 'name', 'name_en', 'is_headquarters'])
            .where('deleted_at', 'is', null)
            .where('is_active', '=', 1)
            .orderBy('is_headquarters', 'desc')
            .orderBy('name', 'asc');
          if (!hasAllBranches) {
            branchQuery = branchQuery.where('id', 'in', assignedBranchIds);
          }
          return branchQuery.execute().then((rows) =>
            rows.map((b) => ({
              id: Number(b.id),
              code: b.code,
              name: b.name,
              nameEn: b.name_en ?? null,
              isHeadquarters: Boolean(b.is_headquarters),
            })),
          );
        })();

  return {
    userId: Number(user.id),
    email: user.email,
    fullName: user.full_name,
    avatarUrl: user.avatar_url,
    status: user.status,
    roles,
    permissions,
    dataScope,
    isSuperAdmin,
    hasAllBranches,
    branchIds: branches.map((b) => b.id),
    branches,
  };
}

export async function loadAuthContext(
  userId: number,
  options?: { bypassCache?: boolean; forceCache?: boolean },
): Promise<AuthContext | null> {
  const shouldBypass =
    options?.bypassCache === true ||
    (process.env.VITEST === 'true' && options?.forceCache !== true);

  if (shouldBypass) {
    return loadAuthContextUncached(userId);
  }

  return getAuthContextCache().getOrLoad(userId, () => loadAuthContextUncached(userId), {
    shouldCache: (val) => val !== null && val.status === 'ACTIVE',
  });
}

export async function loginWithPassword(
  email: string,
  password: string,
  meta: SessionMeta,
): Promise<{
  accessToken: string;
  refreshToken: string;
  refreshExpiresDays: number;
  user: AuthContext;
}> {
  const db = getDb();
  const normalizedEmail = email.trim().toLowerCase();

  const userRow = await db
    .selectFrom('users')
    .select(['id', 'email', 'password_hash', 'status'])
    .where('email', '=', normalizedEmail)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!userRow) {
    throw new AppError('INVALID_CREDENTIALS', 'Email hoặc mật khẩu không chính xác.', 401);
  }

  if (userRow.status === 'LOCKED') {
    throw new AppError(
      'ACCOUNT_LOCKED',
      'Tài khoản của bạn đang bị khóa. Vui lòng liên hệ quản trị viên.',
      403,
    );
  }

  const isPasswordValid = await verifyPassword(password, userRow.password_hash);
  if (!isPasswordValid) {
    throw new AppError('INVALID_CREDENTIALS', 'Email hoặc mật khẩu không chính xác.', 401);
  }

  const userId = Number(userRow.id);
  const env = getServerEnv();
  const refreshToken = generateSecureToken(32);
  const tokenHash = sha256Hex(refreshToken);
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * MS_PER_DAY);

  await db
    .updateTable('users')
    .set({ last_login_at: new Date() })
    .where('id', '=', userId)
    .execute();

  await db
    .insertInto('refresh_tokens')
    .values({
      user_id: userId,
      token_hash: tokenHash,
      expires_at: expiresAt,
      user_agent: meta.userAgent ? meta.userAgent.slice(0, 255) : null,
      ip_address: meta.ipAddress,
    })
    .execute();

  const accessToken = await signAccessToken({ userId, email: userRow.email });
  const authContext = await loadAuthContext(userId);
  if (!authContext) {
    throw new AppError('UNAUTHORIZED', 'Không thể tải thông tin phiên đăng nhập.', 401);
  }

  await recordAuditLog({
    userId,
    moduleCode: 'core',
    action: 'AUTH_LOGIN',
    entityType: 'users',
    entityId: userId,
    newValues: { email: userRow.email },
    ipAddress: meta.ipAddress,
  });

  return {
    accessToken,
    refreshToken,
    refreshExpiresDays: env.JWT_REFRESH_EXPIRES_DAYS,
    user: authContext,
  };
}

export async function rotateRefreshToken(
  rawRefreshToken: string,
  meta: SessionMeta,
): Promise<{
  accessToken: string;
  refreshToken: string;
  refreshExpiresDays: number;
}> {
  if (!rawRefreshToken) {
    throw new AppError('INVALID_REFRESH_TOKEN', 'Phiên đăng nhập đã hết hạn.', 401);
  }

  const db = getDb();
  const tokenHash = sha256Hex(rawRefreshToken);

  const existing = await db
    .selectFrom('refresh_tokens')
    .select(['id', 'user_id', 'expires_at', 'revoked_at'])
    .where('token_hash', '=', tokenHash)
    .executeTakeFirst();

  if (!existing || existing.revoked_at !== null || new Date(existing.expires_at) <= new Date()) {
    throw new AppError('INVALID_REFRESH_TOKEN', 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi.', 401);
  }

  const userId = Number(existing.user_id);
  const userRow = await db
    .selectFrom('users')
    .select(['id', 'email', 'status'])
    .where('id', '=', userId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!userRow || userRow.status !== 'ACTIVE') {
    throw new AppError('UNAUTHORIZED', 'Tài khoản không còn hiệu lực.', 401);
  }

  const env = getServerEnv();
  const nextRefreshToken = generateSecureToken(32);
  const nextTokenHash = sha256Hex(nextRefreshToken);
  const nextExpiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * MS_PER_DAY);

  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('refresh_tokens')
      .set({ revoked_at: new Date() })
      .where('id', '=', Number(existing.id))
      .execute();

    await trx
      .insertInto('refresh_tokens')
      .values({
        user_id: userId,
        token_hash: nextTokenHash,
        expires_at: nextExpiresAt,
        user_agent: meta.userAgent ? meta.userAgent.slice(0, 255) : null,
        ip_address: meta.ipAddress,
      })
      .execute();
  });

  const accessToken = await signAccessToken({ userId, email: userRow.email });
  return {
    accessToken,
    refreshToken: nextRefreshToken,
    refreshExpiresDays: env.JWT_REFRESH_EXPIRES_DAYS,
  };
}

export async function logoutSession(rawRefreshToken?: string): Promise<void> {
  if (!rawRefreshToken) {
    return;
  }
  const db = getDb();
  const tokenHash = sha256Hex(rawRefreshToken);
  await db
    .updateTable('refresh_tokens')
    .set({ revoked_at: new Date() })
    .where('token_hash', '=', tokenHash)
    .where('revoked_at', 'is', null)
    .execute();
}

export async function changeUserPassword(
  userId: number,
  currentPassword: string,
  newPassword: string,
  ipAddress: string | null,
): Promise<void> {
  const db = getDb();

  const userRow = await db
    .selectFrom('users')
    .select(['id', 'password_hash'])
    .where('id', '=', userId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!userRow) {
    throw new AppError('USER_NOT_FOUND', 'Không tìm thấy tài khoản.', 404);
  }

  const isCurrentValid = await verifyPassword(currentPassword, userRow.password_hash);
  if (!isCurrentValid) {
    throw new AppError('INVALID_CURRENT_PASSWORD', 'Mật khẩu hiện tại không chính xác.', 400);
  }

  const nextHash = await hashPassword(newPassword);

  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('users')
      .set({ password_hash: nextHash, updated_by: userId })
      .where('id', '=', userId)
      .execute();

    await trx
      .updateTable('refresh_tokens')
      .set({ revoked_at: new Date() })
      .where('user_id', '=', userId)
      .where('revoked_at', 'is', null)
      .execute();
  });

  await recordAuditLog({
    userId,
    moduleCode: 'core',
    action: 'AUTH_CHANGE_PASSWORD',
    entityType: 'users',
    entityId: userId,
    newValues: { passwordChanged: true },
    ipAddress,
  });
}

