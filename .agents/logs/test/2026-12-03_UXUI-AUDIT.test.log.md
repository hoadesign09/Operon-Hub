# Test Log — Kiểm thử UX/UI Toàn hệ thống Operon Hub (`UXUI-AUDIT-20261203`)

- **Ngày thực hiện:** `2026-12-03`
- **Agent:** `Tester` (Standalone Mode — Chỉ kiểm thử UX/UI, không đánh giá logic nghiệp vụ)
- **Môi trường:** Local Dev (`http://localhost:3000`), Chrome DevTools live audit
- **Viewport kiểm thử:** Desktop `1440x900` & Mobile `390x844`
- **Tài khoản kiểm thử:** `admin@operonhub.local`
- **File Excel kết quả (có ảnh nhúng):** `.agents/reports/2026-12-03_UXUI-AUDIT.xlsx`
- **Thư mục ảnh gốc khoanh vùng:** `.agents/reports/uxui-screenshots/` (`UX-001.png` → `UX-018.png`)

---

## 1. Tổng quan Kết quả

| Chỉ số | Giá trị |
| :--- | :--- |
| Tổng số màn hình / nhóm route đã kiểm thử | **35** (toàn bộ Auth, Shell, Core, Settings, HRM, Office, ESS, Projects, Services) |
| Tổng số lỗi UX/UI phát hiện | **18** (`UX-001` → `UX-018`) |
| Mức độ **High** (Nghiêm trọng) | **2** (`UX-004`, `UX-008`) |
| Mức độ **Medium** (Trung bình) | **8** (`UX-001`, `UX-005`, `UX-006`, `UX-007`, `UX-010`, `UX-011`, `UX-013`, `UX-014`) |
| Mức độ **Low** (Nhẹ) | **8** (`UX-002`, `UX-003`, `UX-009`, `UX-012`, `UX-015`, `UX-016`, `UX-017`, `UX-018`) |
| Trạng thái tổng thể | **FAILED (Cần Coder xử lý 18 điểm UX/UI)** |

---

## 2. Danh sách chi tiết 18 Lỗi UX/UI (Handoff cho Coder)

