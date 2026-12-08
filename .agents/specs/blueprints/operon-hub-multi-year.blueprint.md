---
blueprint_id: BP-OPERON-HUB-MULTI-YEAR-01
task_id: TASK-20261208-01
phase: Cross-Cutting Platform Upgrade (Multi-Year Operations)
module: core | hrm | projects | proposals | it-requests | payments | car-booking | approvals | audit
status: APPROVED
created_at: 2026-12-08
approved_at: 2026-12-08
stack: Next.js 16 (App Router) + React 19 + TypeScript 5.8 + MySQL 8+ (utf8mb4) + Kysely
tenancy: Single-Tenant Multi-Branch (kế thừa Core Operon Hub)
i18n: 100% Bilingual VI / EN (đạt AST Audit tests/unit/i18n.test.ts)
mit_policy: 100% MIT (0 package mới — tái sử dụng dayjs, zod, exceljs, pdfmake, @tabler/icons-react)
---

# System Blueprint: Operon Hub — Kiến trúc Vận hành Đa Năm (Multi-Year Flow & Year-End Rollover)

> **Single Source of Truth (Kiến trúc tổng thể):** Thiết kế lộ trình cập nhật toàn bộ 13 phân hệ hiện có trên Operon Hub vận hành đồng bộ theo chu kỳ từng năm (`fiscal_years`), đảm bảo chuyển giao qua năm mới (`2027`, `2028`, ...) thông suốt, **không đứt gãy luồng nghiệp vụ xuyên năm** và **tương thích ngược 100%** với toàn bộ API, RBAC, Branch Scope và 189 Master Test Cases đang chạy.

---

## 0. Nguyên tắc Thiết kế Cốt lõi (3 Tầng Dữ liệu Đa Năm)

Để tránh lỗi kiến trúc phổ biến (tách năm cơ học làm mất nhân sự, dự án đang chạy hoặc đơn đang chờ duyệt khi sang ngày `01/01`), toàn bộ bảng và module trên hệ thống được phân thành **3 tầng**:

| Tầng | Bản chất | Danh sách Module / Bảng | Hành vi khi chuyển năm (`Y → Y+1`) |
| :--- | :--- | :--- | :--- |
| **Tầng 1: Master Data & Cấu hình** | Sống xuyên suốt nhiều năm, **KHÔNG tách theo năm** | `branches`, `users`, `roles`, `permissions`, `approval_workflows`, `departments`, `positions`, `employees`, `employee_documents`, `work_shifts`, `leave_types`, `assets`, `meeting_rooms`, `company_drivers`, `company_vehicles`, `*_categories`, `project_templates` | Giữ nguyên liên tục. Không ẩn hoặc reset khi đổi năm. |
| **Tầng 2: Dữ liệu Theo Chu kỳ Năm / Kỳ** | Gắn trực tiếp với năm (`year` / `fiscal_year`), **BẮT BUỘC có flow Khởi tạo / Kết chuyển (Rollover)** | `fiscal_years` *(mới)*, `leave_balances`, `holidays`, `attendance_summaries`, `payroll_periods`, `payslips`, `payment_budgets`, `payment_budget_transactions` | Hỗ trợ khởi tạo năm mới (idempotent), kết chuyển số dư/ngày lễ/ngân sách, và tuân thủ trạng thái mở/khóa năm (`OPEN` / `SOFT_CLOSED` / `LOCKED`). |
| **Tầng 3: Dữ liệu Giao dịch Liên tục (Year-Filterable)** | Lưu liên tục theo thời gian, **lọc & tổng hợp KPI theo năm làm việc**, bảo toàn nghiệp vụ vắt năm | `leave_requests`, `overtime_requests`, `business_trip_requests`, `attendance_logs`, `employee_contracts`, `room_bookings`, `announcements`, `projects`, `tasks`, `task_time_logs`, `project_budget_items`, `proposals`, `payment_requests`, `payment_disbursements`, `it_requests`, `car_bookings`, `approval_requests`, `audit_logs`, `entity_versions` | API nhận tham số `year` **optional** (tương thích ngược 100%). Dữ liệu **đang mở/chờ duyệt** và **dự án vắt năm** không bao giờ bị mất khi sang năm mới. |

---

## 1. Tổng quan & Phân quyền (Actors & RBAC)

### 1.1. Quyền mới (`permissions` prefix `core.fiscal_years.*` & `hrm.holidays.*` & `payments.budgets.*`)

| Mã Permission | Tên tiếng Việt | English Name | Vai trò mặc định |
| :--- | :--- | :--- | :--- |
| `core.fiscal_years.read` | Xem danh sách năm làm việc và trạng thái chốt năm | View fiscal years and closing status | Tất cả vai trò (để hiển thị bộ chọn năm trên Topbar) |
| `core.fiscal_years.manage` | Mở năm mới, cấu hình chuyển năm, khóa/mở khóa sổ năm | Create fiscal years, run rollover & lock/unlock years | `SUPER_ADMIN`, `EXECUTIVE` |
| `payments.budgets.rollover` | Nhân bản và kết chuyển ngân sách sang năm tài chính mới | Rollover and clone budgets to next fiscal year | `SUPER_ADMIN`, `EXECUTIVE`, `PAYROLL_ACCOUNTANT` |
| `hrm.payroll.annual_report` | Xem và xuất báo cáo tổng hợp thu nhập & thuế TNCN cả năm | View and export annual payroll & PIT summary | `SUPER_ADMIN`, `EXECUTIVE`, `HR_MANAGER`, `PAYROLL_ACCOUNTANT` |

