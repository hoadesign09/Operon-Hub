import { getDb, type UserStatus } from '@/config/database';
import { hashPassword } from '@/lib/portable/password-hasher';
import {
  buildPaginationMeta,
  parsePaginationParams,
  type PaginationMeta,
} from '@/lib/portable/pagination';
import { recordAuditLog } from '@/modules/audit/audit.service';
import type { DbExecutor } from '@/modules/audit/entity-versions.service';
import {
  BRANCH_VIEW_ALL_PERMISSION,
  invalidateAuthContextCache,
  type AuthContext,
} from '@/modules/auth/auth.service';
import { getBranchScope } from '@/modules/auth/branch-scope';
import type { CreateUserInput, UpdateUserInput } from '@/modules/users/users.schema';
import { AppError } from '@/shared/api-response';

export interface UserRoleAssignmentView {
  roleId: number;
  roleCode: string;
  roleName: string;
  roleNameEn: string | null;
  branchId: number | null;
  branchName: string | null;
  branchNameEn: string | null;
}

export interface UserItem {
  id: number;
  email: string;
  fullName: string;
  status: UserStatus;
  lastLoginAt: string | null;
  createdAt: string;
  assignments: UserRoleAssignmentView[];
  extraBranchIds: number[];
}

export interface UserBranchAccessResult {
  userId: number;
  branchIds: number[];
  branches: Array<{
    id: number;
    code: string;
    name: string;
    nameEn: string | null;
    isHeadquarters: boolean;
  }>;
}

async function fetchUserSnapshot(
  userId: number,
  executor: DbExecutor = getDb(),
): Promise<{
  snapshot: Record<string, unknown>;
  entityCode: string;
  entityLabel: string;
} | null> {
  // Tuyệt đối KHÔNG chọn `password_hash` vào snapshot kiểm toán
  const row = await executor
    .selectFrom('users')
    .select([
      'id',
      'email',
      'full_name',
      'avatar_url',
      'status',
      'last_login_at',
      'created_by',
      'updated_by',
      'deleted_at',
    ])
    .where('id', '=', userId)
    .executeTakeFirst();

  if (!row) {
    return null;
  }

  const roleRows = await executor
    .selectFrom('user_roles as ur')
    .innerJoin('roles as r', 'r.id', 'ur.role_id')
    .select(['ur.role_id', 'r.code as role_code', 'ur.branch_id'])
    .where('ur.user_id', '=', userId)
    .where('r.deleted_at', 'is', null)
    .orderBy('ur.role_id', 'asc')
    .orderBy('ur.branch_id', 'asc')
    .execute();

  return {
    entityCode: row.email,
    entityLabel: row.full_name,
    snapshot: {
      id: Number(row.id),
      email: row.email,
      full_name: row.full_name,
      avatar_url: row.avatar_url,
      status: row.status,
      last_login_at: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
      assignments: roleRows.map((r) => ({
        role_id: Number(r.role_id),
        role_code: r.role_code,
        branch_id: r.branch_id !== null ? Number(r.branch_id) : null,
      })),
      created_by: row.created_by !== null ? Number(row.created_by) : null,
      updated_by: row.updated_by !== null ? Number(row.updated_by) : null,
      deleted_at: row.deleted_at ? new Date(row.deleted_at).toISOString() : null,
    },
  };
}

