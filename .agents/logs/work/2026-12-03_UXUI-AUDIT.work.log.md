# Work Log — Khắc phục 18 Lỗi UX/UI theo Báo cáo `2026-12-03_UXUI-AUDIT.report.md`

- **Task ID:** `UXUI-AUDIT-20261203`
- **Ngày thực hiện:** `2026-12-03`
- **Chế độ:** Standalone `/coder` (Chỉ sửa UX/UI, không thay đổi logic nghiệp vụ, không cài package mới, không thay đổi DB)

---

## [CODER]

### 1. Tổng hợp 17 file giao diện đã cập nhật (khắc phục 18/18 lỗi `UX-001` → `UX-018`)

| Mã lỗi | Mức độ | File đã sửa | Thay đổi UX/UI thực hiện |
| :--- | :---: | :--- | :--- |
| `UX-001` | Medium | `src/components/portal/ThemeToggle.tsx` | Bỏ `inline-flex` trùng trong `containerCls` để `hidden sm:inline-flex` ẩn đúng thanh 3 nút trên Mobile `< 640px`. |
| `UX-002` | Low | `src/components/system/SystemStatusCard.tsx` | Việt hóa `HEALTHY`/`DEGRADED`, `UP`/`DOWN` và nhãn môi trường (`Môi trường phát triển` / `Vận hành`). |
| `UX-003` | Low | `src/layouts/PortalShell.tsx` | Bổ sung `title={group.title}` và `title={item.label}` cho toàn bộ tiêu đề nhóm & mục menu bị `truncate` ở Sidebar. |
| `UX-004` | High | `src/layouts/PortalShell.tsx` | Đặt `shrink-0` cho nút Hamburger, ẩn breadcrumb/title trên Topbar `< sm`, giới hạn `BranchSelector` `max-w-[116px] truncate` để Topbar Mobile gọn dưới `390px` và không đè nút Menu. |
| `UX-005` | Medium | `src/app/(portal)/approvals/page.tsx` | Ánh xạ `moduleCode/requestType` sang nhãn tiếng Việt thân thiện; bổ sung empty state khi timeline rỗng; thêm `aria-label="Đóng"` cho nút `X` modal. |
| `UX-006` | Medium | `src/app/(portal)/settings/users-roles/page.tsx` | Việt hóa `dataScope` (`Toàn công ty`, `Theo chi nhánh`, `Theo phòng ban`, `Cá nhân`) và tiêu đề phân hệ quyền; thêm `aria-label="Đóng"` cho nút `X` modal. |
| `UX-007` | Medium | `src/app/(portal)/settings/workflows/page.tsx` | Việt hóa dropdown Module (lọc + modal), Việt hóa badge `module/requestType` trên thẻ luồng duyệt, thêm `aria-label="Đóng"` cho nút `X` modal. |
| `UX-008` | High | `src/app/(portal)/settings/audit-logs/page.tsx` | Tối ưu padding & `max-w` các cột bảng Nhật ký, rút gọn SHA-256 còn 8 ký tự kèm `title`, cố định `sticky right-0` cho cột `Lịch sử` kèm shadow. |
| `UX-009` | Low | `src/app/(portal)/settings/audit-logs/page.tsx` | Đặt `xl:shrink-0 xl:flex-nowrap whitespace-nowrap` cho cụm 3 nút header; thêm nhãn `"Từ ngày:"` và `"Đến ngày:"` cho 2 ô chọn ngày. |
| `UX-010` | Medium | `src/app/(portal)/hrm/organization/page.tsx`, `src/components/hrm/OrgChartTree.tsx` | Cấp nền trắng tương phản (`bg-white text-[#1D4E89]`) cho nút `+ Thêm phòng ban`, xếp ngang 2 nút banner; đặt `sm:flex-nowrap whitespace-nowrap` cho thanh 5 chế độ xem Org Chart. |
| `UX-011` | Medium | `src/app/(portal)/hrm/employees/page.tsx` | Thêm `whitespace-nowrap shrink-0` cho badge trạng thái, tài khoản Portal và nút `Chi tiết`. |
| `UX-012` | Low | `src/app/(portal)/hrm/office/assets/page.tsx` | Thêm `whitespace-nowrap` cho badge trạng thái tài sản (`Đang cấp phát`). |
| `UX-013` | Medium | `src/app/(portal)/hrm/office/meeting-rooms/page.tsx` | Bỏ chuỗi tiếng Anh thừa trong dropdown trạng thái; tối ưu lưới lịch tháng responsive 7 cột trên Mobile (hiện chấm màu trạng thái gọn gàng, bấm mở chi tiết ngày, không cắt `T5–CN`). |
| `UX-014` | Medium | `src/app/(portal)/projects/timesheets/page.tsx` | Việt hóa 7 thẻ ngày (`T2`–`T7`, `CN` thay cho `Mon..Sun`); bổ sung hậu tố đơn vị `giờ` và `aria-label` cho ô nhập số giờ. |
| `UX-015` | Low | `src/components/projects/WorkloadHeatmap.tsx` | Việt hóa hàng tiêu đề thứ trong tuần (`T2`–`T7`, `CN` thay cho `MO..SU`). |
| `UX-016` | Low | `src/app/(portal)/projects/dashboard/page.tsx` | Thêm `interval={0}` và `tickFormatter` rút gọn nhãn trục X trên biểu đồ Velocity để không bị ẩn nhãn `Sprint 02`. |
| `UX-017` | Low | `src/app/(portal)/services/car-booking/page.tsx` | Đặt `shrink-0 xl:flex-nowrap whitespace-nowrap` và giới hạn chiều rộng select chi nhánh để cụm điều khiển + nút `+ Đặt xe công tác` nằm gọn 1 hàng. |
| `UX-018` | Low | `src/app/(portal)/services/proposals/page.tsx` | Tách 2 dropdown `Mọi ưu tiên` và `Mọi chi nhánh` ra 2 cột riêng (`lg:grid-cols-6`) với `min-w-[140px]` để không cắt chữ `"Mọi chi nhá"`. |

### 2. Kiểm tra kỹ thuật (Verification)
- `npm run typecheck` (`tsc --noEmit`): **PASS (0 errors)**
- `npx eslint <17 modified files>`: **PASS (0 errors, 0 warnings)**
- Database / Migration: `None`
- Package mới: `None`
