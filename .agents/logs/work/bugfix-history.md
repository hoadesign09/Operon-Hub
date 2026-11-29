# Bugfix History

> Nhật ký theo dõi các lỗi đã xử lý xuyên suốt dự án Operon Hub (auto-bootstrapped).

## 2026-11-28 — TASK-20261128-08: InnoDB Deadlock 500 trên `PATCH /api/v1/hrm/admin-ops/room-bookings/:id` & Race Conditions module Phòng họp
- **Triệu chứng:** `PATCH /api/v1/hrm/admin-ops/room-bookings/9` trả `500` liên tiếp rồi mới trả `200`, làm mất diff trong `entity_versions`.
- **Nguyên nhân gốc:** `syncRoomBookingStatuses()` dùng `Promise.all` chạy 2 câu `UPDATE room_bookings` song song trên cùng bảng gây `ER_LOCK_DEADLOCK (1213)`; đồng thời `recordAuditLog()` chạy ngoài transaction và `updateRoomBooking`/`cancelRoomBooking` thiếu khóa `FOR UPDATE` theo thứ tự toàn cục.
- **Cách khắc phục:** Thay bằng single-flight read-first + sequential `UPDATE ... WHERE id IN (...)` bọc `retryAsync`; áp đặt thứ tự khóa `meeting_rooms (id ASC) -> room_bookings (id ASC) -> entity_versions`; đưa `recordAuditLog` vào cùng transaction; vá các lỗ hổng cross-branch `bookedByEmployeeId`, `excludeBookingId`, giảm sức chứa phòng đang có lịch và `minDateTime` trên `RoomBookingModal.tsx`.
- **Xác minh:** 0 deadlock trên 48 lời gọi song song + 5 parallel HTTP `PATCH` trả 5×`200` + `tests/api/hrm-meeting-rooms-integration.test.ts` PASS.
