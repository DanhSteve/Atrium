# Phase 1 — Staging Inventory (P1-0)

> **Không chứa secret.** Password/user trong URI chỉ ghi dạng `***`. Giá trị thật nằm trong `.env` từng service / secret manager.

**Cập nhật:** 2026-06-11  
**Môi trường:** staging / dev LAN (`atrium.dev`) + Swarm `atrium` stack  
**Runbook:** [`devops/swarm/phase1-prep-runbook.md`](../devops/swarm/phase1-prep-runbook.md)

## Maintenance window

| Field | Value |
|-------|-------|
| Window | **Chủ nhật 02:00–06:00 ICT** (template — Dev lead approve trước cutover) |
| Freeze deploy | Có, trong window |
| Rollback checkpoint | Git tag `phase1-prep-YYYY-MM-DD` + backup paths bên dưới |
| Backup paths | `backup/phase1-YYYY-MM-DD/`, `backup/phase1-volumes-YYYY-MM-DD/` |

## MongoDB URI inventory

### Biến môi trường theo loại

| Biến | Dùng bởi | Ghi chú |
|------|----------|---------|
| `MONGODB_URI` | Hầu hết service Node | DB logic riêng trong path URI |
| `CHAT_MONGODB_URI` | `chat-service` | Override; fallback `MONGODB_URI` ([`server.js`](../services/chat-service/src/server.js)) |

### Service → env → logical database

| Service | Env var | Logical DB | Ghi chú staging |
|---------|---------|------------|-----------------|
| auth-service | `MONGODB_URI` | `auth_db` | Per-service `.env` |
| user-service | `MONGODB_URI` | `user_db` | |
| organization-service | `MONGODB_URI` | `organization_db` | |
| friend-service | `MONGODB_URI` | `friend_db` | |
| chat-service | `CHAT_MONGODB_URI` → `MONGODB_URI` | `chat_db` | Explicit sau P1-Mongo cutover |
| task-service | `MONGODB_URI` | `task_db` | |
| notification-service | `MONGODB_URI` | `notification_db` | |
| document-service | `MONGODB_URI` | `document_db` | |
| voice-service | `MONGODB_URI` | `voice_db` | |
| role-permission-service | `MONGODB_URI` | `role_permission_db` | |

**URI pattern (masked):**

```
mongodb+srv://***:***@<cluster>.mongodb.net/<logical_db>?retryWrites=true&w=majority
```

Compose local (infra container `enterprise-mongodb`):

```
mongodb://***:***@127.0.0.1:27017/?authSource=admin
```

→ logical DB tách theo path khi service connect (không dùng single `admin` DB cho app data).

**Swarm (P1-Cutover):** `docker-stack.yml` **không** còn `mongodb` / `redis` / `rabbitmq` single — app dùng Atlas + stacks `atrium-redis` / `atrium-rabbit`. Rollback Plan A: `docker-stack.plan-a.yml`.

## RabbitMQ

**Exchange mặc định:** `atrium.topic` (`RABBITMQ_EXCHANGE`)

**Cluster (P1-Rabbit-A):** `RABBITMQ_URL` entry `rabbitmq:5672`; cookie `RABBITMQ_ERLANG_COOKIE` — xem [`devops/swarm/rabbitmq-cluster/README.md`](../devops/swarm/rabbitmq-cluster/README.md).

### Critical queues (tối thiểu P1-0)

