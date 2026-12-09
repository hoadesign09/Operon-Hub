import { hasRequiredPermission, type AuthContext } from '@/modules/auth/auth.service';
import { getContractById } from '@/modules/hrm/contracts/contracts.service';
import { getEmployeeById } from '@/modules/hrm/employees/employees.service';
import {
  getMeetingRoomDetail,
  getRoomBookingDetail,
} from '@/modules/hrm/office/meeting-rooms.service';
import { getBusinessTripRequestDetail } from '@/modules/hrm/requests/business-trip-requests.service';
import { getLeaveRequestDetail } from '@/modules/hrm/requests/leave-requests.service';
import { getOvertimeRequestDetail } from '@/modules/hrm/requests/overtime-requests.service';
import { getItRequestDetail } from '@/modules/it-requests/it-requests.service';
import { getBudgetDetail } from '@/modules/payments/budgets.service';
import { getPaymentDetail } from '@/modules/payments/payments.service';
import { getProjectDetail } from '@/modules/projects/projects.service';
import { getProposalDetail } from '@/modules/proposals/proposals.service';
import { getCarBookingDetail } from '@/modules/car-booking/car-bookings.service';
import { getDriverDetail } from '@/modules/car-booking/drivers.service';
import { getVehicleDetail } from '@/modules/car-booking/vehicles.service';
import { getAccountDetail } from '@/modules/crm/accounts/accounts.service';
import { getContractDetail } from '@/modules/crm/contracts/contracts.service';
import { getDealDetail } from '@/modules/crm/deals/deals.service';
import { getQuoteDetail } from '@/modules/crm/quotes/quotes.service';
import { AppError } from '@/shared/api-response';

const ENTITY_TYPE_REGEX = /^[a-z0-9_]{2,80}$/;
const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

function parsePositiveId(entityId: string): number {
  const num = Number(entityId);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError('INVALID_ENTITY_ID', 'Mã định danh đối tượng không hợp lệ.', 400);
  }
  return num;
}

function assertPermissionOrThrow(auth: AuthContext, permission: string): void {
  if (!hasRequiredPermission(auth, permission)) {
    throw new AppError(
      'FORBIDDEN',
      'Bạn không có quyền xem lịch sử phiên bản của đối tượng này.',
      403,
    );
  }
}

/**
 * Kiểm tra chặt chẽ quyền truy cập lịch sử phiên bản của 1 đối tượng (Anti-IDOR).
 * - Quản trị / Kiểm toán có `core.audit_logs.read` xem được mọi đối tượng (bao gồm đối tượng đã xóa mềm).
 * - Người dùng nghiệp vụ bắt buộc phải đạt đúng quyền & Data Scope đọc của đối tượng tương ứng.
 */
export async function assertCanReadEntityVersions(
  auth: AuthContext,
  entityType: string,
  entityId: string,
): Promise<{ normalizedEntityType: string; normalizedEntityId: string }> {
  const normalizedEntityType = entityType.trim().toLowerCase();
  const normalizedEntityId = entityId.trim();

  if (!ENTITY_TYPE_REGEX.test(normalizedEntityType)) {
    throw new AppError('INVALID_ENTITY_TYPE', 'Loại đối tượng không hợp lệ.', 400);
  }
  if (!ENTITY_ID_REGEX.test(normalizedEntityId)) {
    throw new AppError('INVALID_ENTITY_ID', 'Mã đối tượng không hợp lệ.', 400);
  }

  if (
    auth.hasAllBranches &&
    (auth.isSuperAdmin || hasRequiredPermission(auth, 'core.audit_logs.read'))
  ) {
    return { normalizedEntityType, normalizedEntityId };
  }

  switch (normalizedEntityType) {
    case 'payment_requests': {
      assertPermissionOrThrow(auth, 'payments.read');
      await getPaymentDetail(auth, parsePositiveId(normalizedEntityId));
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'payment_budgets': {
      assertPermissionOrThrow(auth, 'payments.budgets.read');
      await getBudgetDetail(auth, parsePositiveId(normalizedEntityId));
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'proposals': {
      assertPermissionOrThrow(auth, 'proposals.read');
      await getProposalDetail(auth, parsePositiveId(normalizedEntityId));
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'it_requests': {
      assertPermissionOrThrow(auth, 'it_requests.read');
      await getItRequestDetail(auth, parsePositiveId(normalizedEntityId));
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'projects': {
      assertPermissionOrThrow(auth, 'pm.projects.read');
      const numId = Number(normalizedEntityId);
      await getProjectDetail(auth, Number.isInteger(numId) && numId > 0 ? numId : normalizedEntityId);
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'employees': {
      assertPermissionOrThrow(auth, 'hrm.employees.read');
      await getEmployeeById(auth, parsePositiveId(normalizedEntityId));
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'employee_contracts': {
      assertPermissionOrThrow(auth, 'hrm.contracts.read');
      await getContractById(auth, parsePositiveId(normalizedEntityId));
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'leave_requests': {
      assertPermissionOrThrow(auth, 'hrm.requests.read');
      await getLeaveRequestDetail(parsePositiveId(normalizedEntityId), auth);
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'overtime_requests': {
      assertPermissionOrThrow(auth, 'hrm.requests.read');
      await getOvertimeRequestDetail(parsePositiveId(normalizedEntityId), auth);
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'business_trip_requests': {
      assertPermissionOrThrow(auth, 'hrm.requests.read');
      await getBusinessTripRequestDetail(parsePositiveId(normalizedEntityId), auth);
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'room_bookings': {
      assertPermissionOrThrow(auth, 'hrm.rooms.read');
      await getRoomBookingDetail(parsePositiveId(normalizedEntityId), auth);
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'meeting_rooms': {
      assertPermissionOrThrow(auth, 'hrm.rooms.read');
      await getMeetingRoomDetail(parsePositiveId(normalizedEntityId), auth);
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'car_bookings': {
      assertPermissionOrThrow(auth, 'car_booking.read');
      await getCarBookingDetail(auth, parsePositiveId(normalizedEntityId));
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'company_vehicles': {
      assertPermissionOrThrow(auth, 'car_booking.read');
      await getVehicleDetail(auth, parsePositiveId(normalizedEntityId));
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'company_drivers': {
      assertPermissionOrThrow(auth, 'car_booking.read');
      await getDriverDetail(auth, parsePositiveId(normalizedEntityId));
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'crm_accounts': {
      assertPermissionOrThrow(auth, 'crm.accounts.read');
      await getAccountDetail(auth, parsePositiveId(normalizedEntityId));
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'crm_deals': {
      assertPermissionOrThrow(auth, 'crm.deals.read');
      await getDealDetail(auth, parsePositiveId(normalizedEntityId));
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'crm_quotes': {
      assertPermissionOrThrow(auth, 'crm.quotes.read');
      await getQuoteDetail(auth, parsePositiveId(normalizedEntityId));
      return { normalizedEntityType, normalizedEntityId };
    }
    case 'crm_contracts': {
      assertPermissionOrThrow(auth, 'crm.contracts.read');
      await getContractDetail(auth, parsePositiveId(normalizedEntityId));
      return { normalizedEntityType, normalizedEntityId };
    }
    default:
      throw new AppError(
        'FORBIDDEN',
        'Bạn không có quyền xem lịch sử phiên bản của loại đối tượng này.',
        403,
      );
  }
}