> Các quyền hiện hữu (`hrm.requests.manage`, `hrm.attendance.manage`, `hrm.payroll.manage`, `payments.budgets.manage`, ...) được tái sử dụng cho các bước chuyển năm tương ứng của từng phòng ban (HR tự chạy rollover Phép & Ngày lễ; Kế toán tự chạy rollover Ngân sách; Admin/Executive mở & khóa năm tài chính).

### 1.2. Chính sách Khóa Năm (`fiscal_years.status`) & Ngoại lệ Ngân sách / Thanh toán
- **Chuẩn năm làm việc (Đã chốt):** Theo **năm dương lịch (`01/01 – 31/12`)** cho mọi năm `FY{YYYY}`.
- **`OPEN` (Đang mở):** Toàn bộ nghiệp vụ tạo/sửa/duyệt hoạt động bình thường.
- **`SOFT_CLOSED` (Đóng mềm — Chờ quyết toán):** Chặn người dùng thường tạo mới hoặc sửa dữ liệu kỳ HRM (Công, Lương, Quỹ phép, Đơn nghỉ) thuộc năm này; chỉ vai trò có quyền quản trị (`SUPER_ADMIN`, `EXECUTIVE`, `HR_MANAGER`, `PAYROLL_ACCOUNTANT`) mới được điều chỉnh bút toán chốt sổ.
- **`LOCKED` (Đã khóa sổ chính thức):** Khóa chỉ đọc (Read-Only) cho nhóm **HRM theo kỳ (`attendance_summaries`, `payroll_periods`, `payslips`, `leave_balances`, `leave_requests`)**; mọi thao tác `unlock`/`reopen`/sửa dữ liệu lùi ngày vào năm `LOCKED` trả về `409 FISCAL_YEAR_LOCKED`. Chỉ `SUPER_ADMIN` có quyền mở khóa lại (kèm lý do bắt buộc & ghi `audit_logs`).
- **Quy tắc riêng cho Ngân sách, Đề xuất & Thanh toán (Đã chốt — KHÔNG khóa tự động theo năm):**
  - **Không tự khóa** các gói `payment_budgets` hay chặn `proposals` / `payment_requests` khi `fiscal_years.status` chuyển sang `SOFT_CLOSED` hoặc `LOCKED`.
  - Người dùng **vẫn được phép chọn và sử dụng gói ngân sách của năm trước** miễn là gói đó đang ở trạng thái **`ACTIVE`** và còn số dư khả dụng (hoặc cấu hình `SOFT_WARN`). Trên dropdown chọn ngân sách và màn hình chi tiết, hiển thị rõ nhãn năm nguồn tiền (ví dụ `FY 2026 — Còn dư ... ₫`) để dễ nhận diện.
  - Quyền đóng/dừng sử dụng một gói ngân sách cũ hoàn toàn do Kế toán / Quản trị chủ động thao tác qua trạng thái riêng của từng gói ngân sách (`FROZEN` / `CLOSED`) hoặc khi chạy **Budget Rollover** (tùy chọn kết chuyển phần dư sang gói năm mới và đóng gói cũ).
- **Ngoại lệ chuyển giao chung:** Các phiếu đang chờ duyệt (`PENDING_APPROVAL`), dự án đang chạy và task chưa xong từ năm cũ luôn tiếp tục vận hành xuyên năm không bị ẩn hay chặn.

---

## 2. Phân hệ & Luồng Vận hành Toàn diện cho 13 Module (Workflows)

### 2.1. Luồng Quản trị Năm Tài chính & Chuyển Năm (Year-End Rollover Wizard)

```mermaid
flowchart TD
  Y1["1. Mở năm mới Y+1 (status: OPEN)"] --> Y2["2. Checklist chuẩn bị năm mới"]
  Y2 --> S1["2a. HRM: Nhân bản Ngày lễ Y -> Y+1 (ráp ngày Âm lịch)"]
  Y2 --> S2["2b. HRM: Khởi tạo Quỹ phép Y+1 (thâm niên + kết chuyển phép tồn Y)"]
  Y2 --> S3["2c. Finance: Nhân bản / Kết chuyển Ngân sách Y -> Y+1"]
  Y2 --> S4["2d. Rà soát phiếu tồn đọng (Approvals / Proposals / Payments / Payroll chưa PAID)"]
  S1 & S2 & S3 & S4 --> Y3["3. Đặt Y+1 làm năm làm việc mặc định (is_default = 1)"]
  Y3 --> Y4["4. Chuyển năm Y sang SOFT_CLOSED (hoàn tất quyết toán tháng 12 & thuế TNCN)"]
  Y4 --> Y5["5. Chốt sổ năm Y -> LOCKED (Read-Only toàn bộ kỳ Y)"]
```

### 2.2. Ma trận Cập nhật Chi tiết cho Toàn bộ Các Module

