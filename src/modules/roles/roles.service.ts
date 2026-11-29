import { getDb, type DataScope } from '@/config/database';
import { recordAuditLog } from '@/modules/audit/audit.service';
import type { DbExecutor } from '@/modules/audit/entity-versions.service';
import { invalidateAuthContextCache, type AuthContext } from '@/modules/auth/auth.service';
import { AppError } from '@/shared/api-response';

const SUPER_ADMIN_CODE = 'SUPER_ADMIN';

export interface RoleItem {
  id: number;
  code: string;
  name: string;
  nameEn: string | null;
  dataScope: DataScope;
  description: string | null;
  isSystem: boolean;
  permissionIds: number[];
  userCount: number;
}

export interface PermissionItem {
  id: number;
  moduleCode: string;
  code: string;
  name: string;
  nameEn: string | null;
  description: string | null;
}

export async function listRoles(): Promise<RoleItem[]> {
  const db = getDb();

  const roles = await db
    .selectFrom('roles')
    .select(['id', 'code', 'name', 'name_en', 'data_scope', 'description', 'is_system'])
    .where('deleted_at', 'is', null)
    .orderBy('id', 'asc')
    .execute();

  if (roles.length === 0) {
    return [];
  }

  const roleIds = roles.map((r) => Number(r.id));

  const [rolePermRows, userCountRows] = await Promise.all([
    db
      .selectFrom('role_permissions')
      .select(['role_id', 'permission_id'])
      .where('role_id', 'in', roleIds)
      .execute(),
    db
      .selectFrom('user_roles')
      .select(['role_id'])
      .select((eb) => eb.fn.count<number>('user_id').distinct().as('total'))
      .where('role_id', 'in', roleIds)
      .groupBy('role_id')
      .execute(),
  ]);

  const permsByRole = new Map<number, number[]>();
  for (const row of rolePermRows) {
    const rid = Number(row.role_id);
    const list = permsByRole.get(rid) ?? [];
    list.push(Number(row.permission_id));
    permsByRole.set(rid, list);
  }

  const userCountByRole = new Map<number, number>(
    userCountRows.map((row) => [Number(row.role_id), Number(row.total)]),
  );

  return roles.map((r) => {
    const id = Number(r.id);
    return {
      id,
      code: r.code,
      name: r.name,
      nameEn: r.name_en ?? null,
      dataScope: r.data_scope,
      description: r.description,
      isSystem: Boolean(r.is_system),
      permissionIds: permsByRole.get(id) ?? [],
      userCount: userCountByRole.get(id) ?? 0,
    };
  });
}

export async function listPermissions(): Promise<{
  items: PermissionItem[];
  grouped: Record<string, PermissionItem[]>;
}> {
  const db = getDb();
  const rows = await db
    .selectFrom('permissions')
    .select(['id', 'module_code', 'code', 'name', 'name_en', 'description'])
    .orderBy('module_code', 'asc')
    .orderBy('code', 'asc')
    .execute();

  const items: PermissionItem[] = rows.map((row) => ({
    id: Number(row.id),
    moduleCode: row.module_code,
    code: row.code,
    name: row.name,
    nameEn: row.name_en ?? null,
    description: row.description,
  }));

  const grouped: Record<string, PermissionItem[]> = {};
  for (const item of items) {
    const group = grouped[item.moduleCode] ?? [];
    group.push(item);
    grouped[item.moduleCode] = group;
  }

  return { items, grouped };
}

async function fetchRoleSnapshot(
  roleId: number,
  executor: DbExecutor = getDb(),
): Promise<{
  snapshot: Record<string, unknown>;
  entityCode: string;
  entityLabel: string;
} | null> {
  const row = await executor
    .selectFrom('roles')
    .select([
      'id',
      'code',
      'name',
      'name_en',
      'data_scope',
      'description',
      'is_system',
      'created_by',
      'updated_by',
      'deleted_at',
    ])
    .where('id', '=', roleId)
    .executeTakeFirst();

  if (!row) {
    return null;
  }

  const permRows = await executor
    .selectFrom('role_permissions as rp')
    .innerJoin('permissions as p', 'p.id', 'rp.permission_id')
    .select(['rp.permission_id', 'p.code as permission_code'])
    .where('rp.role_id', '=', roleId)
    .orderBy('rp.permission_id', 'asc')
    .execute();

  return {
    entityCode: row.code,
    entityLabel: row.name,
    snapshot: {
      id: Number(row.id),
      code: row.code,
      name: row.name,
      name_en: row.name_en ?? null,
      data_scope: row.data_scope,
      description: row.description,
      is_system: Boolean(row.is_system),
      permission_ids: permRows.map((p) => Number(p.permission_id)),
      permission_codes: permRows.map((p) => p.permission_code).sort(),
      created_by: row.created_by !== null ? Number(row.created_by) : null,
      updated_by: row.updated_by !== null ? Number(row.updated_by) : null,
      deleted_at: row.deleted_at ? new Date(row.deleted_at).toISOString() : null,
    },
  };
}

export async function updateRolePermissions(
  roleId: number,
  permissionIds: number[],
  auth: Pick<AuthContext, 'userId' | 'hasAllBranches'>,
  ipAddress: string | null,
): Promise<{ roleId: number; permissionIds: number[] }> {
  if (!auth.hasAllBranches) {
    throw new AppError(
      'FORBIDDEN',
      'Chỉ quản trị viên có quyền toàn bộ chi nhánh mới được chỉnh sửa phân quyền vai trò hệ thống.',
      403,
    );
  }
  const actorId = auth.userId;
  const db = getDb();

  const role = await db
    .selectFrom('roles')
    .select(['id', 'code', 'name'])
    .where('id', '=', roleId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!role) {
    throw new AppError('ROLE_NOT_FOUND', 'Không tìm thấy vai trò.', 404);
  }

  if (role.code === SUPER_ADMIN_CODE) {
    throw new AppError(
      'CANNOT_MODIFY_SUPER_ADMIN',
      'Không thể thay đổi quyền của vai trò hệ thống SUPER_ADMIN.',
      400,
    );
  }

  const uniquePermIds = Array.from(new Set(permissionIds));
  if (uniquePermIds.length > 0) {
    const foundPerms = await db
      .selectFrom('permissions')
      .select(['id'])
      .where('id', 'in', uniquePermIds)
      .execute();

    if (foundPerms.length !== uniquePermIds.length) {
      throw new AppError('INVALID_PERMISSION', 'Một hoặc nhiều quyền không tồn tại.', 400);
    }
  }

  await db.transaction().execute(async (trx) => {
    const before = await fetchRoleSnapshot(roleId, trx);

    await trx.deleteFrom('role_permissions').where('role_id', '=', roleId).execute();
    if (uniquePermIds.length > 0) {
      await trx
        .insertInto('role_permissions')
        .values(uniquePermIds.map((permId) => ({ role_id: roleId, permission_id: permId })))
        .execute();
    }

    const after = await fetchRoleSnapshot(roleId, trx);

    await recordAuditLog({
      userId: actorId,
      moduleCode: 'core',
      action: 'ROLE_PERMISSIONS_UPDATE',
      actionType: 'UPDATE',
      entityType: 'roles',
      entityId: roleId,
      entityCode: after?.entityCode ?? role.code,
      entityLabel: after?.entityLabel ?? role.name,
      oldValues: before?.snapshot ?? null,
      newValues: after?.snapshot ?? null,
      ipAddress,
      trx,
    });
  });

  invalidateAuthContextCache();

  return { roleId, permissionIds: uniquePermIds };
}
