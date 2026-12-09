export type CrmBadgeTone = 'slate' | 'blue' | 'emerald' | 'amber' | 'rose' | 'violet' | 'cyan';

const ACCOUNT_STATUS_LABELS: Record<string, { vi: string; en: string }> = {
  PROSPECT: { vi: 'Tiềm năng', en: 'Prospect' },
  ACTIVE: { vi: 'Đang giao dịch', en: 'Active' },
  AT_RISK: { vi: 'Nguy cơ rời bỏ', en: 'At Risk' },
  INACTIVE: { vi: 'Ngừng giao dịch', en: 'Inactive' },
  BLACKLISTED: { vi: 'Hạn chế', en: 'Blacklisted' },
};

const ACCOUNT_TIER_LABELS: Record<string, { vi: string; en: string }> = {
  STANDARD: { vi: 'Tiêu chuẩn', en: 'Standard' },
  SILVER: { vi: 'Bạc', en: 'Silver' },
  GOLD: { vi: 'Vàng', en: 'Gold' },
  VIP: { vi: 'VIP', en: 'VIP' },
  STRATEGIC: { vi: 'Chiến lược', en: 'Strategic' },
};

const BUYING_ROLE_LABELS: Record<string, { vi: string; en: string }> = {
  DECISION_MAKER: { vi: 'Người ra quyết định', en: 'Decision Maker' },
  CHAMPION: { vi: 'Người ủng hộ', en: 'Champion' },
  INFLUENCER: { vi: 'Người ảnh hưởng', en: 'Influencer' },
  TECHNICAL_EVALUATOR: { vi: 'Đánh giá kỹ thuật', en: 'Technical Evaluator' },
  FINANCE_BUYER: { vi: 'Tài chính / Mua hàng', en: 'Finance Buyer' },
  END_USER: { vi: 'Người dùng cuối', en: 'End User' },
};

const ACTIVITY_TYPE_LABELS: Record<string, { vi: string; en: string }> = {
  CALL: { vi: 'Cuộc gọi', en: 'Call' },
  MEETING: { vi: 'Gặp mặt', en: 'Meeting' },
  EMAIL: { vi: 'Email', en: 'Email' },
  TASK: { vi: 'Nhắc việc', en: 'Task' },
  NOTE: { vi: 'Ghi chú', en: 'Note' },
};

const ACTIVITY_STATUS_LABELS: Record<string, { vi: string; en: string }> = {
  PLANNED: { vi: 'Đã lên lịch', en: 'Planned' },
  COMPLETED: { vi: 'Hoàn tất', en: 'Completed' },
  CANCELLED: { vi: 'Đã hủy', en: 'Cancelled' },
};

const DEAL_STATUS_LABELS: Record<string, { vi: string; en: string }> = {
  OPEN: { vi: 'Đang mở', en: 'Open' },
  WON: { vi: 'Thắng', en: 'Won' },
  LOST: { vi: 'Thua', en: 'Lost' },
};

const QUOTE_STATUS_LABELS: Record<string, { vi: string; en: string }> = {
  DRAFT: { vi: 'Bản nháp', en: 'Draft' },
  PENDING_APPROVAL: { vi: 'Chờ duyệt', en: 'Pending Approval' },
  APPROVED: { vi: 'Đã duyệt', en: 'Approved' },
  SENT: { vi: 'Đã gửi KH', en: 'Sent' },
  ACCEPTED: { vi: 'KH đã chốt', en: 'Accepted' },
  REJECTED: { vi: 'Từ chối duyệt', en: 'Rejected' },
  DECLINED: { vi: 'KH từ chối', en: 'Declined' },
  EXPIRED: { vi: 'Hết hiệu lực', en: 'Expired' },
};

const PRODUCT_CATEGORY_LABELS: Record<string, { vi: string; en: string }> = {
  SOFTWARE: { vi: 'Phần mềm', en: 'Software' },
  SERVICE: { vi: 'Dịch vụ', en: 'Service' },
  HARDWARE: { vi: 'Thiết bị', en: 'Hardware' },
  SUBSCRIPTION: { vi: 'Thuê bao', en: 'Subscription' },
  CONSULTING: { vi: 'Tư vấn', en: 'Consulting' },
  TRAINING: { vi: 'Đào tạo', en: 'Training' },
};