| # | Module | Hiện trạng theo năm | Nâng cấp để hoạt động chuẩn đa năm & không lỗi qua năm mới |
| :-: | :--- | :--- | :--- |
| 1 | **Core – Fiscal Years & Shell** *(Mới)* | Chưa có bảng năm & chưa có bộ chọn năm chung | - Thêm bảng `fiscal_years` + `fiscal_year_rollover_logs` + `document_sequences`.<br>- Thêm **Global Working Year Selector** trên `PortalShell` cạnh `Branch Selector` (tùy chọn `Năm 2025`, `Năm 2026`, `Năm 2027`, hoặc `Tất cả`).<br>- Màn hình `/settings/fiscal-years` quản lý mở năm, Checklist Rollover, đóng mềm/khóa sổ. |
| 2 | **HRM – Quỹ phép & Đơn nghỉ phép** | Đã có `initializeLeaveBalancesForYear` (có carry-over). **Rủi ro:** đơn vắt năm (`31/12 → 02/01`) trừ dồn vào năm cũ; NV mới chưa tự có quỹ phép. | - **Đơn nghỉ vắt năm (Phương án A — Đã chốt):** Tự động tách phân bổ số ngày thực tế theo từng năm qua bảng `leave_request_year_splits`, khóa đồng thời 2 dòng `leave_balances` (năm `Y` và `Y+1`) trong 1 transaction, kiểm tra đủ số dư và trừ/hoàn phép chính xác cho từng năm khi gửi duyệt, phê duyệt, từ chối hoặc hủy đơn.<br>- Thêm cột tùy chọn `carry_over_expiry_date` (hạn dùng phép tồn kết chuyển, mặc định `null` = dùng cả năm).<br>- Khi tạo nhân viên mới hoặc chuyển từ thử việc sang chính thức trong năm `Y` đã khởi tạo: có tùy chọn tự động cấp quỹ phép năm `Y` (pro-rata theo tháng vào làm).<br>- Đồng bộ mặc định theo `selectedYear` ở `/hrm/requests` & `/my/requests`. |
| 3 | **HRM – Lịch nghỉ lễ & Chấm công** | `holidays` lọc bằng `holiday_date`, sang năm mới phải nhập tay. `attendance_summaries` theo `(year, month)`. | - Thêm API **Nhân bản ngày lễ sang năm mới** (`POST /api/v1/hrm/holidays/rollover`): tự động cộng `+1 năm` cho lễ Dương lịch cố định (`is_recurring_solar = 1`) và tạo danh sách nháp nhắc HR cập nhật ngày lễ Âm lịch (Tết, Giỗ Tổ).<br>- Khi tính công tháng `01/Y+1`: trả kèm `warnings[]` nếu năm `Y+1` chưa có ngày lễ nào.<br>- Chặn sửa/unlock bảng công nếu năm đó ở trạng thái `LOCKED`.<br>- Đồng bộ `/hrm/attendance` & `/my/attendance` với `selectedYear`. |
| 4 | **HRM – Bảng lương & Phiếu lương** | `payroll_periods` theo `(year, month)`. Chưa có tổng kết năm. | - Đồng bộ `/hrm/payroll` & `/my/payslips` với `selectedYear`.<br>- Bổ sung **Báo cáo Tổng hợp Thu nhập & Thuế TNCN năm (`GET /api/v1/hrm/payroll/annual-summary` + Export Excel)**: gom 12 kỳ lương `PAID`/`APPROVED` trong năm `Y` theo từng nhân viên (tổng Gross, BHXH/BHYT/BHTN, giảm trừ gia cảnh, thuế TNCN đã khấu trừ, Net) phục vụ quyết toán thuế.<br>- Chặn `reopen`/`delete`/`update` kỳ lương thuộc năm `LOCKED`. |
| 5 | **HRM – Hợp đồng, Tài sản, Phòng họp, Thông báo, Dashboard** | `dashboard` đã có `(year, month)`. Contracts/Rooms/Announcements chưa nhận `year`. | - **Contracts:** Thêm filter `year` (lọc hợp đồng có hiệu lực trong năm `Y`: `start_date <= Y-12-31 AND (end_date IS NULL OR end_date >= Y-01-01)`), giữ nguyên cảnh báo sắp hết hạn xuyên năm.<br>- **Room Bookings & Announcements:** Thêm filter `year` (optional), giữ nguyên thông báo ghim (`is_pinned = 1`) chưa hết hạn hiển thị xuyên năm.<br>- **Assets:** Master data xuyên năm; chỉ lọc theo năm ở báo cáo cấp phát/thu hồi.<br>- **HRM Dashboard (`/dashboard`):** Đồng bộ mặc định `selectedYear` từ Topbar. |
| 6 | **Payments – Ngân sách (`payment_budgets`)** | Đã có `fiscal_year`, `period_type`, `start_date..end_date`, `CLOSED`. Chưa có flow rollover sang năm mới. | - Thêm **Budget Rollover (`POST /api/v1/payments/budgets/rollover`)**: nhân bản các gói ngân sách `Y → Y+1` (tự sinh mã `BUD-(Y+1)-...`, dịch `start_date`/`end_date` +1 năm, tùy chọn kết chuyển số dư khả dụng `carryOverAvailable`, tự ghi giao dịch sổ cái `ALLOCATE` / `TRANSFER_IN`, và tùy chọn đóng gói cũ hay giữ `ACTIVE`).<br>- **Chính sách dùng tiếp ngân sách năm cũ (Đã chốt):** KHÔNG chặn theo `fiscal_years.status = LOCKED` hay `end_date < today` miễn là gói ngân sách vẫn ở trạng thái **`ACTIVE`** và còn số dư khả dụng. Trong `listActiveBudgetOptions`, mặc định cho phép chọn cả gói ngân sách năm hiện tại và các gói `ACTIVE` còn dư của năm trước (hiển thị rõ tag `FY {year}` + số dư khả dụng; chỉ hiển thị cảnh báo mềm khi dùng quỹ năm cũ, không chặn cứng).<br>- Đồng bộ bộ lọc danh sách & summary tab Ngân sách theo `selectedYear`. |
| 7 | **Payments – Phiếu thanh toán & Đề xuất (`payments`, `proposals`)** | Chỉ có `fromDate`/`toDate`, summary tính dồn mọi năm. | - Thêm filter `year` (optional) cho `listProposals`, `getProposalsSummary`, `listPayments`, `getPaymentsSummary`, và Export Excel.<br>- **Quy tắc vắt năm & dùng quỹ năm cũ:** Khi lọc năm `Y`, hiển thị các phiếu phát sinh trong năm `Y` **hoặc** gắn ngân sách `fiscal_year = Y`, kèm toggle `"Hiển thị cả phiếu đang dở dang từ năm trước"`.<br>- Cho phép tạo mới/duyệt/giải ngân phiếu năm mới sử dụng gói ngân sách `ACTIVE` còn dư của năm trước (không bị khóa cứng bởi `fiscal_years.LOCKED`). |
| 8 | **Projects & Agile Delivery (`projects`, `tasks`, `timesheets`, `workload`)** | Không có filter năm; dự án thường chạy vắt qua 2 năm. | - **Overlap Filter (`year` optional):** Khi lọc `year = Y`, trả về mọi dự án **có hoạt động trong năm `Y`** (`start_date <= Y-12-31 AND (target_end_date IS NULL OR target_end_date >= Y-01-01)` hoặc có trạng thái `ACTIVE`/`ON_HOLD`), đảm bảo **dự án vắt năm không bao giờ bị biến mất**.<br>- **Projects Dashboard & Timesheets:** Tổng hợp giờ công (`task_time_logs.work_date`), ngân sách dự án (`project_budget_items`), và tiến độ theo năm `Y`.<br>- **`/my/tasks`:** Mặc định hiển thị **mọi task chưa hoàn thành xuyên năm**; chỉ lọc theo năm cho task `DONE`/`CANCELLED`. |
| 9 | **IT Requests & Car Booking (`it-requests`, `car-booking`)** | Chỉ sinh mã theo `YYYYMM`; list/summary cộng dồn tất cả các năm. | - Thêm filter `year` (optional) cho `listItRequests`, `getItRequestsSummary`, `listCarBookings`, `getCarBookingSummary`, `listVehicleMaintenanceLogs`, và các hàm Export Excel.<br>- Vé IT đang mở (`OPEN`/`IN_PROGRESS`) và chuyến xe sắp chạy đầu năm mới vẫn luôn nổi bật ở khu vực xử lý.<br>- Xóa hardcode năm `2026` trong `car-booking.constants.ts` / `budgets.constants.ts` / `attendance-import.service.ts` (chuyển sang động theo năm hiện tại). |
| 10 | **Core – Approvals Inbox & Audit Logs** | Approvals không lọc năm; Audit lọc `dateFrom`/`dateTo`. | - **Approvals (`/approvals`):** Tab **"Chờ tôi duyệt"** LUÔN hiển thị xuyên năm (không lọc theo `selectedYear` để không bỏ lỡ đơn tạo tháng 12 duyệt tháng 1); tab **"Lịch sử duyệt / Tôi gửi"** hỗ trợ lọc theo `year`.<br>- **Audit Logs & Entity Versions (`/settings/audit-logs`):** Hỗ trợ lọc nhanh theo `year` (ánh xạ sang `created_at` trong năm `Y`), đảm bảo index `(created_at)` chạy nhanh khi dữ liệu nhiều năm phình to. |
| 11 | **Document Sequence Standardization (Toàn hệ thống)** | Một số bảng dùng `id` toàn cục (`NP-2026-0042`), một số dùng `LIKE prefix` không lock (`IT-202612-...`). | - Tạo bảng `document_sequences (module_code, doc_type, period_key, last_seq)` dùng `INSERT ... ON DUPLICATE KEY UPDATE` / `SELECT ... FOR UPDATE` trong transaction.<br>- Tự động reset số thứ tự về `0001` khi sang `YYYY` (hoặc `YYYYMM`) mới mà không bao giờ bị race condition hay đụng `UNIQUE`. *(Giữ nguyên format mã cũ, không làm đổi mã các bản ghi lịch sử).* |