async function fetchAssignmentsByUserIds(
  userIds: number[],
): Promise<Map<number, UserRoleAssignmentView[]>> {
  const map = new Map<number, UserRoleAssignmentView[]>();
  if (userIds.length === 0) {
    return map;
  }

  const db = getDb();
  const rows = await db
    .selectFrom('user_roles')
    .innerJoin('roles', 'roles.id', 'user_roles.role_id')
    .leftJoin('branches', 'branches.id', 'user_roles.branch_id')
    .select([
      'user_roles.user_id',
      'roles.id as role_id',
      'roles.code as role_code',
      'roles.name as role_name',
      'roles.name_en as role_name_en',
      'user_roles.branch_id',
      'branches.name as branch_name',
      'branches.name_en as branch_name_en',
    ])
    .where('user_roles.user_id', 'in', userIds)
    .where('roles.deleted_at', 'is', null)
    .execute();

  for (const row of rows) {
    const uid = Number(row.user_id);
    const list = map.get(uid) ?? [];
    list.push({
      roleId: Number(row.role_id),
      roleCode: row.role_code,
      roleName: row.role_name,
      roleNameEn: row.role_name_en ?? null,
      branchId: row.branch_id !== null ? Number(row.branch_id) : null,
      branchName: row.branch_name ?? null,
      branchNameEn: row.branch_name_en ?? null,
    });
    map.set(uid, list);
  }

  return map;
}

async function fetchExtraBranchIdsByUserIds(userIds: number[]): Promise<Map<number, number[]>> {
  const map = new Map<number, number[]>();
  if (userIds.length === 0) {
    return map;
  }

  const db = getDb();
  const rows = await db
    .selectFrom('user_branch_access as uba')
    .innerJoin('branches as b', 'b.id', 'uba.branch_id')
    .select(['uba.user_id', 'uba.branch_id'])
    .where('uba.user_id', 'in', userIds)
    .where('b.deleted_at', 'is', null)
    .orderBy('uba.branch_id', 'asc')
    .execute();

  for (const row of rows) {
    const uid = Number(row.user_id);
    const list = map.get(uid) ?? [];
    list.push(Number(row.branch_id));
    map.set(uid, list);
  }

  return map;
}

async function assertCanAccessTargetUser(
  auth: Pick<AuthContext, 'hasAllBranches' | 'branchIds'>,
  targetUserId: number,
): Promise<void> {
  const scope = getBranchScope(auth);
  if (scope === null) {
    return;
  }
  if (scope.length === 0) {
    throw new AppError('USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng.', 404);
  }

  const db = getDb();
  const visible = await db
    .selectFrom('users as u')
    .select(['u.id'])
    .where('u.id', '=', targetUserId)
    .where('u.deleted_at', 'is', null)
    .where((eb) =>
      eb.or([
        eb.exists(
          eb
            .selectFrom('employees as e')
            .select('e.id')
            .whereRef('e.user_id', '=', 'u.id')
            .where('e.deleted_at', 'is', null)
            .where('e.branch_id', 'in', scope),
        ),
        eb.exists(
          eb
            .selectFrom('user_roles as ur')
            .select('ur.user_id')
            .whereRef('ur.user_id', '=', 'u.id')
            .where('ur.branch_id', 'in', scope),
        ),
        eb.exists(
          eb
            .selectFrom('user_branch_access as uba')
            .select('uba.id')
            .whereRef('uba.user_id', '=', 'u.id')
            .where('uba.branch_id', 'in', scope),
        ),
      ]),
    )
    .executeTakeFirst();

  if (!visible) {
    throw new AppError('USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng.', 404);
  }
}