const CONTRACT_STATUS_LABELS: Record<string, { vi: string; en: string }> = {
  DRAFT: { vi: 'Bản nháp', en: 'Draft' },
  PENDING_APPROVAL: { vi: 'Chờ duyệt', en: 'Pending Approval' },
  APPROVED: { vi: 'Đã duyệt', en: 'Approved' },
  ACTIVE: { vi: 'Đang hiệu lực', en: 'Active' },
  COMPLETED: { vi: 'Hoàn thành', en: 'Completed' },
  EXPIRED: { vi: 'Hết hạn', en: 'Expired' },
  TERMINATED: { vi: 'Chấm dứt', en: 'Terminated' },
  REJECTED: { vi: 'Từ chối', en: 'Rejected' },
};

const TICKET_PRIORITY_LABELS: Record<string, { vi: string; en: string }> = {
  LOW: { vi: 'Thấp', en: 'Low' },
  MEDIUM: { vi: 'Trung bình', en: 'Medium' },
  HIGH: { vi: 'Cao', en: 'High' },
  URGENT: { vi: 'Khẩn cấp', en: 'Urgent' },
};

const TICKET_CATEGORY_LABELS: Record<string, { vi: string; en: string }> = {
  SUPPORT: { vi: 'Hỗ trợ kỹ thuật', en: 'Support' },
  COMPLAINT: { vi: 'Khiếu nại', en: 'Complaint' },
  WARRANTY: { vi: 'Bảo hành', en: 'Warranty' },
  BILLING: { vi: 'Thanh toán / Công nợ', en: 'Billing' },
};

const TICKET_STATUS_LABELS: Record<string, { vi: string; en: string }> = {
  NEW: { vi: 'Mới tiếp nhận', en: 'New' },
  IN_PROGRESS: { vi: 'Đang xử lý', en: 'In Progress' },
  WAITING_CUSTOMER: { vi: 'Chờ phản hồi KH', en: 'Waiting Customer' },
  RESOLVED: { vi: 'Đã giải quyết', en: 'Resolved' },
  CLOSED: { vi: 'Đã đóng', en: 'Closed' },
};

const SLA_STATUS_LABELS: Record<string, { vi: string; en: string }> = {
  ON_TRACK: { vi: 'Đúng hạn', en: 'On Track' },
  AT_RISK: { vi: 'Sắp quá hạn', en: 'At Risk' },
  BREACHED: { vi: 'Quá hạn SLA', en: 'Breached' },
  PAUSED: { vi: 'Tạm dừng', en: 'Paused' },
  MET: { vi: 'Đạt SLA', en: 'Met' },
};

const APPROVAL_ACTION_LABELS: Record<string, { vi: string; en: string }> = {
  AUTO_APPROVE: { vi: 'Tự động duyệt', en: 'Auto Approve' },
  REQUIRE_APPROVAL: { vi: 'Yêu cầu duyệt', en: 'Require Approval' },
  BLOCK: { vi: 'Chặn thực hiện', en: 'Block' },
};

const POLICY_TYPE_LABELS: Record<string, { vi: string; en: string }> = {
  QUOTE_DISCOUNT: { vi: 'Chiết khấu Báo giá', en: 'Quote Discount' },
  CONTRACT_VALUE: { vi: 'Giá trị Hợp đồng', en: 'Contract Value' },
};

const SEGMENT_LABELS: Record<string, { vi: string; en: string }> = {
  ALL: { vi: 'Tất cả', en: 'All' },
  B2B: { vi: 'B2B', en: 'B2B' },
  B2C: { vi: 'B2C', en: 'B2C' },
};

const PERIOD_TYPE_LABELS: Record<string, { vi: string; en: string }> = {
  MONTH: { vi: 'Tháng', en: 'Month' },
  QUARTER: { vi: 'Quý', en: 'Quarter' },
  YEAR: { vi: 'Năm', en: 'Year' },
};

function lookup(map: Record<string, { vi: string; en: string }>, key: string, isEn: boolean): string {
  const entry = map[key];
  if (!entry) return key;
  return isEn ? entry.en : entry.vi;
}

