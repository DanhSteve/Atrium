# ADR-005 — Dashboard Read Model (CQRS query)

## Status

Accepted. Browser SoT: `GET /api/reports/v1/dashboard/me` (report-service). Gateway BFF `GET /api/dashboard/summary` **đã gỡ**.

## Context

Trước đây Gateway BFF `buildDashboardSummary` fan-out org + friend + notification + voice + task statistics × N org trên mỗi request user. Đa bounded context, chấp nhận stale vài giây → CQRS read model thuộc report-service.

## Decision — chức năng → pattern

### Dùng Events + Dashboard Read Model (REST resource)

| Chức năng | Lý do |
|-----------|--------|
| Home Dashboard summary | Fan-out 5–8 HTTP; KPI chấp nhận `asOf` / max-age ngắn |
| Director health / utilization / task statistics (sau) | Aggregate nặng; cùng họ report-service |
| Widget “công việc của tôi” cross-org (sau) | Task + project + user |

Luồng:

```text
FE → GET /api/reports/v1/dashboard/me
  → api-gateway proxy (/api/reports)
  → report-service
       ├─ Redis RM warm (asOf trong DASHBOARD_RM_MAX_AGE_SEC)
       └─ miss/stale → refreshDashboardSnapshot (S2S) → ghi RM
```

### Không dùng RM

| Chức năng | Pattern |
|-----------|---------|
| Login / provision / invite email | Call API sync |
| Tạo task / invite / gán role | Call API owner + event side-effect |
| `/api/bootstrap` | BFF fan-out (user+org phải tươi) |
| Org shell / documents-overview | BFF 1 hop → org |
| Chat/DM, Kanban board | Call API owner + realtime FF |
| Unread lúc mở chuông | Call API notification |
| Authorize | PDP + cache (ADR-002) |
| Purge org | Call API cascade |
| AI extract / summary | Queue + worker |

## Store

- Key Redis: `dash:rm:user:{userId}` (JSON). Không dùng URI OLTP project/task.
- Idempotent theo `eventId` (set kèm TTL).
- Chỉ report-service ghi; gateway chỉ proxy JWT + internal token.

## Flags

- `REPORT_SERVICE_URL` + `REPORT_AGGREGATOR_MODE=c2_api` — mount gateway `/api/reports`
- `DASHBOARD_RM_MAX_AGE_SEC` (default 45) — stale threshold trước sync refresh
- `ANALYTICS_EVENT_PUBLISH=true` — project emit `analytics.v1.task_fact` (optional)
- `ENABLE_DASHBOARD_PROJECTION_CONSUMER=true` — report-service consume + refresh nền (optional)
- Legacy `DASHBOARD_READ_MODEL` — không còn đường BFF; giữ flag cho tooling cũ nếu cần

## Consequences

- Cold/stale GET có thể TTFB ~1s (snapshot); warm path Redis nhanh.
- Payload có `asOf` + field parity Overview (openCount, overdue, boards, …).
- Rollback: restore BFF files từ git + FE URL cũ; tắt `REPORT_AGGREGATOR_MODE`.
- Không biến RM thành store board/chat.
