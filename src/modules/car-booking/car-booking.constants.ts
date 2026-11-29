export const CAR_BOOKING_MODULE_CODE = 'car_booking' as const;
export const CAR_BOOKING_DEFAULT_REQUEST_TYPE = 'CAR_BOOKING' as const;
export const CAR_BOOKING_ENTITY_TYPE = 'car_bookings' as const;
export const COMPANY_VEHICLE_ENTITY_TYPE = 'company_vehicles' as const;
export const COMPANY_DRIVER_ENTITY_TYPE = 'company_drivers' as const;

export const CAR_BOOKING_BUFFER_MINUTES = 15;
export const CAR_BOOKING_INTER_CITY_DAYS_THRESHOLD = 2;

export const ACTIVE_LOCKED_BOOKING_STATUSES = ['DISPATCHED', 'IN_PROGRESS'] as const;
export const SOFT_PENDING_BOOKING_STATUSES = ['PENDING_APPROVAL', 'APPROVED'] as const;

export const VEHICLE_TYPES = [
  'SEDAN_4',
  'SUV_7',
  'MPV_7',
  'VAN_16',
  'BUS_29',
  'PICKUP',
  'OTHER',
] as const;

export const FUEL_TYPES = ['GASOLINE', 'DIESEL', 'HYBRID', 'ELECTRIC'] as const;
export const VEHICLE_STATUSES = ['AVAILABLE', 'MAINTENANCE', 'INACTIVE'] as const;
export const DRIVER_STATUSES = ['AVAILABLE', 'ON_LEAVE', 'INACTIVE'] as const;
export const LICENSE_CLASSES = ['B1', 'B2', 'C', 'D', 'E'] as const;
export const MAINTENANCE_LOG_TYPES = [
  'MAINTENANCE',
  'REPAIR',
  'INSPECTION',
  'INSURANCE',
  'OTHER',
] as const;

export const CAR_DRIVE_MODES = ['WITH_DRIVER', 'SELF_DRIVE'] as const;
export const CAR_TRIP_SCOPES = ['INNER_CITY', 'INTER_CITY', 'AIRPORT', 'CLIENT_VIP'] as const;
export const CAR_TRIP_TYPES = ['ONE_WAY', 'ROUND_TRIP', 'MULTI_STOP'] as const;
export const CAR_BOOKING_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export const CAR_BOOKING_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'DISPATCHED',
  'IN_PROGRESS',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
] as const;

export const DEFAULT_SEED_DRIVERS = [
  {
    driverCode: 'DRV-001',
    fullName: 'Nguyễn Văn Hùng',
    phone: '0903 456 781',
    licenseNumber: '790198004512',
    licenseClass: 'D' as const,
    licenseExpiryDate: '2028-08-15',
    status: 'AVAILABLE' as const,
    notes: 'Tài xế chính chuyên tuyến sân bay & đưa đón đối tác VIP',
  },
  {
    driverCode: 'DRV-002',
    fullName: 'Trần Minh Tuấn',
    phone: '0918 772 309',
    licenseNumber: '790201008821',
    licenseClass: 'C' as const,
    licenseExpiryDate: '2027-06-30',
    status: 'AVAILABLE' as const,
    notes: 'Kinh nghiệm lái đường dài liên tỉnh miền Tây & Đông Nam Bộ',
  },
  {
    driverCode: 'DRV-003',
    fullName: 'Lê Hoàng Nam',
    phone: '0938 614 902',
    licenseNumber: '790195011204',
    licenseClass: 'B2' as const,
    licenseExpiryDate: '2026-12-12',
    status: 'AVAILABLE' as const,
    notes: 'Tài xế nội thành & hỗ trợ hành chính chi nhánh HQ',
  },
] as const;

