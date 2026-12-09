import { z } from 'zod';

export const crmAccountSegmentSchema = z.enum(['B2B', 'B2C']);
export const crmAccountTierSchema = z.enum(['STANDARD', 'SILVER', 'GOLD', 'VIP', 'STRATEGIC']);
export const crmAccountStatusSchema = z.enum([
  'PROSPECT',
  'ACTIVE',
  'AT_RISK',
  'INACTIVE',
  'BLACKLISTED',
]);
export const crmCompanySizeSchema = z.enum(['MICRO', 'SMALL', 'MEDIUM', 'ENTERPRISE']);
export const crmPreferredChannelSchema = z.enum(['PHONE', 'EMAIL', 'ZALO', 'IN_PERSON']);
export const crmBuyingRoleSchema = z.enum([
  'DECISION_MAKER',
  'CHAMPION',
  'INFLUENCER',
  'TECHNICAL_EVALUATOR',
  'FINANCE_BUYER',
  'END_USER',
]);

export const createAccountSchema = z.object({
  customerSegment: crmAccountSegmentSchema.default('B2B'),
  branchId: z.coerce.number().int().positive().optional().nullable(),
  departmentId: z.coerce.number().int().positive().optional().nullable(),
  parentAccountId: z.coerce.number().int().positive().optional().nullable(),
  ownerUserId: z.coerce.number().int().positive().optional().nullable(),
  name: z.string().trim().min(2, 'Vui lòng nhập tên khách hàng.').max(200),
  shortName: z.string().trim().max(100).optional().nullable(),
  taxCode: z.string().trim().max(32).optional().nullable(),
  industryCode: z.string().trim().max(50).optional().nullable(),
  companySize: crmCompanySizeSchema.optional().nullable(),
  tier: crmAccountTierSchema.default('STANDARD'),
  status: crmAccountStatusSchema.default('PROSPECT'),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().email('Email không hợp lệ.').max(160).optional().nullable().or(z.literal('')),
  zaloId: z.string().trim().max(60).optional().nullable(),
  preferredChannel: crmPreferredChannelSchema.optional().nullable(),
  dateOfBirth: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional().nullable(),
  website: z.string().trim().max(255).optional().nullable(),
  billingAddress: z.string().trim().max(500).optional().nullable(),
  shippingAddress: z.string().trim().max(500).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  sourceCode: z.string().trim().max(50).optional().nullable(),
  notes: z.string().trim().max(4000).optional().nullable(),
});

export const updateAccountSchema = createAccountSchema.partial().extend({
  version: z.coerce.number().int().positive().optional(),
  changeReason: z.string().trim().max(300).optional().nullable(),
});

export const transferAccountOwnerSchema = z.object({
  newOwnerUserId: z.coerce.number().int().positive(),
  transferOpenDeals: z.boolean().default(true),
  transferPlannedActivities: z.boolean().default(true),
  reason: z.string().trim().min(3, 'Vui lòng nhập lý do chuyển nhượng.').max(300),
});

export const createContactSchema = z.object({
  accountId: z.coerce.number().int().positive(),
  fullName: z.string().trim().min(2, 'Vui lòng nhập họ tên người liên hệ.').max(160),
  salutation: z.string().trim().max(30).optional().nullable(),
  jobTitle: z.string().trim().max(120).optional().nullable(),
  departmentName: z.string().trim().max(120).optional().nullable(),
  buyingRole: crmBuyingRoleSchema.default('END_USER'),
  isPrimary: z.boolean().default(false),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().email('Email không hợp lệ.').max(160).optional().nullable().or(z.literal('')),
  zaloId: z.string().trim().max(60).optional().nullable(),
  birthday: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  doNotContact: z.boolean().default(false),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const updateContactSchema = createContactSchema.omit({ accountId: true }).partial();

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
export type TransferAccountOwnerInput = z.infer<typeof transferAccountOwnerSchema>;
export type CreateContactInput = z.infer<typeof createContactSchema>;
export type UpdateContactInput = z.infer<typeof updateContactSchema>;