export async function listUsers(
  query: {
    page?: string | null;
    limit?: string | null;
    search?: string | null;
    status?: string | null;
  },
  auth: Pick<AuthContext, 'hasAllBranches' | 'branchIds'>,
): Promise<{ items: UserItem[]; meta: PaginationMeta }> {
  const db = getDb();
  const pagination = parsePaginationParams(
    { page: query.page, limit: query.limit },
    { defaultLimit: 20, maxLimit: 100 },
  );

  const scope = getBranchScope(auth);
  if (scope !== null && scope.length === 0) {
    return { items: [], meta: buildPaginationMeta(0, pagination.page, pagination.limit) };
  }

  let baseQuery = db.selectFrom('users as u').where('u.deleted_at', 'is', null);

  if (scope !== null) {
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb.exists(
          eb
            .selectFrom('employees as e')
            .select('e.id')
            .whereRef('e.user_id', '=', 'u.id')
            .where('e.deleted_at', 'is', null)
            .where('e.branch_id', 'in', scope),
        ),
        eb.exists(
          eb
            .selectFrom('user_roles as ur')
            .select('ur.user_id')
            .whereRef('ur.user_id', '=', 'u.id')
            .where('ur.branch_id', 'in', scope),
        ),
        eb.exists(
          eb
            .selectFrom('user_branch_access as uba')
            .select('uba.id')
            .whereRef('uba.user_id', '=', 'u.id')
            .where('uba.branch_id', 'in', scope),
        ),
      ]),
    );
  }

  if (query.search && query.search.trim().length > 0) {
    const keyword = `%${query.search.trim()}%`;
    baseQuery = baseQuery.where((eb) =>
      eb.or([eb('u.email', 'like', keyword), eb('u.full_name', 'like', keyword)]),
    );
  }

  if (query.status === 'ACTIVE' || query.status === 'LOCKED') {
    baseQuery = baseQuery.where('u.status', '=', query.status);
  }

  const [countRow, userRows] = await Promise.all([
    baseQuery
      .select((eb) => eb.fn.count<number>('u.id').as('total'))
      .executeTakeFirst(),
    baseQuery
      .select(['u.id', 'u.email', 'u.full_name', 'u.status', 'u.last_login_at', 'u.created_at'])
      .orderBy('u.created_at', 'desc')
      .limit(pagination.limit)
      .offset(pagination.offset)
      .execute(),
  ]);
  const total = Number(countRow?.total ?? 0);

  const userIds = userRows.map((u) => Number(u.id));
  const [assignmentsMap, extraBranchIdsMap] = await Promise.all([
    fetchAssignmentsByUserIds(userIds),
    fetchExtraBranchIdsByUserIds(userIds),
  ]);

  const items: UserItem[] = userRows.map((u) => {
    const id = Number(u.id);
    return {
      id,
      email: u.email,
      fullName: u.full_name,
      status: u.status,
      lastLoginAt: u.last_login_at ? new Date(u.last_login_at).toISOString() : null,
      createdAt: new Date(u.created_at).toISOString(),
      assignments: assignmentsMap.get(id) ?? [],
      extraBranchIds: extraBranchIdsMap.get(id) ?? [],
    };
  });

  return {
    items,
    meta: buildPaginationMeta(total, pagination.page, pagination.limit),
  };
}