---

## 3. Kiến trúc Database (Schema & Migrations)

Chuẩn bắt buộc theo `.agents/rules/database-standards.md`: `InnoDB`, `utf8mb4_unicode_ci`, `snake_case`, audit columns, có đủ `UP` và `DOWN`, chỉ tự động chạy trên Local/Dev (`localhost`/`127.0.0.1`).

```mermaid
erDiagram
  fiscal_years ||--o{ fiscal_year_rollover_logs : tracks
  users ||--o{ fiscal_years : manages
  branches ||--o{ fiscal_year_rollover_logs : scopes
  leave_requests ||--o{ leave_request_year_splits : splits_across_years
  leave_balances ||--o{ leave_request_year_splits : debits
```

### 3.1. Bảng tạo mới (Migration 1: `database/migrations/20261208_000029_init_fiscal_years_and_sequences.sql`)

1. **`fiscal_years`** — Quản lý chu kỳ năm tài chính / năm làm việc toàn hệ thống:
   - `id` `BIGINT UNSIGNED AUTO_INCREMENT PK`
   - `year` `SMALLINT UNSIGNED NOT NULL` (`uq_fiscal_years_year`)
   - `code` `VARCHAR(20) NOT NULL` (vd: `FY2026`, `uq_fiscal_years_code`)
   - `name` `VARCHAR(120) NOT NULL` (vd: `Năm làm việc 2026`)
   - `name_en` `VARCHAR(120) NULL` (vd: `Fiscal Year 2026`)
   - `start_date` `DATE NOT NULL` (mặc định `YYYY-01-01`)
   - `end_date` `DATE NOT NULL` (mặc định `YYYY-12-31`)
   - `status` `ENUM('OPEN', 'SOFT_CLOSED', 'LOCKED') NOT NULL DEFAULT 'OPEN'` (`idx_fiscal_years_status`)
   - `is_default` `TINYINT(1) NOT NULL DEFAULT 0` (`idx_fiscal_years_is_default`)
   - `closed_at` `TIMESTAMP NULL`, `closed_by` `BIGINT UNSIGNED NULL` (`fk_fiscal_years_closed_by`)
   - `locked_at` `TIMESTAMP NULL`, `locked_by` `BIGINT UNSIGNED NULL` (`fk_fiscal_years_locked_by`)
   - `note` `VARCHAR(500) NULL`
   - Audit: `created_by`, `updated_by`, `created_at`, `updated_at`, `deleted_at`

