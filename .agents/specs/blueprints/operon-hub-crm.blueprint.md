---
blueprint_id: BP-OPERON-HUB-CRM-01
task_id: TASK-20261209-01
phase: Phase 3 (Commercial & Customer Operations)
module: crm
status: APPROVED
created_at: 2026-12-09
approved_at: 2026-12-09
stack: Next.js 16 (App Router) + React 19 + TypeScript 5.8 + MySQL 8+ (utf8mb4) + Kysely
tenancy: Single-Tenant Multi-Branch (kế thừa Core Operon Hub & user_branch_access)
multi_year: Tuân thủ 3 Tầng Dữ liệu Đa Năm (fiscal_years + document_sequences)
i18n: 100% Bilingual VI / EN (bao gồm cột name_en cho master data & đạt AST Audit tests/unit/i18n.test.ts)
mit_policy: 100% MIT (0 package mới — tái sử dụng @dnd-kit/*, recharts, exceljs, pdfmake, dayjs, zod, @tabler/icons-react)
scope: Full SME CRM Module (Dashboard & Targets, Leads & Conversion, Accounts 360 & Contacts, Multi-Pipeline Deals Kanban, Product Catalog & Quotations with Discount Approval, Contracts & Payment Milestones, Activities & Post-Sales Support Tickets SLA, Reports & Export)
---

# System Blueprint: Operon Hub — Module Quan hệ Khách hàng (`crm`)

> **Single Source of Truth (Kiến trúc tổng thể):** Thiết kế nghiệp vụ, dữ liệu, API, giao diện UX, luồng vận hành và bảo mật cho phân hệ **Quan hệ Khách hàng (CRM — `crm`)** trên **Operon Hub**.
> Phân hệ cắm trực tiếp vào slot `crm` đã chuẩn bị sẵn trong `src/modules/registry.ts` & `src/layouts/portal-navigation.ts`, tái sử dụng tối đa lõi **Core Platform** (`Auth & RBAC`, `Multi-Branch Isolation`, `Universal Approval Engine`, `Fiscal Years & Document Sequences`, `Notifications`, `Tamper-Evident Audit & Entity Versions`, `I18n VI/EN`, `Excel/PDF Exporter`) và liên thông tự nhiên với **HRM**, **Projects**, và **Finance/Payments** mà **không làm ảnh hưởng các module đang chạy**.

---

## 1. Tổng quan Nghiệp vụ, Phân quyền & Bảo mật Chuẩn Dự án (Actors, RBAC & Security)

### 1.1. Nguyên tắc Kiến trúc & Tích hợp Hệ sinh thái Operon Hub
- **Định danh Phân hệ:** `code: 'crm'`, `basePath: '/crm'`, prefix API `/api/v1/crm/*`, kích hoạt trạng thái `status: 'ACTIVE'` trong `src/modules/registry.ts` (thay cho `COMING_SOON`).
- **Phân tách độc lập B2B & B2C (`customer_segment: 'B2B' | 'B2C'`):** Toàn bộ phân hệ CRM vận hành theo 2 luồng độc lập — **B2B (Khách hàng Doanh nghiệp)** (MST, công ty mẹ–con, đa người liên hệ theo vai trò mua hàng, quy trình đàm phán/hợp đồng nhiều đợt, bàn giao Projects) và **B2C (Khách hàng Cá nhân)** (form tối giản siêu nhanh, tự đồng bộ thông tin cá nhân/Zalo/SĐT, pipeline chốt nhanh ít bước, báo giá/gói dịch vụ gọn). Mọi màn hình chính đều có bộ chuyển phân khúc độc lập (`B2B` | `B2C`, riêng Dashboard có thêm chế độ `Tổng hợp`).
- **Chính sách Ngưỡng duyệt Linh hoạt (`crm_approval_policies`):** Không hardcode tỷ lệ chiết khấu hay giá trị duyệt. Quản trị viên tự cấu hình nhiều quy tắc theo từng trường hợp (`policy_type`, `customer_segment`, `branch_id`, `product_category`, khoảng `% chiết khấu`, khoảng `giá trị`, thứ tự ưu tiên) ánh xạ sang hành động `AUTO_APPROVE` / `REQUIRE_APPROVAL` (gắn `workflow_request_type` của Core Approval Engine) / `BLOCK`.
- **Tích hợp 2 chiều không nhân bản lõi (Zero Core Duplication):**
  - **Core Universal Approval Engine (`src/modules/approvals/`):** Đăng ký 2 hook mới trong `register-module-hooks.ts`:
    - `CRM_QUOTE`: Phê duyệt Báo giá khi tỷ lệ chiết khấu vượt hạn mức hoặc tổng giá trị vượt ngưỡng (khớp sẵn hợp đồng kiểm thử tại `tests/architecture/system-regression-crm-readiness.test.ts`).
    - `CRM_CONTRACT`: Phê duyệt Hợp đồng kinh doanh trước khi ban hành/ký kết (theo ngưỡng giá trị hoặc điều khoản đặc biệt).
  - **Core Audit Logs & Entity Versions (`src/modules/audit/`):** Tích hợp chuỗi băm toàn vẹn SHA-256 (`captureEntityVersion`) cho 4 thực thể trọng yếu: `crm_accounts`, `crm_deals`, `crm_quotes`, `crm_contracts`, và đăng ký kiểm tra chống IDOR trong `entity-version-access.service.ts`.
  - **Core Fiscal Years & Document Sequences (`src/modules/fiscal-years/`):** Sinh mã chứng từ an toàn concurrency qua `nextDocumentSequence` (`LD-YYYY-0001`, `KH-YYYY-0001`, `CH-YYYY-0001`, `BG-YYYY-0001`, `HDKD-YYYY-0001`, `CS-YYYYMM-0001`); phân loại dữ liệu theo đúng **3 Tầng Đa Năm** (Master xuyên năm / Sales Targets theo `fiscal_year` / Giao dịch lọc `year` optional, Deal & Hợp đồng đang mở luôn xuyên năm).
  - **Core Notifications (`src/modules/notifications/`):** Thông báo in-app khi được giao Lead/Deal/Ticket, sắp đến lịch gọi/họp, Deal "nguội" quá hạn, Báo giá/Hợp đồng được duyệt/từ chối, Hợp đồng sắp hết hạn (60/30/7 ngày), hoặc Ticket sắp vi phạm SLA.
  - **Liên kết sang Projects (`projects`):** Hỗ trợ nút **"Khởi tạo Dự án Triển khai"** 1-click từ Deal `WON` hoặc Hợp đồng `ACTIVE` (tự điền tên, khách hàng, mốc thời gian, chọn Project Template có sẵn, gắn khóa ngoại `crm_contract_id` / `crm_account_id` optional).
  - **Liên kết sang HRM (`employees`):** Lấy danh sách nhân sự kinh doanh/CSKH và cơ cấu phòng ban/chi nhánh thông qua `PeoplePicker` (`/api/v1/core/people/lookup`) — không tạo bảng nhân viên riêng.

### 1.2. Vai trò Chuyên biệt & Bảo toàn 8 System Roles Cốt lõi
> **Yêu cầu bất biến (`tests/architecture/system-regression-crm-readiness.test.ts`):** Giữ nguyên toàn bộ 8 vai trò lõi (`SUPER_ADMIN`, `EXECUTIVE`, `HR_MANAGER`, `HR_STAFF`, `PAYROLL_ACCOUNTANT`, `ADMIN_OPS`, `DEPT_MANAGER`, `EMPLOYEE`) và **tuyệt đối KHÔNG cấp quyền quản trị hay xem dữ liệu nhạy cảm CRM cho `EMPLOYEE` mặc định**.

Bổ sung **4 vai trò nghiệp vụ CRM** vào `database/seed-core.ts`:

| Mã Role | Tên tiếng Việt | English Name | Data Scope mặc định | Trách nhiệm chính |
| :--- | :--- | :--- | :---: | :--- |
| `SALES_DIRECTOR` | Giám đốc Kinh doanh | Sales Director | `ALL` | Quản trị toàn diện CRM mọi chi nhánh, cấu hình pipeline/danh mục, duyệt chiết khấu & hợp đồng cấp cao, đặt mục tiêu doanh số, xuất báo cáo |
| `SALES_MANAGER` | Trưởng phòng Kinh doanh | Sales Manager | `DEPARTMENT` *(hoặc `BRANCH`)* | Quản lý đội ngũ sales trong phòng/chi nhánh, phân bổ/chuyển nhượng Lead & Account, duyệt chiết khấu cấp 1, theo dõi dự báo & KPI nhóm |
| `SALES_REP` | Chuyên viên Kinh doanh | Sales Representative | `OWN` | Vận hành Lead, Account, Contact, Deal, Báo giá, Hợp đồng và Hoạt động do mình phụ trách hoặc tham gia phối hợp (`crm_deal_members`) |
| `CS_SPECIALIST` | Chuyên viên CSKH | Customer Success Specialist | `BRANCH` | Quản lý Ticket hỗ trợ/khiếu nại theo SLA, ghi nhận tương tác chăm sóc sau bán hàng, xem hồ sơ Account/Contract cơ bản trong chi nhánh |

### 1.3. Danh mục Quyền hạn Hệ thống (`permissions` prefix `crm.*`)

| Mã Permission | Tên tiếng Việt | English Name | Vai trò mặc định |
| :--- | :--- | :--- | :--- |
| `crm.dashboard.read` | Xem tổng quan & báo cáo kinh doanh CRM | View CRM dashboard & sales analytics | `SUPER_ADMIN`, `EXECUTIVE`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP`, `CS_SPECIALIST`, `FINANCE_ACCOUNTANT` |
| `crm.leads.read` | Xem danh sách & chi tiết Lead trong phạm vi | View leads within scope | `SUPER_ADMIN`, `EXECUTIVE`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP` |
| `crm.leads.write` | Tạo, cập nhật, phân loại & chuyển đổi Lead | Create, update, qualify & convert leads | `SUPER_ADMIN`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP` |
| `crm.leads.assign` | Phân bổ, chuyển nhượng & gán tự động Lead | Assign, reassign & auto-route leads | `SUPER_ADMIN`, `SALES_DIRECTOR`, `SALES_MANAGER` |
| `crm.leads.delete` | Xóa mềm (lưu trữ) Lead | Archive / soft-delete leads | `SUPER_ADMIN`, `SALES_DIRECTOR`, `SALES_MANAGER` |
| `crm.accounts.read` | Xem hồ sơ Khách hàng 360° & Người liên hệ | View customer accounts 360 & contacts | `SUPER_ADMIN`, `EXECUTIVE`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP`, `CS_SPECIALIST`, `FINANCE_ACCOUNTANT`, `PMO_MANAGER` |
| `crm.accounts.write` | Tạo & cập nhật Khách hàng, Người liên hệ | Create & update accounts and contacts | `SUPER_ADMIN`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP` |
| `crm.accounts.manage` | Chuyển nhượng chủ sở hữu, gộp trùng & xóa mềm Khách hàng | Reassign owner, merge duplicates & archive accounts | `SUPER_ADMIN`, `SALES_DIRECTOR`, `SALES_MANAGER` |
| `crm.deals.read` | Xem Pipeline & Cơ hội bán hàng trong phạm vi | View sales pipelines & deals within scope | `SUPER_ADMIN`, `EXECUTIVE`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP`, `PMO_MANAGER` |
| `crm.deals.write` | Tạo, sửa, kéo-thả giai đoạn & đóng Cơ hội | Create, edit, move stage & close deals | `SUPER_ADMIN`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP` |
| `crm.deals.manage` | Chuyển nhượng Owner, mở lại Deal đã đóng & xóa mềm | Reassign deal owner, reopen closed deals & archive | `SUPER_ADMIN`, `SALES_DIRECTOR`, `SALES_MANAGER` |
| `crm.products.read` | Xem danh mục sản phẩm/dịch vụ & bảng giá | View product/service catalog & price list | `SUPER_ADMIN`, `EXECUTIVE`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP`, `FINANCE_ACCOUNTANT` |
| `crm.products.manage` | Quản trị danh mục sản phẩm, giá niêm yết & giá vốn | Manage product catalog, list prices & cost prices | `SUPER_ADMIN`, `SALES_DIRECTOR`, `FINANCE_ACCOUNTANT` |
| `crm.quotes.read` | Xem báo giá & phiên bản báo giá trong phạm vi | View quotations & quote versions within scope | `SUPER_ADMIN`, `EXECUTIVE`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP`, `FINANCE_ACCOUNTANT` |
| `crm.quotes.write` | Tạo, chỉnh sửa, nhân bản phiên bản & gửi duyệt Báo giá | Create, edit, version & submit quotations | `SUPER_ADMIN`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP` |
| `crm.quotes.view_margin` | Xem giá vốn & biên lợi nhuận gộp trên Báo giá/Sản phẩm | View cost price & gross margin on quotes/products | `SUPER_ADMIN`, `EXECUTIVE`, `SALES_DIRECTOR`, `SALES_MANAGER`, `FINANCE_ACCOUNTANT` |
| `crm.contracts.read` | Xem Hợp đồng kinh doanh & đợt thanh toán | View commercial contracts & payment milestones | `SUPER_ADMIN`, `EXECUTIVE`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP`, `CS_SPECIALIST`, `FINANCE_ACCOUNTANT`, `PMO_MANAGER` |
| `crm.contracts.write` | Tạo, chỉnh sửa & gửi duyệt Hợp đồng kinh doanh | Create, edit & submit commercial contracts | `SUPER_ADMIN`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP` |
| `crm.contracts.billing` | Ghi nhận xuất hóa đơn & xác nhận thu tiền đợt thanh toán | Record invoicing & confirm milestone payment collection | `SUPER_ADMIN`, `EXECUTIVE`, `FINANCE_ACCOUNTANT`, `SALES_DIRECTOR` |
| `crm.contracts.manage` | Gia hạn, thanh lý, hủy & xóa mềm Hợp đồng | Renew, terminate, cancel & archive contracts | `SUPER_ADMIN`, `EXECUTIVE`, `SALES_DIRECTOR`, `SALES_MANAGER` |
| `crm.activities.read` | Xem lịch sử chăm sóc, cuộc gọi & lịch hẹn | View CRM activities, calls & schedules | `SUPER_ADMIN`, `EXECUTIVE`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP`, `CS_SPECIALIST` |
| `crm.activities.write` | Ghi nhận hoạt động, ghi chú & hoàn tất nhắc việc | Log activities, notes & complete reminders | `SUPER_ADMIN`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP`, `CS_SPECIALIST` |
| `crm.tickets.read` | Xem Ticket hỗ trợ & khiếu nại khách hàng | View customer support tickets | `SUPER_ADMIN`, `EXECUTIVE`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP`, `CS_SPECIALIST` |
| `crm.tickets.write` | Tạo & cập nhật Ticket hỗ trợ khách hàng | Create & update customer support tickets | `SUPER_ADMIN`, `SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP`, `CS_SPECIALIST` |
| `crm.tickets.manage` | Điều phối phân công, tạm dừng SLA & đóng Ticket | Dispatch, pause SLA & close customer tickets | `SUPER_ADMIN`, `SALES_DIRECTOR`, `SALES_MANAGER`, `CS_SPECIALIST` |
| `crm.targets.manage` | Thiết lập mục tiêu doanh số theo năm/quý/tháng | Manage sales targets by year/quarter/month | `SUPER_ADMIN`, `EXECUTIVE`, `SALES_DIRECTOR`, `SALES_MANAGER` |
| `crm.settings.manage` | Cấu hình Pipeline, giai đoạn, nguồn Lead, lý do thua & ngưỡng chiết khấu | Configure pipelines, stages, lead sources, lost reasons & discount rules | `SUPER_ADMIN`, `SALES_DIRECTOR` |
| `crm.import` | Import hàng loạt Lead / Khách hàng từ Excel | Bulk import leads / accounts from Excel | `SUPER_ADMIN`, `SALES_DIRECTOR`, `SALES_MANAGER` |
| `crm.export` | Xuất danh sách & báo cáo CRM ra Excel / PDF | Export CRM lists & reports to Excel / PDF | `SUPER_ADMIN`, `EXECUTIVE`, `SALES_DIRECTOR`, `SALES_MANAGER`, `FINANCE_ACCOUNTANT` *(KHÔNG cấp mặc định cho `SALES_REP` để chống thất thoát data)* |

### 1.4. Tiêu chuẩn Bảo mật Dữ liệu & Chống Thất thoát (CRM Security Matrix)

| Lớp bảo mật | Cơ chế bắt buộc áp dụng (Khớp chuẩn Operon Hub) |
| :--- | :--- |
| **1. Multi-Branch Isolation & Anti-IDOR** | Mọi truy vấn đọc/ghi đều áp dụng `getBranchScopeIds(auth)` và `assertBranchAccess(auth, row.branch_id)`. Khi người dùng gọi ID thuộc chi nhánh khác hoặc ngoài Data Scope → trả về **`404 NOT_FOUND`** (không trả `403`) để không lộ sự tồn tại của bản ghi khách hàng. |
| **2. Row-Level Data Scope** | - `ALL`: Toàn bộ bản ghi thuộc các chi nhánh trong `auth.branchIds` (hoặc tất cả nếu `hasAllBranches`).<br>- `BRANCH`: Toàn bộ bản ghi trong chi nhánh được phân công.<br>- `DEPARTMENT`: Bản ghi thuộc phòng ban quản lý (gồm phòng ban con qua `collectDescendantIds`) + bản ghi mình là Owner / Deal Member / Assignee / Approver.<br>- `OWN`: Chỉ bản ghi mà mình là `owner_user_id`, `created_by`, `assigned_to_user_id`, thành viên trong `crm_deal_members`, hoặc người duyệt hiện tại. |
| **3. Anti-Data-Exfiltration (Chống rút ruột danh bạ)** | - Tách riêng `crm.export`: mặc định **KHÔNG cấp** cho `SALES_REP` và `CS_SPECIALIST`.<br>- Giới hạn kích thước trang (`limit <= 100`) trên mọi API danh sách; cấm endpoint dump không phân trang.<br>- Mọi thao tác Export Excel / Export PDF đều bắt buộc ghi `audit_logs` kèm `filter_snapshot`, `row_count`, `ip_address`.<br>- Chống **Excel Formula Injection**: trung hòa mọi ô chuỗi bắt đầu bằng `=`, `+`, `-`, `@`, `\t`, `\r` trước khi ghi file `.xlsx`. |
| **4. Field-Level Security (Ẩn dữ liệu nhạy cảm ở tầng DTO)** | - `cost_price`, `total_cost`, `gross_margin_amount`, `gross_margin_percent` chỉ xuất hiện trong JSON response khi người dùng có `crm.quotes.view_margin`; loại bỏ hoàn toàn khỏi response DTO với các vai trò khác.<br>- Tùy chọn hệ thống `mask_unowned_contact_pii` (mặc định bật cho truy cập liên phòng ban): che một phần SĐT/Email (`090***6789`, `ng***@company.vn`) nếu người xem không phải Owner/Manager/CSKH trực tiếp phụ trách. |
| **5. Upload & Storage An toàn** | Lưu tệp đính kèm hợp đồng/báo giá/tài liệu khách hàng tại `uploads/crm/{entity_type}/{YYYY}/{MM}/{uuid}.{ext}` ngoài webroot; kiểm tra whitelist MIME + magic bytes (`pdf`, `docx`, `xlsx`, `pptx`, `png`, `jpg`, `webp`), giới hạn `15MB`/tệp, lưu `checksum_sha256`, tải về duy nhất qua Route Handler có `withAuth` + `assertBranchAccess` + `X-Content-Type-Options: nosniff`. |
| **6. Concurrency, Integrity & Zero Hard-Delete** | - 100% SQL dùng Kysely Parameterized Query, cấm `SELECT *`, cấm nối chuỗi.<br>- **Optimistic Locking (`version`)** trên `crm_leads`, `crm_accounts`, `crm_deals`, `crm_quotes`, `crm_contracts` (trả `409 VERSION_CONFLICT` khi ghi đè đồng thời).<br>- **Tamper-Evident Hash Chain (`entity_versions`)** cho `crm_accounts`, `crm_deals`, `crm_quotes`, `crm_contracts`.<br>- **No Hard-Delete:** Chỉ xóa mềm (`deleted_at`); chặn xóa mềm Account nếu đang có Deal mở hoặc Hợp đồng `ACTIVE`; chặn sửa Báo giá đã `APPROVED`/`ACCEPTED` (phải tạo phiên bản mới). |

---

## 2. Danh sách Phân hệ Con (8 Sub-modules) & Luồng Vận hành Chuẩn CRM

### 2.1. Chi tiết 8 Sub-modules Nghiệp vụ

1. **Sub-module 1 — Tổng quan Kinh doanh & Mục tiêu (`Dashboard & Sales Targets`):**
   - KPI tổng hợp theo `selectedYear`, kỳ (Tháng/Quý/Năm), `branchId` và Data Scope:
     - **Open Pipeline Value** & **Weighted Forecast** (`Σ deal.amount × stage.win_probability / 100`).
     - **Closed Won Revenue** vs **Sales Target** (% hoàn thành kế hoạch).
     - **Lead Conversion Rate (%)**, **Deal Win Rate (%)**, **Average Deal Size**, **Average Sales Cycle (ngày)**.
     - Cảnh báo vận hành ngay trên Dashboard: **My Today Activities** (lịch gọi/họp hôm nay & quá hạn), **Rotting Deals** (deal không có tương tác quá `stage.rotting_days`), **Expiring Contracts** (sắp hết hạn trong 30/60 ngày), **Expiring Quotes** (báo giá sắp hết hiệu lực).
   - Biểu đồ trực quan (`recharts`): Sales Funnel theo giai đoạn, Biểu đồ Doanh thu thực tế vs Mục tiêu 12 tháng, Phân tích hiệu quả Nguồn Lead, Phân tích Lý do Thua Deal (Win/Loss Analysis), Bảng xếp hạng Kinh doanh (Leaderboard theo Data Scope).
   - Quản trị **Mục tiêu Doanh số (`crm_sales_targets`)** theo Năm tài chính (`fiscal_year`), hỗ trợ gán theo Công ty / Chi nhánh / Phòng ban / Nhân viên và nhân bản sang năm mới.

2. **Sub-module 2 — Khách hàng Tiềm năng (`Leads & Qualification`):**
   - Thu nhận Lead từ nhiều nguồn (Website, Facebook, Zalo OA, Giới thiệu, Sự kiện, Cold Call, Đối tác...) kèm phân loại nhiệt độ (`COLD` / `WARM` / `HOT`) và **Lead Score tự động (`0..100`)**.
   - **Phát hiện trùng lặp theo thời gian thực (Duplicate Guard):** Chuẩn hóa SĐT VN (`+84` / `84` / `0` → `0xxxxxxxxx`), Email (lowercase), và MST; cảnh báo ngay khi trùng Lead đang mở hoặc Contact/Account đã tồn tại.
   - **Phân bổ Lead (Assignment):** Gán thủ công qua `PeoplePicker` hoặc chia tự động **Round-Robin** theo chi nhánh/đội nhóm có ghi nhận lịch sử phân bổ.
   - **Vòng đời Lead:** `NEW` → `CONTACTED` → `QUALIFIED` → `CONVERTED` (chỉ đọc) hoặc `DISQUALIFIED` (bắt buộc nhập lý do).
   - **Chuyển đổi 1-Click (`Convert Lead Wizard`):** Trong **1 transaction nguyên tử**, tạo mới (hoặc liên kết vào) `crm_accounts` + `crm_contacts` + (tùy chọn) `crm_deals`, đồng thời tự động chuyển toàn bộ `crm_activities` từ Lead sang Account/Deal để lịch sử chăm sóc không bị đứt đoạn.
   - **Import Excel an toàn:** Tải file mẫu `.xlsx`, upload kiểm tra trước (Preview) phát hiện dòng lỗi & dòng trùng lặp trước khi bấm xác nhận nhập.

3. **Sub-module 3 — Hồ sơ Khách hàng 360° (`Accounts & Contacts`):**
   - **Khách hàng (`crm_accounts`):** Hỗ trợ `CORPORATE` (MST, ngành nghề, quy mô nhân sự, doanh thu ước tính, website, địa chỉ xuất hóa đơn, địa chỉ giao hàng, công ty mẹ `parent_account_id` dựng cây bằng `tree-utils.ts`) và `INDIVIDUAL`. Phân hạng `STANDARD` / `SILVER` / `GOLD` / `VIP` / `STRATEGIC` và trạng thái `PROSPECT` / `ACTIVE` / `AT_RISK` / `INACTIVE` / `BLACKLISTED`.
   - **Người liên hệ (`crm_contacts`):** Đa liên hệ cho mỗi Account, phân rõ vai trò ra quyết định (`DECISION_MAKER`, `CHAMPION`, `INFLUENCER`, `TECHNICAL_EVALUATOR`, `FINANCE_BUYER`, `END_USER`), đánh dấu `is_primary`, hỗ trợ lưu SĐT, Email, Zalo, Chức danh, Ngày sinh, trạng thái `do_not_contact`.
   - **Màn hình Hồ sơ Khách hàng 360° (`/crm/accounts/[id]`):** Gom toàn bộ bối cảnh khách hàng trên 1 màn hình 3 cột — Thông tin định danh & Thao tác nhanh (trái), Dòng thời gian hợp nhất + các Tab liên kết (giữa), Thẻ sức khỏe khách hàng & Tài chính LTV / Pipeline / Công nợ / Ticket (phải).
   - **Chuyển nhượng Owner an toàn:** Cho phép Sales Manager chuyển giao toàn bộ Account (kèm tùy chọn chuyển luôn Deal đang mở & Activity chưa xong) sang nhân sự mới khi nhân viên nghỉ việc/điều chuyển, ghi đầy đủ `audit_logs`.

4. **Sub-module 4 — Phễu Bán hàng & Cơ hội (`Sales Pipelines & Deals`):**
   - **Đa Pipeline cấu hình được (`crm_pipelines`, `crm_pipeline_stages`):** Mặc định seed 2 pipeline chuẩn:
     1. *Quy trình Bán hàng B2B Chuẩn:* Tiếp nhận (`10%`) → Khảo sát nhu cầu (`25%`) → Gửi giải pháp & Báo giá (`50%`) → Đàm phán & Chốt điều khoản (`80%`) → Thắng / Ký kết (`100%`, `WON`) | Thua (`0%`, `LOST`).
     2. *Quy trình Gia hạn & Mở rộng (Renewal / Upsell):* Đánh giá sử dụng (`30%`) → Đề xuất gia hạn (`60%`) → Đàm phán (`85%`) → Gia hạn thành công (`100%`, `WON`) | Không gia hạn (`0%`, `LOST`).
   - **Kanban kéo-thả mượt mà (`@dnd-kit` + `fractional-rank.ts`):**
     - Kéo card giữa các cột và sắp xếp thứ tự O(1) bằng `sort_rank` (LexoRank).
     - Hiển thị trên tiêu đề mỗi cột: Số lượng Deal, Tổng giá trị thô, Tổng giá trị dự báo có trọng số.
     - Tự động đánh dấu **Rotting Badge** khi Deal đứng yên quá `stage.rotting_days` không có tương tác.
     - Kéo vào cột `WON` bật modal chốt giá trị thực tế, ngày chốt, chọn tạo ngay Hợp đồng hoặc giữ trạng thái `WON`.
     - Kéo vào cột `LOST` **bắt buộc chọn Lý do thua (`lost_reason_id`)** + ghi chú đối thủ cạnh tranh (nếu có).
   - **Chuyển đổi tức thì Kanban ↔ Danh sách (Table View):** Hỗ trợ lọc nhanh, sắp xếp, tổng cộng chân bảng.
   - **Phối hợp bán hàng (`crm_deal_members`):** Thêm đồng sở hữu (`CO_SELLER`), kỹ thuật tiền bán hàng (`PRESALES`), người theo dõi (`VIEWER`) để làm việc nhóm trên các Deal lớn mà không lộ các Deal khác.

5. **Sub-module 5 — Danh mục Sản phẩm & Báo giá (`Products & Quotations`):**
   - **Danh mục Sản phẩm/Dịch vụ (`crm_products`):** Mã SKU duy nhất, tên song ngữ (`name`, `name_en`), nhóm hàng, loại tính phí (`ONE_TIME` / `MONTHLY` / `YEARLY`), đơn vị tính, giá niêm yết (`unit_price DECIMAL(18,2)`), thuế VAT mặc định (`0/5/8/10%`), giá vốn (`cost_price` bảo vệ bởi `crm.quotes.view_margin`), trạng thái hoạt động.
   - **Báo giá (`crm_quotes`, `crm_quote_items`):**
     - Sinh mã `BG-YYYY-0001`, gắn với Account + Contact + Deal (tùy chọn).
     - Bảng dòng hàng động: chọn từ Catalog hoặc dòng tự do, chiết khấu theo dòng (`discount_percent`) và chiết khấu tổng đơn, tự tính Tạm tính, Tổng chiết khấu, VAT từng mức, Tổng cộng thanh toán, và đọc số tiền bằng chữ VI/EN.
     - **Kiểm soát Chiết khấu & Phê duyệt (`CRM_QUOTE`):**
       - Chiết khấu tổng hiệu dụng `<= 10%` và giá trị `< 200.000.000 ₫` → Tự động đủ điều kiện phát hành (hoặc duyệt 1 cấp theo cấu hình).
       - Chiết khấu `> 10%` đến `<= 20%` → Bắt buộc gửi duyệt 1 cấp (`SALES_MANAGER`).
       - Chiết khấu `> 20%` hoặc tổng giá trị `>= 200.000.000 ₫` → Bắt buộc gửi duyệt 2 cấp (`SALES_MANAGER` → `SALES_DIRECTOR` / `EXECUTIVE`).
     - **Quản lý Phiên bản Báo giá (`quote_group_code`, `version_no`):** Khi báo giá đã gửi (`SENT`/`REJECTED`/`EXPIRED`) cần sửa giá, bấm **"Tạo phiên bản v(N+1)"** — hệ thống nhân bản toàn bộ dòng hàng, đánh dấu bản cũ `SUPERSEDED`, giữ nguyên lịch sử đàm phán.
     - **Xuất PDF Báo giá chuẩn A4 (`pdfmake`):** Trình bày chuyên nghiệp song ngữ VI/EN, có bảng kê chi tiết, điều khoản thanh toán, thời hạn hiệu lực và phần xác nhận hai bên.

6. **Sub-module 6 — Hợp đồng Kinh doanh & Tiến độ Thu tiền (`Contracts & Milestones`):**
   - **Hợp đồng (`crm_contracts`):** Chuyển đổi 1-click từ Báo giá `ACCEPTED` hoặc tạo mới gắn Account/Deal; mã `HDKD-YYYY-0001`.
   - Vòng đời: `DRAFT` → `PENDING_APPROVAL` *(Core Approval Engine `CRM_CONTRACT`)* → `APPROVED` → `ACTIVE` (đã ký & có hiệu lực) → `COMPLETED` / `EXPIRED` / `TERMINATED` / `CANCELLED`.
   - **Tiến độ Nghiệm thu & Thu tiền (`crm_contract_milestones`):** Chia đợt thanh toán (% hoặc số tiền cố định, kiểm tra tổng các đợt khớp giá trị hợp đồng), theo dõi ngày dự kiến thu, số hóa đơn, ngày xuất hóa đơn, số tiền thực thu (`paid_amount`), mã giao dịch ngân hàng (chỉ role có `crm.contracts.billing` xác nhận thu tiền).
   - **Gia hạn & Bàn giao Triển khai:**
     - Cảnh báo tự động trước `60 / 30 / 7` ngày hết hạn; nút **"Tạo cơ hội gia hạn"** sinh sẵn Deal trong pipeline Renewal.
     - Nút **"Khởi tạo Dự án Triển khai"** liên kết sang module `projects` (tạo dự án gắn `crm_contract_id`, `crm_account_id`, chuyển giao danh sách hạng mục bàn giao).

7. **Sub-module 7 — Hoạt động Chăm sóc & Hỗ trợ Khách hàng (`Activities & Support Tickets`):**
   - **Hoạt động & Lịch hẹn (`crm_activities`):** Cuộc gọi (`CALL`), Email (`EMAIL`), Họp trực tiếp/Online (`MEETING`), Demo sản phẩm (`DEMO`), Nhắc việc (`TASK`), Ghi chú nhanh (`NOTE`). Hỗ trợ màn hình lịch & danh sách "Việc cần làm của tôi", đồng bộ nhắc nhở qua `NotificationBell`.
   - **Ticket Hỗ trợ / Khiếu nại (`crm_tickets`):**
     - Mã `CS-YYYYMM-0001`, phân loại (`SUPPORT`, `COMPLAINT`, `WARRANTY`, `BILLING`, `TRAINING`, `FEATURE_REQUEST`), mức ưu tiên (`LOW`/`MEDIUM`/`HIGH`/`URGENT`).
     - Gắn trực tiếp vào Account, Contact, và Hợp đồng (nếu có).
     - **Engine SLA chuẩn (tái sử dụng `src/lib/portable/sla-calculator.ts`):** Tự tính hạn phản hồi đầu tiên & hạn xử lý, tự tạm dừng đồng hồ SLA khi chuyển `WAITING_CUSTOMER`, tính `sla_status` (`ON_TRACK`/`AT_RISK`/`BREACHED`/`MET`), theo dõi đánh giá hài lòng (`csat_score` 1..5).

8. **Sub-module 8 — Cấu hình Nghiệp vụ & Báo cáo Xuất File (`CRM Settings & Export`):**
   - Quản trị Pipeline & Giai đoạn (tên VI/EN, xác suất, số ngày nguội, sắp xếp thứ tự).
   - Quản trị Danh mục Nguồn Lead, Ngành nghề, Lý do Thua Deal, Chính sách ngưỡng chiết khấu & Cảnh báo gia hạn.
   - Quản trị Mục tiêu Doanh số theo năm (`crm_sales_targets`).
   - Xuất Excel tổng hợp (Lead, Account, Deal, Quote, Contract, Milestone công nợ, Ticket SLA) và PDF (Báo giá A4, Phiếu tóm tắt Hợp đồng A4).

### 2.2. Các Luồng Vận hành Chính (Mermaid Workflows)

#### Luồng A: Lead-to-Cash & Chuyển giao Triển khai (End-to-End Lifecycle)
```mermaid
flowchart LR
    L["1. Lead (NEW -> CONTACTED -> QUALIFIED)"] -->|"Convert 1-Click (Atomic)"| AC["2. Account 360 + Contact"]
    AC --> D["3. Deal trên Kanban Pipeline"]
    D --> Q["4. Báo giá (BG-YYYY-NNNN)"]
    Q --> CHK{"Chiết khấu / Giá trị vượt ngưỡng?"}
    CHK -- "Có" --> APP["Core Approval Engine (CRM_QUOTE)"]
    APP -- "Từ chối" --> Q
    APP -- "Đã duyệt" --> QS["Gửi khách hàng (SENT -> ACCEPTED)"]
    CHK -- "Không" --> QS
    QS -->|"Chốt Deal WON"| CT["5. Hợp đồng Kinh doanh (HDKD-YYYY-NNNN)"]
    CT -->|"Duyệt nếu cần (CRM_CONTRACT)"| ACT["ACTIVE: Theo dõi Đợt thu tiền"]
    ACT -->|"1-Click Handoff"| PM["Module Projects: Khởi tạo Dự án Triển khai"]
    ACT -->|"Sau bán hàng"| CS["CSKH: Activities, Tickets SLA & Gia hạn"]
```

#### Luồng B: Vòng đời Báo giá & Kiểm soát Phiên bản
```mermaid
flowchart TD
    QD["DRAFT (Nháp)"] -->|"Gửi duyệt (nếu vượt hạn mức)"| QP["PENDING_APPROVAL"]
    QD -->|"Phát hành ngay (trong hạn mức)"| QA["APPROVED"]
    QP -->|"Duyệt đủ cấp"| QA
    QP -->|"Từ chối"| QR["REJECTED"]
    QA -->|"Gửi khách hàng"| QS["SENT"]
    QS -->|"Khách đồng ý"| QAC["ACCEPTED -> Chuyển thành Hợp đồng"]
    QS -->|"Khách từ chối"| QDC["DECLINED"]
    QS -->|"Quá ngày hiệu lực"| QEX["EXPIRED"]
    QS & QDC & QEX & QR -->|"Tạo phiên bản mới (v+1)"| QNEW["DRAFT v(N+1) (Bản cũ -> SUPERSEDED)"]
```

#### Luồng C: Vòng đời Ticket Chăm sóc Khách hàng & Đồng hồ SLA
```mermaid
flowchart LR
    TN["NEW (Mới tiếp nhận)"] -->|"Phân công CSKH"| TI["IN_PROGRESS (Đang xử lý)"]
    TI -->|"Chờ khách phản hồi"| TW["WAITING_CUSTOMER (Tạm dừng SLA)"]
    TW -->|"Khách phản hồi"| TI
    TI -->|"Đã khắc phục"| TR["RESOLVED (Ghi nhận resolved_at)"]
    TR -->|"Khách chưa hài lòng"| TI
    TR -->|"Xác nhận hoàn tất + CSAT"| TC["CLOSED (Đóng)"]
```

---

## 3. Thiết kế Giao diện & Trải nghiệm Dễ Sử Dụng (UX Principles — Precision Grid)

Để đội ngũ kinh doanh & CSKH thao tác nhanh, ít nhấp chuột và nhìn rõ việc cần làm ngay khi mở hệ thống:

1. **Chuẩn Giao diện Đồng nhất Operon Hub:**
   - **Full-Width Layout:** Tuyệt đối không bọc `mx-auto max-w-*` ở cấp trang (tuân thủ `TC-ORG-002`).
   - **100% Song ngữ VI/EN & Light/Dark Theme:** Toàn bộ nhãn, cột bảng, trạng thái, thông báo lỗi đi qua từ điển `src/shared/i18n/dictionaries/{vi,en}.ts` và `pickLocalizedText`.
   - **Đồng bộ Topbar:** Lắng nghe tự động `selectedBranchId` và `selectedYear` từ `PortalAuthContext`.
2. **Giảm tối đa ma sát nhập liệu (Zero-Friction UX):**
   - **Quick-Create Slide-Over Drawer:** Nút `+ Tạo nhanh` (Lead / Deal / Hoạt động / Ticket) mở ngăn kéo trượt phải mà không rời màn hình đang xem.
   - **Progressive Disclosure:** Form tạo Lead/Account/Deal chỉ mở sẵn 5–6 trường cốt lõi; các trường bổ sung (MST, địa chỉ xuất hóa đơn, nguồn chi tiết, mô tả dài) xếp gọn trong nhóm mở rộng *"Thông tin chi tiết"*.
   - **Quick-Log Bar 1 dòng:** Trên đầu dòng thời gian của Lead / Account / Deal, có ngay thanh ghi nhanh *"Ghi chú nhanh / Vừa gọi xong / Đặt lịch hẹn..."* — nhập 1 câu + `Ctrl+Enter` là lưu tức thì.
   - **Cảnh báo trùng lặp nhẹ nhàng ngay khi gõ (Inline Duplicate Hint):** Khi nhập SĐT hoặc MST trùng, hiện thẻ vàng nhạt kèm link mở thẳng hồ sơ đã có (không làm mất dữ liệu đang gõ).
3. **Trực quan hóa Ưu tiên Hành động (Action-First Visuals):**
   - **Kanban Deals thông minh:** Mỗi card hiển thị rõ đúng 5 thông tin vàng: Tên Deal + Account, Giá trị VNĐ, Ngày dự kiến chốt, Avatar Owner, và **Indicator hành động kế tiếp** (Xanh = đã có lịch hẹn, Vàng = chưa có lịch hẹn tiếp theo, Đỏ = quá hạn hoặc nguội quá `rotting_days`).
   - **Quick Filter Chips 1-Click:** Trên mỗi màn hình danh sách có sẵn thanh chip lọc nhanh (`Của tôi`, `Cần xử lý hôm nay`, `Sắp chốt tháng này`, `Đang nguội`, `Khách VIP`) kết hợp tìm kiếm không dấu tiếng Việt (`debounce 300ms` + `AbortController`).
   - **Bố cục Account 360° rõ ràng:** Không bắt người dùng mở 5 tab trình duyệt; mọi thông tin Account – Contacts – Deals – Quotes – Contracts – Tickets – Timeline nằm gọn trong 1 không gian nhất quán.
4. **Đủ 4 Trạng thái UI Chuẩn & Chống Double-Click:**
   - `Loading`: `SkeletonKpiGrid`, `SkeletonTable`, `SkeletonCardGrid`, `SkeletonDetailPage` + route `loading.tsx` cho toàn bộ tuyến `/crm/*`. Mọi nút submit/convert/approve dùng `LoadingButton` + `useActionLock`.
   - `Empty`: Thông điệp tiếng Việt/Anh rõ ngữ cảnh + nút CTA chính (+ Tạo mới / Import Excel).
   - `Error`: Alert rõ nguyên nhân + nút **Thử lại** không mất bộ lọc hiện tại.
   - `Success`: Định dạng ngày `DD/MM/YYYY`, tiền tệ `15.000.000 ₫` (`formatVND`), xử lý text dài `truncate` kèm tooltip, responsive mượt trên màn hình laptop `1280px` và tablet/mobile.

---

## 4. Kiến trúc Database Tổng thể (MySQL 8+ — 18 Bảng Nghiệp vụ)

### 4.1. Tuân thủ 100% `.agents/rules/database-standards.md`
- **Engine & Charset:** `InnoDB`, `DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`.
- **Naming:** `snake_case`, tên bảng số nhiều có tiền tố `crm_`, PK `id BIGINT UNSIGNED AUTO_INCREMENT`, FK `fk_<bang>_<cot>`, Unique `uq_<bang>_<cot>`, Index `idx_<bang>_<cot>`.
- **Kiểu dữ liệu chính xác:** Mọi giá trị tiền tệ (`amount`, `unit_price`, `cost_price`, `subtotal`, `discount_amount`, `tax_amount`, `total_amount`, `paid_amount`, `target_amount`) dùng `DECIMAL(18,2)`; tỷ lệ `%` dùng `DECIMAL(5,2)`; xác suất `TINYINT UNSIGNED` (`0..100`). **Cấm tuyệt đối `FLOAT`/`DOUBLE`.**
- **Audit, Soft Delete & Optimistic Locking:** Tất cả bảng thực thể chính có `created_by`, `updated_by`, `created_at`, `updated_at`, `deleted_at NULL`; các bảng giao dịch trọng yếu có thêm `version INT UNSIGNED NOT NULL DEFAULT 1`.
- **Môi trường Migration:** Mọi migration bắt buộc có đủ `UP` và `DOWN`, **chỉ tự động chạy khi `NODE_ENV=development` và DB host là `localhost`/`127.0.0.1`**.

### 4.2. Sơ đồ Quan hệ Thực thể Tổng quan (ERD — Mermaid)

```mermaid
erDiagram
    BRANCHES ||--o{ CRM_LEADS : "scopes"
    BRANCHES ||--o{ CRM_ACCOUNTS : "scopes"
    BRANCHES ||--o{ CRM_DEALS : "scopes"
    BRANCHES ||--o{ CRM_QUOTES : "scopes"
    BRANCHES ||--o{ CRM_CONTRACTS : "scopes"
    BRANCHES ||--o{ CRM_TICKETS : "scopes"

    CRM_ACCOUNTS ||--o{ CRM_ACCOUNTS : "parent_company"
    CRM_ACCOUNTS ||--o{ CRM_CONTACTS : "has"
    CRM_ACCOUNTS ||--o{ CRM_DEALS : "owns"
    CRM_ACCOUNTS ||--o{ CRM_QUOTES : "receives"
    CRM_ACCOUNTS ||--o{ CRM_CONTRACTS : "signs"
    CRM_ACCOUNTS ||--o{ CRM_TICKETS : "raises"

    CRM_LEADS |o--o| CRM_ACCOUNTS : "converts_to"
    CRM_LEADS |o--o| CRM_CONTACTS : "converts_to"
    CRM_LEADS |o--o| CRM_DEALS : "converts_to"

    CRM_PIPELINES ||--o{ CRM_PIPELINE_STAGES : "defines"
    CRM_PIPELINES ||--o{ CRM_DEALS : "tracks"
    CRM_PIPELINE_STAGES ||--o{ CRM_DEALS : "places"
    CRM_DEALS ||--o{ CRM_DEAL_MEMBERS : "collaborates"
    CRM_DEALS ||--o{ CRM_QUOTES : "proposes"
    CRM_DEALS |o--o{ CRM_CONTRACTS : "closes_into"

    CRM_PRODUCTS ||--o{ CRM_QUOTE_ITEMS : "catalog_item"
    CRM_QUOTES ||--o{ CRM_QUOTE_ITEMS : "contains"
    APPROVAL_REQUESTS |o--o| CRM_QUOTES : "approves"
    APPROVAL_REQUESTS |o--o| CRM_CONTRACTS : "approves"
    CRM_QUOTES |o--o{ CRM_CONTRACTS : "converts_to"
    CRM_CONTRACTS ||--o{ CRM_CONTRACT_MILESTONES : "bills"
    CRM_CONTRACTS |o--o{ PROJECTS : "hands_off_to"

    CRM_ACCOUNTS ||--o{ CRM_ACTIVITIES : "logs"
    CRM_DEALS ||--o{ CRM_ACTIVITIES : "logs"
    CRM_LEADS ||--o{ CRM_ACTIVITIES : "logs"
    CRM_ACCOUNTS ||--o{ CRM_ATTACHMENTS : "stores"
```

### 4.3. Danh mục 18 Bảng Nghiệp vụ Phân hệ `crm`

| Nhóm | Tên bảng | Cột trọng yếu, Ràng buộc & Index |
| :--- | :--- | :--- |
| **1. Cấu hình & Danh mục** | `crm_pipelines` | `id`, `code` (`uq_crm_pipelines_code`), `customer_segment` (`ENUM('B2B','B2C') NOT NULL DEFAULT 'B2B'`), `name`, `name_en`, `description`, `is_default` (`TINYINT(1)`), `is_active`, `sort_order`, audit + `deleted_at`. Index `(customer_segment, is_active)`. |
| | `crm_pipeline_stages` | `id`, `pipeline_id` (FK), `code`, `name`, `name_en`, `stage_type` (`OPEN`/`WON`/`LOST`), `win_probability` (`TINYINT UNSIGNED` 0..100), `rotting_days` (`SMALLINT UNSIGNED NULL`), `color_hex`, `sort_order`, `is_active`, audit + `deleted_at`. UQ `(pipeline_id, code)`. |
| | `crm_catalog_options` | Danh mục linh hoạt song ngữ (`option_type`: `LEAD_SOURCE` / `INDUSTRY` / `LOST_REASON` / `TICKET_CATEGORY`), `customer_segment` (`ENUM('ALL','B2B','B2C') DEFAULT 'ALL'`), `code`, `name`, `name_en`, `color_hex`, `sort_order`, `is_active`, audit + `deleted_at`. UQ `(option_type, code)`. |
| | `crm_approval_policies` | **Chính sách ngưỡng duyệt linh hoạt theo từng trường hợp:** `id`, `code` (`uq_crm_approval_policies_code`), `name`, `name_en`, `policy_type` (`QUOTE_DISCOUNT`/`CONTRACT_VALUE`), `customer_segment` (`ALL`/`B2B`/`B2C`), `branch_id` (FK NULL = toàn hệ thống), `product_category` (`VARCHAR(100) NULL`), `min_discount_percent` (`DECIMAL(5,2) NULL`), `max_discount_percent` (`DECIMAL(5,2) NULL`), `min_total_amount` (`DECIMAL(18,2) NULL`), `max_total_amount` (`DECIMAL(18,2) NULL`), `approval_action` (`AUTO_APPROVE`/`REQUIRE_APPROVAL`/`BLOCK`), `workflow_request_type` (`VARCHAR(64) NULL`), `priority_order` (`INT UNSIGNED DEFAULT 100`), `is_active`, `note`, audit + `deleted_at`. Index `(policy_type, is_active, priority_order)`. |
| | `crm_products` | `id`, `sku` (`uq_crm_products_sku`), `name`, `name_en`, `category_name`, `billing_cycle` (`ONE_TIME`/`MONTHLY`/`QUARTERLY`/`YEARLY`), `unit`, `unit_price` (`DECIMAL(18,2)`), `cost_price` (`DECIMAL(18,2) NULL`), `default_tax_rate` (`DECIMAL(5,2) DEFAULT 10.00`), `description`, `is_active`, audit + `deleted_at`. Index `(is_active, category_name)`. |
| **2. Lead & Khách hàng** | `crm_leads` | `id`, `lead_code` (`uq_crm_leads_code`), `branch_id` (FK), `department_id` (FK NULL), `owner_user_id` (FK `users` NULL), `full_name`, `company_name`, `job_title`, `phone`, `normalized_phone` (Index), `email` (Index), `tax_code`, `source_code`, `industry_code`, `rating` (`COLD`/`WARM`/`HOT`), `lead_score` (`TINYINT UNSIGNED DEFAULT 0`), `estimated_budget` (`DECIMAL(18,2) NULL`), `status` (`NEW`/`CONTACTED`/`QUALIFIED`/`CONVERTED`/`DISQUALIFIED`), `disqualified_reason`, `converted_account_id` (FK NULL), `converted_contact_id` (FK NULL), `converted_deal_id` (FK NULL), `converted_at`, `last_contacted_at`, `notes`, `version`, audit + `deleted_at`. Index `(branch_id, status, owner_user_id)`, `(deleted_at, created_at)`. |
| | `crm_accounts` | `id`, `account_code` (`uq_crm_accounts_code`), `branch_id` (FK), `department_id` (FK NULL), `parent_account_id` (FK self NULL), `owner_user_id` (FK `users`), `account_type` (`CORPORATE`/`INDIVIDUAL`), `name`, `short_name`, `tax_code` (Index), `industry_code`, `company_size` (`MICRO`/`SMALL`/`MEDIUM`/`ENTERPRISE` NULL), `tier` (`STANDARD`/`SILVER`/`GOLD`/`VIP`/`STRATEGIC`), `status` (`PROSPECT`/`ACTIVE`/`AT_RISK`/`INACTIVE`/`BLACKLISTED`), `phone`, `normalized_phone`, `email`, `website`, `billing_address`, `shipping_address`, `city`, `source_code`, `notes`, `last_activity_at`, `version`, audit + `deleted_at`. Index `(branch_id, status, owner_user_id)`, `(tax_code)`. |
| | `crm_contacts` | `id`, `account_id` (FK `crm_accounts`), `branch_id` (FK), `full_name`, `salutation`, `job_title`, `department_name`, `buying_role` (`DECISION_MAKER`/`CHAMPION`/`INFLUENCER`/`TECHNICAL_EVALUATOR`/`FINANCE_BUYER`/`END_USER`), `is_primary` (`TINYINT(1) DEFAULT 0`), `phone`, `normalized_phone` (Index), `email` (Index), `zalo_id`, `birthday` (`DATE NULL`), `do_not_contact` (`TINYINT(1) DEFAULT 0`), `notes`, audit + `deleted_at`. Index `(account_id, is_primary)`, `(branch_id, normalized_phone)`. |
| **3. Pipeline & Cơ hội** | `crm_deals` | `id`, `deal_code` (`uq_crm_deals_code`), `branch_id` (FK), `department_id` (FK NULL), `pipeline_id` (FK), `stage_id` (FK), `account_id` (FK), `primary_contact_id` (FK `crm_contacts` NULL), `owner_user_id` (FK `users`), `title`, `description`, `amount` (`DECIMAL(18,2) DEFAULT 0`), `currency` (`CHAR(3) DEFAULT 'VND'`), `win_probability` (`TINYINT UNSIGNED`), `expected_close_date` (`DATE NULL`), `actual_close_date` (`DATE NULL`), `status` (`OPEN`/`WON`/`LOST`), `lost_reason_code`, `lost_note`, `competitor_name`, `source_code`, `sort_rank` (`VARCHAR(64)` — LexoRank), `stage_entered_at` (`TIMESTAMP`), `last_activity_at` (`TIMESTAMP NULL`), `linked_project_id` (FK `projects` NULL), `version`, audit + `deleted_at`. Index `(branch_id, pipeline_id, stage_id, sort_rank)`, `(branch_id, status, expected_close_date)`, `(owner_user_id, status)`, `(account_id)`. |
| | `crm_deal_members` | `deal_id` (FK), `user_id` (FK `users`), `member_role` (`OWNER`/`CO_SELLER`/`PRESALES`/`VIEWER`), `added_by`, `created_at` — PK `(deal_id, user_id)`. Index `(user_id)`. |
| **4. Báo giá & Hợp đồng** | `crm_quotes` | `id`, `quote_code` (`uq_crm_quotes_code`), `quote_group_code` (`VARCHAR(32)`), `version_no` (`SMALLINT UNSIGNED DEFAULT 1`), `branch_id` (FK), `department_id` (FK NULL), `account_id` (FK), `contact_id` (FK NULL), `deal_id` (FK NULL), `owner_user_id` (FK `users`), `title`, `status` (`DRAFT`/`PENDING_APPROVAL`/`APPROVED`/`REJECTED`/`SENT`/`ACCEPTED`/`DECLINED`/`EXPIRED`/`SUPERSEDED`/`CANCELLED`), `issue_date` (`DATE`), `valid_until` (`DATE`), `subtotal_amount` (`DECIMAL(18,2)`), `line_discount_total` (`DECIMAL(18,2)`), `extra_discount_percent` (`DECIMAL(5,2) DEFAULT 0`), `extra_discount_amount` (`DECIMAL(18,2) DEFAULT 0`), `effective_discount_percent` (`DECIMAL(5,2) DEFAULT 0`), `tax_amount` (`DECIMAL(18,2)`), `total_amount` (`DECIMAL(18,2)`), `total_cost_amount` (`DECIMAL(18,2) DEFAULT 0`), `payment_terms` (`TEXT`), `delivery_terms` (`TEXT`), `notes` (`TEXT`), `approval_request_id` (FK `approval_requests` NULL), `approved_at`, `sent_at`, `accepted_at`, `rejection_reason`, `version`, audit + `deleted_at`. Index `(branch_id, status, issue_date)`, `(deal_id)`, `(account_id)`, `(quote_group_code, version_no)`. |
| | `crm_quote_items` | `id`, `quote_id` (FK `crm_quotes`), `product_id` (FK `crm_products` NULL), `line_no` (`SMALLINT UNSIGNED`), `item_name`, `description`, `unit`, `quantity` (`DECIMAL(12,2)`), `unit_price` (`DECIMAL(18,2)`), `cost_price_snapshot` (`DECIMAL(18,2) DEFAULT 0`), `discount_percent` (`DECIMAL(5,2) DEFAULT 0`), `discount_amount` (`DECIMAL(18,2) DEFAULT 0`), `tax_rate` (`DECIMAL(5,2) DEFAULT 10.00`), `tax_amount` (`DECIMAL(18,2)`), `line_total` (`DECIMAL(18,2)`), `created_at`, `updated_at`. Index `(quote_id, line_no)`. |
| | `crm_contracts` | `id`, `contract_code` (`uq_crm_contracts_code`), `branch_id` (FK), `department_id` (FK NULL), `account_id` (FK), `contact_id` (FK NULL), `deal_id` (FK NULL), `quote_id` (FK `crm_quotes` NULL), `parent_contract_id` (FK self NULL — phụ lục/gia hạn), `owner_user_id` (FK `users`), `title`, `contract_type` (`NEW`/`RENEWAL`/`ADDENDUM`), `status` (`DRAFT`/`PENDING_APPROVAL`/`APPROVED`/`ACTIVE`/`COMPLETED`/`EXPIRED`/`TERMINATED`/`CANCELLED`), `signed_date` (`DATE NULL`), `start_date` (`DATE`), `end_date` (`DATE NULL`), `auto_renew` (`TINYINT(1) DEFAULT 0`), `renewal_notice_days` (`SMALLINT UNSIGNED DEFAULT 30`), `contract_value` (`DECIMAL(18,2)`), `paid_value` (`DECIMAL(18,2) DEFAULT 0`), `approval_request_id` (FK NULL), `linked_project_id` (FK `projects` NULL), `terms_summary` (`TEXT`), `termination_reason`, `version`, audit + `deleted_at`. Index `(branch_id, status, end_date)`, `(account_id)`, `(start_date, end_date)`. |
| | `crm_contract_milestones` | `id`, `contract_id` (FK `crm_contracts`), `milestone_no` (`SMALLINT UNSIGNED`), `title`, `due_date` (`DATE`), `percent_of_contract` (`DECIMAL(5,2) NULL`), `expected_amount` (`DECIMAL(18,2)`), `paid_amount` (`DECIMAL(18,2) DEFAULT 0`), `status` (`PLANNED`/`INVOICED`/`PARTIALLY_PAID`/`PAID`/`OVERDUE`/`CANCELLED`), `invoice_number`, `invoiced_at`, `paid_at`, `payment_reference`, `confirmed_by_user_id` (FK NULL), `note`, audit + `deleted_at`. Index `(contract_id, due_date)`, `(status, due_date)`. |
| **5. Chăm sóc, Ticket & Tệp** | `crm_activities` | `id`, `branch_id` (FK), `activity_type` (`CALL`/`EMAIL`/`MEETING`/`DEMO`/`TASK`/`NOTE`/`SYSTEM_LOG`), `subject`, `description` (`TEXT`), `status` (`PLANNED`/`COMPLETED`/`CANCELLED`), `due_at` (`TIMESTAMP NULL`), `completed_at` (`TIMESTAMP NULL`), `duration_minutes` (`SMALLINT UNSIGNED NULL`), `call_outcome` (`CONNECTED`/`NO_ANSWER`/`BUSY`/`LEFT_VOICEMAIL`/`RESCHEDULED` NULL), `lead_id` (FK NULL), `account_id` (FK NULL), `contact_id` (FK NULL), `deal_id` (FK NULL), `contract_id` (FK NULL), `assigned_to_user_id` (FK `users`), audit + `deleted_at`. Index `(assigned_to_user_id, status, due_at)`, `(account_id, created_at)`, `(deal_id, created_at)`, `(lead_id, created_at)`. |
| | `crm_tickets` | `id`, `ticket_code` (`uq_crm_tickets_code`), `branch_id` (FK), `account_id` (FK), `contact_id` (FK NULL), `contract_id` (FK NULL), `owner_user_id` (FK `users` NULL), `subject`, `description` (`TEXT`), `category_code`, `priority` (`LOW`/`MEDIUM`/`HIGH`/`URGENT`), `status` (`NEW`/`IN_PROGRESS`/`WAITING_CUSTOMER`/`RESOLVED`/`CLOSED`/`CANCELLED`), `first_response_due_at`, `first_responded_at`, `resolution_due_at`, `resolved_at`, `sla_paused_at`, `sla_paused_minutes` (`INT UNSIGNED DEFAULT 0`), `sla_status` (`ON_TRACK`/`AT_RISK`/`BREACHED`/`MET`/`PAUSED`), `csat_score` (`TINYINT UNSIGNED NULL`), `csat_comment`, audit + `deleted_at`. Index `(branch_id, status, priority)`, `(account_id)`, `(owner_user_id, status)`, `(resolution_due_at)`. |
| | `crm_attachments` | `id`, `branch_id` (FK), `entity_type` (`LEAD`/`ACCOUNT`/`DEAL`/`QUOTE`/`CONTRACT`/`TICKET`), `entity_id` (`BIGINT UNSIGNED`), `file_name`, `stored_path`, `mime_type`, `file_size_bytes` (`BIGINT UNSIGNED`), `checksum_sha256` (`CHAR(64)`), `uploaded_by_user_id` (FK `users`), audit + `deleted_at`. Index `(entity_type, entity_id)`. |
| **6. Mục tiêu Kinh doanh** | `crm_sales_targets` | `id`, `fiscal_year` (`SMALLINT UNSIGNED`), `period_type` (`YEAR`/`QUARTER`/`MONTH`), `period_value` (`TINYINT UNSIGNED` — `1` cho năm, `1..4` quý, `1..12` tháng), `branch_id` (FK NULL), `department_id` (FK NULL), `user_id` (FK `users` NULL), `target_revenue` (`DECIMAL(18,2)`), `target_deals_count` (`INT UNSIGNED NULL`), `note`, audit + `deleted_at`. Index `(fiscal_year, period_type, branch_id, user_id)`. |

### 4.4. Chuỗi File Migration Dự kiến (Nối tiếp sau `#30`, đầy đủ `UP` & `DOWN`)
1. `database/migrations/20261209_000031_init_crm_core_catalog_leads_accounts.sql` — Tạo `crm_pipelines`, `crm_pipeline_stages`, `crm_catalog_options`, `crm_products`, `crm_leads`, `crm_accounts`, `crm_contacts`.
2. `database/migrations/20261209_000032_init_crm_deals_quotes_contracts.sql` — Tạo `crm_deals`, `crm_deal_members`, `crm_quotes`, `crm_quote_items`, `crm_contracts`, `crm_contract_milestones`.
3. `database/migrations/20261209_000033_init_crm_activities_tickets_attachments_targets.sql` — Tạo `crm_activities`, `crm_tickets`, `crm_attachments`, `crm_sales_targets`.
4. *(Tùy chọn ở Task CRM-05)* `database/migrations/20261209_000034_link_projects_crm_contract_optional.sql` — Thêm cột tùy chọn `crm_account_id`, `crm_contract_id` (nullable FK) vào bảng `projects` để liên kết 2 chiều Hợp đồng CRM ↔ Dự án Triển khai (100% backward compatible).

---

## 5. Nhóm API & Sơ đồ Giao diện (API Endpoints & UI Sitemap)

### 5.1. Danh sách Nhóm API (`/api/v1/crm/*` — 100% `withAuth` + `zod` + `assertBranchAccess`)
- **Dashboard & Targets (`/api/v1/crm/dashboard`, `/api/v1/crm/targets`):**
  - `GET /api/v1/crm/dashboard` — KPI Hero, Funnel, Revenue vs Target 12 tháng, Lead Source ROI, Rotting Deals, Expiring Contracts, My Today Activities (nhận `year`, `branchId`, `pipelineId`).
  - `GET / POST / PATCH / DELETE /api/v1/crm/targets` & `POST /api/v1/crm/targets/rollover` — Quản trị mục tiêu doanh số và nhân bản sang năm tài chính mới.
- **Leads (`/api/v1/crm/leads/*`):**
  - `GET / POST /api/v1/crm/leads` — Danh sách phân trang + lọc đa tiêu chí + tạo Lead mới.
  - `POST /api/v1/crm/leads/check-duplicate` — Kiểm tra trùng SĐT/Email/MST trước khi lưu.
  - `GET / PATCH / DELETE /api/v1/crm/leads/[id]` — Chi tiết, cập nhật, xóa mềm.
  - `POST /api/v1/crm/leads/[id]/convert` — Chuyển đổi 1-Click sang Account + Contact + (tùy chọn) Deal.
  - `POST /api/v1/crm/leads/assign` — Phân bổ hàng loạt / Round-Robin.
  - `POST /api/v1/crm/leads/import` & `GET /api/v1/crm/leads/export` — Import Preview/Commit & Export Excel.
- **Accounts & Contacts (`/api/v1/crm/accounts/*`, `/api/v1/crm/contacts/*`):**
  - `GET / POST /api/v1/crm/accounts` & `GET / PATCH / DELETE /api/v1/crm/accounts/[id]` — Hồ sơ khách hàng 360° (bao gồm tổng hợp LTV, Pipeline, Công nợ, Timeline).
  - `POST /api/v1/crm/accounts/[id]/transfer` — Chuyển nhượng chủ sở hữu Account (+ tùy chọn kéo theo Deals/Activities mở).
  - `GET / POST /api/v1/crm/contacts` & `GET / PATCH / DELETE /api/v1/crm/contacts/[id]`.
  - `GET /api/v1/crm/accounts/export` — Xuất Excel (yêu cầu `crm.export` + ghi audit log).
- **Pipelines & Deals (`/api/v1/crm/pipelines/*`, `/api/v1/crm/deals/*`):**
  - `GET / POST / PATCH /api/v1/crm/pipelines` & stages — Quản trị đa quy trình bán hàng.
  - `GET / POST /api/v1/crm/deals` & `GET / PATCH / DELETE /api/v1/crm/deals/[id]` — Hỗ trợ chế độ Kanban (`view=board`) và List (`view=list`).
  - `PATCH /api/v1/crm/deals/[id]/move` — Kéo-thả đổi giai đoạn & cập nhật `sort_rank` (kèm optimistic locking `version`, xử lý đóng `WON` / `LOST` bắt buộc lý do).
  - `POST / DELETE /api/v1/crm/deals/[id]/members` — Quản trị thành viên phối hợp Deal.
  - `GET /api/v1/crm/deals/export` — Xuất Excel Pipeline/Deals.
- **Products & Quotes (`/api/v1/crm/products/*`, `/api/v1/crm/quotes/*`):**
  - `GET / POST / PATCH / DELETE /api/v1/crm/products` — Danh mục sản phẩm/dịch vụ.
  - `GET / POST /api/v1/crm/quotes` & `GET / PATCH / DELETE /api/v1/crm/quotes/[id]`.
  - `POST /api/v1/crm/quotes/[id]/submit` — Gửi phê duyệt qua Core Approval Engine (`CRM_QUOTE`) hoặc phát hành nếu trong hạn mức.
  - `POST /api/v1/crm/quotes/[id]/status` — Đánh dấu Đã gửi khách (`SENT`), Khách đồng ý (`ACCEPTED`), Khách từ chối (`DECLINED`), Hủy (`CANCELLED`).
  - `POST /api/v1/crm/quotes/[id]/revise` — Tạo phiên bản báo giá kế tiếp (`v+1`).
  - `GET /api/v1/crm/quotes/[id]/pdf` — Xuất Báo giá PDF A4 tiếng Việt/Anh.
- **Contracts & Milestones (`/api/v1/crm/contracts/*`):**
  - `GET / POST /api/v1/crm/contracts` & `GET / PATCH / DELETE /api/v1/crm/contracts/[id]`.
  - `POST /api/v1/crm/contracts/[id]/submit` — Gửi phê duyệt (`CRM_CONTRACT`).
  - `POST /api/v1/crm/contracts/[id]/status` — Kích hoạt (`ACTIVE`), Hoàn tất (`COMPLETED`), Thanh lý/Hủy.
  - `POST / PATCH / DELETE /api/v1/crm/contracts/[id]/milestones` & `POST .../milestones/[milestoneId]/collect` — Quản trị đợt thanh toán & xác nhận thu tiền (`crm.contracts.billing`).
  - `POST /api/v1/crm/contracts/[id]/create-project` — Khởi tạo Dự án Triển khai liên kết sang module `projects`.
  - `POST /api/v1/crm/contracts/[id]/renew-deal` — Tạo nhanh Cơ hội Gia hạn trong Pipeline Renewal.
  - `GET /api/v1/crm/contracts/[id]/pdf` & `GET /api/v1/crm/contracts/export` — Xuất PDF tóm tắt Hợp đồng & Excel sổ hợp đồng/công nợ.
- **Activities, Tickets & Attachments (`/api/v1/crm/activities/*`, `/api/v1/crm/tickets/*`, `/api/v1/crm/attachments/*`):**
  - `GET / POST / PATCH / DELETE /api/v1/crm/activities` & `POST /api/v1/crm/activities/[id]/complete`.
  - `GET / POST / PATCH / DELETE /api/v1/crm/tickets` & `POST /api/v1/crm/tickets/[id]/status` (tự cập nhật SLA & CSAT).
  - `GET / POST / DELETE /api/v1/crm/attachments` & `GET /api/v1/crm/attachments/[id]/download` (secure streaming).
  - `GET / POST / PATCH / DELETE /api/v1/crm/settings/options` — Danh mục nguồn Lead, ngành nghề, lý do thua, nhóm Ticket & chính sách chiết khấu.

### 5.2. Sơ đồ Menu Điều hướng (Dual-Rail `crm` trên `PortalShell`)

Kích hoạt rail `crm` trong `src/modules/registry.ts` và `src/layouts/portal-navigation.ts` (ẩn hoàn toàn với các vai trò không có quyền `crm.*`):

| Menu hiển thị (VI / EN) | Đường dẫn (Route) | Quyền tối thiểu | Mục đích chính |
| :--- | :--- | :--- | :--- |
| Tổng quan Kinh doanh / Sales Dashboard | `/crm/dashboard` | `crm.dashboard.read` | KPI, Funnel, Dự báo doanh số, Mục tiêu & Việc cần làm hôm nay |
| Khách hàng Tiềm năng / Leads | `/crm/leads` | `crm.leads.read` | Tiếp nhận, chấm điểm, lọc trùng, phân bổ & Convert 1-Click |
| Khách hàng (360°) / Accounts | `/crm/accounts` & `/crm/accounts/[id]` | `crm.accounts.read` | Danh bạ doanh nghiệp/cá nhân, Người liên hệ & Hồ sơ 360° |
| Phễu Cơ hội / Sales Pipeline | `/crm/deals` & `/crm/deals/[id]` | `crm.deals.read` | Kanban kéo-thả & Bảng danh sách Cơ hội, Rotting Alerts |
| Báo giá & Sản phẩm / Quotes & Catalog | `/crm/quotes`, `/crm/quotes/[id]`, `/crm/products` | `crm.quotes.read` | Bảng giá sản phẩm, lập báo giá đa phiên bản, duyệt chiết khấu & PDF |
| Hợp đồng & Thu tiền / Contracts | `/crm/contracts` & `/crm/contracts/[id]` | `crm.contracts.read` | Quản lý hợp đồng, đợt thanh toán, gia hạn & bàn giao Dự án |
| Lịch chăm sóc & CSKH / Activities & Tickets | `/crm/activities` & `/crm/tickets` | `crm.activities.read` / `crm.tickets.read` | Lịch gọi/họp hàng ngày & quản lý Ticket hỗ trợ theo SLA |
| Cấu hình CRM / CRM Settings | `/crm/settings` | `crm.settings.manage` | Pipeline, Giai đoạn, Danh mục, Chính sách chiết khấu & Mục tiêu năm |

---

## 6. Tái sử dụng (`src/lib/portable/`), Package MIT & Regression Match

### 6.1. Tái sử dụng từ `.agents/rules/reusable-registry.md` (Reuse-First)
- **Thuật toán & Nghiệp vụ thuần:** `fractional-rank.ts` (Kanban Deals O(1)), `sla-calculator.ts` (SLA Tickets CSKH), `tree-utils.ts` (cây Công ty mẹ–con), `approval-engine.ts` (duyệt Báo giá/Hợp đồng), `currency-utils.ts` + `amountToVietnameseWords`/`amountToEnglishWords` (`payment-calculator.ts`), `version-diff.ts` (SHA-256 hash chain), `fiscal-year-utils.ts` (lọc năm & hợp đồng vắt năm), `pagination.ts`, `date-utils.ts`, `i18n-engine.ts`.
- **Xuất / Nhập File:** `excel-exporter.ts` (`buildExcelBuffer`), `excel-importer.ts` (`parseExcelBuffer`), `pdf-generator.ts` (`buildStructuredPdfDocument`, `generatePdfBuffer`).
- **UI & Chống double-click:** `Skeleton.tsx`, `Loading.tsx`, `use-action-lock.ts`, `PeoplePicker.tsx`, `ConfirmModal.tsx`, `EntityVersionHistoryDrawer.tsx`.

### 6.2. Tạo mới trong `src/lib/portable/` (Đạt 5 tiêu chí Zero Business Coupling)
- **`src/lib/portable/crm-calculator.ts`** (`Dependencies: None`):
  - `normalizeContactPhone(raw)` — Chuẩn hóa SĐT VN phục vụ phát hiện trùng lặp.
  - `computeLeadScore(input)` — Tính điểm Lead (`0..100`) & phân loại `COLD`/`WARM`/`HOT` thuần túy.
  - `computeWeightedDealValue(amount, winProbability)` — Tính doanh số dự báo có trọng số làm tròn chính xác.
  - `evaluateDealRotting(lastActivityAt, stageEnteredAt, rottingDays, now)` — Đánh giá cảnh báo Deal nguội.
  - `calculateQuoteTotals(items, extraDiscountPercent)` — Tính bảng kê báo giá, chiết khấu 2 tầng, VAT từng dòng, tỷ lệ chiết khấu hiệu dụng và biên lợi nhuận gộp.
  - `evaluateDiscountApprovalTier(effectiveDiscountPercent, totalAmount, policy)` — Xác định cấp phê duyệt báo giá cần thiết (`NONE` / `LEVEL_1` / `LEVEL_2`).
  - `canTransitionLeadStatus`, `canTransitionQuoteStatus`, `canTransitionContractStatus` — Máy trạng thái thuần túy chặn chuyển trạng thái bất hợp lệ.
  - `sanitizeSpreadsheetCell(value)` — Chống CSV/Excel Formula Injection khi export.
  - `formatCrmCode(prefix, periodKey, seq)` — Sinh chuỗi mã chứng từ chuẩn (`LD-2026-0001`, `BG-2026-0001`...).

### 6.3. Chính sách Package (100% MIT — 0 Package Mới)
- **Không cài thêm bất kỳ thư viện mới nào.** Toàn bộ tính năng Kanban (`@dnd-kit/*`), Biểu đồ (`recharts`), Xuất/Nhập Excel (`exceljs`), Xuất PDF tiếng Việt (`pdfmake`), Validation (`zod`), Date (`dayjs`), Icon (`@tabler/icons-react`) đều tái sử dụng 100% thư viện MIT sẵn có trong `package.json`.

### 6.4. Regression Test Cases đã Match (`.agents/test-cases/master-testcases.json`)
Các nhóm TC cũ có `target_files` chạm tới `registry.ts`, `portal-navigation.ts`, `PortalShell.tsx`, `seed-core.ts`, `entity-version-access.service.ts` bắt buộc chạy đối soát khi triển khai từng Task:
- **Architecture & CRM Readiness:** `TC-HRM-047` (`tests/architecture/system-regression-crm-readiness.test.ts` — cập nhật assertion `crm.status === 'ACTIVE'` và giữ nguyên toàn bộ ranh giới 8 System Roles & Zero Business Coupling).
- **Navigation, Layout, Theme & i18n:** `TC-CORE-009`, `TC-CORE-017`, `TC-CORE-026`, `TC-CORE-027`, `TC-CORE-029`, `TC-PM-006`, `TC-ORG-002`, `TC-SKEL-001`, `TC-UXUI-003`, `TC-UXUI-004`, `TC-FY-003`.
- **RBAC, Seed & Audit:** `TC-CORE-013`, `TC-CORE-021`, `TC-CORE-025`, `TC-AUD-002`, `TC-RBAC-009`.

---

## 7. Lộ trình Triển khai (Roadmap — 7 Task Độc lập)

Mỗi Task đi qua trọn vẹn quy trình 6 Phases (`Planner → GATE 1 → Coder → Reviewer → Tester`) để đảm bảo chất lượng, an toàn bảo mật và **0 hồi quy** trên 204 Master Test Cases hiện có:

| Thứ tự | Mã Task | Tên Task | Phạm vi chính & Đầu ra |
| :-: | :--- | :--- | :--- |
| **1** | `TASK-CRM-01` | **Nền tảng CRM: Database Schema, RBAC 4 Vai trò, `crm-calculator` & Kích hoạt Navigation** | - Migrations `#31..#33` (`17 bảng`, đủ `UP`/`DOWN`) + cập nhật `src/config/database.ts`.<br>- Seed 4 vai trò CRM (`SALES_DIRECTOR`, `SALES_MANAGER`, `SALES_REP`, `CS_SPECIALIST`), `29` quyền `crm.*`, danh mục mặc định song ngữ (`pipelines`, `stages`, `catalog_options`, `products`) & 2 luồng duyệt `CRM_QUOTE`, `CRM_CONTRACT`.<br>- Tạo `src/lib/portable/crm-calculator.ts` + unit tests + cập nhật `reusable-registry.md`.<br>- Tạo helper Data Scope & Branch Isolation dùng chung (`src/modules/crm/crm-access.ts`), kích hoạt `crm` trong `registry.ts` & `portal-navigation.ts`. |
| **2** | `TASK-CRM-02` | **Quản lý Leads, Phát hiện Trùng lặp, Import Excel & Chuyển đổi 1-Click** | - Backend `src/modules/crm/leads/` + API `/api/v1/crm/leads/*` (CRUD, Duplicate Check, Lead Scoring, Round-Robin Assign, Atomic Convert Wizard, Import Preview/Commit, Export).<br>- Giao diện `/crm/leads` (KPI Strip, Quick Filters, Slide-Over Quick Create, Inline Duplicate Warning, Convert Modal 1-Click, Import Modal). |
| **3** | `TASK-CRM-03` | **Hồ sơ Khách hàng 360° (Accounts & Contacts), Cây Công ty mẹ–con & Chuyển nhượng Owner** | - Backend `src/modules/crm/accounts/` & `contacts/` + API `/api/v1/crm/accounts/*`, `/api/v1/crm/contacts/*` (kèm PII masking config, Owner Transfer, Entity Versioning SHA-256 + `entity-version-access.service.ts`).<br>- Giao diện `/crm/accounts` & `/crm/accounts/[id]` (bố cục 3 cột 360°, Quick-Log Timeline, cây công ty mẹ–con, quản lý Contacts & Attachments, `EntityVersionHistoryDrawer`). |
| **4** | `TASK-CRM-04` | **Đa Pipeline Bán hàng & Kanban Deals Kéo-thả (`@dnd-kit` + LexoRank)** | - Backend `src/modules/crm/pipelines/` & `deals/` + API `/api/v1/crm/pipelines/*`, `/api/v1/crm/deals/*` (Board/List view, Atomic Move Stage + Optimistic Locking, Rotting Detection, Deal Members, Win/Loss bắt buộc lý do).<br>- Giao diện `/crm/deals` (Kanban ↔ Table Toggle, tổng giá trị Raw & Weighted trên mỗi cột, Rotting Badges) & `/crm/deals/[id]`. |
| **5** | `TASK-CRM-05` | **Danh mục Sản phẩm, Báo giá Đa phiên bản, Duyệt Chiết khấu (`CRM_QUOTE`) & Xuất PDF A4** | - Backend `src/modules/crm/products/` & `quotes/` + đăng ký hook `CRM_QUOTE` trong `register-module-hooks.ts` + Field-Level Security cho `cost_price`/`gross_margin`.<br>- API `/api/v1/crm/products/*`, `/api/v1/crm/quotes/*`, xuất PDF Báo giá A4 song ngữ (`pdfmake`).<br>- Giao diện `/crm/products`, `/crm/quotes`, `/crm/quotes/[id]` (bảng kê động, tạo phiên bản v1/v2..., hộp phê duyệt trực tiếp giống Proposals/Payments). |
| **6** | `TASK-CRM-06` | **Hợp đồng Kinh doanh, Đợt thanh toán, Bàn giao Dự án (`Projects`) & Gia hạn** | - Migration `#34` (liên kết optional `projects.crm_account_id`, `projects.crm_contract_id`).<br>- Backend `src/modules/crm/contracts/` + hook `CRM_CONTRACT` + API milestones/collect + 1-Click Create Project + 1-Click Renewal Deal + PDF Hợp đồng.<br>- Giao diện `/crm/contracts` & `/crm/contracts/[id]` (tiến độ thu tiền trực quan, cảnh báo hết hạn 60/30/7 ngày). |
| **7** | `TASK-CRM-07` | **Hoạt động CSKH, Ticket SLA, Dashboard Kinh doanh, Mục tiêu Năm & Kiểm thử Toàn diện** | - Backend `src/modules/crm/activities/`, `tickets/` (tái sử dụng `sla-calculator.ts`), `dashboard/`, `targets/`, `settings/`.<br>- Giao diện `/crm/activities`, `/crm/tickets`, `/crm/dashboard` (Recharts Funnel, Revenue vs Target, Leaderboard, Action Center), `/crm/settings` (gồm Quản trị Chính sách Ngưỡng duyệt + Simulator).<br>- Bộ kiểm thử bảo mật (Anti-IDOR, Branch Isolation, Field-Level Margin Security, Export Audit, Formula Injection), i18n AST Audit, Multi-Year check, Seed dữ liệu mẫu CRM tiếng Việt & đồng bộ `master-testcases.xlsx`. |

---

## 8. Quyết định Chính sách Đã Chốt (`APPROVED — 2026-12-09`) & Quality Gate Cuối Chương trình

1. **Phân tách B2B & B2C độc lập:** Giữ cả 2 mô hình nhưng vận hành tách bạch hoàn toàn theo `customer_segment` (`B2B` / `B2C`) ở Database, Pipeline, Form nhập liệu, Danh sách/Kanban, Mục tiêu doanh số và Bộ lọc Dashboard.
2. **Ngưỡng duyệt tùy chỉnh linh hoạt:** Quản trị viên cấu hình tự do theo từng trường hợp thông qua bảng `crm_approval_policies` và UI quản trị + Simulator tại `/crm/settings` (seed sẵn bộ quy tắc mẫu làm điểm khởi đầu, không hardcode trong code).
3. **Triển khai đủ 7 Task (`TASK-CRM-01`..`TASK-CRM-07`) & Quality Gate bắt buộc sau khi hoàn tất:**
   - **Reviewer duyệt độc lập 2–3 vòng (Rounds 1–3):** Soát 5 lớp (Spec, DB, API, UI/UX, Chuẩn code & MIT), kiểm định bảo mật (Anti-IDOR, Branch Isolation, Field-Level Security, Formula Injection, Upload) và sửa triệt để mọi phát hiện.
   - **Tester kiểm thử độc lập 2 vòng (Rounds 1–2):** Chạy Unit Tests, API Live Integration Tests, Security & Multi-Year Tests, i18n AST Audit, Full Regression (`vitest`, `typecheck`, `lint`, `next build`) và cập nhật toàn bộ Master Test Cases mới vào `.agents/test-cases/master-testcases.json` + đồng bộ `.agents/test-cases/master-testcases.xlsx`.
