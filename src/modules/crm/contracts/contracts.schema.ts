import { z } from 'zod';

export const milestoneInputSchema = z.object({
  title: z.string().trim().min(2).max(200),
  dueDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  percentOfContract: z.coerce.number().min(0).max(100).optional().nullable(),
  expectedAmount: z.coerce.number().min(0).max(999_999_999_999),
  note: z.string().trim().max(500).optional().nullable(),
});

export const createContractSchema = z.object({
  branchId: z.coerce.number().int().positive().optional().nullable(),
  accountId: z.coerce.number().int().positive(),
  contactId: z.coerce.number().int().positive().optional().nullable(),
  dealId: z.coerce.number().int().positive().optional().nullable(),
  quoteId: z.coerce.number().int().positive().optional().nullable(),
  parentContractId: z.coerce.number().int().positive().optional().nullable(),
  title: z.string().trim().min(2).max(220),
  contractType: z.enum(['NEW', 'RENEWAL', 'ADDENDUM']).default('NEW'),
  startDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  autoRenew: z.boolean().default(false),
  renewalNoticeDays: z.coerce.number().int().min(1).max(365).default(30),
  contractValue: z.coerce.number().min(0).max(999_999_999_999),
  termsSummary: z.string().trim().max(4000).optional().nullable(),
  milestones: z.array(milestoneInputSchema).optional(),
});

export const contractStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'COMPLETED', 'EXPIRED', 'TERMINATED', 'CANCELLED']),
  signedDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  reason: z.string().trim().max(500).optional().nullable(),
});

export const collectMilestoneSchema = z.object({
  paidAmount: z.coerce.number().positive().max(999_999_999_999),
  invoiceNumber: z.string().trim().max(64).optional().nullable(),
  paymentReference: z.string().trim().max(120).optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
});

export type CreateContractInput = z.infer<typeof createContractSchema>;
export type ContractStatusInput = z.infer<typeof contractStatusSchema>;
export type CollectMilestoneInput = z.infer<typeof collectMilestoneSchema>;