2. **`fiscal_year_rollover_logs`** — Nhật ký & trạng thái checklist chuyển năm theo từng module/chi nhánh:
   - `id` `BIGINT UNSIGNED AUTO_INCREMENT PK`
   - `source_year` `SMALLINT UNSIGNED NOT NULL`
   - `target_year` `SMALLINT UNSIGNED NOT NULL`
   - `module_code` `VARCHAR(50) NOT NULL` (`holidays` | `leave_balances` | `payment_budgets` | `year_close`)
   - `branch_id` `BIGINT UNSIGNED NULL` (`fk_fyrl_branch_id`, `NULL` = toàn hệ thống)
   - `status` `ENUM('COMPLETED', 'PARTIAL', 'FAILED') NOT NULL DEFAULT 'COMPLETED'`
   - `summary_json` `JSON NOT NULL` (vd: `{ createdCount, skippedCount, carriedOverTotal, warnings }`)
   - `actor_user_id` `BIGINT UNSIGNED NULL` (`fk_fyrl_actor_user_id`)
   - `created_at` `TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`
   - Index: `idx_fyrl_target_module (target_year, module_code, branch_id)`

3. **`document_sequences`** — Bộ đếm sinh mã chứng từ theo năm/tháng an toàn concurrency:
   - `id` `BIGINT UNSIGNED AUTO_INCREMENT PK`
   - `doc_type` `VARCHAR(40) NOT NULL` (vd: `LEAVE`, `OT`, `BUSINESS_TRIP`, `PROPOSAL`, `PAYMENT`, `BUDGET`, `IT_REQUEST`, `CAR_BOOKING`)
   - `scope_key` `VARCHAR(40) NOT NULL DEFAULT 'GLOBAL'` (vd: `GLOBAL` hoặc scope code của budget)
   - `period_key` `VARCHAR(16) NOT NULL` (vd: `2026`, `2027`, `202612`, `202701`)
   - `last_seq` `INT UNSIGNED NOT NULL DEFAULT 0`
   - `updated_at` `TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`
   - Unique: `uq_document_sequences_key (doc_type, scope_key, period_key)`

### 3.2. Mở rộng bảng hiện có (Migration 2: `database/migrations/20261208_000030_enhance_multi_year_hrm_and_indexes.sql`)

1. **`leave_request_year_splits`** (bảng mới hỗ trợ đơn nghỉ phép vắt qua 2 năm `31/12 → 02/01`):
   - `id` `BIGINT UNSIGNED AUTO_INCREMENT PK`
   - `leave_request_id` `BIGINT UNSIGNED NOT NULL` (`fk_lrys_leave_request_id`)
   - `leave_balance_id` `BIGINT UNSIGNED NOT NULL` (`fk_lrys_leave_balance_id`)
   - `year` `SMALLINT UNSIGNED NOT NULL`
   - `days` `DECIMAL(5,2) NOT NULL`
   - `created_at` `TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`
   - Unique: `uq_lrys_request_year (leave_request_id, year)`
   - Index: `idx_lrys_balance_year (leave_balance_id, year)`
2. **`leave_balances`** — Thêm cột tùy chọn:
   - `carry_over_expiry_date` `DATE NULL AFTER carried_over_days` (hạn sử dụng phép tồn chuyển năm, `NULL` = không giới hạn trong năm).
3. **`holidays`** — Thêm cột đánh dấu loại lễ để nhân bản sang năm mới chính xác:
   - `calendar_type` `ENUM('SOLAR_FIXED', 'LUNAR_VARIABLE', 'ONE_TIME') NOT NULL DEFAULT 'SOLAR_FIXED' AFTER is_paid`
