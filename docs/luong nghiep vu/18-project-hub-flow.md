# Flow Project Hub (picker, tạo project, module theo phase)

- **Nhóm:** 3 — Projects
- **FE path:** `/app/projects`, `/app/projects/new`, `/app/projects/new-ai`, `/app/projects/:projectId/:module`
- **BE service:** `project-service` — prefix `/api/projects`; overview BFF `GET /api/projects/:projectId/overview`
- **Route neo:** `services/project-service/src/routes/project.routes.js`, `analysis.routes.js`, `requirement.routes.js`; FE `client/src/utils/suiteNavConfig.js`, `projectPhaseNav.js`

Không tách 1 file/tab analysis. Catalog module ở dưới; sequence chỉ gate phase + tạo project.

## Bước 1: Bóc tách kỹ thuật (Code Breakdown)

### Cụm Work
- `POST/GET /api/projects`, `GET/PATCH /api/projects/:projectId`
- Overview / activity / files / work-preview
- Boards + sprints trên project
- Planning (WBS): `/planning-items`, `/backlog`, link task epic
- Change requests + `submit-approval`
- Requirements: mount `/api/projects/requirements` + analysis dưới `/:projectId`
- `deliveryPhase` lọc nav FE: `requirement_analysis` | `delivery_planning` | `development` | `qa_uat` | `release_handover`

### Cụm Collab
- Chat / calendar / documents — tái sử dụng `04`, `17`, `14` trong context project (thường kèm workgroup channel S2S).

### Cụm Ops
- Members: `GET .../members`, `PUT .../members/:userId/roles`
- Role catalog: `/api/projects/role-catalog`, `/api/projects/roles`
- Resources / workflow-templates / approval-policy bind
- Complete / archive project
- Governance / audit (admin-leaning)

### Tạo project
- Manual: `POST /api/projects` từ `/app/projects/new`
- AI: `06` `project-draft` rồi confirm; FE `/app/projects/new-ai`

## Bước 2: Cắt nghĩa nghiệp vụ (Explain Like I Am New)

1. User mở picker `/app/projects` — list project được thấy theo org + membership.
2. Tạo mới (form hoặc AI draft) → vào hub `/:projectId/overview`.
3. Menu bên trái **lọc theo `deliveryPhase`**: giai đoạn phân tích hiện tab BG/BR/BPM/…; development hiện board/list/planning.
4. Làm việc: WBS (`planning`), Kanban (`board` + `/api/tasks`), CR, requirements.
5. Thành viên/role project (lớp C) khác org role (lớp B).
6. Duyệt thay đổi: CR → approval (`17` inbox Company).

### Rule nghiệp vụ chính
- `projectId` ≠ `boardId`.
- Nav phase: FE `filterNavItemsByDeliveryPhase` phải khớp `projectDeliveryPhase.js`.
- Analysis tabs: một số là placeholder theo phase — không mô tả như đã ship hết artifact.
- Visibility list: policy org + project membership.

## Bước 3: Sequence Diagram (Mermaid)

```mermaid
sequenceDiagram
    actor User as User
    participant Client as Client
    participant Gateway as ApiGateway
    participant ProjectSvc as ProjectService
    participant BFF as GatewayBFF

    User->>Client: Mo /app/projects
    Client->>Gateway: GET /api/projects?organizationId=
    Gateway->>ProjectSvc: listProjects
    ProjectSvc-->>Client: Danh sach

    alt Tao thu cong
        User->>Client: /app/projects/new
        Client->>Gateway: POST /api/projects
        ProjectSvc-->>Client: 201 project
    else Tao AI
        User->>Client: /app/projects/new-ai
        Note over Client: Xem 06 project-draft
    end

    User->>Client: Vao /:projectId/overview
    Client->>Gateway: GET /api/projects/:id/overview
    opt BFF
        Gateway->>BFF: Cung path overview
    end
    Client->>Client: Loc nav theo deliveryPhase

    alt Phase requirement_analysis
        Client-->>User: Tab analysis + customer-documents
    else Phase development
        Client-->>User: list board planning timeline CR
    end

    alt Khong membership
        ProjectSvc-->>Client: 403
    end
```

## Bước 4: Review độ tin cậy và điểm mù

- Điểm tốt: một service Project ⊃ Board; phase nav có SSOT FE+BE; BFF overview giảm round-trip.
- Điểm mù: analysis module nhiều — dễ viết docs như đã complete; dual board path (`05`); approval UI ở Company dễ lẫn domain.

## Sơ đồ PNG chi tiết

Chưa có PNG. Nguồn: `images/18-project-hub-flow.mmd`.

## Phụ lục Gold Standard — catalog module (không phải đủ endpoint)

### FE modules (`PROJECT_MODULE_KEYS`)
- Work: overview, list, planning, board, timeline, change-requests, requirements, files, customer-documents, analysis-*, traceability, analysis-reviews, srs-baselines, delivery-planning
- Collab: chat, calendar, documents
- Ops: members, activity, settings

### Endpoint neo
- `POST/GET /api/projects`, `GET/PATCH /api/projects/:projectId`
- `GET /api/projects/:projectId/overview|activity|files|members`
- `PUT /api/projects/:projectId/members/:memberUserId/roles`
- `GET/POST /api/projects/:projectId/boards`, `.../sprints`, `.../planning-items`, `.../change-requests`
- `GET /api/projects/role-catalog`, approvals/resources/workflow-templates (trước `/:projectId`)

### Edge cases
- Thiếu `organizationId` khi tạo: `400`. Không thấy project: `403/404`.
- Phase sai: FE ẩn tab, API analysis vẫn có thể 403 nếu chưa mở phase.
