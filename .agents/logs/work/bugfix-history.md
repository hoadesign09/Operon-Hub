# Bugfix History

> Nhật ký theo dõi các lỗi đã xử lý xuyên suốt dự án Operon Hub (auto-bootstrapped).

## 2026-11-28 — TASK-20261128-08: InnoDB Deadlock 500 trên `PATCH /api/v1/hrm/admin-ops/room-bookings/:id` & Race Conditions module Phòng họp
- **Triệu chứng:** `PATCH /api/v1/hrm/admin-ops/room-bookings/9` trả `500` liên tiếp rồi mới trả `200`, làm mất diff trong `entity_versions`.
- **Nguyên nhân gốc:** `syncRoomBookingStatuses()` dùng `Promise.all` chạy 2 câu `UPDATE room_bookings` song song trên cùng bảng gây `ER_LOCK_DEADLOCK (1213)`; đồng thời `recordAuditLog()` chạy ngoài transaction và `updateRoomBooking`/`cancelRoomBooking` thiếu khóa `FOR UPDATE` theo thứ tự toàn cục.
- **Cách khắc phục:** Thay bằng single-flight read-first + sequential `UPDATE ... WHERE id IN (...)` bọc `retryAsync`; áp đặt thứ tự khóa `meeting_rooms (id ASC) -> room_bookings (id ASC) -> entity_versions`; đưa `recordAuditLog` vào cùng transaction; vá các lỗ hổng cross-branch `bookedByEmployeeId`, `excludeBookingId`, giảm sức chứa phòng đang có lịch và `minDateTime` trên `RoomBookingModal.tsx`.
- **Xác minh:** 0 deadlock trên 48 lời gọi song song + 5 parallel HTTP `PATCH` trả 5×`200` + `tests/api/hrm-meeting-rooms-integration.test.ts` PASS.

## 2026-11-29 — Car Booking Network `(canceled)` Requests & Duplicate Fetch Fix
- **Triệu chứng:** Khi tải `/services/car-booking`, Chrome DevTools Network ghi nhận 4 dòng đỏ `(canceled)` (`summary`, `vehicles?limit=100`, `drivers?limit=100`, `bookings?calendar=1...`) tại ~41–52ms rồi gọi lặp lại 4 request giống hệt nhau.
- **Nguyên nhân gốc:** React 19 StrictMode chạy vòng mount → unmount → remount trên dev; `AbortController.abort()` trong cleanup của các `useEffect` gọi raw `fetch()` lập tức hủy 4 request đang chạy (khác với `timer`, `notifications`, `branches` đã dùng single-flight deduplication). Ngoài ra `vehicles`/`drivers` còn phụ thuộc `activeTab` và `tr` gây gọi lặp khi chuyển tab/ngôn ngữ.
- **Bản vá:** Chuyển toàn bộ 7 điểm gọi GET của module Đặt xe (`page.tsx`, `[id]/page.tsx`, `CarBookingFormModal.tsx`, `CarDispatchModal.tsx`, `VehicleMaintenanceModal.tsx`) sang `fetchCachedJson` (single-flight + TTL ngắn + `invalidateReferenceCache('/api/v1/car-booking')` khi mutation/reload), tách `fleetSearch` khỏi tab không phải fleet và bỏ `tr` khỏi deps `useEffect`.
- **Xác minh:** Live Chrome Network trên `/services/car-booking`, chuyển 4 tabs, mở modal đặt xe và `/services/car-booking/1`: **16/16 request `200 OK`, `0` `(canceled)`, `0` lỗi**, Tab 2 khớp 100% khung `1440px` không tràn ngang; `eslint`, `typecheck` và `i18n.test.ts` PASS.
