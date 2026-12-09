# Work Log — CRM UX/UI Fix & Design System Synchronization

- **Task ID:** `TASK-20261209-CRM-UXUI`
- **Ngày thực hiện:** `2026-12-09`
- **Chế độ:** Standalone (`/code`) theo báo cáo [2026-12-09_CRM-UXUI-AUDIT.report.md](file:///c:/Users/Touras/Desktop/Operon%20Hub/.agents/reports/2026-12-09_CRM-UXUI-AUDIT.report.md)

---

## [CODER]

### 1. Tổng hợp thay đổi theo từng tầng

- **Database:** `None` (không thay đổi schema)
- **Backend / API:** `None` (không thay đổi endpoint)
- **Package MIT mới:** `None`
- **Frontend / UI Kit & Labels (2 files):**
  - `src/components/crm/crm-ui.labels.ts` *(mới)* — Tập trung hóa toàn bộ nhãn bản địa hóa VI/EN và badge tones cho mọi enum CRM (Account status/tier, BuyingRole, Activity type/status, Deal/Quote/Contract/Ticket/SLA status, Priority, Category, ApprovalAction, PolicyType, Segment, PeriodType).
  - `src/components/crm/CrmUiKit.tsx` *(nâng cấp)* — Bổ sung bộ token Precision Grid thống nhất (`CRM_BTN`, `CRM_CARD`, `CRM_INPUT`, `CRM_SELECT_SM`, `CRM_LABEL`), component `CrmTabGroup`, `CrmDrawer`, hỗ trợ `icon` cho `CrmEmptyState`; đồng bộ `CrmSegmentSwitch` về 1 màu Primary duy nhất (`bg-blue-600 text-white` ánh xạ `--pg-primary: #1D4E89` / Dark `#2362A8`), gỡ bỏ toàn bộ `dark:bg-slate-*` override xung đột với `globals.css`.
- **Frontend / CRM Pages (8 files):**
  - `src/app/(portal)/crm/dashboard/page.tsx`: Sửa lỗi treo Skeleton khi API lỗi (`loading || !data`), chỉ tô đỏ `Quá hạn SLA` khi `> 0`, chuẩn hóa biểu đồ Recharts dùng `var(--pg-primary)` + format trục Y gọn (`tr`/`tỷ`) + empty overlay khi dữ liệu bằng 0 + tương phản Dark Mode theo CSS tokens, bản địa hóa `0 cơ hội` & `activityType`, đồng nhất căn lề empty state.
  - `src/app/(portal)/crm/leads/page.tsx`: Truyền đủ `key` cho 4 lời gọi `runLocked`, bổ sung `ConfirmModal` khi lưu trữ Lead, đồng bộ filter chips về Primary blue, thống nhất nút Confirm Convert/Import, căn phải cột Ngân sách (`tabular-nums`), dùng `CrmDrawer` & gỡ `dark:bg-slate-*`.
  - `src/app/(portal)/crm/deals/page.tsx`: Truyền đủ `key` cho `runLocked`, đọc `useSearchParams()` (`segment`, `accountId`) để hỗ trợ deep-link từ Hồ sơ 360° (bọc `<Suspense>`), đặt `min-h-[420px]` + `min-w-[240px]` + `precision-scroll` + empty-drop hint cho cột Kanban, thay toggle bằng `CrmTabGroup`, thêm thanh tìm kiếm, thêm `CrmEmptyState` cho List view & căn phải cột tiền tệ.
  - `src/app/(portal)/crm/accounts/page.tsx`: Truyền `key` cho `runLocked`, bản địa hóa Tier/Status, thêm icon & nút CTA cho `CrmEmptyState`, dùng `CrmDrawer` & chuẩn hóa Precision Grid.
  - `src/app/(portal)/crm/accounts/[id]/page.tsx`: Truyền đủ `key` cho `runLocked`, chuyển icon `IconSend` sang prop `icon` của `LoadingButton`, thêm `contactError` + `<label>` đầy đủ trong modal Thêm liên hệ, thêm Empty State cho Contacts & 4 tab (Deals/Quotes/Contracts/Tickets), bản địa hóa toàn bộ enum.
  - `src/app/(portal)/crm/quotes/page.tsx`: Truyền đủ `key` cho 4 `runLocked`, chuyển icon sang prop `icon` của `LoadingButton`, thay sub-tabs bằng `CrmTabGroup`, thêm thanh lọc & tìm kiếm, căn phải toàn bộ cột số/tiền/VAT, bản địa hóa status & category, thêm Empty State có CTA cho cả 2 tab, bổ sung `<label>` đầy đủ trong Drawer.
  - `src/app/(portal)/crm/contracts/page.tsx`: Truyền đủ `key` cho `runLocked`, chuyển toàn bộ icon sang prop `icon` của `LoadingButton`, thêm thanh lọc & tìm kiếm, thêm icon & CTA cho `CrmEmptyState`, căn phải cột Giá trị/Đã thu, bản địa hóa status, bổ sung `<label>` trong Drawer.
  - `src/app/(portal)/crm/activities/page.tsx`: Truyền đủ `key` & bọc `try/catch` + `formError` cho 4 handler, chuyển icon sang prop `icon` của `LoadingButton`, thay sub-tabs bằng `CrmTabGroup`, thêm lọc & tìm kiếm, thêm CTA cho 2 Empty State, bản địa hóa toàn bộ enum & `<select>`, bổ sung `<label>` trong Drawer.
  - `src/app/(portal)/crm/settings/page.tsx`: Truyền đủ `key` & bọc `try/catch` + `policyFormError`, chuyển `IconPlayerPlay` sang prop `icon` của `LoadingButton` (fix lỗi icon xếp dọc nút `Chạy thử`), thêm `ConfirmModal` + `aria-label`/`title` khi xóa Policy, bổ sung `<label>` phía trên 4 ô Simulator & toàn bộ Drawer, thêm `CrmEmptyState` cho bảng Policies & Targets, bản địa hóa enum, căn phải cột Mục tiêu doanh số.

### 2. Kết quả kiểm tra tự động
- `npx tsc --noEmit`: **PASS (0 errors)**
- `npx eslint "src/components/crm/*.{ts,tsx}" "src/app/(portal)/crm/**/*.tsx"`: **PASS (0 errors, 0 warnings)**
