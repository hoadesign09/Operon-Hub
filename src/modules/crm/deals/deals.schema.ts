import { z } from 'zod';

export const createDealSchema = z.object({
  customerSegment: z.enum(['B2B', 'B2C']).default('B2B'),
  branchId: z.coerce.number().int().positive().optional().nullable(),
  departmentId: z.coerce.number().int().positive().optional().nullable(),
  pipelineId: z.coerce.number().int().positive().optional().nullable(),
  stageId: z.coerce.number().int().positive().optional().nullable(),
  accountId: z.coerce.number().int().positive(),
  primaryContactId: z.coerce.number().int().positive().optional().nullable(),
  ownerUserId: z.coerce.number().int().positive().optional().nullable(),
  title: z.string().trim().min(2, 'Vui lòng nhập tên cơ hội.').max(220),
  description: z.string().trim().max(4000).optional().nullable(),
  amount: z.coerce.number().min(0).max(999_999_999_999).default(0),
  expectedCloseDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  sourceCode: z.string().trim().max(50).optional().nullable(),
});

export const updateDealSchema = createDealSchema.partial().extend({
  winProbability: z.coerce.number().int().min(0).max(100).optional(),
  version: z.coerce.number().int().positive().optional(),
  changeReason: z.string().trim().max(300).optional().nullable(),
});

export const moveDealStageSchema = z.object({
  stageId: z.coerce.number().int().positive(),
  prevRank: z.string().trim().max(64).optional().nullable(),
  nextRank: z.string().trim().max(64).optional().nullable(),
  actualAmount: z.coerce.number().min(0).max(999_999_999_999).optional(),
  lostReasonCode: z.string().trim().max(50).optional().nullable(),
  lostNote: z.string().trim().max(500).optional().nullable(),
  competitorName: z.string().trim().max(160).optional().nullable(),
  version: z.coerce.number().int().positive().optional(),
});

export const dealMemberSchema = z.object({
  userId: z.coerce.number().int().positive(),
  memberRole: z.enum(['OWNER', 'CO_SELLER', 'PRESALES', 'VIEWER']).default('CO_SELLER'),
});

export const createPipelineSchema = z.object({
  code: z.string().trim().min(2).max(40).regex(/^[A-Z0-9_]+$/),
  customerSegment: z.enum(['B2B', 'B2C']),
  name: z.string().trim().min(2).max(120),
  nameEn: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  isDefault: z.boolean().default(false),
  stages: z
    .array(
      z.object({
        code: z.string().trim().min(2).max(40),
        name: z.string().trim().min(2).max(120),
        nameEn: z.string().trim().max(120).optional().nullable(),
        stageType: z.enum(['OPEN', 'WON', 'LOST']).default('OPEN'),
        winProbability: z.coerce.number().int().min(0).max(100).default(0),
        rottingDays: z.coerce.number().int().min(1).max(365).optional().nullable(),
        colorHex: z.string().trim().max(16).default('#2563EB'),
        sortOrder: z.coerce.number().int().min(0).default(0),
      }),
    )
    .min(2),
});

export type CreateDealInput = z.infer<typeof createDealSchema>;
export type UpdateDealInput = z.infer<typeof updateDealSchema>;
export type MoveDealStageInput = z.infer<typeof moveDealStageSchema>;
export type DealMemberInput = z.infer<typeof dealMemberSchema>;
export type CreatePipelineInput = z.infer<typeof createPipelineSchema>;