async function validateAssignments(
  assignments: Array<{ roleId: number; branchId?: number | null }>,
  auth: Pick<AuthContext, 'hasAllBranches' | 'branchIds'>,
): Promise<void> {
  const db = getDb();
  const uniqueRoleIds = Array.from(new Set(assignments.map((a) => a.roleId)));
  const foundRoles = await db
    .selectFrom('roles')
    .select(['id', 'code'])
    .where('id', 'in', uniqueRoleIds)
    .where('deleted_at', 'is', null)
    .execute();

  if (foundRoles.length !== uniqueRoleIds.length) {
    throw new AppError('INVALID_ROLE', 'Một hoặc nhiều vai trò được chọn không tồn tại.', 400);
  }

  if (!auth.hasAllBranches) {
    if (foundRoles.some((r) => r.code === 'SUPER_ADMIN')) {
      throw new AppError(
        'FORBIDDEN_ROLE',
        'Bạn không có quyền gán vai trò quản trị toàn hệ thống.',
        403,
      );
    }
    const crossBranchRole = await db
      .selectFrom('role_permissions as rp')
      .innerJoin('permissions as p', 'p.id', 'rp.permission_id')
      .select(['rp.role_id'])
      .where('rp.role_id', 'in', uniqueRoleIds)
      .where('p.code', '=', BRANCH_VIEW_ALL_PERMISSION)
      .executeTakeFirst();

    if (crossBranchRole) {
      throw new AppError(
        'FORBIDDEN_ROLE',
        'Bạn không có quyền gán vai trò có phạm vi xem toàn bộ chi nhánh.',
        403,
      );
    }

    for (const item of assignments) {
      if (item.branchId === null || item.branchId === undefined) {
        throw new AppError(
          'FORBIDDEN_BRANCH',
          'Bạn phải chỉ định chi nhánh thuộc phạm vi quản lý của mình.',
          403,
        );
      }
      if (!auth.branchIds.includes(Number(item.branchId))) {
        throw new AppError(
          'FORBIDDEN_BRANCH',
          'Bạn không có quyền gán người dùng vào chi nhánh ngoài phạm vi quản lý.',
          403,
        );
      }
    }
  }

  const uniqueBranchIds = Array.from(
    new Set(
      assignments
        .map((a) => a.branchId)
        .filter((id): id is number => id !== null && id !== undefined),
    ),
  );

  if (uniqueBranchIds.length > 0) {
    const foundBranches = await db
      .selectFrom('branches')
      .select(['id'])
      .where('id', 'in', uniqueBranchIds)
      .where('deleted_at', 'is', null)
      .execute();

    if (foundBranches.length !== uniqueBranchIds.length) {
      throw new AppError('INVALID_BRANCH', 'Một hoặc nhiều chi nhánh được chọn không tồn tại.', 400);
    }
  }
}

export async function createUser(
  input: CreateUserInput,
  auth: Pick<AuthContext, 'userId' | 'hasAllBranches' | 'branchIds'>,
  ipAddress: string | null,
): Promise<UserItem> {
  const actorId = auth.userId;
  const db = getDb();

  const existing = await db
    .selectFrom('users')
    .select(['id'])
    .where('email', '=', input.email)
    .executeTakeFirst();

  if (existing) {
    throw new AppError('EMAIL_ALREADY_EXISTS', `Email "${input.email}" đã tồn tại trong hệ thống.`, 409);
  }

  await validateAssignments(input.assignments, auth);
  const passwordHash = await hashPassword(input.password);

  const createdId = await db.transaction().execute(async (trx) => {
    const inserted = await trx
      .insertInto('users')
      .values({
        email: input.email,
        password_hash: passwordHash,
        full_name: input.fullName,
        status: input.status,
        created_by: actorId,
        updated_by: actorId,
      })
      .executeTakeFirstOrThrow();

    const userId = Number(inserted.insertId);
    for (const item of input.assignments) {
      await trx
        .insertInto('user_roles')
        .values({
          user_id: userId,
          role_id: item.roleId,
          branch_id: item.branchId ?? null,
        })
        .execute();
    }

    const after = await fetchUserSnapshot(userId, trx);
    await recordAuditLog({
      userId: actorId,
      moduleCode: 'core',
      action: 'USER_CREATE',
      actionType: 'CREATE',
      entityType: 'users',
      entityId: userId,
      entityCode: after?.entityCode ?? input.email,
      entityLabel: after?.entityLabel ?? input.fullName,
      oldValues: null,
      newValues: after?.snapshot ?? null,
      ipAddress,
      trx,
    });

    return userId;
  });

  invalidateAuthContextCache(createdId);

  const userRow = await db
    .selectFrom('users')
    .select(['id', 'email', 'full_name', 'status', 'last_login_at', 'created_at'])
    .where('id', '=', createdId)
    .executeTakeFirstOrThrow();

  const [assignmentsMap, extraBranchIdsMap] = await Promise.all([
    fetchAssignmentsByUserIds([createdId]),
    fetchExtraBranchIdsByUserIds([createdId]),
  ]);
  const createdUser: UserItem = {
    id: createdId,
    email: userRow.email,
    fullName: userRow.full_name,
    status: userRow.status,
    lastLoginAt: null,
    createdAt: new Date(userRow.created_at).toISOString(),
    assignments: assignmentsMap.get(createdId) ?? [],
    extraBranchIds: extraBranchIdsMap.get(createdId) ?? [],
  };

  return createdUser;
}

