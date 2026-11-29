import { z } from 'zod';
import {
  CAR_BOOKING_PRIORITIES,
  CAR_DRIVE_MODES,
  CAR_TRIP_SCOPES,
  CAR_TRIP_TYPES,
  DRIVER_STATUSES,
  FUEL_TYPES,
  LICENSE_CLASSES,
  MAINTENANCE_LOG_TYPES,
  VEHICLE_STATUSES,
  VEHICLE_TYPES,
} from '@/modules/car-booking/car-booking.constants';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const optionalNullableDate = z
  .union([z.string().trim().regex(DATE_REGEX, 'Ngày phải theo định dạng YYYY-MM-DD'), z.literal(''), z.null()])
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null));

const optionalNullableString = (max: number) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

export const createVehicleSchema = z.object({
  branchId: z.coerce.number().int().positive('Vui lòng chọn chi nhánh'),
  defaultDriverId: z.coerce.number().int().positive().nullable().optional(),
  plateNumber: z
    .string()
    .trim()
    .min(5, 'Biển số xe tối thiểu 5 ký tự')
    .max(30, 'Biển số xe tối đa 30 ký tự')
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, 'Tên xe tối thiểu 2 ký tự').max(150),
  nameEn: optionalNullableString(150),
  brand: z.string().trim().min(2, 'Hãng xe tối thiểu 2 ký tự').max(80),
  model: z.string().trim().min(1, 'Dòng xe không được để trống').max(80),
  manufactureYear: z.coerce.number().int().min(1990).max(2040).nullable().optional(),
  color: optionalNullableString(50),
  vehicleType: z.enum(VEHICLE_TYPES).default('SUV_7'),
  seatCapacity: z.coerce.number().int().min(1, 'Số chỗ tối thiểu là 1').max(50, 'Số chỗ tối đa 50'),
  fuelType: z.enum(FUEL_TYPES).default('GASOLINE'),
  fuelRatePer100km: z.coerce.number().min(0).max(100).nullable().optional(),
  currentOdometerKm: z.coerce.number().int().min(0).max(9_999_999).default(0),
  registrationExpiryDate: optionalNullableDate,
  insuranceExpiryDate: optionalNullableDate,
  nextMaintenanceKm: z.coerce.number().int().min(0).max(9_999_999).nullable().optional(),
  nextMaintenanceDate: optionalNullableDate,
  allowSelfDrive: z.boolean().optional().default(false),
  features: z.array(z.string().trim().min(1).max(80)).max(20).optional().default([]),
  status: z.enum(VEHICLE_STATUSES).optional().default('AVAILABLE'),
  notes: optionalNullableString(1000),
});

export const updateVehicleSchema = createVehicleSchema.partial();

export const createMaintenanceLogSchema = z.object({
  logType: z.enum(MAINTENANCE_LOG_TYPES),
  serviceDate: z.string().trim().regex(DATE_REGEX, 'Ngày thực hiện không hợp lệ (YYYY-MM-DD)'),
  odometerKm: z.coerce.number().int().min(0).max(9_999_999).nullable().optional(),
  cost: z.coerce.number().min(0, 'Chi phí không được âm').max(9_999_999_999).default(0),
  vendorName: optionalNullableString(150),
  description: z.string().trim().min(3, 'Mô tả chi tiết tối thiểu 3 ký tự').max(2000),
  nextDueDate: optionalNullableDate,
  nextDueKm: z.coerce.number().int().min(0).max(9_999_999).nullable().optional(),
});

export const createDriverSchema = z.object({
  branchId: z.coerce.number().int().positive('Vui lòng chọn chi nhánh'),
  employeeId: z.coerce.number().int().positive().nullable().optional(),
  driverCode: z
    .string()
    .trim()
    .min(2, 'Mã tài xế tối thiểu 2 ký tự')
    .max(30)
    .transform((v) => v.toUpperCase()),
  fullName: z.string().trim().min(2, 'Họ tên tài xế tối thiểu 2 ký tự').max(150),
  phone: z.string().trim().min(8, 'Số điện thoại không hợp lệ').max(30),
  licenseNumber: z.string().trim().min(5, 'Số GPLX tối thiểu 5 ký tự').max(50),
  licenseClass: z.enum(LICENSE_CLASSES).default('B2'),
  licenseExpiryDate: z.string().trim().regex(DATE_REGEX, 'Hạn GPLX không hợp lệ (YYYY-MM-DD)'),
  status: z.enum(DRIVER_STATUSES).optional().default('AVAILABLE'),
  notes: optionalNullableString(1000),
});

export const updateDriverSchema = createDriverSchema.partial();

