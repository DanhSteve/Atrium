# Endpoint Matrix — Projects / Admin / Me

Nhóm 3–5. Flow: `18`, `05`, `06`, `23`, `24`, `17` (approvals).

## 1) Projects

| Method | Path | Handler | Ghi chú | Exception |
|---|---|---|---|---|
| POST | `/api/projects` | `createProject` | wizard `/app/projects/new` | `400` org, single-company org sẵn |
| GET | `/api/projects` | `listProjects` | picker | `401/403` |
| GET | `/api/projects/:projectId` | `getProject` | | `403/404` |
| PATCH | `/api/projects/:projectId` | `patchProject` | | `403` |
| GET | `/api/projects/:projectId/overview` | controller hoặc BFF | | `404` |
| GET | `.../members` | `listMembers` | | `403` |
| PUT | `.../members/:memberUserId/roles` | `putMemberRoles` | `projectRoleKeys` | `400/403` |
| GET/POST | `.../boards` `.../sprints` | board/sprint | `projectId` ≠ `boardId` | `403` |
| GET/POST/PATCH | `.../planning-items` | WBS | | `403` |
| GET/POST | `.../change-requests` | CR | + `submit-approval` | `403` |
| GET | `/api/projects/role-catalog` | catalog | header org | `400` |
| GET | `/api/projects/approvals/inbox` | `listInbox` | FE Company approvals | `403` |
| POST | `/api/projects/approvals/:id/decide` | `decide` | | `403/409` |
| GET/POST | `/api/projects/approval-policies` | policies | | `403` |
| * | `/api/projects/requirements` | requirement.routes | org-scoped | `403` |
| * | `/api/projects/:projectId` + analysis | analysis.routes | theo phase | `403` nếu phase đóng |

## 2) Admin (FE + API sẵn có)

Không có `/api/admin`. Domain gọi:

| Domain FE | API neo | Grant ví dụ |
|---|---|---|
| `/app/admin/users` | org employee + auth HR | `organization.employee.*` |
| `/app/admin/accounts` | auth lock/reset | employee + auth admin |
| `/app/admin/org-structure` | `16` structure/hierarchy | `organization.structure.*` `organization.team.*` |
| `/app/admin/rbac` | `/api/permissions/groups`, `/api/roles` | `system.permission_group.view` |
| `/app/admin/channels` | channel routes | `communication.channel.*` |
| `/app/admin/projects` | `/api/projects` | project admin grants |
| `/app/admin/monitoring` | nhiều item **placeholder** | — |
| `/app/admin/reports` | phần lớn placeholder; `reports/tasks` = director health | — |

## 3) Me

| Method | Path | Dùng cho | Exception |
|---|---|---|---|
| GET | `/api/bootstrap?suite=me` | shell | `401`, `404/503` |
| GET | `/api/reports/v1/dashboard/me` | widget | `401` |
| GET/PATCH | `/api/users/me` | settings/profile | `403` |
| POST | `/api/auth/change-password` | settings | `401` |
| GET | `/api/tasks` + `/api/meetings` | calendar Me (FE compose) | partial |

Không có `/api/me` hay calendar-service.

## 4) Calendar (mọi suite)

| Nguồn | Path | Ghi chú |
|---|---|---|
| Task deadline | `GET /api/tasks` | project-service |
| Meeting | `GET /api/meetings` | voice-service |
| Local | `localStorage` | không sync server |
