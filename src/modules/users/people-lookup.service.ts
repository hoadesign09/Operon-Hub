import { sql } from 'kysely';
import { z } from 'zod';
import { getDb, type EmploymentStatus, type UserStatus } from '@/config/database';
import { normalizePersonSearchText } from '@/lib/portable/people-picker-utils';
import type { AuthContext } from '@/modules/auth/auth.service';
import { getBranchScope } from '@/modules/auth/branch-scope';

export type PeopleLookupEntity = 'user' | 'employee' | 'all';

export interface PeopleLookupItem {
  userId: number | null;
  employeeId: number | null;
  employeeCode: string | null;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  departmentId: number | null;
  departmentName: string | null;
  departmentNameEn: string | null;
  positionName: string | null;
  positionNameEn: string | null;
  branchId: number | null;
  branchName: string | null;
  branchNameEn: string | null;
  status: UserStatus | null;
  employmentStatus: EmploymentStatus | null;
}

const DEFAULT_LOOKUP_LIMIT = 15;
const MAX_LOOKUP_LIMIT = 50;
const MAX_IDS_COUNT = 50;
const MAX_EXCLUDE_IDS_COUNT = 100;

function parsePositiveIdList(raw: string | null | undefined, maxCount: number): number[] {
  if (!raw) return [];
  const seen = new Set<number>();
  const ids: number[] = [];
  for (const part of raw.split(',')) {
    const n = Number.parseInt(part.trim(), 10);
    if (Number.isInteger(n) && n > 0 && !seen.has(n)) {
      seen.add(n);
      ids.push(n);
      if (ids.length >= maxCount) break;
    }
  }
  return ids;
}

function escapeSqlLike(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function parseOptionalPositiveInt(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const n = Number.parseInt(raw.trim(), 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export const peopleLookupQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  entity: z.enum(['user', 'employee', 'all']).default('user'),
  ids: z.string().max(500).optional(),
  excludeIds: z.string().max(1000).optional(),
  branchId: z.string().max(20).optional(),
  departmentId: z.string().max(20).optional(),
  includeInactive: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_LOOKUP_LIMIT).default(DEFAULT_LOOKUP_LIMIT),
});

export type PeopleLookupQueryInput = z.infer<typeof peopleLookupQuerySchema>;

function rankMatches(items: PeopleLookupItem[], rawQuery: string): PeopleLookupItem[] {
  const qNorm = normalizePersonSearchText(rawQuery);
  if (!qNorm) {
    return items.sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'));
  }

  return items.sort((a, b) => {
    const score = (item: PeopleLookupItem): number => {
      const name = normalizePersonSearchText(item.fullName);
      const email = normalizePersonSearchText(item.email);
      const code = normalizePersonSearchText(item.employeeCode);
      if (name === qNorm || code === qNorm || email === qNorm) return 100;
      if (name.startsWith(qNorm) || code.startsWith(qNorm)) return 80;
      if (email.startsWith(qNorm)) return 70;
      if (name.includes(qNorm)) return 50;
      return 20;
    };
    const diff = score(b) - score(a);
    if (diff !== 0) return diff;
    return a.fullName.localeCompare(b.fullName, 'vi');
  });
}

