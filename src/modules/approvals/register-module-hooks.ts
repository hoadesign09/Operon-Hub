import { registerApprovalCompletionHook } from '@/modules/approvals/approval-hooks';
import {
  handleLeaveApprovalCompletion,
  LEAVE_REQUEST_ENTITY_TYPE,
} from '@/modules/hrm/requests/leave-approval-hook';
import {
  BUSINESS_TRIP_REQUEST_ENTITY_TYPE,
  handleBusinessTripApprovalCompletion,
  handleOvertimeApprovalCompletion,
  OVERTIME_REQUEST_ENTITY_TYPE,
} from '@/modules/hrm/requests/ot-trip-approval-hooks';
import {
  handleProjectCharterApprovalCompletion,
  PROJECT_CHARTER_ENTITY_TYPE,
} from '@/modules/projects/project-charter-approval-hook';
import {
  handleBudgetChangeApprovalCompletion,
  handleMilestoneSignoffApprovalCompletion,
  PROJECT_BUDGET_ENTITY_TYPE,
  PROJECT_MILESTONE_ENTITY_TYPE,
} from '@/modules/projects/pm-approval-hooks';
import {
  handleProposalApprovalCompletion,
  PROPOSAL_ENTITY_TYPE,
} from '@/modules/proposals/proposal-approval-hook';
import {
  handleItRequestApprovalCompletion,
  IT_REQUEST_ENTITY_TYPE,
} from '@/modules/it-requests/it-request-approval-hook';
import {
  handlePaymentApprovalCompletion,
  PAYMENT_ENTITY_TYPE,
} from '@/modules/payments/payment-approval-hook';
import {
  CAR_BOOKING_ENTITY_TYPE,
  handleCarBookingApprovalCompletion,
} from '@/modules/car-booking/car-booking-approval-hook';
import {
  CRM_QUOTE_ENTITY_TYPE,
  handleCrmQuoteApprovalCompletion,
} from '@/modules/crm/quotes/quote-approval-hook';
import {
  CRM_CONTRACT_ENTITY_TYPE,
  handleCrmContractApprovalCompletion,
} from '@/modules/crm/contracts/contract-approval-hook';

let hooksRegistered = false;

/**
 * Đăng ký các hook hoàn tất phê duyệt của từng phân hệ đang kích hoạt (HRM, Projects, Proposals, tương lai CRM...).
 * Gọi ở entry point của API phê duyệt để đảm bảo luôn được nạp trong môi trường App Router.
 */
export function ensureApprovalHooksRegistered(): void {
  if (hooksRegistered) {
    return;
  }
  registerApprovalCompletionHook(LEAVE_REQUEST_ENTITY_TYPE, handleLeaveApprovalCompletion);
  registerApprovalCompletionHook(OVERTIME_REQUEST_ENTITY_TYPE, handleOvertimeApprovalCompletion);
  registerApprovalCompletionHook(
    BUSINESS_TRIP_REQUEST_ENTITY_TYPE,
    handleBusinessTripApprovalCompletion,
  );
  registerApprovalCompletionHook(
    PROJECT_CHARTER_ENTITY_TYPE,
    handleProjectCharterApprovalCompletion,
  );
  registerApprovalCompletionHook(
    PROJECT_MILESTONE_ENTITY_TYPE,
    handleMilestoneSignoffApprovalCompletion,
  );
  registerApprovalCompletionHook(
    PROJECT_BUDGET_ENTITY_TYPE,
    handleBudgetChangeApprovalCompletion,
  );
  registerApprovalCompletionHook(
    PROPOSAL_ENTITY_TYPE,
    handleProposalApprovalCompletion,
  );
  registerApprovalCompletionHook(
    IT_REQUEST_ENTITY_TYPE,
    handleItRequestApprovalCompletion,
  );
  registerApprovalCompletionHook(
    PAYMENT_ENTITY_TYPE,
    handlePaymentApprovalCompletion,
  );
  registerApprovalCompletionHook(
    CAR_BOOKING_ENTITY_TYPE,
    handleCarBookingApprovalCompletion,
  );
  registerApprovalCompletionHook(
    CRM_QUOTE_ENTITY_TYPE,
    handleCrmQuoteApprovalCompletion,
  );
  registerApprovalCompletionHook(
    CRM_CONTRACT_ENTITY_TYPE,
    handleCrmContractApprovalCompletion,
  );
  hooksRegistered = true;
}

ensureApprovalHooksRegistered();