export async function updateUser(
  userId: number,
  input: UpdateUserInput,
  auth: Pick<AuthContext, 'userId' | 'hasAllBranches' | 'branchIds'>,
  ipAddress: string | null,
): Promise<UserItem> {
  const actorId = auth.userId;
  const db = getDb();

  const existing = await db
    .selectFrom('users')
    .select(['id', 'email', 'full_name', 'status'])
    .where('id', '=', userId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError('USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng.', 404);
  }

  await assertCanAccessTargetUser(auth, userId);

  if (userId === actorId && input.status === 'LOCKED') {
    throw new AppError(
      'CANNOT_LOCK_SELF',
      'Bạn không thể tự khóa chính tài khoản đang đăng nhập.',
      400,
    );
  }

  if (input.assignments) {
    await validateAssignments(input.assignments, auth);
  }

  await db.transaction().execute(async (trx) => {
    const before = await fetchUserSnapshot(userId, trx);

    await trx
      .updateTable('users')
      .set({
        full_name: input.fullName ?? existing.full_name,
        status: input.status ?? existing.status,
        updated_by: actorId,
      })
      .where('id', '=', userId)
      .execute();

    if (input.assignments) {
      await trx.deleteFrom('user_roles').where('user_id', '=', userId).execute();
      for (const item of input.assignments) {
        await trx
          .insertInto('user_roles')
          .values({
            user_id: userId,
            role_id: item.roleId,
            branch_id: item.branchId ?? null,
          })
          .execute();
      }
    }

    if (input.status === 'LOCKED') {
      await trx
        .updateTable('refresh_tokens')
        .set({ revoked_at: new Date() })
        .where('user_id', '=', userId)
        .where('revoked_at', 'is', null)
        .execute();
    }

    const after = await fetchUserSnapshot(userId, trx);
    const isStatusOnlyChange =
      input.status !== undefined &&
      input.status !== existing.status &&
      input.fullName === undefined &&
      input.assignments === undefined;

    await recordAuditLog({
      userId: actorId,
      moduleCode: 'core',
      action: 'USER_UPDATE',
      actionType: isStatusOnlyChange ? 'STATUS_CHANGE' : 'UPDATE',
      entityType: 'users',
      entityId: userId,
      entityCode: after?.entityCode ?? existing.email,
      entityLabel: after?.entityLabel ?? input.fullName ?? existing.full_name,
      oldValues: before?.snapshot ?? null,
      newValues: after?.snapshot ?? null,
      ipAddress,
      trx,
    });
  });

  invalidateAuthContextCache(userId);

  const updatedRow = await db
    .selectFrom('users')
    .select(['id', 'email', 'full_name', 'status', 'last_login_at', 'created_at'])
    .where('id', '=', userId)
    .executeTakeFirstOrThrow();

  const [assignmentsMap, extraBranchIdsMap] = await Promise.all([
    fetchAssignmentsByUserIds([userId]),
    fetchExtraBranchIdsByUserIds([userId]),
  ]);
  const updatedUser: UserItem = {
    id: userId,
    email: updatedRow.email,
    fullName: updatedRow.full_name,
    status: updatedRow.status,
    lastLoginAt: updatedRow.last_login_at ? new Date(updatedRow.last_login_at).toISOString() : null,
    createdAt: new Date(updatedRow.created_at).toISOString(),
    assignments: assignmentsMap.get(userId) ?? [],
    extraBranchIds: extraBranchIdsMap.get(userId) ?? [],
  };

  return updatedUser;
}

