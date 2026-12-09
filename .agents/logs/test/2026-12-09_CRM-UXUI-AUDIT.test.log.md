# Test Log — CRM UX/UI & Design Synchronization Audit

- **Task ID:** `TASK-20261209-CRM-UXUI`
- **Ngày kiểm thử:** `2026-12-09`
- **Agent:** `Tester` (Standalone Mode `/tester`)
- **Phạm vi kiểm thử:** Toàn bộ 10 trang & UI Kit của phân hệ CRM (`src/components/crm/CrmUiKit.tsx`, `src/app/(portal)/crm/**`)
- **Môi trường test:**
  - Local Dev Server: `http://localhost:3000/crm/*` (Authenticated session, Light Mode + Dark Mode)
  - Browser Visual Inspection: 8/8 route live (`/crm/dashboard`, `/crm/leads`, `/crm/deals`, `/crm/accounts`, `/crm/quotes`, `/crm/contracts`, `/crm/activities`, `/crm/settings`) — Console errors/warnings: `0`
  - Static Code Audit: Đối chiếu 100% file UI CRM với `src/app/globals.css` (Precision Grid `#5`), `src/components/ui/Loading.tsx`, `src/components/ui/ConfirmModal.tsx`, `src/lib/portable/use-action-lock.ts` và baseline `src/app/(portal)/projects/page.tsx`.

---

## 1. Bảng Kết quả Kiểm thử UX/UI & Đồng bộ Thiết kế