4. **Composite Indexes tối ưu truy vấn lọc theo năm trên dữ liệu lớn:**
   - `proposals`: `idx_proposals_created_deleted (deleted_at, created_at)`
   - `payment_requests`: `idx_payments_created_deleted (deleted_at, created_at)`
   - `it_requests`: `idx_it_requests_created_deleted (deleted_at, created_at)`
   - `car_bookings`: `idx_car_bookings_start_deleted (deleted_at, start_time)`
   - `projects`: `idx_projects_dates_deleted (deleted_at, start_date, target_end_date)`
   - `room_bookings`: `idx_room_bookings_start_deleted (deleted_at, start_time)`

> **Seed mặc định an toàn:** Migration/Seed tự động khởi tạo bản ghi `fiscal_years` cho năm hiện tại (và năm trước nếu đã có dữ liệu `leave_balances`/`payroll_periods`/`payment_budgets`) với `status = 'OPEN'` và đặt năm hiện tại là `is_default = 1`. Không đụng hoặc mất dữ liệu hiện có.

---

## 4. Nhóm API & Màn hình UI

### 4.1. Nhóm API mới (`/api/v1/core/fiscal-years/*` & Rollover Endpoints)
- `GET /api/v1/core/fiscal-years` — Danh sách các năm làm việc (kèm `defaultYear`, `status`) để nạp vào Topbar & trang quản trị.
- `POST /api/v1/core/fiscal-years` — Mở năm làm việc mới (`year`, `name`, `nameEn`, `startDate`, `endDate`).
- `PATCH /api/v1/core/fiscal-years/[year]` — Cập nhật tên/ghi chú, đặt năm mặc định (`isDefault`), hoặc chuyển trạng thái (`OPEN` ↔ `SOFT_CLOSED` ↔ `LOCKED`, yêu cầu lý do khi mở khóa `LOCKED`).
- `GET /api/v1/core/fiscal-years/[year]/readiness` — Báo cáo kiểm tra sẵn sàng chuyển năm / chốt năm:
  - Đếm số ngày lễ đã thiết lập cho năm `year`.
  - Tỷ lệ nhân sự đang làm việc đã có quỹ phép năm `year`.
  - Số gói ngân sách `ACTIVE` của năm `year`.
  - Danh sách tồn đọng của năm `year - 1` (kỳ lương chưa `PAID`, bảng công chưa `LOCKED`, phiếu duyệt còn `PENDING`, ngân sách cũ chưa `CLOSED`).
- `POST /api/v1/hrm/holidays/rollover` — Nhân bản ngày lễ từ `sourceYear` sang `targetYear` (idempotent, trả về danh sách ngày lễ dương lịch đã tạo + danh sách lễ âm lịch cần HR xác nhận ngày).
- `POST /api/v1/payments/budgets/rollover` — Nhân bản / kết chuyển các gói ngân sách đã chọn từ `sourceYear` sang `targetYear` (hỗ trợ `carryOverRemaining`, `closeSourceBudgets`, ghi sổ cái đầy đủ).
- `GET /api/v1/hrm/payroll/annual-summary` & `GET /api/v1/hrm/payroll/annual-summary/export` — Tổng hợp công/thu nhập/thuế TNCN cả năm và xuất Excel.

### 4.2. Chuẩn hóa tham số `year` trên toàn bộ API hiện có (100% Backward Compatible)
- Toàn bộ endpoint `GET` danh sách, `summary`, `export` của các module **Proposals, Payments, Budgets, IT Requests, Car Booking, Projects, Timesheets, HRM Requests (Leave/OT/Trip), HRM Contracts, HRM Room Bookings, HRM Announcements, Approvals (History), Audit Logs** chấp nhận thêm query optional:
  - `year=2026` (số nguyên `2020..2100`) — lọc dữ liệu thuộc năm đó theo quy tắc của từng tầng.
  - Không truyền `year` hoặc `year=all` — giữ nguyên hành vi hiện tại (trả về tất cả).
- Mở rộng `/api/v1/auth/me` (hoặc `PortalLayout` server loader) trả thêm `fiscalYears[]` và `defaultFiscalYear` để Topbar render ngay không chớp layout.

### 4.3. Giao diện người dùng (UI & Sitemap)
1. **Topbar (`src/layouts/PortalShell.tsx`):**
   - Thêm **Working Year Selector** (icon lịch + dropdown `Năm 2026`, `Năm 2027`, `Tất cả các năm`) nằm cạnh `Branch Selector`.
   - Hiển thị badge nhỏ khi đang xem năm đã `SOFT_CLOSED` (vàng) hoặc `LOCKED` (xám/ổ khóa) để người dùng biết rõ đang ở chế độ xem lịch sử.
2. **Trang mới: Quản trị Năm tài chính & Chuyển năm (`/settings/fiscal-years`):**
   - Danh sách các năm làm việc + trạng thái (`OPEN`, `SOFT_CLOSED`, `LOCKED`) + nút **Mở năm mới**.
   - **Year-End Rollover Wizard (4 bước trực quan):**
     1. Rà soát tồn đọng năm cũ (Payroll chưa chi, Công chưa khóa, Đơn chờ duyệt, Ngân sách chưa đóng).
     2. Nhân bản Ngày lễ sang năm mới (kèm cảnh báo lễ Âm lịch).
     3. Khởi tạo Quỹ phép năm mới (gọi trực tiếp `initializeLeaveBalancesForYear` có tùy chọn thâm niên & kết chuyển phép tồn).
     4. Nhân bản / Kết chuyển Ngân sách sang năm mới.
   - Nhật ký chuyển năm (`fiscal_year_rollover_logs`).