async function queryUsersDirectory(params: {
  tokens: string[];
  ids: number[];
  excludeIds: number[];
  allowedBranchIds: number[] | null;
  branchId: number | null;
  departmentId: number | null;
  includeInactive: boolean;
  limit: number;
}): Promise<PeopleLookupItem[]> {
  const db = getDb();
  let query = db
    .selectFrom('users as u')
    .leftJoin('employees as e', (join) =>
      join.onRef('e.user_id', '=', 'u.id').on('e.deleted_at', 'is', null),
    )
    .leftJoin('departments as d', (join) =>
      join.onRef('d.id', '=', 'e.department_id').on('d.deleted_at', 'is', null),
    )
    .leftJoin('positions as p', (join) =>
      join.onRef('p.id', '=', 'e.position_id').on('p.deleted_at', 'is', null),
    )
    .leftJoin('branches as b', (join) =>
      join.onRef('b.id', '=', 'e.branch_id').on('b.deleted_at', 'is', null),
    )
    .select([
      'u.id as user_id',
      'u.email as user_email',
      'u.full_name as user_full_name',
      'u.avatar_url as user_avatar_url',
      'u.status as user_status',
      'e.id as employee_id',
      'e.employee_code as employee_code',
      'e.full_name as employee_full_name',
      'e.work_email as employee_work_email',
      'e.avatar_url as employee_avatar_url',
      'e.employment_status as employment_status',
      'e.department_id as department_id',
      'e.branch_id as branch_id',
      'd.name as department_name',
      'd.name_en as department_name_en',
      'p.name as position_name',
      'p.name_en as position_name_en',
      'b.name as branch_name',
      'b.name_en as branch_name_en',
    ])
    .where('u.deleted_at', 'is', null);

  if (params.allowedBranchIds !== null) {
    const scopeIds = params.allowedBranchIds.length > 0 ? params.allowedBranchIds : [-1];
    query = query.where((eb) =>
      eb.or([
        eb('e.branch_id', 'in', scopeIds),
        eb.exists(
          eb
            .selectFrom('user_branch_access as uba')
            .select('uba.id')
            .whereRef('uba.user_id', '=', 'u.id')
            .where('uba.branch_id', 'in', scopeIds),
        ),
        eb.exists(
          eb
            .selectFrom('user_roles as ur')
            .select('ur.user_id')
            .whereRef('ur.user_id', '=', 'u.id')
            .where('ur.branch_id', 'in', scopeIds),
        ),
      ]),
    );
  }

  if (params.ids.length > 0) {
    query = query.where('u.id', 'in', params.ids);
  } else {
    if (!params.includeInactive) {
      query = query.where('u.status', '=', 'ACTIVE');
    }
    if (params.excludeIds.length > 0) {
      query = query.where('u.id', 'not in', params.excludeIds);
    }
    if (params.branchId !== null) {
      query = query.where('e.branch_id', '=', params.branchId);
    }
    if (params.departmentId !== null) {
      query = query.where('e.department_id', '=', params.departmentId);
    }
    for (const token of params.tokens) {
      const pattern = `%${escapeSqlLike(token)}%`;
      const normToken = token.replace(/[đĐ]/g, 'd');
      const normPattern = `%${escapeSqlLike(normToken)}%`;
      query = query.where((eb) =>
        eb.or([
          eb('u.full_name', 'like', pattern),
          sql<boolean>`REPLACE(REPLACE(u.full_name, 'Đ', 'D'), 'đ', 'd') LIKE ${normPattern}`,
          eb('u.email', 'like', pattern),
          eb('e.full_name', 'like', pattern),
          sql<boolean>`REPLACE(REPLACE(e.full_name, 'Đ', 'D'), 'đ', 'd') LIKE ${normPattern}`,
          eb('e.employee_code', 'like', pattern),
          eb('d.name', 'like', pattern),
          eb('d.name_en', 'like', pattern),
          eb('p.name', 'like', pattern),
          eb('p.name_en', 'like', pattern),
        ]),
      );
    }
  }

  const rows = await query
    .orderBy('u.full_name', 'asc')
    .limit(params.ids.length > 0 ? Math.max(params.ids.length, params.limit) : params.limit * 2)
    .execute();

  const seenUserIds = new Set<number>();
  const items: PeopleLookupItem[] = [];
  for (const r of rows) {
    const uid = Number(r.user_id);
    if (seenUserIds.has(uid)) continue;
    seenUserIds.add(uid);
    items.push({
      userId: uid,
      employeeId: r.employee_id !== null ? Number(r.employee_id) : null,
      employeeCode: r.employee_code ?? null,
      fullName: r.employee_full_name ?? r.user_full_name,
      email: r.user_email ?? r.employee_work_email ?? '',
      avatarUrl: r.employee_avatar_url ?? r.user_avatar_url ?? null,
      departmentId: r.department_id !== null ? Number(r.department_id) : null,
      departmentName: r.department_name ?? null,
      departmentNameEn: r.department_name_en ?? null,
      positionName: r.position_name ?? null,
      positionNameEn: r.position_name_en ?? null,
      branchId: r.branch_id !== null ? Number(r.branch_id) : null,
      branchName: r.branch_name ?? null,
      branchNameEn: r.branch_name_en ?? null,
      status: r.user_status,
      employmentStatus: r.employment_status ?? null,
    });
  }

  return items;
}

