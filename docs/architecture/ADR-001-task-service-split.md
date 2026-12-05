# ADR-001 — Task Service split (A2) via Strangler (A3)

## Status

Accepted (target scale-first). Baseline hôm nay: Task vẫn chạy trong `project-service`; `TASK_SERVICE_URL` mặc định trỏ cùng host.

## Context

Task/worklog/comment chiếm phần lớn RPS và storage so với Project meta. Giữ chung process/DB khiến scale Project kéo theo Task và ngược lại.

## Decision

| Layer | Owner |
|-------|--------|
| Project, membership, sprint meta, workflow definition, governance, board orchestration | `project-service` |
| Task, comment, checklist, worklog, task activity | `task-service` (target) |

- Đồng bộ cross-service: domain events (`shared/messaging/taskDomainEvents.js`), **không** share Mongo DB.
- Public API: Gateway giữ path `/api/tasks`, `/api/work`; khi `TASK_SERVICE_URL` ≠ `PROJECT_SERVICE_URL` thì proxy Task sang `task-service` (strangler).
- Breaking response shape → API versioning (`/api/tasks/v2` hoặc header); `/api/tasks` v1 giữ đến sunset.

## Strangler phases

1. **Seam** — Event contracts + gateway tách URL Task vs Project (xong trong repo).
2. **Shadow / dual-write** — `task-service` nhận traffic % hoặc shadow read; dual-write có flag `TASK_SERVICE_STRANGLER_MODE`.
3. **Cutover** — `TASK_SERVICE_URL=http://task-service:<port>`; ngắt dual-write.
4. **Cleanup** — Gỡ Task collections khỏi ownership `project-service`.

## Consequences

- Cần outbox/idempotency cho `CardMoved` ↔ task status.
- Observability: metrics tách `task.*` / `project.*`; trace `projectId` + `taskId`.
- Rollback: trỏ lại `TASK_SERVICE_URL` về `project-service`.

## Non-goals (phase này)

- Không migrate data production trong ADR này.
- Không đổi JSON contract `/api/tasks` hiện có.