| Queue | Producer / consumer | Env override |
|-------|---------------------|--------------|
| `atrium.friend.dm` | chat-service `friendDmConsumer` | `RABBITMQ_FRIEND_DM_QUEUE` |
| `atrium.notification.dispatch` | notification-service worker | `RABBITMQ_NOTIFICATION_DISPATCH_QUEUE` |
| `atrium.notification.dispatch.dlq` | DLQ | `RABBITMQ_NOTIFICATION_DISPATCH_DLQ` |
| `atrium.task.from_file` | task-service worker | `RABBITMQ_TASK_FROM_FILE_QUEUE` |
| `atrium.task.from_file.dlq` | DLQ | `RABBITMQ_TASK_FROM_FILE_DLQ_QUEUE` |
| `atrium.webhook.delivery` | webhook-service | `WEBHOOK_DELIVERY_QUEUE` |
| `atrium.webhook.delivery.dlq` | DLQ | `WEBHOOK_DELIVERY_DLQ` |
| `atrium.org.events.chat` | org events → chat-service | `RABBITMQ_ORG_EVENTS_CHAT_QUEUE` |
| `atrium.org.events.chat.dlq` | DLQ | `RABBITMQ_ORG_EVENTS_CHAT_DLQ` |
| `atrium.org.events.notification` | org events → notification | `RABBITMQ_ORG_EVENTS_NOTIFICATION_QUEUE` |
| `atrium.org.events.notification.dlq` | DLQ | `RABBITMQ_ORG_EVENTS_NOTIFICATION_DLQ` |
| `atrium.message.search.index` | message search indexer | `RABBITMQ_MESSAGE_SEARCH_QUEUE` |
| `atrium.message.search.index.dlq` | DLQ | `RABBITMQ_MESSAGE_SEARCH_DLQ` |

**Routing keys (sample):** `friend.dm`, `org.member.joined`, `message.created`, task-ai job types (xem `shared/messaging/`).

## Redis key prefixes (critical)

| Prefix | Owner | Env override |
|--------|-------|--------------|
| `vh:presence:` | socket-service, user-service read | `PRESENCE_REDIS_PREFIX` |
| `vh:friend_chat_focus:` | socket-service, chat-service | `FRIEND_CHAT_FOCUS_REDIS_PREFIX` |
| `dm:corr:` | chat-service DM idempotency | — |
| `dm:rel:v1:` | chat-service DM relationship cache | — |
| `bff:bootstrap:` | api-gateway BFF cache | — |
| `bff:shell:` | api-gateway BFF | — |
| `bff:documents-overview:` | api-gateway BFF | — |
| `dash:rm:user:` | report-service dashboard RM | ADR-005 |
| `refresh_token:` | auth-service session cache | — |
| `vh:voice:lobby:bootstrap:` | voice-service lobby | `VOICE_LOBBY_BOOTSTRAP_PREFIX` |

## Docker volumes (stateful)

| Volume | Stack / compose | Snapshot script |
|--------|-----------------|-----------------|
| `mongodb_data` | Plan A only (`docker-stack.plan-a.yml`) | `phase1-volume-snapshot.sh` |
| `redis_data` | Plan A only | + `redis-cli SAVE` |
| `rabbitmq_data` | Plan A only | tar archive |
| `redis_master_data`, `rabbitmq_*_data` | `atrium-redis`, `atrium-rabbit` stacks | manual / node backup |

Compose project name có thể prefix volume (ví dụ `atrium_redis_data`) — set `PHASE1_REDIS_VOLUME` khi chạy script.

## Backup artifacts (local dev run)

| Artifact | Path | Verified |
|----------|------|----------|
| Mongo dump | `backup/phase1-YYYY-MM-DD/` | `chat_db` — 149 `messages` (2026-06-12) |
| Restore drill | `phase1-restore-drill.sh` | Pass — count khớp dump |
| Volume tar | `backup/phase1-volumes-YYYY-MM-DD/` | manifest `snapshot-manifest.txt` |

**Lệnh đã verify (dev):**

```bash
bash devops/scripts/phase1-mongodump.sh --from-service chat-service --db chat_db
bash devops/scripts/phase1-restore-drill.sh --backup backup/phase1-2026-06-12 --db chat_db
PHASE1_SNAPSHOT_DRY_RUN=1 bash devops/scripts/phase1-volume-snapshot.sh
```

*Staging hiện trỏ **MongoDB Atlas** (`mongodb+srv://***@…`) — dùng `--from-service`, không dump container `enterprise-mongodb` local (auth/volume có thể lệch `.env`).*

*Ghi nhận lần chạy prep: xem `backup-meta.txt` / `snapshot-manifest.txt` — không commit backup vào git.*