export const DEFAULT_SEED_VEHICLES = [
  {
    plateNumber: '51A-889.22',
    name: 'Toyota Camry 2.5Q (Xe Ban Giám đốc)',
    nameEn: 'Toyota Camry 2.5Q (Executive Sedan)',
    brand: 'Toyota',
    model: 'Camry 2.5Q',
    manufactureYear: 2024,
    color: 'Đen',
    vehicleType: 'SEDAN_4' as const,
    seatCapacity: 4,
    fuelType: 'HYBRID' as const,
    fuelRatePer100km: 5.2,
    currentOdometerKm: 18450,
    registrationExpiryDate: '2027-05-20',
    insuranceExpiryDate: '2027-04-15',
    nextMaintenanceKm: 20000,
    nextMaintenanceDate: '2027-01-15',
    allowSelfDrive: false,
    defaultDriverCode: 'DRV-001',
    features: ['Wi-Fi', 'Nước suối', 'Sạc USB-C', 'Camera hành trình'],
    status: 'AVAILABLE' as const,
    notes: 'Ưu tiên đón khách VIP & Ban Giám đốc',
  },
  {
    plateNumber: '51K-612.88',
    name: 'Kia Carnival Signature 7 chỗ',
    nameEn: 'Kia Carnival Signature 7-Seater',
    brand: 'Kia',
    model: 'Carnival Signature',
    manufactureYear: 2024,
    color: 'Trắng Ngọc Trai',
    vehicleType: 'MPV_7' as const,
    seatCapacity: 6,
    fuelType: 'DIESEL' as const,
    fuelRatePer100km: 7.4,
    currentOdometerKm: 31200,
    registrationExpiryDate: '2027-02-10',
    insuranceExpiryDate: '2026-12-18',
    nextMaintenanceKm: 35000,
    nextMaintenanceDate: '2027-01-20',
    allowSelfDrive: false,
    defaultDriverCode: 'DRV-002',
    features: ['Ghế thương gia', 'Cửa trượt điện', 'Khoang hành lý lớn', 'ETC tự động'],
    status: 'AVAILABLE' as const,
    notes: 'Phù hợp công tác nhóm & đưa đón sân bay nhiều hành lý',
  },
  {
    plateNumber: '51H-445.19',
    name: 'Toyota Fortuner Legender 7 chỗ',
    nameEn: 'Toyota Fortuner Legender 7-Seater',
    brand: 'Toyota',
    model: 'Fortuner Legender',
    manufactureYear: 2023,
    color: 'Bạc',
    vehicleType: 'SUV_7' as const,
    seatCapacity: 6,
    fuelType: 'DIESEL' as const,
    fuelRatePer100km: 8.5,
    currentOdometerKm: 44680,
    registrationExpiryDate: '2026-12-10',
    insuranceExpiryDate: '2027-03-01',
    nextMaintenanceKm: 45000,
    nextMaintenanceDate: '2026-12-20',
    allowSelfDrive: true,
    defaultDriverCode: 'DRV-003',
    features: ['Dẫn động 2 cầu', 'ETC tự động', 'Camera 360'],
    status: 'AVAILABLE' as const,
    notes: 'Phù hợp đi công trường, nhà máy & liên tỉnh; cho phép tự lái khi được duyệt',
  },
  {
    plateNumber: '51B-309.75',
    name: 'Ford Transit Luxury 16 chỗ',
    nameEn: 'Ford Transit Luxury 16-Seater',
    brand: 'Ford',
    model: 'Transit Luxury',
    manufactureYear: 2023,
    color: 'Bạc',
    vehicleType: 'VAN_16' as const,
    seatCapacity: 15,
    fuelType: 'DIESEL' as const,
    fuelRatePer100km: 10.5,
    currentOdometerKm: 52100,
    registrationExpiryDate: '2027-06-30',
    insuranceExpiryDate: '2027-06-30',
    nextMaintenanceKm: 55000,
    nextMaintenanceDate: '2027-02-28',
    allowSelfDrive: false,
    defaultDriverCode: 'DRV-002',
    features: ['Micro đoàn', 'Điều hòa đa vùng', 'Khoang hành lý sau'],
    status: 'AVAILABLE' as const,
    notes: 'Đưa đón đoàn công tác, hội thảo & sự kiện công ty',
  },
] as const;
