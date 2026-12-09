import { z } from 'zod';

export const createProductSchema = z.object({
  sku: z.string().trim().min(2).max(50),
  name: z.string().trim().min(2).max(200),
  nameEn: z.string().trim().max(200).optional().nullable(),
  categoryName: z.string().trim().min(1).max(100).default('GENERAL'),
  applicableSegment: z.enum(['ALL', 'B2B', 'B2C']).default('ALL'),
  billingCycle: z.enum(['ONE_TIME', 'MONTHLY', 'QUARTERLY', 'YEARLY']).default('ONE_TIME'),
  unit: z.string().trim().min(1).max(40).default('Gói'),
  unitPrice: z.coerce.number().min(0).max(999_999_999_999),
  costPrice: z.coerce.number().min(0).max(999_999_999_999).optional().nullable(),
  defaultTaxRate: z.coerce.number().min(0).max(100).default(10),
  description: z.string().trim().max(2000).optional().nullable(),
  isActive: z.boolean().default(true),
});

export const updateProductSchema = createProductSchema.partial();

export const quoteItemInputSchema = z.object({
  productId: z.coerce.number().int().positive().optional().nullable(),
  itemName: z.string().trim().min(1).max(220),
  categoryName: z.string().trim().max(100).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  unit: z.string().trim().min(1).max(40).default('Gói'),
  quantity: z.coerce.number().positive().max(1_000_000),
  unitPrice: z.coerce.number().min(0).max(999_999_999_999),
  discountPercent: z.coerce.number().min(0).max(100).default(0),
  taxRate: z.coerce.number().min(0).max(100).default(10),
});

export const createQuoteSchema = z.object({
  branchId: z.coerce.number().int().positive().optional().nullable(),
  accountId: z.coerce.number().int().positive(),
  contactId: z.coerce.number().int().positive().optional().nullable(),
  dealId: z.coerce.number().int().positive().optional().nullable(),
  title: z.string().trim().min(2).max(220),
  issueDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  validUntil: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  extraDiscountPercent: z.coerce.number().min(0).max(100).default(0),
  paymentTerms: z.string().trim().max(2000).optional().nullable(),
  deliveryTerms: z.string().trim().max(2000).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  items: z.array(quoteItemInputSchema).min(1, 'Báo giá phải có ít nhất 1 hạng mục.'),
});

export const quoteStatusActionSchema = z.object({
  status: z.enum(['SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED']),
  note: z.string().trim().max(500).optional().nullable(),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type CreateQuoteInput = z.infer<typeof createQuoteSchema>;
export type QuoteStatusActionInput = z.infer<typeof quoteStatusActionSchema>;