export const createCarBookingSchema = z.object({
  branchId: z.coerce.number().int().positive('Vui lòng chọn chi nhánh'),
  vehicleId: z.coerce.number().int().positive().nullable().optional(),
  driverId: z.coerce.number().int().positive().nullable().optional(),
  requestedVehicleType: z.enum(VEHICLE_TYPES).nullable().optional(),
  driveMode: z.enum(CAR_DRIVE_MODES).optional().default('WITH_DRIVER'),
  tripScope: z.enum(CAR_TRIP_SCOPES).optional().default('INNER_CITY'),
  tripType: z.enum(CAR_TRIP_TYPES).optional().default('ROUND_TRIP'),
  priority: z.enum(CAR_BOOKING_PRIORITIES).optional().default('NORMAL'),
  purpose: z.string().trim().min(4, 'Vui lòng nhập mục đích chuyến đi (tối thiểu 4 ký tự)').max(255),
  pickupLocation: z.string().trim().min(3, 'Vui lòng nhập điểm đón').max(255),
  destination: z.string().trim().min(3, 'Vui lòng nhập điểm đến').max(255),
  waypoints: z.array(z.string().trim().min(1).max(200)).max(10).optional().default([]),
  startTime: z.string().trim().min(10, 'Vui lòng chọn thời gian khởi hành'),
  endTime: z.string().trim().min(10, 'Vui lòng chọn thời gian dự kiến về'),
  passengerCount: z.coerce.number().int().min(1, 'Số hành khách tối thiểu là 1').max(50),
  passengersSummary: optionalNullableString(500),
  estimatedDistanceKm: z.coerce.number().int().min(0).max(50_000).nullable().optional(),
  businessTripRequestId: z.coerce.number().int().positive().nullable().optional(),
  projectId: z.coerce.number().int().positive().nullable().optional(),
  notes: optionalNullableString(1500),
  submitImmediately: z.boolean().optional().default(false),
  autoDispatch: z.boolean().optional().default(false),
  dispatchNote: optionalNullableString(1000),
});

export const updateCarBookingSchema = createCarBookingSchema
  .omit({ submitImmediately: true, autoDispatch: true })
  .partial();

export const dispatchCarBookingSchema = z.object({
  vehicleId: z.coerce.number().int().positive('Vui lòng chọn xe điều phối'),
  driverId: z.coerce.number().int().positive().nullable().optional(),
  dispatchNote: optionalNullableString(1000),
});

export const startTripSchema = z.object({
  actualStartTime: z.string().trim().min(10).optional(),
  startOdometerKm: z.coerce.number().int().min(0, 'Số công-tơ-mét không hợp lệ').max(9_999_999),
  tripNotes: optionalNullableString(1500),
});

export const completeTripSchema = z.object({
  actualEndTime: z.string().trim().min(10).optional(),
  endOdometerKm: z.coerce.number().int().min(0, 'Số công-tơ-mét kết thúc không hợp lệ').max(9_999_999),
  fuelCost: z.coerce.number().min(0).max(9_999_999_999).optional().default(0),
  tollCost: z.coerce.number().min(0).max(9_999_999_999).optional().default(0),
  parkingCost: z.coerce.number().min(0).max(9_999_999_999).optional().default(0),
  otherCost: z.coerce.number().min(0).max(9_999_999_999).optional().default(0),
  tripNotes: optionalNullableString(1500),
});

export const cancelCarBookingSchema = z.object({
  cancelReason: z.string().trim().min(5, 'Vui lòng nhập lý do hủy chuyến (tối thiểu 5 ký tự)').max(500),
});

export const rateCarBookingSchema = z.object({
  serviceRating: z.coerce.number().int().min(1, 'Đánh giá từ 1 đến 5 sao').max(5),
  serviceFeedback: optionalNullableString(500),
});

export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;
export type CreateMaintenanceLogInput = z.infer<typeof createMaintenanceLogSchema>;
export type CreateDriverInput = z.infer<typeof createDriverSchema>;
export type UpdateDriverInput = z.infer<typeof updateDriverSchema>;
export type CreateCarBookingInput = z.infer<typeof createCarBookingSchema>;
export type UpdateCarBookingInput = z.infer<typeof updateCarBookingSchema>;
export type DispatchCarBookingInput = z.infer<typeof dispatchCarBookingSchema>;
export type StartTripInput = z.infer<typeof startTripSchema>;
export type CompleteTripInput = z.infer<typeof completeTripSchema>;
export type CancelCarBookingInput = z.infer<typeof cancelCarBookingSchema>;
export type RateCarBookingInput = z.infer<typeof rateCarBookingSchema>;
