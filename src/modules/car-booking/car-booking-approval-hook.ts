import type { Transaction } from 'kysely';
import type { CarBookingStatus, DatabaseSchema } from '@/config/database';
import type { ApprovalCompletionPayload } from '@/modules/approvals/approval-hooks';
import { recordAuditLog } from '@/modules/audit/audit.service';
import {
  normalizeIsoDateTime,
  parseJsonStringArray,
} from '@/modules/car-booking/car-booking-access.service';
import {
  CAR_BOOKING_ENTITY_TYPE,
  CAR_BOOKING_MODULE_CODE,
} from '@/modules/car-booking/car-booking.constants';
import { createNotificationsForRole } from '@/modules/notifications/notifications.service';

export async function handleCarBookingApprovalCompletion(
  trx: Transaction<DatabaseSchema>,
  payload: ApprovalCompletionPayload,
): Promise<void> {
  const booking = await trx
    .selectFrom('car_bookings')
    .select([
      'id',
      'booking_code',
      'branch_id',
      'requester_user_id',
      'vehicle_id',
      'driver_id',
      'requested_vehicle_type',
      'drive_mode',
      'trip_scope',
      'trip_type',
      'priority',
      'purpose',
      'pickup_location',
      'destination',
      'waypoints_json',
      'start_time',
      'end_time',
      'passenger_count',
      'passengers_summary',
      'estimated_distance_km',
      'status',
      'dispatch_note',
      'actual_start_time',
      'actual_end_time',
      'start_odometer_km',
      'end_odometer_km',
      'actual_distance_km',
      'fuel_cost',
      'toll_cost',
      'parking_cost',
      'other_cost',
      'total_cost',
      'rejection_reason',
      'cancel_reason',
      'service_rating',
      'service_feedback',
    ])
    .where('id', '=', payload.entityId)
    .where('deleted_at', 'is', null)
    .forUpdate()
    .executeTakeFirst();

  if (!booking || booking.status !== 'PENDING_APPROVAL') {
    return;
  }

  let nextStatus: CarBookingStatus = 'CANCELLED';
  let actionType = 'CANCELLED';

  if (payload.nextStatus === 'APPROVED') {
    nextStatus = 'APPROVED';
    actionType = 'APPROVED';
  } else if (payload.nextStatus === 'REJECTED') {
    nextStatus = 'REJECTED';
    actionType = 'REJECTED';
  }

  const nextRejectionReason = nextStatus === 'REJECTED' ? payload.comment : booking.rejection_reason;
  const nextCancelReason = nextStatus === 'CANCELLED' ? payload.comment : booking.cancel_reason;

  await trx
    .updateTable('car_bookings')
    .set({
      status: nextStatus,
      rejection_reason: nextRejectionReason,
      cancel_reason: nextCancelReason,
      cancelled_by: nextStatus === 'CANCELLED' ? payload.actorUserId : null,
      cancelled_at: nextStatus === 'CANCELLED' ? new Date() : null,
      updated_by: payload.actorUserId,
    })
    .where('id', '=', Number(booking.id))
    .execute();

  await trx
    .insertInto('car_booking_activities')
    .values({
      booking_id: Number(booking.id),
      actor_user_id: payload.actorUserId,
      action_type: actionType,
      detail_json: JSON.stringify({
        approvalRequestId: payload.approvalRequestId,
        comment: payload.comment,
      }),
    })
    .execute();

  const baseSnapshot: Record<string, unknown> = {
    id: Number(booking.id),
    bookingCode: booking.booking_code,
    branchId: Number(booking.branch_id),
    requesterUserId: Number(booking.requester_user_id),
    vehicleId: booking.vehicle_id ? Number(booking.vehicle_id) : null,
    driverId: booking.driver_id ? Number(booking.driver_id) : null,
    requestedVehicleType: booking.requested_vehicle_type ?? null,
    driveMode: booking.drive_mode,
    tripScope: booking.trip_scope,
    tripType: booking.trip_type,
    priority: booking.priority,
    purpose: booking.purpose,
    pickupLocation: booking.pickup_location,
    destination: booking.destination,
    waypoints: parseJsonStringArray(booking.waypoints_json),
    startTime: normalizeIsoDateTime(booking.start_time) ?? '',
    endTime: normalizeIsoDateTime(booking.end_time) ?? '',
    passengerCount: Number(booking.passenger_count ?? 1),
    passengersSummary: booking.passengers_summary ?? null,
    estimatedDistanceKm: booking.estimated_distance_km !== null ? Number(booking.estimated_distance_km) : null,
    dispatchNote: booking.dispatch_note ?? null,
    actualStartTime: normalizeIsoDateTime(booking.actual_start_time),
    actualEndTime: normalizeIsoDateTime(booking.actual_end_time),
    startOdometerKm: booking.start_odometer_km !== null ? Number(booking.start_odometer_km) : null,
    endOdometerKm: booking.end_odometer_km !== null ? Number(booking.end_odometer_km) : null,
    actualDistanceKm: booking.actual_distance_km !== null ? Number(booking.actual_distance_km) : null,
    fuelCost: Number(booking.fuel_cost ?? 0),
    tollCost: Number(booking.toll_cost ?? 0),
    parkingCost: Number(booking.parking_cost ?? 0),
    otherCost: Number(booking.other_cost ?? 0),
    totalCost: Number(booking.total_cost ?? 0),
    serviceRating: booking.service_rating !== null ? Number(booking.service_rating) : null,
    serviceFeedback: booking.service_feedback ?? null,
  };

  await recordAuditLog({
    userId: payload.actorUserId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: `CAR_BOOKING_${actionType}`,
    actionType: nextStatus === 'CANCELLED' ? 'CANCEL' : 'STATUS_CHANGE',
    entityType: CAR_BOOKING_ENTITY_TYPE,
    entityId: Number(booking.id),
    entityCode: booking.booking_code,
    entityLabel: booking.purpose,
    oldValues: {
      ...baseSnapshot,
      status: booking.status,
      rejectionReason: booking.rejection_reason ?? null,
      cancelReason: booking.cancel_reason ?? null,
    },
    newValues: {
      ...baseSnapshot,
      status: nextStatus,
      rejectionReason: nextRejectionReason ?? null,
      cancelReason: nextCancelReason ?? null,
    },
    changeReason: payload.comment ?? null,
    trx,
  });

  // Notify branch fleet dispatch roles (ADMIN_OPS, HR_MANAGER, HR_STAFF) when approved ([FR-05])
  if (nextStatus === 'APPROVED') {
    const dispatchRoles = await trx
      .selectFrom('roles')
      .select(['id'])
      .where('code', 'in', ['ADMIN_OPS', 'HR_MANAGER', 'HR_STAFF'])
      .where('deleted_at', 'is', null)
      .execute();

    for (const role of dispatchRoles) {
      await createNotificationsForRole({
        roleId: Number(role.id),
        branchId: Number(booking.branch_id),
        excludeUserId: payload.actorUserId,
        moduleCode: CAR_BOOKING_MODULE_CODE,
        type: 'CAR_BOOKING_READY_FOR_DISPATCH',
        title: `Chờ điều xe: ${booking.booking_code}`,
        message: `Phiếu đặt xe "${booking.purpose}" đã được phê duyệt và sẵn sàng điều phối xe & tài xế.`,
        linkUrl: `/services/car-booking/${Number(booking.id)}`,
      }).catch(() => undefined);
    }
  }
}

export { CAR_BOOKING_ENTITY_TYPE };