async function queryEmployeesDirectory(params: {
  tokens: string[];
  ids: number[];
  excludeIds: number[];
  allowedBranchIds: number[] | null;
  branchId: number | null;
  departmentId: number | null;
  includeInactive: boolean;
  onlyUnlinkedUsers?: boolean;
  limit: number;
}): Promise<PeopleLookupItem[]> {
  const db = getDb();
  let query = db
    .selectFrom('employees as e')
    .leftJoin('users as u', (join) =>
      join.onRef('u.id', '=', 'e.user_id').on('u.deleted_at', 'is', null),
    )
    .leftJoin('departments as d', (join) =>
      join.onRef('d.id', '=', 'e.department_id').on('d.deleted_at', 'is', null),
    )
    .leftJoin('positions as p', (join) =>
      join.onRef('p.id', '=', 'e.position_id').on('p.deleted_at', 'is', null),
    )
    .leftJoin('branches as b', (join) =>
      join.onRef('b.id', '=', 'e.branch_id').on('b.deleted_at', 'is', null),
    )
    .select([
      'e.id as employee_id',
      'e.user_id as user_id',
      'e.employee_code as employee_code',
      'e.full_name as employee_full_name',
      'e.work_email as employee_work_email',
      'e.avatar_url as employee_avatar_url',
      'e.employment_status as employment_status',
      'e.department_id as department_id',
      'e.branch_id as branch_id',
      'u.email as user_email',
      'u.avatar_url as user_avatar_url',
      'u.status as user_status',
      'd.name as department_name',
      'd.name_en as department_name_en',
      'p.name as position_name',
      'p.name_en as position_name_en',
      'b.name as branch_name',
      'b.name_en as branch_name_en',
    ])
    .where('e.deleted_at', 'is', null);

  if (params.allowedBranchIds !== null) {
    const scopeIds = params.allowedBranchIds.length > 0 ? params.allowedBranchIds : [-1];
    query = query.where((eb) =>
      eb.or([
        eb('e.branch_id', 'in', scopeIds),
        eb.and([
          eb('e.user_id', 'is not', null),
          eb.exists(
            eb
              .selectFrom('user_branch_access as uba')
              .select('uba.id')
              .whereRef('uba.user_id', '=', 'e.user_id')
              .where('uba.branch_id', 'in', scopeIds),
          ),
        ]),
      ]),
    );
  }

  if (params.onlyUnlinkedUsers) {
    query = query.where('e.user_id', 'is', null);
  }

  if (params.ids.length > 0) {
    query = query.where('e.id', 'in', params.ids);
  } else {
    if (!params.includeInactive) {
      query = query.where('e.employment_status', 'not in', ['RESIGNED', 'TERMINATED']);
    }
    if (params.excludeIds.length > 0) {
      query = query.where('e.id', 'not in', params.excludeIds);
    }
    if (params.branchId !== null) {
      query = query.where('e.branch_id', '=', params.branchId);
    }
    if (params.departmentId !== null) {
      query = query.where('e.department_id', '=', params.departmentId);
    }
    for (const token of params.tokens) {
      const pattern = `%${escapeSqlLike(token)}%`;
      const normToken = token.replace(/[đĐ]/g, 'd');
      const normPattern = `%${escapeSqlLike(normToken)}%`;
      query = query.where((eb) =>
        eb.or([
          eb('e.full_name', 'like', pattern),
          sql<boolean>`REPLACE(REPLACE(e.full_name, 'Đ', 'D'), 'đ', 'd') LIKE ${normPattern}`,
          eb('e.work_email', 'like', pattern),
          eb('e.employee_code', 'like', pattern),
          eb('u.email', 'like', pattern),
          eb('d.name', 'like', pattern),
          eb('d.name_en', 'like', pattern),
          eb('p.name', 'like', pattern),
          eb('p.name_en', 'like', pattern),
        ]),
      );
    }
  }

  const rows = await query
    .orderBy('e.full_name', 'asc')
    .limit(params.ids.length > 0 ? Math.max(params.ids.length, params.limit) : params.limit * 2)
    .execute();

  return rows.map((r) => ({
    userId: r.user_id !== null ? Number(r.user_id) : null,
    employeeId: Number(r.employee_id),
    employeeCode: r.employee_code,
    fullName: r.employee_full_name,
    email: r.employee_work_email || r.user_email || '',
    avatarUrl: r.employee_avatar_url ?? r.user_avatar_url ?? null,
    departmentId: Number(r.department_id),
    departmentName: r.department_name ?? null,
    departmentNameEn: r.department_name_en ?? null,
    positionName: r.position_name ?? null,
    positionNameEn: r.position_name_en ?? null,
    branchId: Number(r.branch_id),
    branchName: r.branch_name ?? null,
    branchNameEn: r.branch_name_en ?? null,
    status: r.user_status ?? null,
    employmentStatus: r.employment_status,
  }));
}

