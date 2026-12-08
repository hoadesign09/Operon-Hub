const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');

const SCREENSHOT_DIR = path.resolve(__dirname, '../reports/uxui-screenshots');
const OUTPUT_XLSX = path.resolve(__dirname, '../reports/2026-12-03_UXUI-AUDIT.xlsx');

function getPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { width, height };
}

const UX_FINDINGS = [
  {
    id: 'UX-001',
    severity: 'Medium',
    module: 'Auth',
    page: '/login — Đăng nhập Hệ thống',
    viewport: 'Mobile 390x844',
    category: 'Responsive',
    element: 'Nhóm nút chuyển chế độ Sáng/Tối (Theme Toggle) góc trên bên phải',
    description:
      'Trên Mobile (< 640px), cả nút chuyển giao diện đơn (icon mặt trăng) VÀ thanh chuyển 3 chế độ (Sáng / Tối / Hệ thống) cùng hiển thị song song và dính sát nhau.',
    recommendation:
      'Bỏ `inline-flex` ghi đè trong `containerCls` của `ThemeToggle` để `hidden sm:inline-flex` ẩn đúng thanh 3 nút trên Mobile.',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-001.png',
    coderFix:
      'src/components/portal/ThemeToggle.tsx — Gỡ `inline-flex` trùng trong `containerCls`, giữ `hidden sm:inline-flex` trên container 3 nút.',
    retestNote:
      'PASS: Mobile 390x844 `/login` chỉ hiển thị đúng 1 nút ThemeToggle đơn (`visibleThemeBtns: 1`), không còn trùng thanh 3 nút.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-001_after.png',
  },
  {
    id: 'UX-002',
    severity: 'Low',
    module: 'Dashboard',
    page: '/dashboard — Tổng quan Hệ thống',
    viewport: 'Desktop 1440x900',
    category: 'Language/Formatting',
    element: 'Khối "Trạng thái Ứng dụng" & "Cơ sở dữ liệu MySQL" ở cuối trang',
    description:
      'Hiển thị nguyên chuỗi tiếng Anh kỹ thuật `HEALTHY (development)` và `UP` trên giao diện tiếng Việt.',
    recommendation:
      'Việt hóa nhãn trạng thái hệ thống (`Hoạt động ổn định`, `Môi trường phát triển`, `Đang kết nối`).',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-002.png',
    coderFix:
      'src/components/system/SystemStatusCard.tsx — Việt hóa `HEALTHY/DEGRADED`, `UP/DOWN` và nhãn môi trường theo locale.',
    retestNote:
      'PASS: Hiển thị đầy đủ tiếng Việt (`Hoạt động ổn định`, `(Môi trường phát triển)`, `Đang kết nối`), không còn `HEALTHY`/`UP`.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-002_after.png',
  },
  {
    id: 'UX-003',
    severity: 'Low',
    module: 'Shell',
    page: 'Global Shell — Sidebar trái (mọi trang)',
    viewport: 'Desktop 1440x900',
    category: 'Typography/Wrapping',
    element: 'Mục menu "Quyền & Phân quyền hệ thống" và nhóm "QUAN HỆ KHÁCH HÀNG (CRM)"',
    description:
      'Các nhãn bị cắt chữ bằng dấu `...` (`truncate`) nhưng thiếu thuộc tính `title` tooltip khi di chuột.',
    recommendation:
      'Bổ sung `title={group.title}` và `title={item.label}` cho toàn bộ tiêu đề nhóm & mục menu trong Sidebar.',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-003.png',
    coderFix:
      'src/layouts/PortalShell.tsx — Bổ sung `title={group.title}` và `title={item.label}` trên nút nhóm và link điều hướng Sidebar.',
    retestNote:
      'PASS: Cả `"Quyền & Phân quyền hệ thống"` và `"Quan hệ Khách hàng (CRM)"` đều có thuộc tính `title` đầy đủ.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-003_after.png',
  },
  {
    id: 'UX-004',
    severity: 'High',
    module: 'Shell',
    page: 'Global Shell — Topbar (mọi trang sau đăng nhập)',
    viewport: 'Mobile 390x844',
    category: 'Layout/Overflow',
    element: 'Thanh `<header>` (Hamburger Menu, BranchSelector, ThemeToggle, VI/EN, Chuông, Avatar)',
    description:
      'Topbar tràn ngang `471px > 390px` (dư 81px): Bộ chọn chi nhánh đè lấp nút Hamburger Menu; 2 bộ ThemeToggle trùng nhau gây dải tràn xám bên phải trên mọi trang Mobile.',
    recommendation:
      'Ẩn thanh 3 nút ThemeToggle dưới `sm`, đặt `shrink-0` cho nút Hamburger, ẩn breadcrumb/title trên Topbar `< sm`, giới hạn `BranchSelector` `max-w-[116px] truncate`.',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-004.png',
    coderFix:
      'src/layouts/PortalShell.tsx + ThemeToggle.tsx — Sửa Topbar `<header>` responsive, `shrink-0` Hamburger, `max-w-[116px]` BranchSelector, ẩn tiêu đề lặp trên `< sm`.',
    retestNote:
      'PASS: `headerScrollW = 390px`, `docScrollW = 390px`, nút Hamburger thoáng hoàn toàn (không bị đè), không còn dải tràn xám bên phải.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-004_after.png',
  },
  {
    id: 'UX-005',
    severity: 'Medium',
    module: 'Approvals',
    page: '/approvals — Hộp thư Phê duyệt',
    viewport: 'Desktop 1440x900',
    category: 'Language/Formatting',
    element: 'Cột `YÊU CẦU` (dòng phân loại phụ) & Modal chi tiết',
    description:
      'Hiển thị trực tiếp mã kỹ thuật nội bộ `payments/PAYMENT_STANDARD`, `proposals/PROPOSAL_STANDARD`, `it_requests/IT_ACCESS_SOFTWARE`; timeline rỗng trong modal không có text thông báo.',
    recommendation:
      'Ánh xạ `module/requestType` sang tiếng Việt thân thiện, bổ sung empty state cho timeline và `aria-label` cho nút đóng `X`.',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-005.png',
    coderFix:
      'src/app/(portal)/approvals/page.tsx — Thêm hàm `formatRequestTypeLabel`, empty state timeline và `aria-label="Đóng"` cho modal.',
    retestNote:
      'PASS: Cột Yêu cầu hiển thị nhãn tiếng Việt rõ ràng (`Thanh toán • Thanh toán tiêu chuẩn`, ...), không còn mã `payments/PAYMENT_STANDARD`.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-005_after.png',
  },
  {
    id: 'UX-006',
    severity: 'Medium',
    module: 'Settings',
    page: '/settings/users-roles — Quyền & Phân quyền hệ thống',
    viewport: 'Desktop 1440x900',
    category: 'Language/Formatting',
    element: 'Danh sách vai trò (cột trái) & Tiêu đề nhóm quyền (cột phải)',
    description:
      'Hiển thị mã enum tiếng Anh thô `Phạm vi: ALL`, `BRANCH`, `DEPARTMENT`, `OWN` và `MODULE: CAR_BOOKING`, `MODULE: CORE`.',
    recommendation:
      'Ánh xạ enum phạm vi (`Toàn công ty`, `Theo chi nhánh`, `Theo phòng ban`, `Cá nhân`) và tiêu đề phân hệ sang tiếng Việt.',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-006.png',
    coderFix:
      'src/app/(portal)/settings/users-roles/page.tsx — Thêm `DATA_SCOPE_LABELS`, `PERMISSION_MODULE_LABELS` và `aria-label="Đóng"` cho modal.',
    retestNote:
      'PASS: Tab Vai trò hiển thị `Phạm vi: Toàn công ty`, `Theo chi nhánh`... và tên phân hệ tiếng Việt đầy đủ.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-006_after.png',
  },
  {
    id: 'UX-007',
    severity: 'Medium',
    module: 'Settings',
    page: '/settings/workflows — Cấu hình Luồng Phê duyệt',
    viewport: 'Desktop 1440x900',
    category: 'Language/Formatting',
    element: 'Badge thẻ luồng duyệt, Dropdown lọc Module & Nút X modal',
    description:
      'Thẻ luồng duyệt hiện mã kỹ thuật (`car_booking/CAR_BOOKING`), dropdown lọc Module lẫn tiếng Anh (`Proposals`, `IT Requests`...), nút `X` modal thiếu `aria-label`.',
    recommendation:
      'Việt hóa danh sách Module trong dropdown, nhãn loại yêu cầu trên thẻ luồng và thêm `aria-label="Đóng"` cho nút `X`.',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-007.png',
    coderFix:
      'src/app/(portal)/settings/workflows/page.tsx — Thêm `WORKFLOW_MODULE_OPTIONS`, `formatWorkflowBadgeLabel` và `aria-label="Đóng"`.',
    retestNote:
      'PASS: Thẻ luồng duyệt hiển thị nhãn tiếng Việt, dropdown lọc phân hệ 100% tiếng Việt (`Tất cả phân hệ`, `Đề xuất & Tờ trình`, `Đặt xe Công tác`, ...).',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-007_after.png',
  },
  {
    id: 'UX-008',
    severity: 'High',
    module: 'Settings',
    page: '/settings/audit-logs — Nhật ký & Lịch sử Phiên bản',
    viewport: 'Desktop 1440x900',
    category: 'Layout/Overflow',
    element: 'Bảng danh sách lịch sử phiên bản (`<table>`)',
    description:
      'Trên Desktop 1440x900, bảng rộng `1369px` vượt khung chứa `1155px` (tràn 214px), cắt chữ cột `MÃ SHA-256` và đẩy khuất cột `LỊCH SỬ`.',
    recommendation:
      'Tối ưu bề rộng & padding các cột, rút gọn SHA-256 còn 8 ký tự kèm `title`, cố định `sticky right-0` cho cột `Lịch sử`.',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-008.png',
    coderFix:
      'src/app/(portal)/settings/audit-logs/page.tsx — Nén padding `px-2.5`, giới hạn `max-w` + `truncate` có tooltip, rút gọn SHA-256 8 ký tự, `sticky right-0` cột `Lịch sử`.',
    retestNote:
      'PASS: Bảng vừa khít khung chứa (`tableScrollW = 1155px = wrapClientW`), cột `MÃ SHA-256` và cột `LỊCH SỬ` hiển thị trọn vẹn.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-008_after.png',
  },
  {
    id: 'UX-009',
    severity: 'Low',
    module: 'Settings',
    page: '/settings/audit-logs — Nhật ký & Lịch sử Phiên bản',
    viewport: 'Desktop 1440x900',
    category: 'Visual/Alignment',
    element: 'Cụm 3 nút hành động góc phải trên & 2 ô chọn ngày ở bộ lọc',
    description:
      'Nút `Tải lại` rớt xuống dòng thứ 2 lẻ loi trên Desktop 1440px; 2 ô `<input type="date">` hiển thị giống nhau (`mm/dd/yyyy`) thiếu nhãn `"Từ ngày"` / `"Đến ngày"`.',
    recommendation:
      'Đặt `xl:shrink-0 xl:flex-nowrap whitespace-nowrap` cho 3 nút header và bổ sung nhãn `"Từ ngày:"` / `"Đến ngày:"`.',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-009.png',
    coderFix:
      'src/app/(portal)/settings/audit-logs/page.tsx — Chỉnh cụm 3 nút `xl:flex-nowrap whitespace-nowrap` và bọc 2 ô ngày kèm nhãn `Từ ngày:` / `Đến ngày:`.',
    retestNote:
      'PASS: 3 nút hành động đầu trang nằm gọn trên 1 hàng ngang (`sameRow: true`) và 2 ô ngày có nhãn `"Từ ngày"` / `"Đến ngày"` rõ ràng.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-009_after.png',
  },
  {
    id: 'UX-010',
    severity: 'Medium',
    module: 'HRM',
    page: '/hrm/organization — Cơ cấu Tổ chức (HRM)',
    viewport: 'Desktop 1440x900',
    category: 'Visual/Alignment',
    element: 'Cụm nút `+ Thêm phòng ban` / `Thêm chức danh` & thanh 5 chế độ xem Org Chart',
    description:
      'Nút `+ Thêm phòng ban` chìm vào nền xanh đậm và xếp dọc với nút thứ 2; nút `"Danh sách cây"` trong thanh chế độ xem rớt xuống hàng thứ 2.',
    recommendation:
      'Cấp nền trắng tương phản (`bg-white text-[#1D4E89]`), xếp ngang 2 nút banner; đặt `sm:flex-nowrap whitespace-nowrap` cho 5 nút chế độ xem.',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-010.png',
    coderFix:
      'src/app/(portal)/hrm/organization/page.tsx + OrgChartTree.tsx — Đổi nút CTA sang nền trắng chữ xanh đậm, xếp ngang 2 nút banner và giữ 5 nút chế độ xem trên 1 hàng.',
    retestNote:
      'PASS: Nút `+ Thêm phòng ban` có nền trắng tương phản cao (`rgb(255, 255, 255)`), 2 nút banner nằm ngang 1 hàng, đủ 5 nút Org Chart trên 1 hàng duy nhất.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-010_after.png',
  },
  {
    id: 'UX-011',
    severity: 'Medium',
    module: 'HRM',
    page: '/hrm/employees — Hồ sơ Nhân viên 360°',
    viewport: 'Desktop 1440x900',
    category: 'Typography/Wrapping',
    element: 'Badge cột `TRẠNG THÁI` (`Chính thức`) & nút `Chi tiết` cột `THAO TÁC`',
    description:
      'Toàn bộ badge `"Chính thức"` bị ngắt 2 dòng (`Chính` / `thức`) và nút `"Chi tiết"` ngắt 2 dòng (`Chi` / `tiết`).',
    recommendation:
      'Thêm `whitespace-nowrap shrink-0` cho badge trạng thái, tài khoản Portal và nút `Chi tiết`.',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-011.png',
    coderFix:
      'src/app/(portal)/hrm/employees/page.tsx — Thêm `whitespace-nowrap shrink-0` cho cột & badge trạng thái, tài khoản Portal và nút `Chi tiết`.',
    retestNote:
      'PASS: Badge `"Chính thức"` (`height: 20px`) và nút `"Chi tiết"` (`height: 30px`) hiển thị gọn trên 1 dòng duy nhất.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-011_after.png',
  },
  {
    id: 'UX-012',
    severity: 'Low',
    module: 'HRM / Office',
    page: '/hrm/office/assets — Kho Tài sản & Cấp phát Thiết bị',
    viewport: 'Desktop 1440x900',
    category: 'Typography/Wrapping',
    element: 'Badge cột `TRẠNG THÁI` (`Đang cấp phát`) trong bảng tài sản',
    description:
      'Pill badge `"Đang cấp phát"` thiếu `whitespace-nowrap` nên bị ngắt thành 2 dòng trên Desktop 1440x900.',
    recommendation:
      'Thêm `whitespace-nowrap` cho thẻ `<td>` và badge trạng thái tài sản.',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-012.png',
    coderFix:
      'src/app/(portal)/hrm/office/assets/page.tsx — Bổ sung `whitespace-nowrap` cho cột và badge trạng thái.',
    retestNote:
      'PASS: Badge `"Đang cấp phát"` (`height: 20px`) hiển thị gọn trên 1 dòng duy nhất.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-012_after.png',
  },
  {
    id: 'UX-013',
    severity: 'Medium',
    module: 'HRM / Office',
    page: '/hrm/office/meeting-rooms — Quản lý & Đặt Phòng họp',
    viewport: 'Mobile 390x844',
    category: 'Responsive',
    element: 'Lưới Lịch Tháng 7 cột (`T2` → `CN`) & Dropdown lọc trạng thái',
    description:
      'Trên Mobile 390x844, lưới lịch tháng bị cắt khuất `T5–CN` (chỉ thấy `T2–T4`); dropdown lọc trạng thái còn lẫn tiếng Anh trong ngoặc (`Pending`, `In-progress`...).',
    recommendation:
      'Tối ưu lưới lịch tháng compact 7 cột trên `< md` (hiện chấm màu trạng thái, bấm mở chi tiết ngày) và bỏ phần tiếng Anh thừa trong dropdown.',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-013.png',
    coderFix:
      'src/app/(portal)/hrm/office/meeting-rooms/page.tsx — Lưới tháng responsive `w-full md:min-w-[780px]` kèm chấm màu compact trên mobile; bỏ chuỗi tiếng Anh thừa trong dropdown.',
    retestNote:
      'PASS: Đủ 7 cột `T2`–`CN` vừa khít trong 390px (`cnRight: 357px <= 390px`), dropdown trạng thái 100% tiếng Việt.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-013_after.png',
  },
  {
    id: 'UX-014',
    severity: 'Medium',
    module: 'Projects',
    page: '/projects/timesheets — Chấm giờ & Bảng công Dự án',
    viewport: 'Desktop 1440x900',
    category: 'Language/Formatting',
    element: 'Dải 7 thẻ ngày trong tuần (`Mon..Sun`) & Ô nhập số giờ',
    description:
      '7 thẻ ngày hiển thị thứ bằng tiếng Anh (`Mon..Sun`) dù mô tả ghi `(T2–CN)`; ô nhập số giờ chỉ hiện số `2` không có nhãn/đơn vị.',
    recommendation:
      'Việt hóa 7 thẻ ngày (`T2`–`T7`, `CN`) và bổ sung hậu tố `giờ` kèm `aria-label` cho ô nhập thời lượng.',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-014.png',
    coderFix:
      'src/app/(portal)/projects/timesheets/page.tsx — Ánh xạ thứ tiếng Việt `T2`–`CN` theo `locale`, bọc ô nhập số giờ với hậu tố `giờ`.',
    retestNote:
      'PASS: 7 thẻ ngày hiển thị thứ tiếng Việt (`T2`–`CN`) và ô nhập thời lượng có hậu tố `giờ` rõ ràng.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-014_after.png',
  },
  {
    id: 'UX-015',
    severity: 'Low',
    module: 'Projects',
    page: '/projects/workload — Bản đồ Phân bổ Nguồn lực',
    viewport: 'Desktop 1440x900',
    category: 'Language/Formatting',
    element: 'Hàng tiêu đề cột ngày (`<thead>`) của bảng Workload Heatmap',
    description:
      '14 cột ngày hiển thị ký hiệu thứ tiếng Anh (`TH, FR, SA, SU, MO, TU, WE`) thay vì tiếng Việt (`T2`–`T7`, `CN`).',
    recommendation:
      'Ánh xạ ký hiệu thứ theo locale đang chọn (`vi`: `T2`–`T7`, `CN`; `en`: `MO`–`SU`).',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-015.png',
    coderFix:
      'src/components/projects/WorkloadHeatmap.tsx — Dùng `locale` từ `useI18n()` hiển thị `CN, T2..T7` trên tiếng Việt.',
    retestNote:
      'PASS: Toàn bộ tiêu đề cột ngày trên Workload Heatmap hiển thị thứ tiếng Việt (`T2`–`T7`, `CN`).',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-015_after.png',
  },
  {
    id: 'UX-016',
    severity: 'Low',
    module: 'Projects',
    page: '/projects/dashboard — Tổng quan Danh mục Dự án',
    viewport: 'Desktop 1440x900',
    category: 'Typography/Wrapping',
    element: 'Trục X biểu đồ cột "Phân bổ Trạng thái Dự án & Velocity gần đây"',
    description:
      'Do tên Sprint quá dài, Recharts ẩn hoàn toàn nhãn trục X của cụm cột ở giữa (`Sprint 02`).',
    recommendation:
      'Đặt `interval={0}` và `tickFormatter` rút gọn nhãn trục X (`Sprint 01`, `Sprint 02`, `Sprint 03`).',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-016.png',
    coderFix:
      'src/app/(portal)/projects/dashboard/page.tsx — Thêm `interval={0}` và `tickFormatter` tách tên ngắn trước dấu `—` trên `<XAxis>`.',
    retestNote:
      'PASS: Biểu đồ Velocity hiển thị đủ toàn bộ 3 nhãn trục X ngắn gọn (`Sprint 01`, `Sprint 02`, `Sprint 03`), không bị bỏ sót cột giữa.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-016_after.png',
  },
  {
    id: 'UX-017',
    severity: 'Low',
    module: 'Services',
    page: '/services/car-booking — Đặt xe Công tác & Điều phối Đội xe',
    viewport: 'Desktop 1440x900',
    category: 'Visual/Alignment',
    element: 'Cụm điều khiển góc phải trên của banner (`Tất cả chi nhánh`, `Làm mới`, `Xuất Excel`, `+ Đặt xe công tác`)',
    description:
      'Cụm 4 điều khiển bị tràn bề ngang khiến nút CTA `+ Đặt xe công tác` rớt xuống hàng thứ 2 trên Desktop 1440x900.',
    recommendation:
      'Đặt `shrink-0 xl:flex-nowrap whitespace-nowrap` và giới hạn chiều rộng select chi nhánh (`max-w-[155px]`).',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-017.png',
    coderFix:
      'src/app/(portal)/services/car-booking/page.tsx — Cố định cụm điều khiển banner `shrink-0 xl:flex-nowrap`, `whitespace-nowrap` cho nút và `max-w-[155px]` cho select.',
    retestNote:
      'PASS: Toàn bộ 4 điều khiển trên banner (`Tất cả chi nhánh`, `Làm mới`, `Xuất Excel`, `+ Đặt xe công tác`) nằm gọn trên 1 hàng ngang duy nhất.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-017_after.png',
  },
  {
    id: 'UX-018',
    severity: 'Low',
    module: 'Services',
    page: '/services/proposals — Quản lý Đề xuất Nội bộ',
    viewport: 'Desktop 1440x900',
    category: 'Typography/Wrapping',
    element: 'Dropdown lọc chi nhánh (`"Mọi chi nhánh"`) ở cuối thanh bộ lọc',
    description:
      '2 dropdown (`Mọi ưu tiên` và `Mọi chi nhánh`) bị nhét chung vào 1 cột grid khiến chữ `"Mọi chi nhánh"` bị cắt thành `"Mọi chi nhá"`.',
    recommendation:
      'Tách ra 2 cột riêng (`lg:grid-cols-6`) với `min-w-[140px]` để hiển thị trọn vẹn văn bản.',
    statusBefore: 'FAIL',
    screenshotBefore: 'UX-018.png',
    coderFix:
      'src/app/(portal)/services/proposals/page.tsx — Chuyển thanh bộ lọc sang `lg:grid-cols-6` khi có >1 chi nhánh, tách 2 dropdown ra 2 cột độc lập.',
    retestNote:
      'PASS: Dropdown `"Mọi chi nhánh"` rộng `180px`, hiển thị đầy đủ văn bản không bị cắt chữ.',
    statusAfter: 'PASS',
    screenshotAfter: 'UX-018_after.png',
  },
];