3. **Nâng cấp các màn hình hiện có:**
   - Các trang đã có dropdown năm riêng (`/dashboard`, `/hrm/requests`, `/hrm/payroll`, `/my/requests`, `/my/attendance`, `/my/payslips`, `/services/payments` tab Ngân sách): đồng bộ giá trị khởi tạo & thay đổi với Global `selectedYear` (vẫn cho phép người dùng đổi cục bộ khi cần).
   - Các trang chưa có filter năm (`/services/proposals`, `/services/payments`, `/services/it-requests`, `/services/car-booking`, `/projects`, `/projects/dashboard`, `/projects/timesheets`, `/hrm/contracts`, `/hrm/office/meeting-rooms`, `/hrm/office/announcements`, `/approvals` tab lịch sử, `/settings/audit-logs`): tự động nhận `selectedYear` từ Global Context kèm tùy chọn `Tất cả` và banner thông báo rõ khi đang lọc theo năm.
   - `/hrm/payroll`: thêm tab **Tổng hợp năm (Annual Summary & PIT)** + nút Xuất Excel quyết toán năm.
   - `/hrm/attendance` (tab Ngày lễ): thêm nút **Nhân bản sang năm mới**.
   - `/services/payments` (tab Ngân sách): thêm nút **Kết chuyển sang năm mới**.

---

## 5. Đề xuất Công nghệ, Tái sử dụng (`portable/`) & Chính sách MIT

- **Package mới:** **0 package mới** (`100% MIT`). Tái sử dụng hoàn toàn `dayjs`, `zod`, `exceljs`, `pdfmake`, `@tabler/icons-react`.
- **Tái sử dụng từ `.agents/rules/reusable-registry.md`:**
  - `buildExcelBuffer` (`src/lib/portable/excel-exporter.ts`) cho xuất Excel tổng hợp lương năm.
  - `useActionLock` (`src/lib/portable/use-action-lock.ts`) + `LoadingButton` (`src/components/ui/Loading.tsx`) cho tất cả nút Rollover / Khóa năm chống double-click.
  - `SkeletonTable` / `SkeletonKpiGrid` (`src/components/ui/Skeleton.tsx`) cho trang `/settings/fiscal-years`.
  - `roundCurrency`, `formatVND`, `formatDateVN`, `countWorkingDays`, `parsePaginationParams`.
- **Module mới cần tách vào `src/lib/portable/` (đạt 5 tiêu chí Zero Business Coupling):**
  - `src/lib/portable/fiscal-year-utils.ts`:
    - `getFiscalYearBounds(year, startMonth = 1)`: trả về `{ startDate, endDate, startTimestamp, endTimestamp }`.
    - `parseOptionalYearParam(raw)`: validate và chuẩn hóa tham số `year` (`number | null`).
    - `splitDateRangeByYear(startDate, endDate)`: tách khoảng ngày vắt nhiều năm thành từng đoạn `{ year, startDate, endDate }[]` (dùng cho đơn nghỉ phép xuyên năm, dự án, hợp đồng).
    - `doesRangeOverlapYear(startDate, endDate, year)`: kiểm tra dự án/hợp đồng có giao với năm `year` không.
    - `canMutateInFiscalYearStatus(status, isPrivilegedActor)`: đánh giá quyền ghi theo trạng thái `OPEN | SOFT_CLOSED | LOCKED`.
    - `shiftIsoDateByYears(isoDate, deltaYears)`: dịch ngày dương lịch an toàn (xử lý cả `29/02` năm nhuận → `28/02`).

---

## 6. Lộ trình Triển khai (Roadmap — Chia thành 6 Task độc lập)

Để đảm bảo an toàn tuyệt đối, dễ review, dễ test và **0 hồi quy** trên 189 Master Test Cases & 332 Vitest tests hiện có, triển khai tuần tự theo 6 Task (mỗi Task đi qua đủ quy trình 6 Phases của `AGENTS.md`):