/**
 * Corporate People Picker directory search.
 * Returns only non-sensitive directory attributes safe for any authenticated portal user.
 */
export async function lookupPeopleDirectory(
  rawQuery: PeopleLookupQueryInput,
  auth: Pick<AuthContext, 'hasAllBranches' | 'branchIds'>,
): Promise<PeopleLookupItem[]> {
  const allowedBranchIds = getBranchScope(auth);
  const q = (rawQuery.q ?? '').trim();
  const tokens = q
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 4);
  const ids = parsePositiveIdList(rawQuery.ids, MAX_IDS_COUNT);
  const excludeIds = parsePositiveIdList(rawQuery.excludeIds, MAX_EXCLUDE_IDS_COUNT);
  const branchId = parseOptionalPositiveInt(rawQuery.branchId);
  const departmentId = parseOptionalPositiveInt(rawQuery.departmentId);
  const includeInactive = rawQuery.includeInactive === 'true';
  const limit = rawQuery.limit;

  if (allowedBranchIds !== null) {
    if (allowedBranchIds.length === 0) {
      return [];
    }
    if (branchId !== null && !allowedBranchIds.includes(branchId)) {
      return [];
    }
  }

  if (rawQuery.entity === 'user') {
    const items = await queryUsersDirectory({
      tokens,
      ids,
      excludeIds,
      allowedBranchIds,
      branchId,
      departmentId,
      includeInactive,
      limit,
    });
    return rankMatches(items, q).slice(0, ids.length > 0 ? ids.length : limit);
  }

  if (rawQuery.entity === 'employee') {
    const items = await queryEmployeesDirectory({
      tokens,
      ids,
      excludeIds,
      allowedBranchIds,
      branchId,
      departmentId,
      includeInactive,
      limit,
    });
    return rankMatches(items, q).slice(0, ids.length > 0 ? ids.length : limit);
  }

  // entity === 'all': active users (with linked employee metadata) + unlinked employees
  const [userItems, unlinkedEmpItems] = await Promise.all([
    queryUsersDirectory({
      tokens,
      ids: [],
      excludeIds: [],
      allowedBranchIds,
      branchId,
      departmentId,
      includeInactive,
      limit,
    }),
    queryEmployeesDirectory({
      tokens,
      ids: [],
      excludeIds: [],
      allowedBranchIds,
      branchId,
      departmentId,
      includeInactive,
      onlyUnlinkedUsers: true,
      limit,
    }),
  ]);

  return rankMatches([...userItems, ...unlinkedEmpItems], q).slice(0, limit);
}
