# Test Log — `TASK-20261203-RBAC-RETEST`: Retest 6 Fail Cases (`TC-RBAC-004` → `TC-RBAC-009`)

- **Task ID:** `TASK-20261203-RBAC-RETEST`
- **Ngày thực thi:** `2026-12-03`
- **Agent:** Tester (`/tester` Standalone Mode)
- **Môi trường:** `NODE_ENV=development` | Local MySQL `127.0.0.1 / operon_hub` | Live Server `http://localhost:3000`
- **Lệnh đã chạy:**
  - `npx vitest run tests/unit/rbac-security-hardening.test.ts` → **6/6 PASS** (`9ms`)
  - Retest thực chiến API trên `http://localhost:3000` đối soát toàn bộ 6 case đang ở trạng thái `FAIL` trong `.agents/test-cases/master-testcases.json`.
- **Trạng thái tổng thể:** `PASS` (Loop 2 — **100% PASS**: 6/6 case cũ `TC-RBAC-004` → `TC-RBAC-009` PASS + `TC-RBAC-010` đã fix và xác nhận **PASS** 28/28 checks trên `http://localhost:3000` + Vitest RBAC **20/20 PASS**).

---

## 1. Kết quả Retest 6 Case `FAIL` cũ (`6/6 PASS`)

| TC_ID | Module | Spec Ref | Kết quả mới | Chi tiết thực tế (HTTP & Output) |
| :--- | :--- | :--- | :--- | :--- |
| `TC-RBAC-004` | `approvals` | `API-RBAC-03` | **PASS** | `manager.tech` (HQ/TECH): `GET /approvals/inbox` = `200` (`0` đơn FIN), `GET /proposals/12` = `403`, `GET /payments/12` = `403`, `GET /approvals/16/history` = `403`. `manager.hcm` (HCM): `GET /approvals/inbox` = `200` (`0` đơn FIN), `GET /proposals/12` = `404`, `GET /payments/12` = `404`, `GET /approvals/16/history` = `403`. Self-approval: `manager.tech` tạo & gửi đề xuất #21 (approval #26) → `POST /approvals/26/action` (`APPROVE`) bị chặn **`403 FORBIDDEN`**; tự `CANCEL` = `200`. |
| `TC-RBAC-005` | `payments` | `API-RBAC-04` | **PASS** | `employee.tech1`: `GET /payments/options` = `200` (`projects: []`, `proposals: 0`, `budgets: 0` — không lộ `PRJ-SECRET-01`/`PRJ-HCM-01` hay đề xuất người khác); `GET /payments/budgets/options` = `200` chỉ trả 1 quỹ HQ không gắn phòng ban (`departmentId: null`) và **mask toàn bộ số tiền về `0`**. `manager.tech`: `GET /payments/budgets/4` (HR), `/3` (MKT), `/2` (OPS) đều trả **`404 BUDGET_NOT_FOUND`**, chỉ đọc được quỹ thuộc phạm vi (`/1` TECH, `/5` PROJ). `hr.manager`: `GET /payments/budgets/export/excel` bị chặn **`403 FORBIDDEN`**. |
| `TC-RBAC-006` | `hrm` | `API-RBAC-05` | **PASS** | `it.support`, `finance`, `pmo` gọi `GET /hrm/employees/14/documents/1/download` (`cccd-nv0014.pdf`) và `manager.tech` gọi `GET /hrm/employees/13/documents/2/download` (`cccd-nv0013.pdf`) → cả 4 vai trò đều bị chặn **`403 FORBIDDEN`** (*"Bạn không có quyền truy cập tài liệu hồ sơ nhạy cảm của nhân viên này."*). |
| `TC-RBAC-007` | `hrm` | `API-RBAC-06` | **PASS** | `hr.staff.hq` (`BRANCH: HQ`): `POST /hrm/employees/13/work-histories` (`changeType: TRANSFER`, `toBranchId: 29 [HCM]`) → **`404 NOT_FOUND`**; `POST /hrm/attendance/holidays` (`branchId: 29`) → **`404 NOT_FOUND`** và (`branchId: null`) → **`403 FORBIDDEN`**; `POST /hrm/attendance/shifts` (`branchId: 29`) → **`404 NOT_FOUND`**. `manager.tech`: `GET /hrm/dashboard/summary` trả `kpis.assets = { total: 1, assigned: 1, available: 0 }`, khớp 100% với `1` tài sản phòng TECH trên `GET /hrm/admin-ops/assets`. |
| `TC-RBAC-008` | `projects` | `API-RBAC-07` | **PASS** | `employee.tech1`: `GET /projects/4` (`PRJ-SECRET-01`, `PRIVATE_INVITE`) → **`403 PROJECT_ACCESS_DENIED`**; `GET /projects/5` (`PRJ-HCM-01`, `BRANCH: HCM`) → **`404 PROJECT_NOT_FOUND`**; non-member trên dự án `PUBLIC_COMPANY` (task #1): `POST /tasks/1/comments` → **`403 PROJECT_CONTRIBUTE_DENIED`** và `POST /pm/timelogs` → **`403 PROJECT_CONTRIBUTE_DENIED`**. |
| `TC-RBAC-009` | `hrm` | `FR-RBAC-01` | **PASS** | `it.support`, `finance`, `pmo` gọi `POST /api/v1/hrm/requests/leaves` (ngày làm việc trong tuần) → cả 3 đều tạo thành công **`HTTP 201`** (đã xóa dọn sạch các đơn test sau khi chạy). |

---

## 2. Case `FAIL` Mới Phát Hiện Trong Quá Trình Retest (`1 FAIL` — Chuyển Coder)

| TC_ID | Module | Mức độ | Kết quả | Chi tiết lỗi & Bước tái hiện |
| :--- | :--- | :--- | :--- | :--- |
| `TC-RBAC-010` | `hrm` | **HIGH (Privacy / Data Scope Leak)** | **FAIL** | **Hiện tượng:** Hệ quả sau khi cấp quyền ESS `hrm.requests.read` cho 3 vai trò chuyên môn đơn lẻ (`IT_SUPPORT`, `FINANCE_ACCOUNTANT`, `PMO_MANAGER`) — vốn có `dataScope = 'ALL'` cho mảng chuyên môn riêng (IT/Tài chính/Dự án) — cả 3 tài khoản đều đọc được **toàn bộ đơn nghỉ phép cá nhân (kể cả bản `DRAFT`) của mọi nhân viên khác**.<br>**Bước tái hiện:**<br>1. Đăng nhập `it.support@operonhub.local`, `finance@operonhub.local`, hoặc `pmo@operonhub.local`.<br>2. Gọi `GET /api/v1/hrm/requests/leaves?limit=10` → **HTTP 200**, trả về cả 5 đơn (`NV0010`, `NV0008`, `NV0011`, `NV0014`, `NV0013` ở trạng thái `DRAFT`).<br>3. Gọi trực tiếp `GET /api/v1/hrm/requests/leaves/2` (đơn của `NV0014` — Lý Thị Ngọc Bích) → **HTTP 200** (thay vì `403`/`404`).<br>**Nguyên nhân gốc:**<br>- `src/modules/hrm/requests/leave-requests.service.ts` dùng `resolveEmployeeAccessScope(auth)` từ `src/modules/hrm/employees/employees.scope.ts:37-47`.<br>- Hàm `resolveEmployeeAccessScope(auth)` chỉ kiểm tra `auth.dataScope === 'ALL'`, không phân biệt vai trò quản lý nhân sự (`SUPER_ADMIN`, `EXECUTIVE`, `HR_MANAGER`, `HR_STAFF`, `PAYROLL_ACCOUNTANT`) với vai trò chuyên môn khác (`IT_SUPPORT`, `FINANCE_ACCOUNTANT`, `PMO_MANAGER`). |

---

## 3. Kết quả Retest Loop 2 sau khi Coder fix (`TC-RBAC-010` → **PASS**)

- **Ngày thực thi:** `2026-12-03` (Loop 2/3)
- **Unit Test:** `npx vitest run tests/unit/rbac-security-hardening.test.ts` → **20/20 PASS** (`11ms`)
- **Live API Test (`http://localhost:3000` — 28/28 PASS):**
  - **4 vai trò chuyên môn không thuộc khối quản lý HRM (`it.support`, `finance`, `pmo`, `admin.ops.hq`):**
    - `GET /api/v1/hrm/requests/leaves` → `HTTP 200`, chỉ trả đúng đơn của chính mình (`NV0011` / `NV0008` / `NV0010` / `[]`), **0 rò rỉ** đơn nhân viên khác.
    - `GET /api/v1/hrm/requests/leaves/2` (đơn của `NV0014`) → cả 4 tài khoản đều bị chặn **`403 FORBIDDEN`**.
    - `GET /api/v1/hrm/requests/overtimes`, `GET /api/v1/hrm/requests/business-trips`, `GET /api/v1/hrm/requests/leave-balances?year=2026` → **0 rò rỉ** dữ liệu nhân viên khác.
  - **Regression `TC-RBAC-009`:** `it.support`, `finance`, `pmo` gọi `POST /api/v1/hrm/requests/leaves` vẫn tạo thành công **`HTTP 201`** (đã xóa dọn sạch 3 đơn test `#15, #16, #17`).
  - **Regression 5 vai trò quản lý:**
    - `hr.manager` (`ALL`): `GET /leaves` đủ toàn bộ đơn, `GET /leaves/2` = `200`.
    - `hr.staff.hq` (`BRANCH: HQ`): `GET /leaves/2` (HQ) = `200`.
    - `manager.tech` (`DEPARTMENT: TECH`): `GET /leaves` trả đúng 3 đơn phòng `TECH` (`NV0010, NV0011, NV0013`), `GET /leaves/2` (FIN) = **`403`**.
    - `manager.hcm` (`DEPARTMENT: HCM_TECH`): `GET /leaves/2` (HQ) = **`404`**.
    - `payroll` (`ALL`): `GET /leaves/2` = `200`.
- **Ghi chú ngoài phạm vi RBAC:** Khi chạy toàn bộ `npm test`, phát hiện 1 test không liên quan đang fail sẵn ở `tests/unit/i18n.test.ts` (`src/components/ui/Loading.tsx:171 -> "Đang tải..."`).
