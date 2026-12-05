# Architecture ADRs — Service Boundary (scale-first)

| ADR | Chủ đề | Target |
|-----|--------|--------|
| [ADR-001](./ADR-001-task-service-split.md) | Task Service split (A2) via Strangler (A3) | `task-service` |
| [ADR-002](./ADR-002-rbac-pdp-events.md) | RBAC PDP + event projection (B3) | `role-permission-service` |
| [ADR-003](./ADR-003-report-olap.md) | Report + warehouse (C4) | `report-service` |
| [ADR-005](./ADR-005-dashboard-read-model.md) | Dashboard Read Model (REST) | `report-service` |
| [Role glossary](./role-glossary.md) | Org / RBAC / Project role | — |

## Shared contracts

| Module | Mục đích |
|--------|----------|
| `@enterprise/shared/messaging/taskDomainEvents` | Task domain events |
| `@enterprise/shared/messaging/rbacProjectionEvents` | RBAC projection events |
| `@enterprise/shared/messaging/analyticsEvents` | Analytics warehouse feed |
| `@enterprise/shared/messaging/dashboardProjectionEvents` | Dashboard RM projection |
| `@enterprise/shared/cache/permissionCacheKeys` | PDP Redis keys |
| `@enterprise/shared/config/taskServiceStrangler` | Strangler modes |
| `@enterprise/shared/config/reportServiceFlags` | Report C2/C4 flags |

## Triển khai thứ tự (plan)

1. B3 nền tảng (events + PDP cache consumer flag)
2. A3→A2 Task split (scaffold → dual-write → cutover)
3. C2 cầu nối rồi C4 warehouse