| Mã lỗi | Mức độ | Phân hệ | Trang / Route | Viewport | Loại lỗi | Tóm tắt vấn đề | Ảnh chụp |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-001` | Medium | Auth | `/login` | Mobile 390 | Responsive | Trùng 2 bộ ThemeToggle (nút đơn + thanh 3 nút) trên mobile | `UX-001.png` |
| `UX-002` | Low | Dashboard | `/dashboard` | Desktop 1440 | Language | Hiển thị chuỗi tiếng Anh thô `HEALTHY (development)`, `UP`, mã phòng ban | `UX-002.png` |
| `UX-003` | Low | Shell | Global Sidebar | Desktop 1440 | Typography | Mục menu `"Quyền & Phân quyền..."` và `"QUAN HỆ KHÁCH H..."` bị cắt chữ thiếu `title` | `UX-003.png` |
| `UX-004` | **High** | Shell | Global Topbar | Mobile 390 | Layout/Overflow | Topbar tràn ngang `471px > 390px`, `BranchSelector` đè nút Hamburger trên mọi trang Mobile | `UX-004.png` |
| `UX-005` | Medium | Approvals | `/approvals` | Desktop 1440 | Language | Cột yêu cầu hiện mã kỹ thuật `payments/PAYMENT_STANDARD`; timeline rỗng không có text | `UX-005.png` |
| `UX-006` | Medium | Settings | `/settings/users-roles` | Desktop 1440 | Language | Hiện mã tiếng Anh `Phạm vi: ALL/BRANCH/...` và `MODULE: CAR_BOOKING/CORE` | `UX-006.png` |
| `UX-007` | Medium | Settings | `/settings/workflows` | Desktop 1440 | Language | Thẻ luồng hiện mã thô, dropdown Module lẫn tiếng Anh, nút `X` modal thiếu `aria-label` | `UX-007.png` |
| `UX-008` | **High** | Settings | `/settings/audit-logs` | Desktop 1440 | Layout/Overflow | Bảng rộng `1369px > 1155px` (tràn 214px), cắt cột SHA-256 & khuất cột `LỊCH SỬ` | `UX-008.png` |
| `UX-009` | Low | Settings | `/settings/audit-logs` | Desktop 1440 | Visual/Alignment | Nút `Tải lại` rớt hàng 2; 2 ô chọn ngày thiếu nhãn `"Từ ngày"` / `"Đến ngày"` | `UX-009.png` |
| `UX-010` | Medium | HRM | `/hrm/organization` | Desktop 1440 | Visual/Alignment | Nút `+ Thêm phòng ban` thiếu nền tương phản & xếp dọc; nút `"Danh sách cây"` rớt hàng 2 | `UX-010.png` |
| `UX-011` | Medium | HRM | `/hrm/employees` | Desktop 1440 | Typography | Badge `"Chính thức"` và nút `"Chi tiết"` bị rớt 2 dòng trên mọi hàng | `UX-011.png` |
| `UX-012` | Low | HRM / Office | `/hrm/office/assets` | Desktop 1440 | Typography | Badge `"Đang cấp phát"` bị rớt 2 dòng trên mọi hàng | `UX-012.png` |
| `UX-013` | Medium | HRM / Office | `/hrm/office/meeting-rooms` | Mobile 390 | Responsive | Lưới lịch tháng 7 cột bị cắt khuất `T5–CN` trên Mobile; dropdown lẫn tiếng Anh | `UX-013.png` |
| `UX-014` | Medium | Projects | `/projects/timesheets` | Desktop 1440 | Language | 7 thẻ ngày dùng tiếng Anh `Mon..Sun`; ô nhập số giờ thiếu nhãn/đơn vị | `UX-014.png` |
| `UX-015` | Low | Projects | `/projects/workload` | Desktop 1440 | Language | Header cột thứ dùng mã tiếng Anh `TH, FR, SA, SU, MO, TU, WE` | `UX-015.png` |
| `UX-016` | Low | Projects | `/projects/dashboard` | Desktop 1440 | Typography | Biểu đồ Velocity ẩn mất nhãn trục X của `Sprint 02` do tên Sprint quá dài | `UX-016.png` |
| `UX-017` | Low | Services | `/services/car-booking` | Desktop 1440 | Visual/Alignment | Nút CTA `+ Đặt xe công tác` trên banner bị rớt hàng 2; trùng ô chọn chi nhánh | `UX-017.png` |
| `UX-018` | Low | Services | `/services/proposals` | Desktop 1440 | Typography | Dropdown `"Mọi chi nhánh"` bị cắt chữ thành `"Mọi chi nhá"` | `UX-018.png` |


---

## 3. Kết quả Kiểm thử lại sau khi Coder sửa (Re-test Loop 2 — `2026-12-03`)

- **Kết quả tổng thể:** **18/18 PASS (100%)** — Không còn lỗi UX/UI tồn đọng trên cả Desktop `1440x900` và Mobile `390x844`.
- **Ảnh chụp đối chiếu Sau fix:** `.agents/reports/uxui-screenshots/UX-001_after.png` → `UX-018_after.png` (18 ảnh).
- **File Excel đối chiếu Trước/Sau fix (nhúng đủ 36 ảnh):** `.agents/reports/2026-12-03_UXUI-AUDIT.xlsx`
- **Kho Test Case tổng hợp đã đồng bộ:** `.agents/test-cases/master-testcases.xlsx` (`TC-UXUI-001` → `TC-UXUI-018`, 2 lượt chạy `UXUI-AUDIT-20261203-L1` và `UXUI-AUDIT-20261203-RETEST`).

| Mã lỗi | TC_ID | Trước fix | Sau fix (Re-test) | Xác nhận thực tế trên trình duyệt | Ảnh Sau fix |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `UX-001` | `TC-UXUI-001` | FAIL | **PASS** | Mobile `390x844` `/login`: chỉ còn đúng 1 nút ThemeToggle đơn (`visibleThemeBtns: 1`). | `UX-001_after.png` |
| `UX-002` | `TC-UXUI-002` | FAIL | **PASS** | `/dashboard`: hiển thị tiếng Việt (`Hoạt động ổn định`, `(Môi trường phát triển)`, `Đang kết nối`). | `UX-002_after.png` |
| `UX-003` | `TC-UXUI-003` | FAIL | **PASS** | Global Sidebar: đủ thuộc tính `title` trên các tiêu đề nhóm và mục menu bị `truncate`. | `UX-003_after.png` |
| `UX-004` | `TC-UXUI-004` | FAIL | **PASS** | Mobile `390x844` Global Topbar: `headerScrollW = 390px`, `docScrollW = 390px`, nút Hamburger thoáng hoàn toàn. | `UX-004_after.png` |
| `UX-005` | `TC-UXUI-005` | FAIL | **PASS** | `/approvals`: hiển thị tiếng Việt (`Thanh toán • Thanh toán tiêu chuẩn`...), có empty state timeline. | `UX-005_after.png` |
| `UX-006` | `TC-UXUI-006` | FAIL | **PASS** | `/settings/users-roles`: Việt hóa `Phạm vi: Toàn công ty`, `Theo chi nhánh`... và tên phân hệ. | `UX-006_after.png` |
| `UX-007` | `TC-UXUI-007` | FAIL | **PASS** | `/settings/workflows`: thẻ luồng & dropdown phân hệ 100% tiếng Việt, nút `X` modal có `aria-label`. | `UX-007_after.png` |
| `UX-008` | `TC-UXUI-008` | FAIL | **PASS** | `/settings/audit-logs`: `tableScrollW = 1155px = wrapClientW`, thấy trọn vẹn cột `SHA-256` & `LỊCH SỬ`. | `UX-008_after.png` |
| `UX-009` | `TC-UXUI-009` | FAIL | **PASS** | `/settings/audit-logs`: 3 nút header cùng 1 hàng (`sameRow: true`), 2 ô ngày có nhãn `Từ ngày` / `Đến ngày`. | `UX-009_after.png` |
| `UX-010` | `TC-UXUI-010` | FAIL | **PASS** | `/hrm/organization`: nút `+ Thêm phòng ban` nền trắng tương phản, 2 nút banner & 5 nút Org Chart nằm 1 hàng. | `UX-010_after.png` |
| `UX-011` | `TC-UXUI-011` | FAIL | **PASS** | `/hrm/employees`: badge `Chính thức` (`20px`) & nút `Chi tiết` (`30px`) gọn 1 dòng. | `UX-011_after.png` |
| `UX-012` | `TC-UXUI-012` | FAIL | **PASS** | `/hrm/office/assets`: badge `Đang cấp phát` (`20px`) gọn 1 dòng. | `UX-012_after.png` |
| `UX-013` | `TC-UXUI-013` | FAIL | **PASS** | Mobile `/hrm/office/meeting-rooms`: đủ 7 cột `T2–CN` (`cnRight = 357px <= 390px`), dropdown 100% tiếng Việt. | `UX-013_after.png` |
| `UX-014` | `TC-UXUI-014` | FAIL | **PASS** | `/projects/timesheets`: 7 thẻ ngày `T2–CN` tiếng Việt & ô nhập giờ có hậu tố `giờ`. | `UX-014_after.png` |
| `UX-015` | `TC-UXUI-015` | FAIL | **PASS** | `/projects/workload`: header thứ hiển thị tiếng Việt (`T2–T7`, `CN`). | `UX-015_after.png` |
| `UX-016` | `TC-UXUI-016` | FAIL | **PASS** | `/projects/dashboard`: biểu đồ Velocity hiển thị đủ 3 nhãn trục X (`Sprint 01`, `Sprint 02`, `Sprint 03`). | `UX-016_after.png` |
| `UX-017` | `TC-UXUI-017` | FAIL | **PASS** | `/services/car-booking`: 4 điều khiển trên banner nằm gọn 1 hàng ngang. | `UX-017_after.png` |
| `UX-018` | `TC-UXUI-018` | FAIL | **PASS** | `/services/proposals`: dropdown `Mọi chi nhánh` rộng `180px`, hiển thị đầy đủ không cắt chữ. | `UX-018_after.png` |
