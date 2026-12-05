# ADR-003 — Report Service + analytics warehouse (C4)

## Status

Accepted (target scale-first). Cấm shared OLTP DB (C3). C2 (aggregator API-only) chỉ là cầu nối ngắn.

## Context

`statistics`, `director-health`, `utilization` đang aggregate trên OLTP `project-service` — cạnh tranh write path, khó scale analytics.

## Decision

| Component | Responsibility |
|-----------|----------------|
| Domain services | Emit analytics facts (`shared/messaging/analyticsEvents.js`) |
| ETL / worker | Idempotent stream → **analytics store riêng** (URI ≠ OLTP) |
| `report-service` | Chỉ đọc warehouse; authz qua PDP; API `/api/reports/v1/...` |
| Gateway | Optional `REPORT_SERVICE_URL` — mount khi có URL (giống summary) |

### Cầu nối C2

Khi warehouse chưa sẵn: `report-service` có thể fan-out internal API (timeout/circuit). Không đọc Mongo của project/task trực tiếp.

### Deprecation

Endpoint nặng trên project giữ tạm → sunset có lịch sau khi FE chuyển `/api/reports/v1`.

## Consequences

- Báo cáo near-real-time (SLA etl_lag, ví dụ 1–5 phút); response có `asOf` khi stale.
- Credential warehouse chỉ `report-service` (Least Privilege).
- Chi phí infra analytics; chọn store một lần (Mongo analytics DB hoặc OLAP) — không share với service OLTP.

## Non-goals (phase nền tảng)

- Không bật ETL production trong commit này.
- Không deprecate ngay các route report trên project.