| TC_ID | Nhóm kiểm thử | Phạm vi / Route | Kết quả | Mức độ | Tóm tắt lỗi thực tế |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TC-CRM-UI-001` | UI — Action Lock & Double-Click | Toàn bộ 8 trang CRM | **FAIL** | **P0** | Mọi lời gọi `runLocked(async () => ..., )` thiếu tham số `key`, trong khi mọi `LoadingButton` kiểm tra `isKeyLocked('<key>')` → luôn trả `false`, nút không hiện spinner và không khóa trạng thái UI khi submit. |
| `TC-CRM-UI-002` | UI — LoadingButton Icon Layout | `accounts/[id]`, `quotes`, `contracts`, `activities`, `settings` | **FAIL** | **P0** | Icon SVG đặt trong `children` của `LoadingButton` thay vì prop `icon={...}` → `LoadingButton` bọc `children` trong `<span>` thường nên icon (`display: block`) bị xếp chồng dọc lên trên chữ (xác nhận trực tiếp trên nút `Chạy thử` ở `/crm/settings`). |
| `TC-CRM-UI-003` | UX — Destructive Confirm Modal | `leads`, `settings` | **FAIL** | **P0** | Xóa/lưu trữ Lead (`handleDeleteLead`) và xóa Policy (`handleDeletePolicy`) thực thi ngay lập tức sau 1 click, không có `ConfirmModal`. |
| `TC-CRM-UI-004` | UX — Unhandled API Errors | `activities`, `settings`, `accounts/[id]` | **FAIL** | **P0** | `activities` (4 handler) & `settings` (3 handler) không bọc `try/catch` → lỗi API gây unhandled rejection, không báo lỗi UI. `accounts/[id]` modal Thêm liên hệ đẩy lỗi ra banner sau modal. |
| `TC-CRM-UI-005` | UX — Broken Cross-Page Deep Link | `accounts/[id]` → `deals` | **FAIL** | **P1** | Nút `Tạo Cơ hội` ở Hồ sơ 360° trỏ `/crm/deals?segment=...&accountId=...`, nhưng `deals/page.tsx` không đọc `useSearchParams()` nên không chọn phân khúc/khách hàng hay mở drawer. |
| `TC-CRM-UI-006` | Design Sync — Primary & Tab Colors | `CrmUiKit.tsx`, `dashboard`, `leads`, `deals`, `quotes`, `activities`, `settings` | **FAIL** | **P1** | Dùng lẫn lộn 3–4 màu active cùng lúc: `bg-blue-600` (B2B), `bg-emerald-600` (B2C), `bg-slate-900 dark:bg-white` (ALL, filter chips, sub-tabs, Kanban/List toggle). Trong Dark Mode các tab `dark:bg-white` biến thành khối trắng chói, lạc tông hoàn toàn. |
| `TC-CRM-UI-007` | Design Sync — Precision Grid Dark Mode | Toàn bộ 10 file CRM | **FAIL** | **P1** | Hardcode `dark:bg-slate-900`, `dark:border-slate-800`, `dark:bg-slate-800` đè lên CSS tokens Precision Grid (`--pg-surface: #161b22`, `--pg-border: #2c3543`) trong `globals.css`, làm bề mặt CRM khác tông màu với toàn bộ Portal Shell. |
| `TC-CRM-UI-008` | Design Sync — Button Variants & Heights | Toàn bộ 8 trang CRM | **FAIL** | **P1** | Style nút không thống nhất: kích thước nhảy loạn (`text-xs`/`text-sm`, `py-1`/`py-1.5`/`py-2`), bo góc lẫn `rounded`/`rounded-md`/`rounded-lg`, nút xác nhận dùng lẫn `bg-blue-600` và `bg-emerald-600`, nhiều nút thiếu `hover:` state và nút đóng drawer `IconX` thiếu padding/hover/`aria-label`. |
| `TC-CRM-UI-009` | UI — Dashboard Error & Chart States | `crm/dashboard` | **FAIL** | **P1** | (1) Khi API lỗi (`loading=false, data=null`), điều kiện `loading \|\| !data` vẫn render Skeleton vô hạn dưới banner lỗi. (2) `Quá hạn SLA: 0` vẫn tô màu đỏ `text-rose-600`. (3) Chart dùng màu neon `#2563EB` thay vì `#1D4E89`, trục Y hiển thị `0, 1, 2, 3, 4` không đơn vị khi rỗng, Dark Mode độ tương phản tick/legend kém. |
| `TC-CRM-UI-010` | UI — Kanban Layout & Clipping | `crm/deals` | **FAIL** | **P1** | Cột Kanban rỗng bị sập còn ~90px (để trống 80% chiều cao màn hình), cột thứ 6 (`Thua`) bị cắt sát mép phải không có gợi ý cuộn ngang, thiếu `precision-scroll`, List view thiếu Empty State khi `deals.length === 0`. |
| `TC-CRM-UI-011` | UI — Empty States Consistency | `accounts`, `accounts/[id]`, `quotes`, `contracts`, `activities`, `settings`, `dashboard` | **FAIL** | **P1** | `leads` có nút CTA trong Empty State, còn `accounts`, `quotes`, `contracts`, `activities` thiếu icon & nút CTA; `accounts/[id]` (4 tab), `quotes` (tab Sản phẩm), `settings` (2 bảng) hoàn toàn không có Empty State; `dashboard` lệch căn lề giữa/trái. |
| `TC-CRM-UI-012` | UX — Raw Enum Strings (i18n) | `dashboard`, `accounts`, `accounts/[id]`, `quotes`, `contracts`, `activities`, `settings` | **FAIL** | **P2** | Hiển thị thẳng chuỗi enum tiếng Anh trong giao diện tiếng Việt: `0 deals`, `PROSPECT/ACTIVE/AT_RISK/STRATEGIC`, `SERVICE/SOFTWARE`, `AUTO_APPROVE/REQUIRE_APPROVAL/BLOCK`, `QUOTE_DISCOUNT/CONTRACT_VALUE`, `ALL`, `LOW/MEDIUM/HIGH/URGENT`, `DECISION_MAKER`, v.v. |
| `TC-CRM-UI-013` | UX — Form Labels & Accessibility | `accounts/[id]`, `quotes`, `contracts`, `activities`, `settings` | **FAIL** | **P2** | Nhiều form Drawer/Modal và khu vực Policy Simulator chỉ dùng `placeholder`, thiếu `<label>` và đơn vị (`%`, `₫`); các nút icon xóa ở `settings` thiếu `aria-label`/`title`. |
| `TC-CRM-UI-014` | UI — Numeric Table Alignment | `leads`, `deals`, `quotes`, `contracts`, `settings` | **FAIL** | **P2** | Các cột số/tiền/phần trăm (`Ngân sách`, `Giá niêm yết`, `Giá vốn`, `VAT`, `Chiết khấu`, `Tổng thanh toán`, `Mục tiêu`) đang căn trái thay vì `text-right tabular-nums`. |
| `TC-CRM-UI-015` | UX — Search & Filter Toolbar Parity | `deals`, `quotes`, `contracts`, `activities` | **FAIL** | **P2** | `leads` và `accounts` có thanh lọc & ô tìm kiếm chuẩn; `deals`, `quotes`, `contracts`, `activities` thiếu ô tìm kiếm / bộ lọc trạng thái cơ bản. |
| `TC-CRM-UI-016` | Runtime — Console / Hydration Errors | Toàn bộ 8 route live | **PASS** | — | 0 console errors, 0 React hydration warnings trên cả Light Mode và Dark Mode. |

---

## 2. Tổng kết Số liệu Kiểm thử — Loop 1 (Trước khi Coder Fix)

- **Tổng số Test Case:** `16`
- **PASS:** `1` (`TC-CRM-UI-016`)
- **FAIL:** `15` (`4 P0 Critical`, `7 P1 High`, `4 P2 Medium`)
- **Trạng thái Gate (Loop 1):** `FAILED` — Đã chuyển Report cho **Coder** xử lý.

---

## 3. Kết quả Kiểm thử lại (Re-Test Loop 2 — Sau khi Coder Fix)

