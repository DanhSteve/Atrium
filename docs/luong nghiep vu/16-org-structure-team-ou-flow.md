# Flow cây tổ chức (Branch / Division / Team / OU)

- **Nhóm:** 2 — Company (quản trị cấu trúc cũng ở Admin)
- **FE path:** `/app/company/home` (đọc); `/app/admin/org-structure` (ghi)
- **BE service:** `organization-service`
- **Route neo:** `services/organization-service/src/routes/hierarchyRoutes.js`, `teamRoutes.js`, `organizationRoutes.js` (`/:orgId/structure/*`)

## Bước 1: Bóc tách kỹ thuật (Code Breakdown)

### Điểm vào — hai lớp API

1. **OU / structure (ưu tiên admin mới)** — comment trong `hierarchyRoutes.js`:
   - `GET/PUT /api/organizations/:orgId/structure/levels`
   - `GET/POST/PUT/DELETE /api/organizations/:orgId/structure/units`
   - `POST .../structure/apply-template`, `.../backfill`
   - `GET/PUT .../structure/units/:unitId/members`
   - Grant: `organization.structure.view` / `organization.structure.update`

2. **Hierarchy legacy (dual-read)** — Branch → Division → Department → Team:
   - `GET/POST /branches`, `PUT /branches/:branchId` — grant `organization.branch.*`
   - Division: `organization.division.*`
   - Team: `organization.team.create|update|view` — `teamRoutes.js` + hierarchy `POST /teams`, `PUT /teams/:teamId`
   - Channel gắn team: `GET/POST /teams/:teamId/channels` — grant `communication.channel.*`

### Model
- `Branch`, `Division`, `Department`, `Team`, `OrganizationalUnit`, `Membership` + placement (`structurePlacement.service`).
- Team: leader / members — **không** phải channel.

## Bước 2: Cắt nghĩa nghiệp vụ (Explain Like I Am New)

1. Công ty một (single-company) có một org; cấu trúc bên trong là chi nhánh, khối, phòng, nhóm.
2. Admin mở `/app/admin/org-structure` để thêm đơn vị (OU) hoặc dùng template.
3. Gán nhân sự vào unit / team (placement).
4. Mỗi team có thể có kênh `kind=team`; project có thể có workgroup channel (S2S).
5. User Company Home thấy phạm vi phòng/nhóm mình được xếp.

### Rule nghiệp vụ chính
- Ghi cấu trúc: owner/admin hoặc grant `organization.structure.*` / `organization.team.*` / `organization.branch.*`.
- Hierarchy legacy **deprecated cho UI admin mới** — vẫn giữ dual-read.
- Team ≠ Channel (`13`).

## Bước 3: Sequence Diagram (Mermaid)

```mermaid
sequenceDiagram
    actor Admin as OrgAdmin
    participant Client as Client
    participant Gateway as ApiGateway
    participant OrgSvc as OrganizationService
    participant Mongo as OrgMongo

    Admin->>Client: Mo /app/admin/org-structure
    Client->>Gateway: GET /api/organizations/:orgId/structure/units
    Gateway->>OrgSvc: protect + organization.structure.view
    OrgSvc->>Mongo: List OrganizationalUnit
    OrgSvc-->>Client: Cay OU

    alt Tao Team qua hierarchy legacy
        Client->>Gateway: POST .../departments/:deptId/teams
        OrgSvc->>OrgSvc: authorizeOrGrant organization.team.create
        OrgSvc->>Mongo: Insert Team
        OrgSvc-->>Client: 201
    else Tao unit OU
        Client->>Gateway: POST .../structure/units
        OrgSvc->>Mongo: Insert OrganizationalUnit
        OrgSvc-->>Client: 201
    end

    alt Thieu grant
        OrgSvc-->>Client: 403
    end
```

## Bước 4: Review độ tin cậy và điểm mù

- Điểm tốt: grant tách branch/division/team/structure; OU là hướng admin mới.
- Điểm mù: hai cây (hierarchy vs OU) dễ lệch dữ liệu nếu client ghi cả hai; placement sync S2S (`sync-membership-placement`) cần token nội bộ.

## Sơ đồ PNG chi tiết

Chưa có PNG. Nguồn: `images/16-org-structure-team-ou-flow.mmd` (mermaid Bước 3).

## Phụ lục Gold Standard (bổ sung chi tiết endpoint)

### Grants
- `organization.branch.create|update`
- `organization.division.create|update`
- `organization.department.create`
- `organization.team.create|update|view|delete` (`teamRoutes`)
- `organization.structure.view|update`
- `communication.channel.create|update|delete`

### Edge cases
- Single-company: không tạo org thứ hai; vẫn CRUD unit/team trong org duy nhất.
- Thiếu grant: `403`. Unit không tồn tại: `404`.
