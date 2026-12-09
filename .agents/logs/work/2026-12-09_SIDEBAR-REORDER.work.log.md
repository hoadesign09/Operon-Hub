# Work Log — `TASK-20261209-SIDEBAR` (Standalone `/coder`)

- **Ngày:** 2026-12-09
- **Yêu cầu:** Sắp xếp lại các mục bên sidebar theo thứ tự các module, đưa các phần setup hệ thống / cài đặt xuống cuối cùng và phân chia khu vực rõ ràng.

## [CODER]
### Thay đổi đã triển khai
1. **[portal-navigation.ts](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/layouts/portal-navigation.ts)**
   - Bổ sung kiểu phân khu `PortalNavSection = 'workspace' | 'modules' | 'system'` vào `PortalRailGroup` và cờ `isSetting?: boolean` vào `PortalRailNavItem`.
   - Sắp xếp lại thứ tự `buildDualRailGroups`:
     - **Khu vực 1 — Không gian làm việc (`workspace`):** `workspace` (Cổng Thông tin Nhân viên) → `services` (Dịch vụ & Đề xuất).
     - **Khu vực 2 — Phân hệ Nghiệp vụ (`modules`):** đúng thứ tự `PORTAL_MODULES`: `hrm` (Hành chính Nhân sự) → `projects` (Quản lý Dự án) → `crm` (Quan hệ Khách hàng CRM, đánh dấu `/crm/settings` là `isSetting: true` ở cuối nhóm).
     - **Khu vực 3 — Hệ thống & Cài đặt (`system` — luôn nằm cuối cùng):** `admin` (Quản trị Hệ thống), sắp xếp các mục cài đặt hợp lý: `Chi nhánh` → `Năm tài chính & Chuyển năm` → `Quyền & Phân quyền hệ thống` → `Luồng phê duyệt` → `Nhật ký & Phiên bản`.
2. **[PortalShell.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/layouts/PortalShell.tsx)**
   - Nhóm thanh điều hướng theo 3 khu vực (`workspace` → `modules` → `system`) kèm đường kẻ ngăn cách (`border-t border-slate-200`) và nhãn tiêu đề phân khu rõ ràng (khu vực `system` có icon `IconSettings`).
   - Thêm đường kẻ phân tách nhẹ phía trên mục cài đặt nội bộ module (`Cấu hình CRM`).
   - Bỏ mặc định thu gọn nhóm `crm` (`collapsedGroups: {}`) vì CRM đã ở trạng thái `ACTIVE`.
   - Bổ sung đầy đủ icon Tabler cho toàn bộ tuyến `/crm/*` (`IconLayoutDashboard`, `IconTargetArrow`, `IconBuilding`, `IconLayoutKanban`, `IconFileInvoice`, `IconFileCertificate`, `IconHeadset`, `IconSettings`) thay vì fallback sang `IconShieldLock`.
3. **[vi.ts](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/shared/i18n/dictionaries/vi.ts) & [en.ts](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/shared/i18n/dictionaries/en.ts)**
   - Bổ sung 3 khóa dịch nhãn phân khu: `nav.section.workspace`, `nav.section.modules`, `nav.section.system`.

### Kiểm chứng
- `npx tsc --noEmit`: **PASS (0 errors)**
- `npx eslint` trên 4 file sửa đổi: **PASS (0 errors, 0 warnings)**
- Package mới: **Không cài thêm**