export async function getUserBranchAccess(
  userId: number,
  auth: Pick<AuthContext, 'hasAllBranches' | 'branchIds'>,
): Promise<UserBranchAccessResult> {
  const db = getDb();
  const user = await db
    .selectFrom('users')
    .select(['id'])
    .where('id', '=', userId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!user) {
    throw new AppError('USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng.', 404);
  }

  await assertCanAccessTargetUser(auth, userId);

  const rows = await db
    .selectFrom('user_branch_access as uba')
    .innerJoin('branches as b', 'b.id', 'uba.branch_id')
    .select(['b.id', 'b.code', 'b.name', 'b.name_en', 'b.is_headquarters'])
    .where('uba.user_id', '=', userId)
    .where('b.deleted_at', 'is', null)
    .orderBy('b.is_headquarters', 'desc')
    .orderBy('b.name', 'asc')
    .execute();

  const branches = rows.map((r) => ({
    id: Number(r.id),
    code: r.code,
    name: r.name,
    nameEn: r.name_en ?? null,
    isHeadquarters: Boolean(r.is_headquarters),
  }));

  return {
    userId,
    branchIds: branches.map((b) => b.id),
    branches,
  };
}

export async function updateUserBranchAccess(
  userId: number,
  branchIds: number[],
  auth: Pick<AuthContext, 'userId' | 'hasAllBranches' | 'branchIds'>,
  ipAddress: string | null,
): Promise<UserBranchAccessResult> {
  const db = getDb();
  const user = await db
    .selectFrom('users')
    .select(['id', 'email', 'full_name'])
    .where('id', '=', userId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!user) {
    throw new AppError('USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng.', 404);
  }

  await assertCanAccessTargetUser(auth, userId);

  const uniqueBranchIds = Array.from(new Set(branchIds.map(Number))).filter(
    (id) => Number.isInteger(id) && id > 0,
  );

  if (!auth.hasAllBranches) {
    for (const bid of uniqueBranchIds) {
      if (!auth.branchIds.includes(bid)) {
        throw new AppError(
          'FORBIDDEN_BRANCH',
          'Bạn không có quyền cấp quyền truy cập chi nhánh ngoài phạm vi quản lý của mình.',
          403,
        );
      }
    }
  }

  if (uniqueBranchIds.length > 0) {
    const foundBranches = await db
      .selectFrom('branches')
      .select(['id'])
      .where('id', 'in', uniqueBranchIds)
      .where('deleted_at', 'is', null)
      .execute();

    if (foundBranches.length !== uniqueBranchIds.length) {
      throw new AppError('INVALID_BRANCH', 'Một hoặc nhiều chi nhánh được chọn không tồn tại.', 400);
    }
  }

  await db.transaction().execute(async (trx) => {
    const existingRows = await trx
      .selectFrom('user_branch_access')
      .select(['branch_id'])
      .where('user_id', '=', userId)
      .orderBy('branch_id', 'asc')
      .execute();
    const oldBranchIds = existingRows.map((r) => Number(r.branch_id));

    await trx.deleteFrom('user_branch_access').where('user_id', '=', userId).execute();

    if (uniqueBranchIds.length > 0) {
      await trx
        .insertInto('user_branch_access')
        .values(
          uniqueBranchIds.map((bid) => ({
            user_id: userId,
            branch_id: bid,
            granted_by: auth.userId,
          })),
        )
        .execute();
    }

    await recordAuditLog({
      userId: auth.userId,
      moduleCode: 'core',
      action: 'USER_BRANCH_ACCESS_UPDATE',
      actionType: 'UPDATE',
      entityType: 'users',
      entityId: userId,
      entityCode: user.email,
      entityLabel: user.full_name,
      oldValues: { extra_branch_ids: oldBranchIds },
      newValues: { extra_branch_ids: [...uniqueBranchIds].sort((a, b) => a - b) },
      ipAddress,
      trx,
    });
  });

  invalidateAuthContextCache(userId);
  return getUserBranchAccess(userId, auth);
}