const PAGES_AUDITED = [
  { group: 'Auth & Shell', route: '/login', name: 'Đăng nhập Hệ thống', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'FAIL', mobileAfter: 'PASS', issues: 'UX-001 (FIXED)' },
  { group: 'Auth & Shell', route: 'Global Shell', name: 'Sidebar, Topbar, User Menu, Branch Selector, Mobile Drawer', desktopBefore: 'FAIL', desktopAfter: 'PASS', mobileBefore: 'FAIL', mobileAfter: 'PASS', issues: 'UX-003, UX-004 (FIXED)' },
  { group: 'Core', route: '/dashboard', name: 'Tổng quan Hệ thống', desktopBefore: 'FAIL', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: 'UX-002 (FIXED)' },
  { group: 'Core', route: '/approvals', name: 'Hộp thư Phê duyệt (+ Modal chi tiết)', desktopBefore: 'FAIL', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: 'UX-005 (FIXED)' },
  { group: 'Settings', route: '/settings/branches', name: 'Quản lý Chi nhánh (+ Modal thêm)', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'Settings', route: '/settings/users-roles', name: 'Quyền & Phân quyền hệ thống', desktopBefore: 'FAIL', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: 'UX-006 (FIXED)' },
  { group: 'Settings', route: '/settings/workflows', name: 'Cấu hình Luồng Phê duyệt (+ Modal tạo)', desktopBefore: 'FAIL', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: 'UX-007 (FIXED)' },
  { group: 'Settings', route: '/settings/audit-logs', name: 'Nhật ký & Lịch sử Phiên bản (+ Modal chi tiết)', desktopBefore: 'FAIL', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: 'UX-008, UX-009 (FIXED)' },
  { group: 'HRM', route: '/hrm/organization', name: 'Cơ cấu Tổ chức (Org Chart / Phòng ban / Chức danh)', desktopBefore: 'FAIL', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: 'UX-010 (FIXED)' },
  { group: 'HRM', route: '/hrm/employees', name: 'Hồ sơ Nhân viên 360°', desktopBefore: 'FAIL', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: 'UX-011 (FIXED)' },
  { group: 'HRM', route: '/hrm/employees/[id]', name: 'Chi tiết Hồ sơ Nhân viên', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'HRM', route: '/hrm/contracts', name: 'Hợp đồng Lao động', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'HRM', route: '/hrm/attendance', name: 'Quản trị Chấm công, Ca làm & Ngày lễ', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'HRM', route: '/hrm/payroll', name: 'Tính lương & Phiếu lương', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'HRM', route: '/hrm/requests', name: 'Quản trị Đơn từ & Quỹ phép', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'HRM / Office', route: '/hrm/office/assets', name: 'Kho Tài sản & Cấp phát Thiết bị', desktopBefore: 'FAIL', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: 'UX-012 (FIXED)' },
  { group: 'HRM / Office', route: '/hrm/office/meeting-rooms', name: 'Quản lý & Đặt Phòng họp', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'FAIL', mobileAfter: 'PASS', issues: 'UX-013 (FIXED)' },
  { group: 'HRM / Office', route: '/hrm/office/announcements', name: 'Bản tin & Thông báo Nội bộ', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'ESS (My Portal)', route: '/my/profile', name: 'Hồ sơ của tôi', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'ESS (My Portal)', route: '/my/attendance', name: 'Chấm công của tôi', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'ESS (My Portal)', route: '/my/payslips', name: 'Phiếu lương của tôi', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'ESS (My Portal)', route: '/my/requests', name: 'Đơn từ & Quỹ phép của tôi', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'ESS (My Portal)', route: '/my/assets', name: 'Tài sản của tôi', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'ESS (My Portal)', route: '/my/tasks', name: 'Công việc của tôi (My Work Hub)', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'Projects', route: '/projects', name: 'Danh mục Dự án & Công việc', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'Projects', route: '/projects/[code]', name: 'Chi tiết Dự án (Kanban, Gantt, CPM, ...)', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'Projects', route: '/projects/dashboard', name: 'Tổng quan Danh mục Dự án', desktopBefore: 'FAIL', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: 'UX-016 (FIXED)' },
  { group: 'Projects', route: '/projects/templates', name: 'Thư viện Mẫu Dự án', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'Projects', route: '/projects/timesheets', name: 'Chấm giờ & Bảng công Dự án', desktopBefore: 'FAIL', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: 'UX-014 (FIXED)' },
  { group: 'Projects', route: '/projects/workload', name: 'Bản đồ Phân bổ Nguồn lực (Workload Heatmap)', desktopBefore: 'FAIL', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: 'UX-015 (FIXED)' },
  { group: 'Services', route: '/services', name: 'Trung tâm Dịch vụ Nhân viên', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'Services', route: '/services/proposals & /[id]', name: 'Đề xuất Nội bộ & Chi tiết', desktopBefore: 'FAIL', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: 'UX-018 (FIXED)' },
  { group: 'Services', route: '/services/it-requests & /[id]', name: 'Yêu cầu Hỗ trợ IT & Chi tiết Ticket', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'Services', route: '/services/payments & /[id]', name: 'Thanh toán, Tạm ứng & Quỹ Ngân sách', desktopBefore: 'PASS', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: '-' },
  { group: 'Services', route: '/services/car-booking & /[id]', name: 'Đặt xe Công tác & Điều phối Đội xe', desktopBefore: 'FAIL', desktopAfter: 'PASS', mobileBefore: 'Affected (UX-004)', mobileAfter: 'PASS', issues: 'UX-017 (FIXED)' },
];

