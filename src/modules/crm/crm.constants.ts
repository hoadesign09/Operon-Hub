export const CRM_MODULE_CODE = 'crm';
export const CRM_QUOTE_ENTITY_TYPE = 'CRM_QUOTE';
export const CRM_CONTRACT_ENTITY_TYPE = 'CRM_CONTRACT';

export const CRM_QUOTE_WORKFLOW_L1 = 'CRM_QUOTE_L1';
export const CRM_QUOTE_WORKFLOW_L2 = 'CRM_QUOTE_L2';
export const CRM_CONTRACT_WORKFLOW_STANDARD = 'CRM_CONTRACT_STANDARD';
export const CRM_CONTRACT_WORKFLOW_HIGH = 'CRM_CONTRACT_HIGH';

export const CRM_SEGMENTS = ['B2B', 'B2C'] as const;
export const CRM_SEGMENT_SCOPES = ['ALL', 'B2B', 'B2C'] as const;

export const MAX_CRM_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15MB

export const ALLOWED_CRM_ATTACHMENT_MIME_EXT: Record<string, readonly string[]> = {
  'application/pdf': ['.pdf'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/webp': ['.webp'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
};

export interface DefaultCrmPipelineSeed {
  code: string;
  customerSegment: 'B2B' | 'B2C';
  name: string;
  nameEn: string;
  description: string;
  isDefault: boolean;
  sortOrder: number;
  stages: readonly {
    code: string;
    name: string;
    nameEn: string;
    stageType: 'OPEN' | 'WON' | 'LOST';
    winProbability: number;
    rottingDays: number | null;
    colorHex: string;
    sortOrder: number;
  }[];
}

export const DEFAULT_CRM_PIPELINES: readonly DefaultCrmPipelineSeed[] = [
  {
    code: 'B2B_STANDARD',
    customerSegment: 'B2B',
    name: 'Quy trình Bán hàng B2B Chuẩn',
    nameEn: 'Standard B2B Sales Pipeline',
    description: 'Quy trình tư vấn giải pháp, báo giá, đàm phán và ký hợp đồng doanh nghiệp.',
    isDefault: true,
    sortOrder: 1,
    stages: [
      { code: 'DISCOVERY', name: 'Tiếp nhận & Khảo sát', nameEn: 'Discovery', stageType: 'OPEN', winProbability: 15, rottingDays: 7, colorHex: '#3B82F6', sortOrder: 1 },
      { code: 'SOLUTION', name: 'Đề xuất Giải pháp', nameEn: 'Solution Design', stageType: 'OPEN', winProbability: 35, rottingDays: 10, colorHex: '#6366F1', sortOrder: 2 },
      { code: 'PROPOSAL', name: 'Gửi Báo giá', nameEn: 'Quotation Sent', stageType: 'OPEN', winProbability: 60, rottingDays: 7, colorHex: '#F59E0B', sortOrder: 3 },
      { code: 'NEGOTIATION', name: 'Đàm phán & Hợp đồng', nameEn: 'Negotiation', stageType: 'OPEN', winProbability: 85, rottingDays: 7, colorHex: '#8B5CF6', sortOrder: 4 },
      { code: 'CLOSED_WON', name: 'Thắng (Ký kết)', nameEn: 'Closed Won', stageType: 'WON', winProbability: 100, rottingDays: null, colorHex: '#10B981', sortOrder: 5 },
      { code: 'CLOSED_LOST', name: 'Thua (Không chốt)', nameEn: 'Closed Lost', stageType: 'LOST', winProbability: 0, rottingDays: null, colorHex: '#EF4444', sortOrder: 6 },
    ],
  },
  {
    code: 'B2B_RENEWAL',
    customerSegment: 'B2B',
    name: 'Gia hạn & Mở rộng B2B',
    nameEn: 'B2B Renewal & Expansion',
    description: 'Quy trình gia hạn hợp đồng và bán thêm gói dịch vụ cho khách hàng doanh nghiệp hiện hữu.',
    isDefault: false,
    sortOrder: 2,
    stages: [
      { code: 'HEALTH_CHECK', name: 'Đánh giá Sử dụng', nameEn: 'Usage Review', stageType: 'OPEN', winProbability: 30, rottingDays: 14, colorHex: '#0EA5E9', sortOrder: 1 },
      { code: 'RENEWAL_QUOTE', name: 'Gửi Đề xuất Gia hạn', nameEn: 'Renewal Proposal', stageType: 'OPEN', winProbability: 65, rottingDays: 7, colorHex: '#F59E0B', sortOrder: 2 },
      { code: 'RENEWAL_NEGOTIATION', name: 'Chốt Điều khoản', nameEn: 'Contract Sign-off', stageType: 'OPEN', winProbability: 90, rottingDays: 5, colorHex: '#8B5CF6', sortOrder: 3 },
      { code: 'RENEWED_WON', name: 'Gia hạn Thành công', nameEn: 'Renewed Won', stageType: 'WON', winProbability: 100, rottingDays: null, colorHex: '#10B981', sortOrder: 4 },
      { code: 'CHURNED_LOST', name: 'Không Gia hạn', nameEn: 'Churned', stageType: 'LOST', winProbability: 0, rottingDays: null, colorHex: '#EF4444', sortOrder: 5 },
    ],
  },
  {
    code: 'B2C_FAST_TRACK',
    customerSegment: 'B2C',
    name: 'Tư vấn & Chốt đơn B2C Nhanh',
    nameEn: 'B2C Fast-Track Sales',
    description: 'Quy trình tư vấn tốc độ cao dành riêng cho khách hàng cá nhân (Zalo/Hotline/Online).',
    isDefault: true,
    sortOrder: 3,
    stages: [
      { code: 'NEW_INQUIRY', name: 'Mới quan tâm', nameEn: 'New Inquiry', stageType: 'OPEN', winProbability: 20, rottingDays: 2, colorHex: '#06B6D4', sortOrder: 1 },
      { code: 'CONSULTING', name: 'Đang tư vấn', nameEn: 'Consulting', stageType: 'OPEN', winProbability: 50, rottingDays: 3, colorHex: '#3B82F6', sortOrder: 2 },
      { code: 'OFFER_SENT', name: 'Đã gửi Ưu đãi / Báo giá', nameEn: 'Offer Sent', stageType: 'OPEN', winProbability: 80, rottingDays: 3, colorHex: '#F59E0B', sortOrder: 3 },
      { code: 'B2C_WON', name: 'Chốt đơn Thành công', nameEn: 'Order Won', stageType: 'WON', winProbability: 100, rottingDays: null, colorHex: '#10B981', sortOrder: 4 },
      { code: 'B2C_LOST', name: 'Khách không mua', nameEn: 'Lost', stageType: 'LOST', winProbability: 0, rottingDays: null, colorHex: '#EF4444', sortOrder: 5 },
    ],
  },
];

export interface DefaultCrmCatalogOptionSeed {
  optionType: 'LEAD_SOURCE' | 'INDUSTRY' | 'LOST_REASON' | 'TICKET_CATEGORY';
  customerSegment: 'ALL' | 'B2B' | 'B2C';
  code: string;
  name: string;
  nameEn: string;
  colorHex: string;
  sortOrder: number;
}

export const DEFAULT_CRM_CATALOG_OPTIONS: readonly DefaultCrmCatalogOptionSeed[] = [
  // Lead Sources
  { optionType: 'LEAD_SOURCE', customerSegment: 'ALL', code: 'WEBSITE', name: 'Website / Form đăng ký', nameEn: 'Website Form', colorHex: '#2563EB', sortOrder: 1 },
  { optionType: 'LEAD_SOURCE', customerSegment: 'B2C', code: 'ZALO_OA', name: 'Zalo OA / Tin nhắn', nameEn: 'Zalo OA', colorHex: '#0284C7', sortOrder: 2 },
  { optionType: 'LEAD_SOURCE', customerSegment: 'B2C', code: 'SOCIAL', name: 'Facebook / TikTok Ads', nameEn: 'Social Ads', colorHex: '#7C3AED', sortOrder: 3 },
  { optionType: 'LEAD_SOURCE', customerSegment: 'ALL', code: 'REFERRAL', name: 'Khách hàng giới thiệu', nameEn: 'Customer Referral', colorHex: '#059669', sortOrder: 4 },
  { optionType: 'LEAD_SOURCE', customerSegment: 'B2B', code: 'PARTNER', name: 'Đối tác / Đại lý', nameEn: 'Partner Channel', colorHex: '#0D9488', sortOrder: 5 },
  { optionType: 'LEAD_SOURCE', customerSegment: 'B2B', code: 'EVENT', name: 'Hội thảo & Triển lãm', nameEn: 'Event & Webinar', colorHex: '#D97706', sortOrder: 6 },
  { optionType: 'LEAD_SOURCE', customerSegment: 'ALL', code: 'INBOUND_CALL', name: 'Hotline gọi đến', nameEn: 'Inbound Hotline', colorHex: '#EA580C', sortOrder: 7 },
  { optionType: 'LEAD_SOURCE', customerSegment: 'B2B', code: 'COLD_OUTREACH', name: 'Chủ động tiếp cận (Outbound)', nameEn: 'Outbound Prospecting', colorHex: '#64748B', sortOrder: 8 },
  // Industries (B2B)
  { optionType: 'INDUSTRY', customerSegment: 'B2B', code: 'TECH_SOFTWARE', name: 'Công nghệ & Phần mềm', nameEn: 'Technology & Software', colorHex: '#2563EB', sortOrder: 1 },
  { optionType: 'INDUSTRY', customerSegment: 'B2B', code: 'MANUFACTURING', name: 'Sản xuất & Công nghiệp', nameEn: 'Manufacturing', colorHex: '#475569', sortOrder: 2 },
  { optionType: 'INDUSTRY', customerSegment: 'B2B', code: 'RETAIL_FMCG', name: 'Bán lẻ & Thương mại', nameEn: 'Retail & Commerce', colorHex: '#059669', sortOrder: 3 },
  { optionType: 'INDUSTRY', customerSegment: 'B2B', code: 'FINANCE_BANKING', name: 'Tài chính & Kế toán', nameEn: 'Finance & Accounting', colorHex: '#7C3AED', sortOrder: 4 },
  { optionType: 'INDUSTRY', customerSegment: 'B2B', code: 'LOGISTICS', name: 'Vận tải & Logistics', nameEn: 'Logistics & Supply Chain', colorHex: '#D97706', sortOrder: 5 },
  { optionType: 'INDUSTRY', customerSegment: 'B2B', code: 'HEALTHCARE_EDU', name: 'Y tế & Giáo dục', nameEn: 'Healthcare & Education', colorHex: '#0891B2', sortOrder: 6 },
  // Lost Reasons
  { optionType: 'LOST_REASON', customerSegment: 'ALL', code: 'PRICE_TOO_HIGH', name: 'Giá cao hơn ngân sách', nameEn: 'Price Above Budget', colorHex: '#EF4444', sortOrder: 1 },
  { optionType: 'LOST_REASON', customerSegment: 'ALL', code: 'COMPETITOR_WON', name: 'Chọn đối thủ cạnh tranh', nameEn: 'Lost to Competitor', colorHex: '#F97316', sortOrder: 2 },
  { optionType: 'LOST_REASON', customerSegment: 'ALL', code: 'NO_BUDGET_TIMING', name: 'Tạm hoãn kế hoạch / Chưa có ngân sách', nameEn: 'Budget Frozen / Bad Timing', colorHex: '#F59E0B', sortOrder: 3 },
  { optionType: 'LOST_REASON', customerSegment: 'B2B', code: 'MISSING_FEATURE', name: 'Chưa đáp ứng yêu cầu kỹ thuật', nameEn: 'Missing Technical Requirement', colorHex: '#8B5CF6', sortOrder: 4 },
  { optionType: 'LOST_REASON', customerSegment: 'ALL', code: 'NO_RESPONSE', name: 'Khách không phản hồi', nameEn: 'Unresponsive / Ghosted', colorHex: '#64748B', sortOrder: 5 },
  // Ticket Categories
  { optionType: 'TICKET_CATEGORY', customerSegment: 'ALL', code: 'SUPPORT', name: 'Hỗ trợ sử dụng', nameEn: 'Usage Support', colorHex: '#2563EB', sortOrder: 1 },
  { optionType: 'TICKET_CATEGORY', customerSegment: 'ALL', code: 'COMPLAINT', name: 'Khiếu nại dịch vụ', nameEn: 'Service Complaint', colorHex: '#DC2626', sortOrder: 2 },
  { optionType: 'TICKET_CATEGORY', customerSegment: 'ALL', code: 'WARRANTY', name: 'Bảo hành & Kỹ thuật', nameEn: 'Warranty & Technical', colorHex: '#7C3AED', sortOrder: 3 },
  { optionType: 'TICKET_CATEGORY', customerSegment: 'ALL', code: 'BILLING', name: 'Hóa đơn & Thanh toán', nameEn: 'Billing & Invoicing', colorHex: '#D97706', sortOrder: 4 },
  { optionType: 'TICKET_CATEGORY', customerSegment: 'B2B', code: 'TRAINING', name: 'Đào tạo & Chuyển giao', nameEn: 'Onboarding & Training', colorHex: '#059669', sortOrder: 5 },
];

export interface DefaultCrmApprovalPolicySeed {
  code: string;
  name: string;
  nameEn: string;
  policyType: 'QUOTE_DISCOUNT' | 'CONTRACT_VALUE';
  customerSegment: 'ALL' | 'B2B' | 'B2C';
  minDiscountPercent: number | null;
  maxDiscountPercent: number | null;
  minTotalAmount: number | null;
  maxTotalAmount: number | null;
  approvalAction: 'AUTO_APPROVE' | 'REQUIRE_APPROVAL' | 'BLOCK';
  workflowRequestType: string | null;
  priorityOrder: number;
  note: string;
}

export const DEFAULT_CRM_APPROVAL_POLICIES: readonly DefaultCrmApprovalPolicySeed[] = [
  {
    code: 'QUOTE_B2C_AUTO_STD',
    name: 'Báo giá B2C chuẩn (CK <= 10%, < 50tr) — Tự phát hành',
    nameEn: 'B2C Standard Quote (Disc <= 10%, < 50M) — Auto Approve',
    policyType: 'QUOTE_DISCOUNT',
    customerSegment: 'B2C',
    minDiscountPercent: 0,
    maxDiscountPercent: 10,
    minTotalAmount: 0,
    maxTotalAmount: 49_999_999.99,
    approvalAction: 'AUTO_APPROVE',
    workflowRequestType: null,
    priorityOrder: 10,
    note: 'Cho phép chuyên viên kinh doanh B2C chốt nhanh các đơn lẻ trong khung ưu đãi chuẩn.',
  },
  {
    code: 'QUOTE_B2C_L1_MANAGER',
    name: 'Báo giá B2C ưu đãi cao (CK > 10%..20% hoặc >= 50tr) — Duyệt Cấp 1',
    nameEn: 'B2C High Discount Quote (10-20% or >= 50M) — Level 1 Approval',
    policyType: 'QUOTE_DISCOUNT',
    customerSegment: 'B2C',
    minDiscountPercent: 0,
    maxDiscountPercent: 20,
    minTotalAmount: 0,
    maxTotalAmount: null,
    approvalAction: 'REQUIRE_APPROVAL',
    workflowRequestType: CRM_QUOTE_WORKFLOW_L1,
    priorityOrder: 20,
    note: 'Chuyển Trưởng phòng Kinh doanh phê duyệt.',
  },
  {
    code: 'QUOTE_B2B_AUTO_STD',
    name: 'Báo giá B2B tiêu chuẩn (CK <= 10%, < 200tr) — Tự phát hành',
    nameEn: 'B2B Standard Quote (Disc <= 10%, < 200M) — Auto Approve',
    policyType: 'QUOTE_DISCOUNT',
    customerSegment: 'B2B',
    minDiscountPercent: 0,
    maxDiscountPercent: 10,
    minTotalAmount: 0,
    maxTotalAmount: 199_999_999.99,
    approvalAction: 'AUTO_APPROVE',
    workflowRequestType: null,
    priorityOrder: 30,
    note: 'Báo giá doanh nghiệp trong hạn mức chiết khấu tiêu chuẩn.',
  },
  {
    code: 'QUOTE_B2B_L1_DISCOUNT',
    name: 'Báo giá B2B chiết khấu 10%..20% (< 200tr) — Duyệt Cấp 1',
    nameEn: 'B2B Mid Discount Quote (10-20%, < 200M) — Level 1 Approval',
    policyType: 'QUOTE_DISCOUNT',
    customerSegment: 'B2B',
    minDiscountPercent: 10.01,
    maxDiscountPercent: 20,
    minTotalAmount: 0,
    maxTotalAmount: 199_999_999.99,
    approvalAction: 'REQUIRE_APPROVAL',
    workflowRequestType: CRM_QUOTE_WORKFLOW_L1,
    priorityOrder: 40,
    note: 'Yêu cầu Trưởng phòng Kinh doanh phê duyệt chiết khấu.',
  },
  {
    code: 'QUOTE_ALL_L2_EXECUTIVE',
    name: 'Báo giá chiết khấu > 20% hoặc giá trị >= 200tr — Duyệt Cấp 2',
    nameEn: 'High-Value or > 20% Discount Quote — Level 2 Approval',
    policyType: 'QUOTE_DISCOUNT',
    customerSegment: 'ALL',
    minDiscountPercent: 0,
    maxDiscountPercent: null,
    minTotalAmount: 0,
    maxTotalAmount: null,
    approvalAction: 'REQUIRE_APPROVAL',
    workflowRequestType: CRM_QUOTE_WORKFLOW_L2,
    priorityOrder: 90,
    note: 'Áp dụng cho mọi báo giá vượt ngưỡng cấp 1: Trưởng phòng KD -> GĐ Kinh doanh / BGĐ.',
  },
  {
    code: 'CONTRACT_B2C_AUTO',
    name: 'Hợp đồng / Đơn dịch vụ B2C (< 50tr) — Tự duyệt',
    nameEn: 'B2C Service Agreement (< 50M) — Auto Approve',
    policyType: 'CONTRACT_VALUE',
    customerSegment: 'B2C',
    minDiscountPercent: null,
    maxDiscountPercent: null,
    minTotalAmount: 0,
    maxTotalAmount: 49_999_999.99,
    approvalAction: 'AUTO_APPROVE',
    workflowRequestType: null,
    priorityOrder: 10,
    note: 'Đơn dịch vụ cá nhân giá trị nhỏ có thể kích hoạt trực tiếp.',
  },
  {
    code: 'CONTRACT_B2B_HIGH_VALUE',
    name: 'Hợp đồng giá trị lớn (>= 300tr) — Duyệt Cấp cao',
    nameEn: 'High-Value Contract (>= 300M) — Executive Approval',
    policyType: 'CONTRACT_VALUE',
    customerSegment: 'ALL',
    minDiscountPercent: null,
    maxDiscountPercent: null,
    minTotalAmount: 300_000_000,
    maxTotalAmount: null,
    approvalAction: 'REQUIRE_APPROVAL',
    workflowRequestType: CRM_CONTRACT_WORKFLOW_HIGH,
    priorityOrder: 20,
    note: 'Hợp đồng từ 300 triệu trở lên bắt buộc qua GĐ Kinh doanh & Ban Giám đốc.',
  },
  {
    code: 'CONTRACT_STANDARD_L1',
    name: 'Hợp đồng kinh doanh tiêu chuẩn — Duyệt Cấp 1',
    nameEn: 'Standard Commercial Contract — Level 1 Approval',
    policyType: 'CONTRACT_VALUE',
    customerSegment: 'ALL',
    minDiscountPercent: null,
    maxDiscountPercent: null,
    minTotalAmount: 0,
    maxTotalAmount: null,
    approvalAction: 'REQUIRE_APPROVAL',
    workflowRequestType: CRM_CONTRACT_WORKFLOW_STANDARD,
    priorityOrder: 90,
    note: 'Hợp đồng B2B/B2C tiêu chuẩn qua Trưởng phòng Kinh doanh kiểm soát.',
  },
];

export const DEFAULT_CRM_PRODUCTS = [
  {
    sku: 'ERP-B2B-CORE',
    name: 'Gói Triển khai Operon Hub Doanh nghiệp (B2B)',
    nameEn: 'Operon Hub Enterprise Implementation Package (B2B)',
    categoryName: 'SOFTWARE',
    applicableSegment: 'B2B' as const,
    billingCycle: 'YEARLY' as const,
    unit: 'Gói/Năm',
    unitPrice: 120_000_000,
    costPrice: 48_000_000,
    defaultTaxRate: 10,
    description: 'Bản quyền phần mềm quản trị vận hành đa chi nhánh kèm hỗ trợ SLA 24/7.',
  },
  {
    sku: 'CONS-B2B-SETUP',
    name: 'Dịch vụ Tư vấn & Chuyển đổi Dữ liệu (B2B)',
    nameEn: 'Consulting & Data Migration Service (B2B)',
    categoryName: 'SERVICE',
    applicableSegment: 'B2B' as const,
    billingCycle: 'ONE_TIME' as const,
    unit: 'Dự án',
    unitPrice: 45_000_000,
    costPrice: 22_000_000,
    defaultTaxRate: 8,
    description: 'Khảo sát nghiệp vụ, chuẩn hóa dữ liệu và đào tạo đội ngũ sử dụng.',
  },
  {
    sku: 'PKG-B2C-PRO',
    name: 'Gói Dịch vụ Cá nhân Chuyên nghiệp (B2C Pro)',
    nameEn: 'Personal Pro Service Package (B2C Pro)',
    categoryName: 'B2C_PACKAGE',
    applicableSegment: 'B2C' as const,
    billingCycle: 'YEARLY' as const,
    unit: 'Gói/Năm',
    unitPrice: 6_500_000,
    costPrice: 2_100_000,
    defaultTaxRate: 8,
    description: 'Gói dịch vụ trọn gói 12 tháng dành cho khách hàng cá nhân.',
  },
  {
    sku: 'PKG-B2C-STARTER',
    name: 'Gói Trải nghiệm Cá nhân (B2C Starter)',
    nameEn: 'Personal Starter Package (B2C Starter)',
    categoryName: 'B2C_PACKAGE',
    applicableSegment: 'B2C' as const,
    billingCycle: 'MONTHLY' as const,
    unit: 'Tháng',
    unitPrice: 790_000,
    costPrice: 250_000,
    defaultTaxRate: 8,
    description: 'Gói đăng ký linh hoạt theo tháng cho khách hàng cá nhân.',
  },
] as const;
