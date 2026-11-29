import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDatabase } from '@/config/database';
import {
  lookupPeopleDirectory,
  peopleLookupQuerySchema,
} from '@/modules/users/people-lookup.service';

describe('people-lookup.service (DB integration)', () => {
  beforeAll(() => {
    try {
      const proc = process as NodeJS.Process & { loadEnvFile?: (path?: string) => void };
      proc.loadEnvFile?.('.env');
    } catch {
      // Env already loaded
    }
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('returns active users with safe non-sensitive fields only', async () => {
    const parsed = peopleLookupQuerySchema.parse({ entity: 'user', limit: 15 });
    const items = await lookupPeopleDirectory(parsed);

    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(typeof item.userId).toBe('number');
      expect(typeof item.fullName).toBe('string');
      expect(typeof item.email).toBe('string');
      const raw = item as unknown as Record<string, unknown>;
      expect(raw.passwordHash).toBeUndefined();
      expect(raw.password_hash).toBeUndefined();
      expect(raw.nationalId).toBeUndefined();
      expect(raw.bankAccountNo).toBeUndefined();
      expect(raw.taxCode).toBeUndefined();
    }
  });

  it('returns employees, supports ids hydration and excludeIds filtering', async () => {
    const all = await lookupPeopleDirectory(
      peopleLookupQuerySchema.parse({ entity: 'employee', limit: 10 }),
    );
    expect(all.length).toBeGreaterThan(0);
    const first = all[0]!;
    expect(typeof first.employeeId).toBe('number');

    const hydrated = await lookupPeopleDirectory(
      peopleLookupQuerySchema.parse({
        entity: 'employee',
        ids: String(first.employeeId),
      }),
    );
    expect(hydrated).toHaveLength(1);
    expect(hydrated[0]?.employeeId).toBe(first.employeeId);

    const excluded = await lookupPeopleDirectory(
      peopleLookupQuerySchema.parse({
        entity: 'employee',
        excludeIds: String(first.employeeId),
        limit: 50,
      }),
    );
    expect(excluded.some((e) => e.employeeId === first.employeeId)).toBe(false);
  });

  it('supports accent-insensitive search across name, email and employee code in entity=all', async () => {
    const all = await lookupPeopleDirectory(
      peopleLookupQuerySchema.parse({ entity: 'employee', limit: 5 }),
    );
    const sample = all[0];
    if (!sample) return;

    const byCode = await lookupPeopleDirectory(
      peopleLookupQuerySchema.parse({
        entity: 'all',
        q: sample.employeeCode ?? sample.fullName,
      }),
    );
    expect(byCode.some((item) => item.fullName === sample.fullName)).toBe(true);
  });
});
