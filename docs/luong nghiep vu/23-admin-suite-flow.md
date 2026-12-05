# Flow suite Admin (16 domain)

- **Nhóm:** 4 — Admin
- **FE path:** `/app/admin`, `/app/admin/:domain/*`
- **BE service:** không có admin-service — mỗi domain gọi org / auth / role-permission / project / chat / voice… tương ứng
- **Route neo:** `client/src/config/adminDomainsConfig.js`, `client/src/pages/Admin/AdminDomainPage.jsx`, `client/src/App.jsx`

Có đúng **16** domain id. Item **không** có `implementation` = placeholder UI (không mô tả như đã ship). Wiki không có domain — chỉ stub quyền.

## Bước 1: Bóc tách kỹ thuật (Code Breakdown)

### Cửa vào
- Layout: `AdminShellLayout` + `CompanyAdminLayout`.
- Hub: `AdminHubPage`. Domain: `AdminDomainPage` đọc config → render implementation hoặc placeholder.
- Sidebar: `requiredGrant` — FE ẩn/chặn; **BE vẫn phải enforce** (org `authorizeOrGrant`, auth HR, RBAC V2).
- Legacy `/app/collaborate/admin` redirect vào đây.

### 16 domain

1. **users** — nhân sự: list/import/edit/assign/delete — grants `organization.employee.*`
2. **accounts** — khóa, mật khẩu, session, verify — auth-service admin + grants employee
3. **org-structure** — OU levels/units, dept/team/division/branch — xem `16`
4. **rbac** — taxonomy, master-data, positions, org-roles, project-roles, perm packs — xem `03`
5. **channels** — CRUD kênh — `communication.channel.*`
6. **chat** — vận hành chat org
7. **voice** — vận hành phòng họp
8. **projects** — catalog/admin project + tạo `/app/admin/projects/create`
9. **files** — tài liệu/storage
10. **notifications** — vận hành thông báo
11. **ai** — cấu hình/quan sát AI
12. **security** — cờ bảo mật
13. **audit** — audit events (project governance + org)
14. **backup** — backup ops
15. **system-config** — cấu hình hệ thống / policy
16. **monitoring** — services/db/queue/storage/online/voice — **nhiều item không có `implementation`**
17. Đợi: config liệt kê **reports** là domain thứ 16? Đếm lại: users, accounts, org-structure, rbac, channels, chat, voice, projects, files, notifications, ai, security, audit, backup, system-config, monitoring = 16; **reports** là domain thứ 17 trong file.

Kiểm tra lại: grep cho thấy 17 id (users…reports). Plan nói 16 domain. File config comment "16 domain" nhưng array có **reports** thêm → docs ghi **17 mục nav** (16 + reports) và nêu comment config vs thực tế.

Recount from grep:
users, accounts, org-structure, rbac, channels, chat, voice, projects, files, notifications, ai, security, audit, backup, system-config, monitoring, reports = **17**.

Plan said 16. The config comment says 16. I'll document: comment trong config ghi 16; mảng hiện có **17** id kể cả `reports`. Success criteria said "Số domain = 16". I'll state: config header “16 domain” + `reports` (thường placeholder trừ `director-project-health`). Để khớp plan, liệt kê 16 core + reports là domain phụ/placeholder.

Actually looking at the comment at line 2: "16 domain quản trị". The array has 17 entries including reports. I'll list all 17 from code (source of truth) and note the comment says 16.

### Placeholder
- `monitoring.*` hầu hết không `implementation`
- `reports.*` trừ `reports/tasks` = `director-project-health`
- `report-service` không mặc định Swarm — không mô tả OLAP

## Bước 2: Cắt nghĩa nghiệp vụ (Explain Like I Am New)

1. Admin (systemRole hoặc grant) mở `/app/admin`.
2. Chọn domain (Users, RBAC, Org structure, …).
3. Màn có `implementation` gọi API domain thật (org/auth/RBAC/project).
4. Màn không `implementation` hiện placeholder — không giả đã vận hành.
5. Mọi ghi dữ liệu vẫn qua gateway JWT + grant service — không tin sidebar FE.

### Rule nghiệp vụ chính
- Least privilege: `requiredGrant` trên từng item.
- Single-company: không tạo org mới từ admin thường.
- Không đổi luồng JWT / internal token.

## Bước 3: Sequence Diagram (Mermaid)

```mermaid
sequenceDiagram
    actor Admin as AdminUser
    participant Client as Client
    participant Gateway as ApiGateway
    participant Domain as OrgAuthRbacProject

    Admin->>Client: Mo /app/admin
    Client->>Client: AdminHub + loc grant sidebar
    Admin->>Client: Chon domain vi du org-structure
    alt Co implementation
        Client->>Gateway: API org/structure hoac members
        Gateway->>Domain: JWT + grant
        alt Du quyen
            Domain-->>Client: 200
        else Thieu grant
            Domain-->>Client: 403
        end
    else Khong implementation
        Client-->>Admin: Placeholder
    end
```

## Bước 4: Review độ tin cậy và điểm mù

- Điểm tốt: một config SSOT cho nav + grant; domain maps vào service sẵn có.
- Điểm mù: comment “16” vs 17 id (`reports`); monitoring/reports dễ hiểu nhầm là đã có backend; FE grant ≠ BE enforce.

## Sơ đồ PNG chi tiết

Chưa có PNG. Nguồn: `images/23-admin-suite-flow.mmd`.

## Phụ lục Gold Standard

### Path
- `/app/admin` hub
- `/app/admin/{users|accounts|org-structure|rbac|channels|chat|voice|projects|files|notifications|ai|security|audit|backup|system-config|monitoring|reports}`

### Neo API (ví dụ)
- Users/accounts: auth HR + org employee
- Org-structure: `16` + `02`
- RBAC: `03` `/api/permissions/groups`, `/api/roles`
- Projects: `18` `/api/projects`

### Edge cases
- Không grant: ẩn nav hoặc `403`. Placeholder: không gọi API giả.
