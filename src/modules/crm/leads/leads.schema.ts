import { z } from 'zod';

export const crmSegmentSchema = z.enum(['B2B', 'B2C']);
export const crmLeadStatusSchema = z.enum([
  'NEW',
  'CONTACTED',
  'QUALIFIED',
  'CONVERTED',
  'DISQUALIFIED',
]);
export const crmLeadRatingSchema = z.enum(['COLD', 'WARM', 'HOT']);

export const createLeadSchema = z
  .object({
    customerSegment: crmSegmentSchema.default('B2B'),
    branchId: z.coerce.number().int().positive().optional().nullable(),
    departmentId: z.coerce.number().int().positive().optional().nullable(),
    ownerUserId: z.coerce.number().int().positive().optional().nullable(),
    fullName: z.string().trim().min(2, 'Vui lòng nhập họ tên liên hệ.').max(160),
    companyName: z.string().trim().max(200).optional().nullable(),
    jobTitle: z.string().trim().max(120).optional().nullable(),
    phone: z.string().trim().max(30).optional().nullable(),
    email: z.string().trim().email('Email không hợp lệ.').max(160).optional().nullable().or(z.literal('')),
    zaloId: z.string().trim().max(60).optional().nullable(),
    taxCode: z.string().trim().max(32).optional().nullable(),
    sourceCode: z.string().trim().max(50).optional().nullable(),
    industryCode: z.string().trim().max(50).optional().nullable(),
    estimatedBudget: z.coerce.number().min(0).max(999_999_999_999).optional().nullable(),
    notes: z.string().trim().max(4000).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.customerSegment === 'B2B' && (!data.companyName || data.companyName.trim().length < 2)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['companyName'],
        message: 'Lead B2B bắt buộc nhập Tên công ty / tổ chức.',
      });
    }
    if (!data.phone && !data.email && !data.zaloId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['phone'],
        message: 'Cần cung cấp ít nhất 1 kênh liên hệ (SĐT, Email hoặc Zalo).',
      });
    }
  });

export const updateLeadSchema = z
  .object({
    customerSegment: crmSegmentSchema.optional(),
    fullName: z.string().trim().min(2).max(160).optional(),
    companyName: z.string().trim().max(200).optional().nullable(),
    jobTitle: z.string().trim().max(120).optional().nullable(),
    phone: z.string().trim().max(30).optional().nullable(),
    email: z.string().trim().email('Email không hợp lệ.').max(160).optional().nullable().or(z.literal('')),
    zaloId: z.string().trim().max(60).optional().nullable(),
    taxCode: z.string().trim().max(32).optional().nullable(),
    sourceCode: z.string().trim().max(50).optional().nullable(),
    industryCode: z.string().trim().max(50).optional().nullable(),
    estimatedBudget: z.coerce.number().min(0).max(999_999_999_999).optional().nullable(),
    ownerUserId: z.coerce.number().int().positive().optional().nullable(),
    status: crmLeadStatusSchema.optional(),
    disqualifiedReason: z.string().trim().max(300).optional().nullable(),
    notes: z.string().trim().max(4000).optional().nullable(),
    version: z.coerce.number().int().positive().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.status === 'DISQUALIFIED' &&
      (!data.disqualifiedReason || data.disqualifiedReason.trim().length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['disqualifiedReason'],
        message: 'Vui lòng nhập lý do loại Lead.',
      });
    }
  });

export const checkDuplicateLeadSchema = z.object({
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().max(160).optional().nullable(),
  taxCode: z.string().trim().max(32).optional().nullable(),
  excludeLeadId: z.coerce.number().int().positive().optional().nullable(),
});

export const convertLeadSchema = z.object({
  existingAccountId: z.coerce.number().int().positive().optional().nullable(),
  accountName: z.string().trim().min(2).max(200).optional(),
  createDeal: z.boolean().default(true),
  dealTitle: z.string().trim().min(2).max(220).optional(),
  dealAmount: z.coerce.number().min(0).max(999_999_999_999).optional(),
  pipelineId: z.coerce.number().int().positive().optional().nullable(),
  stageId: z.coerce.number().int().positive().optional().nullable(),
  expectedCloseDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

export const assignLeadsSchema = z
  .object({
    leadIds: z.array(z.coerce.number().int().positive()).min(1).max(100),
    mode: z.enum(['MANUAL', 'ROUND_ROBIN']).default('MANUAL'),
    ownerUserId: z.coerce.number().int().positive().optional().nullable(),
    candidateUserIds: z.array(z.coerce.number().int().positive()).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode === 'MANUAL' && !data.ownerUserId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ownerUserId'],
        message: 'Vui lòng chọn nhân viên phụ trách.',
      });
    }
    if (data.mode === 'ROUND_ROBIN' && (!data.candidateUserIds || data.candidateUserIds.length < 1)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['candidateUserIds'],
        message: 'Vui lòng chọn ít nhất 1 nhân viên để chia tự động.',
      });
    }
  });

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;
export type CheckDuplicateLeadInput = z.infer<typeof checkDuplicateLeadSchema>;
export type ConvertLeadInput = z.infer<typeof convertLeadSchema>;
export type AssignLeadsInput = z.infer<typeof assignLeadsSchema>;