async function main() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Operon Hub QA Tester (UX/UI Audit & Re-test)';
  workbook.created = new Date();

  const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  const headerFont = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
  const thinBorder = {
    top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  };

  // =========================================================================
  // Sheet 1: Tong_Quan_UXUI
  // =========================================================================
  const wsSummary = workbook.addWorksheet('Tong_Quan_UXUI');
  wsSummary.columns = [
    { header: 'Hạng mục thống kê', key: 'group', width: 32 },
    { header: 'Phân loại', key: 'label', width: 30 },
    { header: 'Trước fix (Vòng 1)', key: 'before', width: 20 },
    { header: 'Sau fix (Re-test)', key: 'after', width: 20 },
    { header: 'Ghi chú chi tiết', key: 'note', width: 46 },
  ];

  const highCount = UX_FINDINGS.filter((f) => f.severity === 'High').length;
  const medCount = UX_FINDINGS.filter((f) => f.severity === 'Medium').length;
  const lowCount = UX_FINDINGS.filter((f) => f.severity === 'Low').length;
  const passAfterCount = UX_FINDINGS.filter((f) => f.statusAfter === 'PASS').length;

  const summaryRows = [
    {
      group: 'Tổng quan Kiểm thử UX/UI',
      label: 'Tổng màn hình kiểm thử (Desktop & Mobile)',
      before: `${PAGES_AUDITED.length} màn hình`,
      after: `${PAGES_AUDITED.length} / ${PAGES_AUDITED.length} PASS`,
      note: 'Kiểm thử trực tiếp trên Chrome (1440x900 & 390x844), chỉ đánh giá UX/UI.',
    },
    {
      group: 'Tổng quan Kiểm thử UX/UI',
      label: 'Tổng lỗi UX/UI phát hiện & xử lý',
      before: `${UX_FINDINGS.length} FAIL`,
      after: `${passAfterCount}/${UX_FINDINGS.length} PASS (100%)`,
      note: 'Đính kèm đủ 36 ảnh chụp (18 ảnh TRƯỚC fix + 18 ảnh SAU fix) tại Sheet Chi_Tiet_Loi_UXUI.',
    },
    {
      group: 'Theo Mức độ (Severity)',
      label: 'High (Nghiêm trọng — P0)',
      before: `${highCount} FAIL`,
      after: `${highCount}/${highCount} PASS`,
      note: 'UX-004 (Topbar Mobile), UX-008 (Bảng Audit Logs Desktop).',
    },
    {
      group: 'Theo Mức độ (Severity)',
      label: 'Medium (Trung bình — P1)',
      before: `${medCount} FAIL`,
      after: `${medCount}/${medCount} PASS`,
      note: 'UX-001, UX-005, UX-006, UX-007, UX-010, UX-011, UX-013, UX-014.',
    },
    {
      group: 'Theo Mức độ (Severity)',
      label: 'Low (Nhẹ — P2)',
      before: `${lowCount} FAIL`,
      after: `${lowCount}/${lowCount} PASS`,
      note: 'UX-002, UX-003, UX-009, UX-012, UX-015, UX-016, UX-017, UX-018.',
    },
  ];

  const catMap = new Map();
  for (const f of UX_FINDINGS) {
    catMap.set(f.category, (catMap.get(f.category) || 0) + 1);
  }
  for (const [cat, cnt] of catMap.entries()) {
    summaryRows.push({
      group: 'Theo Nhóm lỗi (Category)',
      label: cat,
      before: `${cnt} FAIL`,
      after: `${cnt}/${cnt} PASS`,
      note: `${Math.round((cnt / UX_FINDINGS.length) * 100)}% tổng số hạng mục UX/UI đã khắc phục`,
    });
  }

  for (const r of summaryRows) {
    const row = wsSummary.addRow(r);
    row.height = 24;
    row.eachCell((cell, col) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
      cell.alignment = { vertical: 'middle', horizontal: col === 3 || col === 4 ? 'center' : 'left', wrapText: true };
      cell.border = thinBorder;
      if (col === 3 && String(r.before).includes('FAIL')) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF991B1B' } };
      }
      if (col === 4 && String(r.after).includes('PASS')) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF166534' } };
      }
    });
  }

  const s1Header = wsSummary.getRow(1);
  s1Header.height = 28;
  s1Header.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = thinBorder;
  });

  // =========================================================================
  // Sheet 2: Chi_Tiet_Loi_UXUI (BEFORE & AFTER SCREENSHOTS SIDE-BY-SIDE)
  // =========================================================================
  const wsDetails = workbook.addWorksheet('Chi_Tiet_Loi_UXUI', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  wsDetails.columns = [
    { header: 'Mã lỗi', key: 'id', width: 10 },
    { header: 'Mức độ', key: 'severity', width: 11 },
    { header: 'Phân hệ', key: 'module', width: 14 },
    { header: 'Trang / Route', key: 'page', width: 28 },
    { header: 'Viewport', key: 'viewport', width: 16 },
    { header: 'Loại lỗi', key: 'category', width: 18 },
    { header: 'Phần tử lỗi (Element)', key: 'element', width: 28 },
    { header: 'Mô tả lỗi TRƯỚC khi fix', key: 'description', width: 40 },
    { header: 'Trước fix', key: 'statusBefore', width: 11 },
    { header: 'Hình ảnh TRƯỚC khi fix (Lỗi)', key: 'screenshotBefore', width: 58 },
    { header: 'Nội dung Coder đã fix', key: 'coderFix', width: 38 },
    { header: 'Kết quả Re-test SAU khi fix', key: 'retestNote', width: 38 },
    { header: 'Sau fix', key: 'statusAfter', width: 11 },
    { header: 'Hình ảnh SAU khi fix (Đã xác nhận)', key: 'screenshotAfter', width: 58 },
  ];

  const MAX_IMG_W = 390;
  const MAX_IMG_H = 250;

  for (let i = 0; i < UX_FINDINGS.length; i++) {
    const f = UX_FINDINGS[i];
    const rowIndex = i + 2;

    const row = wsDetails.addRow({
      id: f.id,
      severity: f.severity,
      module: f.module,
      page: f.page,
      viewport: f.viewport,
      category: f.category,
      element: f.element,
      description: f.description,
      statusBefore: f.statusBefore,
      screenshotBefore: '',
      coderFix: f.coderFix,
      retestNote: f.retestNote,
      statusAfter: f.statusAfter,
      screenshotAfter: '',
    });

    let maxDispH = 180;

    // Embed BEFORE screenshot (col index 9 => column J, 0-based col = 9)
    const beforePath = path.join(SCREENSHOT_DIR, f.screenshotBefore);
    if (fs.existsSync(beforePath)) {
      const { width: origW, height: origH } = getPngDimensions(beforePath);
      const scale = Math.min(MAX_IMG_W / origW, MAX_IMG_H / origH);
      const dispW = Math.round(origW * scale);
      const dispH = Math.round(origH * scale);
      if (dispH > maxDispH) maxDispH = dispH;

      const imageId = workbook.addImage({ filename: beforePath, extension: 'png' });
      wsDetails.addImage(imageId, {
        tl: { col: 9.08, row: rowIndex - 1 + 0.06 },
        ext: { width: dispW, height: dispH },
        editAs: 'oneCell',
      });
    } else {
      row.getCell(10).value = `[Thiếu ảnh: ${f.screenshotBefore}]`;
    }

    // Embed AFTER screenshot (col index 13 => column N, 0-based col = 13)
    const afterPath = path.join(SCREENSHOT_DIR, f.screenshotAfter);
    if (fs.existsSync(afterPath)) {
      const { width: origW, height: origH } = getPngDimensions(afterPath);
      const scale = Math.min(MAX_IMG_W / origW, MAX_IMG_H / origH);
      const dispW = Math.round(origW * scale);
      const dispH = Math.round(origH * scale);
      if (dispH > maxDispH) maxDispH = dispH;

      const imageId = workbook.addImage({ filename: afterPath, extension: 'png' });
      wsDetails.addImage(imageId, {
        tl: { col: 13.08, row: rowIndex - 1 + 0.06 },
        ext: { width: dispW, height: dispH },
        editAs: 'oneCell',
      });
    } else {
      row.getCell(14).value = `[Thiếu ảnh: ${f.screenshotAfter}]`;
    }

    row.height = Math.max(165, Math.round(maxDispH * 0.78) + 18);

    row.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
      cell.alignment = {
        vertical: 'top',
        horizontal: [1, 2, 3, 5, 9, 13].includes(colNumber) ? 'center' : 'left',
        wrapText: true,
      };
      cell.border = thinBorder;

      if (colNumber === 1) {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      }
      if (colNumber === 2) {
        if (f.severity === 'High') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF991B1B' } };
        } else if (f.severity === 'Medium') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF92400E' } };
        } else {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF075985' } };
        }
      }
      if (colNumber === 9) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF991B1B' } };
      }
      if (colNumber === 13) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF166534' } };
      }
    });
  }

  const s2Header = wsDetails.getRow(1);
  s2Header.height = 30;
  s2Header.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder;
  });
  wsDetails.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: UX_FINDINGS.length + 1, column: 13 },
  };

  // =========================================================================
  // Sheet 3: Danh_Muc_Trang_Kiem_Thu (BEFORE vs AFTER)
  // =========================================================================
  const wsPages = workbook.addWorksheet('Danh_Muc_Trang_Kiem_Thu', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  wsPages.columns = [
    { header: 'STT', key: 'stt', width: 7 },
    { header: 'Nhóm chức năng', key: 'group', width: 18 },
    { header: 'Route', key: 'route', width: 30 },
    { header: 'Tên màn hình', key: 'name', width: 42 },
    { header: 'Desktop (Trước fix)', key: 'desktopBefore', width: 18 },
    { header: 'Desktop (Sau fix)', key: 'desktopAfter', width: 18 },
    { header: 'Mobile (Trước fix)', key: 'mobileBefore', width: 20 },
    { header: 'Mobile (Sau fix)', key: 'mobileAfter', width: 18 },
    { header: 'Mã lỗi liên quan', key: 'issues', width: 22 },
  ];

  PAGES_AUDITED.forEach((p, idx) => {
    const row = wsPages.addRow({ stt: idx + 1, ...p });
    row.height = 22;
    row.eachCell((cell, col) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: [1, 5, 6, 7, 8, 9].includes(col) ? 'center' : 'left',
        wrapText: true,
      };
      cell.border = thinBorder;

      if ([5, 6, 7, 8].includes(col)) {
        const val = String(cell.value || '');
        if (val === 'PASS') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF166534' } };
        } else if (val === 'FAIL') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF991B1B' } };
        } else if (val.startsWith('Affected')) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
          cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF92400E' } };
        }
      }
    });
  });

  const s3Header = wsPages.getRow(1);
  s3Header.height = 28;
  s3Header.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder;
  });
  wsPages.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: PAGES_AUDITED.length + 1, column: 9 },
  };

  await workbook.xlsx.writeFile(OUTPUT_XLSX);
  console.log(
    `[OK] Đã xuất báo cáo UX/UI Excel (36 ảnh đối chiếu Trước/Sau fix) tại: ${OUTPUT_XLSX}`,
  );
}

main().catch((err) => {
  console.error('[ERROR] Xuất Excel UX/UI thất bại:', err);
  process.exit(1);
});