| Thứ tự | Mã Task | Tên Task | Phạm vi chính | Regression TC_IDs cần đối soát |
| :-: | :--- | :--- | :--- | :--- |
| **1** | `TASK-MY-01` | **Nền tảng Năm tài chính (`fiscal_years`), `portable/fiscal-year-utils` & `document_sequences`** | - Migration `000029` (`fiscal_years`, `fiscal_year_rollover_logs`, `document_sequences`).<br>- Tạo `src/lib/portable/fiscal-year-utils.ts` + unit tests.<br>- Backend module `src/modules/fiscal-years/` + API `/api/v1/core/fiscal-years/*` + quyền RBAC.<br>- Global Working Year Selector trên `PortalShell` & `PortalAuthContext`.<br>- Màn hình `/settings/fiscal-years` (quản lý năm, trạng thái, Readiness Checklist). | `TC-CORE-001`..`TC-CORE-015`, `TC-UXUI-001`..`TC-UXUI-009` |
| **2** | `TASK-MY-02` | **HRM Đa năm — Nghỉ phép xuyên năm, Nhân bản Ngày lễ & Khóa Công/Lương** | - Migration `000030` (`leave_request_year_splits`, `carry_over_expiry_date`, `holidays.calendar_type`, composite indexes).<br>- Xử lý đơn nghỉ phép vắt qua 2 năm trong `leave-requests.service.ts` & `leave-approval-hook.ts`.<br>- API + UI Nhân bản Ngày lễ (`holidays/rollover`) & cảnh báo tính công đầu năm.<br>- Kiểm tra khóa năm `LOCKED`/`SOFT_CLOSED` ở Attendance Summaries & Payroll.<br>- Báo cáo Tổng hợp Thu nhập & Thuế TNCN cả năm (`/hrm/payroll` + Export Excel). | `TC-HRM-001`..`TC-HRM-063`, `TC-RBAC-010` |
| **3** | `TASK-MY-03` | **Payments & Budgets Đa năm — Kết chuyển Ngân sách & Dùng tiếp Quỹ năm cũ** | - API + UI Budget Rollover (`payments/budgets/rollover`) có tùy chọn kết chuyển số dư & đóng gói cũ hoặc giữ `ACTIVE`.<br>- Hỗ trợ chọn & chi tiêu tiếp từ gói ngân sách năm trước còn `ACTIVE` và còn số dư trong `listActiveBudgetOptions` & `budget-ledger.service.ts` (hiển thị nhãn `FY {year}`, không khóa cứng theo `fiscal_years.LOCKED`).<br>- Thêm filter `year` (optional) cho `proposals` & `payments` (list, summary, export) + đồng bộ UI với `selectedYear`. | `TC-PAY-001`..`TC-PAY-015`, `TC-PROP-001`..`TC-PROP-008`, `TC-RBAC-005` |
| **4** | `TASK-MY-04` | **Projects, IT Requests, Car Booking & Office Đa năm** | - `projects`: filter `year` theo **overlap** (dự án vắt năm không bị ẩn); `projects/dashboard` & `timesheets` theo năm; `/my/tasks` giữ task chưa xong xuyên năm.<br>- `it-requests` & `car-booking`: thêm filter `year` cho list, summary, maintenance logs & export.<br>- `hrm/contracts`, `meeting-rooms`, `announcements`: thêm filter `year` phù hợp.<br>- Gỡ toàn bộ hardcode `2026` trong constants/templates. | `TC-PM-001`..`TC-PM-019`, `TC-ITR-001`..`TC-ITR-008`, `TC-CAR-001`..`TC-CAR-007` |
| **5** | `TASK-MY-05` | **Approvals, Audit Logs & Chuẩn hóa Document Sequences toàn hệ thống** | - `approvals`: tab chờ duyệt luôn xuyên năm; tab lịch sử lọc theo `year`.<br>- `audit_logs` & `entity_versions`: thêm bộ lọc nhanh theo `year`.<br>- Chuyển các code generator sang `document_sequences` an toàn transaction/concurrency (reset sạch khi sang năm mới).<br>- Hoàn thiện **Year-End Rollover Wizard 4 bước** tích hợp trên `/settings/fiscal-years`. | `TC-RBAC-004`, `TC-CORE-030`..`TC-CORE-056` |
| **6** | `TASK-MY-06` | **Kiểm thử Chuyển năm Toàn diện (Time-Travel Multi-Year Test Suite & i18n Audit)** | - Bộ integration/unit test giả lập chuyển từ `2026-12-31` sang `2027-01-01` & `2028-02-29` (năm nhuận) cho tất cả 13 module.<br>- Kiểm tra đơn nghỉ vắt năm, giải ngân hóa đơn vắt năm, dự án vắt năm, sinh mã năm mới, khóa sổ năm cũ.<br>- Full `typecheck`, `lint`, `i18n.test.ts`, `vitest`, `next build` và đồng bộ `master-testcases.xlsx`. | Toàn bộ 189 Master Test Cases + Multi-Year Test Cases mới |

---

## 7. Quyết định Chính sách Đã Chốt (`APPROVED — 2026-12-08`)

1. **Chuẩn năm tài chính:** **Năm dương lịch (`01/01 – 31/12`)** cho mọi năm làm việc `FY{YYYY}`.
2. **Đơn nghỉ phép vắt qua giao thừa (`31/12 → 02/01`):** **Phương án A** — Tự động tách phân bổ số ngày và trừ/hoàn quỹ phép đồng thời trên cả 2 năm thông qua bảng `leave_request_year_splits`.
3. **Phạm vi khóa sổ năm (`SOFT_CLOSED` / `LOCKED`):**
   - Áp dụng khóa ghi theo trạng thái năm cho nhóm **HRM theo kỳ** (Bảng công, Kỳ lương, Phiếu lương, Quỹ phép, Đơn nghỉ phép).
   - **Ngân sách (`payment_budgets`), Đề xuất (`proposals`) & Thanh toán (`payment_requests`) KHÔNG bị khóa tự động theo năm:** người dùng vẫn được phép dùng tiếp các gói ngân sách của năm trước nếu gói đó đang `ACTIVE` và còn số dư thừa; việc dừng dùng gói ngân sách cũ do Kế toán/Quản trị chủ động chuyển trạng thái `FROZEN`/`CLOSED` hoặc kết chuyển qua Budget Rollover.