export const getAccountStatusLabel = (status: string, isEn: boolean) => lookup(ACCOUNT_STATUS_LABELS, status, isEn);
export const getAccountTierLabel = (tier: string, isEn: boolean) => lookup(ACCOUNT_TIER_LABELS, tier, isEn);
export const getBuyingRoleLabel = (role: string, isEn: boolean) => lookup(BUYING_ROLE_LABELS, role, isEn);
export const getActivityTypeLabel = (type: string, isEn: boolean) => lookup(ACTIVITY_TYPE_LABELS, type, isEn);
export const getActivityStatusLabel = (status: string, isEn: boolean) => lookup(ACTIVITY_STATUS_LABELS, status, isEn);
export const getDealStatusLabel = (status: string, isEn: boolean) => lookup(DEAL_STATUS_LABELS, status, isEn);
export const getQuoteStatusLabel = (status: string, isEn: boolean) => lookup(QUOTE_STATUS_LABELS, status, isEn);
export const getProductCategoryLabel = (cat: string, isEn: boolean) => lookup(PRODUCT_CATEGORY_LABELS, cat, isEn);
export const getContractStatusLabel = (status: string, isEn: boolean) => lookup(CONTRACT_STATUS_LABELS, status, isEn);
export const getTicketPriorityLabel = (priority: string, isEn: boolean) => lookup(TICKET_PRIORITY_LABELS, priority, isEn);
export const getTicketCategoryLabel = (cat: string, isEn: boolean) => lookup(TICKET_CATEGORY_LABELS, cat, isEn);
export const getTicketStatusLabel = (status: string, isEn: boolean) => lookup(TICKET_STATUS_LABELS, status, isEn);
export const getSlaStatusLabel = (sla: string, isEn: boolean) => lookup(SLA_STATUS_LABELS, sla, isEn);
export const getApprovalActionLabel = (action: string, isEn: boolean) => lookup(APPROVAL_ACTION_LABELS, action, isEn);
export const getPolicyTypeLabel = (type: string, isEn: boolean) => lookup(POLICY_TYPE_LABELS, type, isEn);
export const getSegmentLabel = (seg: string, isEn: boolean) => lookup(SEGMENT_LABELS, seg, isEn);
export const getPeriodTypeLabel = (pt: string, isEn: boolean) => lookup(PERIOD_TYPE_LABELS, pt, isEn);

export function getAccountStatusTone(status: string): CrmBadgeTone {
  if (status === 'ACTIVE') return 'emerald';
  if (status === 'PROSPECT') return 'blue';
  if (status === 'AT_RISK') return 'amber';
  if (status === 'BLACKLISTED') return 'rose';
  return 'slate';
}

export function getAccountTierTone(tier: string): CrmBadgeTone {
  if (tier === 'STRATEGIC' || tier === 'VIP') return 'violet';
  if (tier === 'GOLD') return 'amber';
  if (tier === 'SILVER') return 'cyan';
  return 'slate';
}

export function getQuoteStatusTone(status: string): CrmBadgeTone {
  if (status === 'ACCEPTED' || status === 'APPROVED') return 'emerald';
  if (status === 'PENDING_APPROVAL') return 'amber';
  if (status === 'REJECTED' || status === 'DECLINED' || status === 'EXPIRED') return 'rose';
  return 'blue';
}

export function getContractStatusTone(status: string): CrmBadgeTone {
  if (status === 'ACTIVE' || status === 'COMPLETED') return 'emerald';
  if (status === 'PENDING_APPROVAL') return 'amber';
  if (status === 'REJECTED' || status === 'TERMINATED' || status === 'EXPIRED') return 'rose';
  return 'blue';
}

export function getTicketPriorityTone(priority: string): CrmBadgeTone {
  if (priority === 'URGENT') return 'rose';
  if (priority === 'HIGH') return 'amber';
  if (priority === 'MEDIUM') return 'blue';
  return 'slate';
}

export function getTicketStatusTone(status: string): CrmBadgeTone {
  if (status === 'RESOLVED') return 'emerald';
  if (status === 'CLOSED') return 'slate';
  if (status === 'WAITING_CUSTOMER') return 'cyan';
  if (status === 'IN_PROGRESS') return 'blue';
  return 'amber';
}

export function getSlaStatusTone(sla: string): CrmBadgeTone {
  if (sla === 'BREACHED') return 'rose';
  if (sla === 'AT_RISK') return 'amber';
  if (sla === 'PAUSED') return 'cyan';
  return 'emerald';
}

export function getApprovalActionTone(action: string): CrmBadgeTone {
  if (action === 'AUTO_APPROVE') return 'emerald';
  if (action === 'BLOCK') return 'rose';
  return 'amber';
}

export function getSegmentTone(seg: string): CrmBadgeTone {
  if (seg === 'B2B') return 'blue';
  if (seg === 'B2C') return 'cyan';
  return 'slate';
}
