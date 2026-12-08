import { z } from 'zod';
import { MAX_SUPPORTED_YEAR, MIN_SUPPORTED_YEAR } from '@/lib/portable/fiscal-year-utils';

export const fiscalYearStatusSchema = z.enum(['OPEN', 'SOFT_CLOSED', 'LOCKED']);

export const createFiscalYearSchema = z.object({
  year: z.coerce
    .number()
    .int()
    .min(MIN_SUPPORTED_YEAR, `Năm phải từ ${MIN_SUPPORTED_YEAR} đến ${MAX_SUPPORTED_YEAR}.`)
    .max(MAX_SUPPORTED_YEAR, `Năm phải từ ${MIN_SUPPORTED_YEAR} đến ${MAX_SUPPORTED_YEAR}.`),
  name: z.string().trim().min(2).max(120).optional(),
  nameEn: z.string().trim().max(120).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  setAsDefault: z.boolean().optional().default(false),
});

export const updateFiscalYearSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  nameEn: z.string().trim().max(120).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  isDefault: z.boolean().optional(),
  status: fiscalYearStatusSchema.optional(),
  reason: z.string().trim().max(500).optional(),
});

export type CreateFiscalYearInput = z.infer<typeof createFiscalYearSchema>;
export type UpdateFiscalYearInput = z.infer<typeof updateFiscalYearSchema>;
