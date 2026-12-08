# Báo cáo Kiểm thử UX/UI & Danh sách Bàn giao cho Coder (`UXUI-AUDIT-20261203`)

- **Ngày thực hiện:** `2026-12-03`
- **Phạm vi:** Toàn bộ 35 màn hình / nhóm chức năng trên Operon Hub (chỉ kiểm thử UX/UI trên Desktop `1440x900` và Mobile `390x844`, không can thiệp logic nghiệp vụ).
- **Trạng thái:** `DONE — 100% PASS (18/18 lỗi UX/UI đã được Coder khắc phục và Tester kiểm thử lại xác nhận đạt)`
- **Tài liệu đính kèm:**
  - File Excel đối chiếu **Trước & Sau fix** (nhúng đủ **36 ảnh chụp** — 18 Trước fix + 18 Sau fix): `.agents/reports/2026-12-03_UXUI-AUDIT.xlsx`
  - Kho Test Case tổng hợp đã đồng bộ: `.agents/test-cases/master-testcases.xlsx` (`TC-UXUI-001` → `TC-UXUI-018`)
  - Work Log Coder: `.agents/logs/work/2026-12-03_UXUI-AUDIT.work.log.md`
  - Test Log chi tiết (Vòng 1 + Re-test Vòng 2): `.agents/logs/test/2026-12-03_UXUI-AUDIT.test.log.md`
  - Thư mục ảnh gốc: `.agents/reports/uxui-screenshots/` (`UX-001.png`..`UX-018.png` & `UX-001_after.png`..`UX-018_after.png`)

---

## 1. Nhóm ưu tiên sửa ngay — P0 (High Severity)

1. **`UX-004` (+ `UX-001`) — Global Topbar & ThemeToggle trên Mobile (`390x844`):**
   - **Vấn đề:** Thanh chuyển 3 chế độ trong `ThemeToggle` thiếu `hidden sm:inline-flex` khiến hiển thị trùng lặp với nút đơn trên Mobile; Topbar tràn ngang `471px > 390px`, làm `BranchSelector` đè lấp nút Hamburger Menu và đẩy tràn khung toàn bộ các màn hình Mobile.
   - **Yêu cầu sửa cho Coder:** Sửa `ThemeToggle` ẩn thanh 3 nút dưới `sm`; đặt `shrink-0` cho nút Hamburger; thu gọn `BranchSelector` (`min-w-0 flex-1 max-w-[140px] truncate`) hoặc đưa bớt control phụ vào Mobile Drawer để Topbar luôn `<= 390px`.
2. **`UX-008` (+ `UX-009`) — Trang `/settings/audit-logs` trên Desktop (`1440x900`):**
   - **Vấn đề:** Bảng Nhật ký rộng `1369px` vượt khung `1155px` (tràn 214px) làm cắt cột `MÃ SHA-256` và khuất cột `LỊCH SỬ`. Cụm 3 nút header rớt nút `Tải lại` xuống dòng 2; 2 ô chọn ngày thiếu nhãn `"Từ ngày"` / `"Đến ngày"`.
   - **Yêu cầu sửa cho Coder:** Tối ưu bề rộng cột + `truncate` có tooltip để bảng vừa khít `1155px` (hoặc `sticky right-0` cho cột hành động); đặt `shrink-0 flex-nowrap` cho cụm nút header trên `xl:`; thêm nhãn `"Từ ngày"` / `"Đến ngày"`.

---

## 2. Nhóm ưu tiên sửa tiếp theo — P1 (Medium Severity)

3. **`UX-010` — `/hrm/organization`:** Cấp nền trắng tương phản (`bg-white text-[#1D4E89]`) cho nút CTA `+ Thêm phòng ban`, xếp 2 nút banner nằm ngang trên Desktop; giữ 5 nút chế độ xem Org Chart nằm trên cùng 1 hàng (`flex-nowrap whitespace-nowrap`).
4. **`UX-011` & `UX-012` — `/hrm/employees` & `/hrm/office/assets`:** Bổ sung `whitespace-nowrap shrink-0` cho badge trạng thái (`Chính thức`, `Đang cấp phát`) và nút `Chi tiết` để không bị ngắt 2 dòng.
5. **`UX-013` — `/hrm/office/meeting-rooms` (Mobile):** Mặc định chế độ `"Theo ngày"` hoặc nén gọn lưới lịch tháng 7 cột trên `< md` để không cắt khuất `T5–CN`; bỏ chuỗi tiếng Anh thừa trong dropdown trạng thái.
6. **`UX-005`, `UX-006`, `UX-007` — `/approvals`, `/settings/users-roles`, `/settings/workflows`:** Việt hóa toàn bộ mã kỹ thuật hiển thị ra UI (`payments/PAYMENT_STANDARD`, `Phạm vi: ALL/BRANCH/DEPARTMENT/OWN`, `MODULE: CAR_BOOKING/CORE`, dropdown Module tiếng Anh); bổ sung empty state cho timeline trong Modal phê duyệt và `aria-label="Đóng"` cho nút `X` của modal.
7. **`UX-014` — `/projects/timesheets`:** Việt hóa 7 thẻ ngày (`T2`–`T7`, `CN` thay cho `Mon..Sun`) và thêm nhãn/đơn vị (`giờ`) cho ô nhập thời lượng.

---

## 3. Nhóm hoàn thiện thẩm mỹ — P2 (Low Severity)

8. **`UX-002` — `/dashboard`:** Việt hóa `HEALTHY (development)`, `UP` và ưu tiên tên phòng ban tiếng Việt trên biểu đồ.
9. **`UX-003` — Global Sidebar:** Bổ sung `title={item.label}` cho mọi mục menu/tiêu đề nhóm bị `truncate` (`Quyền & Phân quyền hệ thống`, `QUAN HỆ KHÁCH HÀNG (CRM)`).
10. **`UX-015` — `/projects/workload`:** Việt hóa header thứ trong tuần (`T2`–`T7`, `CN` thay cho `MO..SU`).
11. **`UX-016` — `/projects/dashboard`:** Rút gọn nhãn trục X biểu đồ Velocity (`Sprint 01`, `Sprint 02`, `Sprint 03` kèm `interval={0}`) để không bị ẩn nhãn Sprint ở giữa.
12. **`UX-017` — `/services/car-booking`:** Giữ cụm nút banner nằm gọn 1 hàng trên Desktop `1440px` (loại bỏ/thu gọn bộ chọn chi nhánh trùng với Topbar) để nút `+ Đặt xe công tác` không rớt hàng.
13. **`UX-018` — `/services/proposals`:** Đặt `min-w-[145px]` cho dropdown `"Mọi chi nhánh"` và `flex-1` cho ô tìm kiếm để không bị cắt chữ thành `"Mọi chi nhá"`.
