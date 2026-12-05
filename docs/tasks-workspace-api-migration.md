# Tasks Workspace API — migration REST

## URL trình duyệt (path-based tabs)

| Tab | URL mới | Legacy (redirect `replace`) |
|-----|---------|------------------------------|
| Chat | `/w/:slug/chat` | `/w/:slug`, `/w/:slug?tab=chat` |
| Tasks | `/w/:slug/tasks` | `/w/:slug?tab=tasks` |
| Documents | `/w/:slug/documents` | `/w/:slug?tab=documents` |
| Notifications | `/w/:slug/notifications` | `/w/:slug?tab=notifications` |

Utils: [`client/src/utils/workspaceTabUtils.js`](../client/src/utils/workspaceTabUtils.js) — `buildWorkspacePath`, `resolveLegacyWorkspaceRedirect`.

Smoke: `node tests/workspace-tab-url.smoke.js`

---

## Endpoint mới (song song endpoint cũ)

Prefix: `/api/workspaces/:workspaceSlug/task-boards`

| Method | Path | Tương đương legacy |
|--------|------|-------------------|
| GET | `/api/workspaces/:slug/task-boards` | `GET /api/tasks/boards?organizationId=` |
| POST | `/api/workspaces/:slug/task-boards` | `POST /api/tasks/boards` |
| GET | `.../task-boards/:boardId` | `GET /api/tasks/boards/:boardId` |
| GET | `.../task-boards/:boardId/assignable-members` | cùng path legacy |
| POST | `.../task-boards/:boardId/lists` | cùng |
| PATCH | `.../task-boards/:boardId/lists/:listId` | cùng |
| POST/DELETE | `.../lists/:listId/watch` | cùng (action-verb, giữ tương thích) |
| POST | `.../lists/:listId/copy\|move\|move-all-cards` | cùng |
| DELETE | `.../lists/:listId` | archive list |
| POST | `.../task-boards/:boardId/cards` | cùng |
| PATCH | `.../task-boards/cards/:cardId` | cùng |
| PATCH | `.../task-boards/cards/:cardId/move` | cùng |
| POST | `.../cards/:cardId/copy\|comments` | cùng |
| DELETE | `.../cards/:cardId` | archive card |

`workspaceSlug` được resolve → `organizationId` qua `GET /api/organizations/by-slug/:slug` (middleware `resolveWorkspaceContext`).

## Endpoint cũ (không xóa)

- `/api/tasks/boards/*`
- `/api/work/boards/*` (alias)
- `/api/tasks/*` (classic tasks, statistics, …)

## Frontend

- Adapter: `client/src/services/api/taskAPI.js`
- Mode: `VITE_TASK_API_MODE` = `legacy` | `workspace` | `dual` (mặc định `dual`)
- Khi gọi board API, truyền `{ workspaceSlug, organizationId }` trong filters/opts.

## Consumer đã truyền workspaceSlug

- `OrganizationMainPanel.jsx`
- `TaskBoardWorkspacePanel.jsx` (+ menus/modal)
- `OrganizationMemberSidebar.jsx`
- `CreateTaskFromAiModal.jsx` (từ org panel)

Classic `getTasks` / dashboard / calendar: vẫn dùng `/api/tasks` (phase sau nếu cần).

## Checklist smoke (LAN `https://atrium.dev`)

### Backend qua gateway

- [ ] `GET /api/workspaces/{slug}/task-boards?teamId=` → 200, cùng data như legacy
- [ ] `GET /api/workspaces/{slug}/task-boards/{boardId}` → detail board
- [ ] `POST` tạo list/card; `PATCH` move card; menu copy/move/watch list

### Frontend `?tab=tasks`

- [ ] Mở `/w/{slug}?tab=tasks` — load board
- [ ] DnD card/list; menu list/card; modal chi tiết + comment
- [ ] Sidebar "Việc cần làm"
- [ ] AI tạo task từ kênh org

### Dual mode

- [ ] `VITE_TASK_API_MODE=legacy` — mọi flow pass
- [ ] `VITE_TASK_API_MODE=workspace` — mọi flow pass (cần slug)
- [ ] `VITE_TASK_API_MODE=dual` — fallback khi endpoint mới 404/502

## Deprecate (sau khi monitor)

1. Log usage `/api/tasks/boards` vs workspace path
2. Đánh dấu deprecated action-verb trong doc nội bộ
3. Chỉ xóa route cũ khi không còn caller (AI worker vẫn có thể giữ `/api/tasks`)
