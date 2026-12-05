# ADR — Org message search với Meilisearch (ownership chat-service)

| Field | Value |
|-------|--------|
| **Status** | Accepted |
| **Date** | 2026-10-07 |
| **Type** | Architecture |
| **Related** | Wave 3B; [`docs/runbook-message-search.md`](../runbook-message-search.md) |

## Context

Atrium cần full-text search tin nhắn kênh org (sidebar workspace, dashboard search, danh sách file đính kèm). Meilisearch đã chạy như **infra Compose extra** (`meilisearch:7700`). Câu hỏi: có tách microservice `search-service` riêng không?

## Decision

1. **Giữ** client Meili, indexer RabbitMQ, và search read-path trong **`chat-service`**.
2. **Không** tạo microservice search riêng khi chỉ có một index domain (`org_messages`).
3. **Mongo Message** vẫn là source of truth; Meilisearch là index phụ. Meili down/off → fallback Mongo trên cùng endpoint `GET /api/messages/search`.
4. Meilisearch **không** đưa vào `docker-stack.yml` (Swarm app); tiếp tục Compose extra / infra overlay.

## Consequences

**Positive**

- Ownership rõ: mutation Message, ACL room, hydrate DTO, visibility context-call nằm một service.
- Không thêm gateway route / S2S / deploy surface mới.
- Contract FE giữ nguyên (`pageToken`, filter query).

**Negative / trade-offs**

- chat-service phụ thuộc Meili + RabbitMQ cho path index (đã có fallback read).
- Scale search gắn lifecycle chat-service (chấp nhận ở quy mô hiện tại).

## Alternatives considered

| Alternative | Rejected because |
|-------------|------------------|
| Microservice `search-service` | Một domain Message; duplicate ACL/hydrate/event; chi phí vận hành không tỷ lệ lợi ích |
| Chỉ Mongo regex | Đủ fallback; không đủ UX/perf khi volume org lớn |
| Meili trong Swarm stack app | Trái split Swarm vs Compose extra đã khóa |

## Ownership & data flow (canonical)

```text
Write: Message CRUD → messageSearchSync → RabbitMQ (publish)
       → messageSearchIndexer → Meili index org_messages
       (+ optional MESSAGE_SEARCH_INLINE_SYNC — không khuyến nghị cùng indexer)

Read:  GET /api/messages/search → chat-service
       → Meili filter/sort (IDs) → hydrate Mongo → post-filter
       → else Mongo regex/scan

Purge: ORG_DELETED → orgEventsConsumer → deleteDocuments by organizationId
       (cần ORG_ACL_CONSUMER_ENABLED)
```

## When to revisit

Tách search-service **chỉ khi** có nhiều loại tài nguyên search chung (user/docs/tasks), hoặc cần scale/SLA index độc lập với chat.
