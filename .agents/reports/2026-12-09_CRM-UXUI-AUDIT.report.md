# Báo cáo Kiểm thử UX/UI & Đồng bộ Giao diện CRM (Bàn giao Coder Fix)

- **Task ID:** `TASK-20261209-CRM-UXUI`
- **Ngày lập:** `2026-12-09`
- **Agent lập báo cáo:** `Tester` (`/tester` Standalone Mode)
- **Trạng thái:** **`PASS (DONE)`** — Đã re-test Loop 2 đạt **16/16 PASS** (8/8 route live Light + Dark Mode, 0 console errors)
- **Work Log Coder:** [.agents/logs/work/2026-12-09_CRM-UXUI-AUDIT.work.log.md](file:///c:/Users/Touras/Desktop/Operon%20Hub/.agents/logs/work/2026-12-09_CRM-UXUI-AUDIT.work.log.md)
- **Test Log chi tiết:** [.agents/logs/test/2026-12-09_CRM-UXUI-AUDIT.test.log.md](file:///c:/Users/Touras/Desktop/Operon%20Hub/.agents/logs/test/2026-12-09_CRM-UXUI-AUDIT.test.log.md)

---

## 1. Quy chuẩn Đồng bộ Giao diện CRM (Bắt buộc áp dụng chung 1 bộ Design System)

Toàn bộ Operon Hub đang vận hành theo hệ thiết kế **Precision Grid (#5)** trong [globals.css](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/globals.css) (tham chiếu chuẩn: [ConfirmModal.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/components/ui/ConfirmModal.tsx), [projects/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/projects/page.tsx)). Coder **bắt buộc** chuẩn hóa toàn bộ phân hệ CRM về **1 hệ màu, 1 bộ style nút, 1 bộ tab và 1 cách xử lý Dark Mode duy nhất**:

### 1.1. Bảng màu & Dark Mode thống nhất
- **Màu chủ đạo duy nhất (Primary):** Classic Steel (`bg-[#1D4E89] hover:bg-[#163D6B]` hoặc `bg-blue-600 hover:bg-blue-700` — đã được `globals.css` tự động ánh xạ sang `--pg-primary: #1D4E89` ở Light Mode và `#2362A8` ở Dark Mode).
- **CẤM dùng màu đen/trắng đảo ngược** (`bg-slate-900 text-white dark:bg-white dark:text-slate-900`) cho tab, filter chip hay view toggle; **CẤM dùng `bg-emerald-600`** cho tab `B2C` hoặc nút CTA chính (chỉ dùng `emerald` cho badge trạng thái thành công/Won/Active, `rose`/`red` cho lỗi/xóa/SLA breached, `amber` cho cảnh báo/Pending).
- **Quy tắc Dark Mode Precision Grid:** **XÓA** các class `dark:bg-slate-900`, `dark:border-slate-800`, `dark:bg-slate-800`, `dark:border-slate-700`, `dark:text-white` trên card, bảng, drawer, modal, input của CRM. Khi dùng chuẩn `bg-white`, `bg-slate-50`, `border-slate-200`, `text-slate-900`, `globals.css` sẽ tự động chuyển sang đúng hệ token `--pg-surface: #161b22`, `--pg-border: #2c3543`, `--pg-text: #e6edf3` đồng bộ 100% với Sidebar & Header của Portal.

### 1.2. Chuẩn hóa 4 loại Nút & 2 loại Tab (Tập trung tại `CrmUiKit.tsx`)
Khuyến nghị bổ sung hằng số / component tái sử dụng ngay trong [CrmUiKit.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/components/crm/CrmUiKit.tsx) (`CrmButton` hoặc `CRM_BTN` class map, `CrmSegmentedTabs`, `CrmDrawer`, `CrmModal`):

| Thành phần | Style chuẩn Precision Grid |
| :--- | :--- |
| **Primary Button** (Tạo mới, Lưu, Xác nhận) | `inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700` |
| **Secondary Button** (Xuất/Nhập Excel, Hủy, Quay lại) | `inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50` |
| **Subtle Action Button** (Thao tác trong bảng) | `inline-flex items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100` |
| **Danger Button** (Xóa, Đóng Thua) | `inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-700` |
| **Icon Close Button** (Đóng Drawer/Modal) | `rounded-lg border border-transparent p-1.5 text-slate-500 transition-colors hover:border-slate-200 hover:bg-slate-100 hover:text-slate-900` + bắt buộc `aria-label` |
| **Segmented Control / Sub-Tabs / View Toggle** (`CrmSegmentSwitch`, Kanban/List, Quotes/Products, Activities/Tickets, Policies/Targets) | Khung: `inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5`. Nút **Active** (mọi option `ALL`/`B2B`/`B2C`/sub-tab): **dùng chung 1 màu Primary** `bg-blue-600 text-white`. Nút **Inactive**: `text-slate-600 hover:bg-white/70 hover:text-slate-900`. |
| **Filter Chips** (Leads status filter) | Active: `bg-blue-600 text-white`. Inactive: `border border-slate-200 bg-white text-slate-600 hover:bg-slate-50`. |

---

## 2. Danh sách Lỗi cần Coder Fix (Theo mức độ ưu tiên)

### 🔴 P0 — Lỗi nghiêm trọng (Chức năng, An toàn dữ liệu, Vỡ layout nút)

1. **Sửa lỗi mất `key` trong `runLocked(...)` trên toàn bộ 8 trang CRM**
   - **Hiện trạng:** Mọi hàm submit/action đều viết `runLocked(async () => { ... }, )` (dấu phẩy thừa, thiếu tham số thứ 2 `key`), trong khi toàn bộ `LoadingButton` truyền `isLoading={isKeyLocked('<key>')}`. Vì [use-action-lock.ts](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/lib/portable/use-action-lock.ts#L46) mặc định khóa bằng `'__default__'`, `isKeyLocked(...)` **luôn trả về `false`** → nút không hiển thị spinner và không bị disable khi đang gọi API.
   - **File cần sửa:**
     - [leads/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/leads/page.tsx#L220-L300): truyền `'create-lead'`, `'convert-lead'`, `` `del-lead-${id}` ``, `'import-leads'`.
     - [deals/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/deals/page.tsx#L303-L350): truyền `'create-deal'`, `` `move-deal-${deal.id}` ``.
     - [accounts/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/accounts/page.tsx#L123-L158): truyền `'create-account'`.
     - [accounts/[id]/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/accounts/[id]/page.tsx#L110-L157): truyền `'quick-log'`, `'add-contact'`.
     - [quotes/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/quotes/page.tsx#L170-L246): truyền `'create-quote'`, `` `submit-quote-${id}` ``, `` `revise-quote-${id}` ``, `'create-product'`.
     - [contracts/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/contracts/page.tsx#L111-L161): truyền `'create-contract'` và `key` (biến `key` đã có sẵn ở `handleAction(key, ...)` nhưng bị bỏ quên không truyền vào `runLocked`!).
     - [activities/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/activities/page.tsx#L122-L176): truyền `` `act-done-${id}` ``, `'create-act'`, `'create-ticket'`, `` `tk-status-${id}` ``.
     - [settings/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/settings/page.tsx#L112-L177): truyền `'sim-policy'`, `'create-policy'`, `` `del-policy-${id}` ``, `'create-target'`.

2. **Sửa lỗi icon xếp dọc bên trong `LoadingButton`**
   - **Nguyên nhân gốc:** [Loading.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/components/ui/Loading.tsx#L156-L157) hỗ trợ prop `icon={...}` và bọc `children` trong `<span>`. Các trang CRM đặt `<Icon... />` vào trong `children` khiến SVG (`display: block`) xếp chồng dọc lên trên chữ (xác nhận trực tiếp trên nút `Chạy thử` tại `/crm/settings`).
   - **Cách sửa:** Chuyển toàn bộ icon trong `LoadingButton` sang prop `icon={<Icon... size={14} />}` tại:
     - [settings/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/settings/page.tsx#L247-L255) (`Chạy thử`)
     - [accounts/[id]/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/accounts/[id]/page.tsx#L320-L328) (`Lưu` quick-log)
     - [quotes/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/quotes/page.tsx#L377-L398) (`Trình duyệt`, `v{n+1}`)
     - [contracts/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/contracts/page.tsx#L258-L309) (`Trình duyệt`, `Kích hoạt`, `Tạo Dự án`, `Gia hạn`)
     - [activities/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/activities/page.tsx#L268-L276) (`Hoàn tất`)

3. **Bổ sung `ConfirmModal` cho các thao tác xóa**
   - Sử dụng lại [ConfirmModal.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/components/ui/ConfirmModal.tsx) (đã có sẵn trong dự án) trước khi thực thi:
     - [leads/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/leads/page.tsx#L651-L659): xóa/lưu trữ Lead.
     - [settings/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/settings/page.tsx#L325-L331): xóa Quy tắc Ngưỡng duyệt.

4. **Bọc `try/catch` & hiển thị lỗi trong Drawer/Modal**
   - [activities/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/activities/page.tsx#L122-L176): thêm `try/catch` + `formError` cho `handleCompleteActivity`, `handleCreateActivity`, `handleCreateTicket`, `handleTicketStatus`.
   - [settings/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/settings/page.tsx#L112-L177): thêm `try/catch` + `formError` cho `handleSimulate`, `handleDeletePolicy`, `handleCreateTarget`, và hiển thị `formError` bên trong Drawer tạo Policy.
   - [accounts/[id]/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/accounts/[id]/page.tsx#L132-L157): dùng state `contactError` hiển thị `CrmErrorBanner` ngay trong Modal Thêm người liên hệ.

---

### 🟠 P1 — Lỗi UX/UI & Đồng bộ Thiết kế Mức Cao

5. **Đồng bộ màu sắc, nút bấm, tab & Dark Mode theo Mục 1**
   - [CrmUiKit.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/components/crm/CrmUiKit.tsx):
     - `CrmSegmentSwitch`: chuyển toàn bộ trạng thái active (`ALL`, `B2B`, `B2C`) về cùng 1 màu Primary `bg-blue-600 text-white`; xóa `dark:bg-slate-800/80`, `dark:border-slate-700`, `dark:bg-white dark:text-slate-900`.
     - `CrmBadge`, `CrmErrorBanner`, `CrmEmptyState`: xóa các override `dark:bg-slate-*` không cần thiết, bổ sung prop `icon?: ReactNode` tùy chọn cho `CrmEmptyState`.
     - Bổ sung `CrmTabGroup` (hoặc style helper chung) để thay thế toàn bộ các tab đang dùng `bg-slate-900 dark:bg-white` ở `leads`, `deals`, `quotes`, `activities`, `settings`.
   - Rà soát tất cả 8 trang CRM: chuẩn hóa bo góc (`rounded-lg` để Precision Grid tự map `4px`), chuẩn hóa chiều cao nút trên thanh header (`py-2 text-xs font-semibold`), bỏ `bg-emerald-600` ở nút Confirm Convert/Import trong `leads/page.tsx` về Primary `bg-blue-600 hover:bg-blue-700`, bổ sung `hover:bg-blue-700` / `hover:bg-rose-700` còn thiếu ở `deals`, `accounts/[id]`, `quotes`, `contracts`, `activities`, `settings`.

6. **Sửa 4 lỗi trên `/crm/dashboard`** ([dashboard/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/dashboard/page.tsx))
   - Line 109: Đổi `loading || !data` thành `loading ? <Skeleton... /> : !data ? null : (...)` để khi API lỗi không hiển thị Skeleton vô hạn dưới `CrmErrorBanner`.
   - Line 155: Chỉ tô màu `text-rose-600 font-semibold` khi `data.kpis.breachedTicketsCount > 0`; khi `= 0` dùng `text-slate-500`.
   - Line 168–178 (Recharts BarChart):
     - Đổi màu cột `Doanh thu` từ `#2563EB` sang `#1D4E89` (`var(--pg-primary)`).
     - Format trục Y dạng gọn (`0`, `100tr`, `1tỷ` bằng `tickFormatter`) và hiển thị thông báo empty overlay nhẹ nếu toàn bộ 12 tháng đều bằng `0` (tránh trục Y `0, 1, 2, 3, 4` vô nghĩa).
     - Cải thiện tương phản trục X/Y, Legend và Tooltip trong Dark Mode (dùng `tick={{ fill: 'var(--pg-text-muted)', fontSize: 11 }}` và `contentStyle` theo CSS variables).
   - Line 188, 219, 250: Đồng nhất căn lề empty state (cùng `py-8 text-center text-xs text-slate-400`) cho cả 3 widget.

7. **Sửa layout Kanban & Deep-link trên `/crm/deals`** ([deals/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/deals/page.tsx))
   - **Chiều cao cột Kanban:** Thêm `min-h-[420px]` cho mỗi `StageColumn` và hiển thị empty-drop hint nhẹ (`Kéo cơ hội vào đây`) khi `deals.length === 0` để bảng Kanban không bị sập còn 90px.
   - **Cuộn ngang cột Kanban:** Thêm class `precision-scroll` vào container `overflow-x-auto` và dùng `min-w-[240px]` để giảm cắt mép phải trên màn hình 1280–1440px.
   - **List view Empty State:** Khi `viewMode === 'list'` và `deals.length === 0`, render `CrmEmptyState` kèm nút `+ Thêm Cơ hội` thay vì bảng rỗng.
   - **Deep-link từ Account 360°:** Đọc `useSearchParams()` (`segment`, `accountId`) để tự động chuyển đúng phân khúc và mở Drawer tạo Deal điền sẵn `formAccountId` khi điều hướng từ `/crm/accounts/[id]`.

8. **Bổ sung Empty State nhất quán (kèm nút CTA)**
   - [accounts/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/accounts/page.tsx#L290): thêm `action` CTA (`+ Thêm Doanh nghiệp B2B` / `+ Thêm Khách cá nhân B2C`), chỉnh lại mô tả tránh rớt từ `"Lead."` đơn lẻ.
   - [accounts/[id]/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/accounts/[id]/page.tsx#L386-L454): thêm empty state cho 4 tab `deals`, `quotes`, `contracts`, `tickets` và mục `Contacts` khi rỗng.
   - [quotes/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/quotes/page.tsx#L316-L451): thêm `action` CTA ở tab Báo giá và bổ sung `CrmEmptyState` cho tab Sản phẩm khi `products.length === 0`.
   - [contracts/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/contracts/page.tsx#L209): thêm `action` CTA (`+ Tạo Hợp đồng`).
   - [activities/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/activities/page.tsx#L239-L289): thêm `action` CTA cho cả 2 tab Hoạt động & Ticket CSKH.
   - [settings/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/settings/page.tsx#L277-L396): thêm `CrmEmptyState` cho bảng `policies` và bảng `targets` khi rỗng.

---

### 🟡 P2 — Cải thiện Trải nghiệm, Bản địa hóa & Khả năng truy cập (a11y)

9. **Bản địa hóa toàn bộ chuỗi Enum thô (VI/EN)**
   - Tạo helper dịch tập trung trong `CrmUiKit.tsx` (hoặc `src/modules/crm/crm-ui.labels.ts`) cho các enum đang hiển thị nguyên gốc:
     - `dashboard`: `0 deals` → `0 cơ hội` (VI).
     - `accounts` & `accounts/[id]`: `AccountStatus` (`PROSPECT`, `ACTIVE`, `AT_RISK`, `INACTIVE`, `BLACKLISTED`), `AccountTier`, `BuyingRole`, `ActivityType`.
     - `quotes`: `QuoteStatus` (`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `SENT`, `ACCEPTED`, `REJECTED`, `DECLINED`, `EXPIRED`), `categoryName` (`SOFTWARE`, `SERVICE`).
     - `contracts`: `ContractStatus`.
     - `activities`: `ActivityStatus`, `TicketPriority` (`LOW`, `MEDIUM`, `HIGH`, `URGENT`), `TicketCategory`, `TicketStatus`, `SlaStatus`.
     - `settings`: `ApprovalAction` (`AUTO_APPROVE`, `REQUIRE_APPROVAL`, `BLOCK`), `PolicyType` (`QUOTE_DISCOUNT`, `CONTRACT_VALUE`), `Segment` (`ALL` → `Tất cả`), `PeriodType` (`MONTH` → `Tháng`).

10. **Bổ sung `<label>` rõ ràng, đơn vị & `aria-label` cho Form / Bảng**
    - [settings/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/settings/page.tsx#L236-L256): thêm `<label>` phía trên 4 ô nhập liệu trong `Trình Mô phỏng Quy tắc` (`Loại quy tắc`, `Phân khúc`, `Chiết khấu (%)`, `Tổng giá trị (₫)`), thêm `aria-label` & `title` cho nút xóa từng dòng, và thêm `<label>` cho Drawer thêm quy tắc.
    - [accounts/[id]/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/accounts/[id]/page.tsx#L500-L541), [quotes/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/quotes/page.tsx#L691-L702), [contracts/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/contracts/page.tsx#L329-L353), [activities/page.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/app/(portal)/crm/activities/page.tsx#L371-L421): bổ sung `<label>` cho các ô input/select trong Drawer/Modal thay vì chỉ dựa vào `placeholder`.
    - Chuẩn hóa nút đóng Drawer (`IconX`) có `p-1.5 rounded-lg hover:bg-slate-100` và `aria-label={isEn ? 'Close' : 'Đóng'}` ở tất cả các Drawer (`deals`, `quotes`, `contracts`, `activities`, `settings`).

11. **Căn phải (`text-right tabular-nums`) cho tất cả cột số / tiền tệ / % trong bảng**
    - Áp dụng trên cả `<th>` và `<td>` cho các cột: `Ngân sách` (`leads`), `Giá trị` / `Dự báo` (`deals` list view), `Chiết khấu` / `Tổng thanh toán` / `Biên LN` / `Giá niêm yết` / `Giá vốn` / `VAT` (`quotes`), `Giá trị / Đã thu` (`contracts`), `Doanh số Mục tiêu` (`settings`).

12. **Bổ sung thanh tìm kiếm / lọc cơ bản cho các màn hình còn thiếu**
    - Bổ sung thanh search/filter gọn (đồng bộ layout với `leads` và `accounts`) cho `deals` (tìm theo tên cơ hội/khách hàng), `quotes` (lọc trạng thái + tìm mã/tiêu đề), `contracts` (lọc trạng thái + tìm mã/tiêu đề), `activities` (lọc trạng thái + tìm nội dung).

---

## 3. Khuyến nghị Thứ tự Thực thi cho Coder

1. **Bước 1 (Nền tảng):** Nâng cấp [CrmUiKit.tsx](file:///c:/Users/Touras/Desktop/Operon%20Hub/src/components/crm/CrmUiKit.tsx) trước — chuẩn hóa `CrmSegmentSwitch`, thêm `CrmTabGroup`, `CRM_BTN`, `CrmDrawer`, `CrmEmptyState` (có icon/CTA) và bộ helper dịch nhãn enum `crm-ui.labels.ts`.
2. **Bước 2 (An toàn & Lỗi P0):** Fix toàn bộ `runLocked(..., key)`, chuyển icon `LoadingButton` sang prop `icon`, gắn `ConfirmModal` cho xóa Lead/Policy, bọc `try/catch` đầy đủ.
3. **Bước 3 (Đồng bộ từng màn hình P1/P2):** Gỡ `dark:bg-slate-*` dư thừa để ăn theo Precision Grid `globals.css`, fix Dashboard chart/error/SLA-0, fix Kanban min-height + deep-link, chuẩn hóa căn phải số, label form và search/filter.
4. **Bước 4 (Kiểm thử lại):** Sau khi Coder hoàn tất, gọi lại `/tester` để chạy regression visual check trên cả Light Mode & Dark Mode.