- **Ngày re-test:** `2026-12-09`
- **Phương pháp:**
  1. Static Code Regression Check (`Select-String` kiểm tra `runLocked`, `dark:bg-slate-900`/`bg-slate-900`, `ConfirmModal`).
  2. Live Browser Visual Inspection trên toàn bộ **8/8 route CRM** (`http://localhost:3000/crm/*`) ở cả **Light Mode** & **Dark Mode** (`0` console errors/warnings).

| TC_ID | Hạng mục kiểm thử lại | Kết quả Loop 2 | Bằng chứng xác nhận |
| :--- | :--- | :--- | :--- |
| `TC-CRM-UI-001` | Action Lock & Double-Click (`runLocked(..., key)`) | **PASS** | 0 lời gọi thiếu `key` trên toàn bộ 8 trang CRM. |
| `TC-CRM-UI-002` | `LoadingButton` Icon Layout | **PASS** | Nút `▷ Chạy thử` trên `/crm/settings` và các nút hành động hiển thị icon ngang hàng chuẩn với chữ. |
| `TC-CRM-UI-003` | Destructive `ConfirmModal` | **PASS** | Đã gắn `ConfirmModal` tại `leads/page.tsx` (dòng 1057) và `settings/page.tsx` (dòng 706). |
| `TC-CRM-UI-004` | Error Handling (`try/catch` & Modal error) | **PASS** | Đã bọc `try/catch` + `formError` đầy đủ cho `activities`, `settings`, `accounts/[id]`. |
| `TC-CRM-UI-005` | Deep-link Account 360° → Deals | **PASS** | `deals/page.tsx` đã đọc `useSearchParams()` (`segment`, `accountId`) bọc trong `<Suspense>`. |
| `TC-CRM-UI-006` | Primary & Tab Colors Sync | **PASS** | Toàn bộ Segment Switch, Sub-Tabs, Kanban/List toggle và Filter Chips dùng chung 1 màu Primary xanh Classic Steel ở cả Light & Dark Mode. |
| `TC-CRM-UI-007` | Precision Grid Dark Mode | **PASS** | 0 class `dark:bg-slate-900`/`dark:border-slate-800`/`dark:bg-white`; bề mặt khớp hoàn toàn với Portal Shell trên `/crm/dashboard`, `/crm/leads`, `/crm/settings`. |
| `TC-CRM-UI-008` | Button Variants & Heights | **PASS** | Thống nhất `CRM_BTN` & `CrmDrawer` trên toàn bộ phân hệ CRM. |
| `TC-CRM-UI-009` | Dashboard Error, SLA=0 & Chart | **PASS** | `Quá hạn SLA: 0` màu xám trung tính; biểu đồ hiển thị empty-state overlay sạch thay vì trục Y `0..4`; sửa điều kiện `loading` độc lập với `!data`. |
| `TC-CRM-UI-010` | Kanban Layout & List Empty State | **PASS** | 6 cột Kanban đủ chiều cao (`min-h-[420px]`), có vùng thả `"Kéo cơ hội vào đây"`, không cắt mép, List view có Empty State + CTA. |
| `TC-CRM-UI-011` | Empty States Consistency | **PASS** | Đồng bộ icon + mô tả + nút CTA trên `leads`, `deals`, `accounts`, `quotes`, `contracts`, `activities`, `settings`; hết lỗi rớt từ `"Lead."` ở `accounts`. |
| `TC-CRM-UI-012` | Bản địa hóa Enum (VI/EN) | **PASS** | Không còn enum thô (`0 cơ hội`, `Dịch vụ`/`Phần mềm`, `Tự động duyệt`, `Yêu cầu duyệt`, `Tất cả`, `Chiết khấu Báo giá`, `Giá trị Hợp đồng`). |
| `TC-CRM-UI-013` | Form Labels & Accessibility | **PASS** | 4 ô Policy Simulator & các Drawer có `<label>` rõ ràng; nút xóa Policy có `aria-label` & `title`. |
| `TC-CRM-UI-014` | Numeric Table Alignment | **PASS** | Các cột tiền tệ, `%` chiết khấu, VAT căn phải (`text-right tabular-nums`). |
| `TC-CRM-UI-015` | Search & Filter Toolbar Parity | **PASS** | Đã có thanh tìm kiếm & bộ lọc trạng thái trên `deals`, `quotes`, `contracts`, `activities`. |
| `TC-CRM-UI-016` | Console / Hydration Errors | **PASS** | `0` console errors, `0` warnings trên cả 8 route ở Light & Dark Mode. |

### Tổng kết Gate (Loop 2)
- **Tổng số Test Case:** `16`
- **PASS:** `16 / 16` (`100%`)
- **FAIL:** `0`
- **Trạng thái Gate:** **`PASS`** — Đủ điều kiện đóng Task (`Phase 5: DONE`).
