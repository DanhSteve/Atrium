# ADR-002 — RBAC PDP + event projection (B3)

## Status

Accepted (target scale-first). Không gộp OrgRole / ProjectRole vào DB của `role-permission-service` (loại B2).

## Context

Authorize đang phụ thuộc S2S sync (org ↔ role-permission). Scale org lớn làm fan-out và latency tăng; khó scale quyết định quyền độc lập.

## Decision — tách Fact vs Decision

| Layer | Owner | Ghi chú |
|-------|--------|---------|
| Org fact (Membership, OrgRoleCatalog) | `organization-service` | DB riêng |
| Project fact (ProjectRole, board members) | `project-service` | DB riêng |
| Policy Decision Point (permissions, UserRole bindings) | `role-permission-service` | Projection từ events + cache |

### Events (versioned)

Xem `shared/messaging/rbacProjectionEvents.js`:

- `rbac.v1.membership.changed`
- `rbac.v1.org_role_catalog.changed`
- `rbac.v1.project_member_roles.changed`
- `rbac.v1.permission_cache.invalidate`

Envelope có `schemaVersion`, `eventId`, `occurredAt` — breaking → `rbac.v2.*`, consumer dual-read.

### Hot path

- Cache Redis key: `shared/cache/permissionCacheKeys.js`
- Invalidate theo event; TTL ngắn + optional read-your-writes hẹp (không mesh S2S đầy đủ).

### Existing org events

`org.role.updated` / `org.member.*` (wave-3a) **giữ nguyên** (backward compatible). Event `rbac.v1.*` là **additive** cho PDP projection.

## Consequences

- Eventual consistency: UI có thể cần retry ngắn sau gán role.
- DLQ + alert cho poison messages.
- Least Privilege: service chỉ hỏi PDP/cache, không đọc DB Role của service khác.

## Non-goals

- Không migrate `OrgRoleCatalog` / `ProjectRole` sang RP.
- Không breaking public `/api/roles` contract trong phase nền tảng.
