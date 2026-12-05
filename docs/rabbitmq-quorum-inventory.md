# RabbitMQ Quorum Queue Inventory (P1-Rabbit-B)

> **Rollback:** `RABBITMQ_QUORUM_QUEUES=false` → `assertQueue` classic durable.

**Migration staging:** purge classic queue rỗng/tạm → redeploy consumers (quorum declare) — xem [`devops/swarm/rabbitmq-cluster/p1-quorum-migration.md`](../devops/swarm/rabbitmq-cluster/p1-quorum-migration.md).

## Critical queues

| Queue | Consumer | Publisher | File(s) |
|-------|----------|-----------|---------|
| `atrium.friend.dm` | chat-service | socket-service | `friendDmConsumer.js`, `rabbitPublisher.js` |
| `atrium.notification.dispatch` | notification-service | notification-service | `notificationDispatch.worker.js`, `notificationDispatch.publisher.js` |
| `atrium.notification.dispatch.dlq` | — | worker | `notificationDispatch.worker.js` |
| `atrium.task.from_file` | task-service | task-service | `taskFromFileWorker.js`, `taskFromFilePublisher.js` |
| `atrium.task.from_file.dlq` | — | task-service | `taskFromFileWorker.js` |
| `atrium.webhook.delivery` | webhook-service | webhook-service | `webhook_queue.py` |
| `atrium.webhook.delivery.dlq` | webhook-service | webhook-service | `webhook_queue.py` |
| `atrium.org.events.chat` | chat-service | org-service | `orgEventsConsumer.js` |
| `atrium.org.events.chat.dlq` | chat-service | — | `orgEventsConsumer.js` |
| `atrium.org.events.notification` | notification-service | org-service | `orgEventsConsumer.js` (notification) |
| `atrium.org.events.notification.dlq` | notification-service | — | `orgEventsConsumer.js` |
| ~~`atrium.message.search.index`~~ | — | removed | Meilisearch indexer gỡ (Mongo search) |
| ~~`atrium.message.search.index.dlq`~~ | — | removed | Meilisearch indexer gỡ |

## Shared helpers

- `@enterprise/shared/messaging/rabbitQuorum` — `assertQuorumQueue`, `quorumQueueOptions`
- `@enterprise/shared/messaging/rabbitReconnect` — `runWithReconnect`, `waitForAmqpClose`

## Reconnect loops

| Worker | Loop export |
|--------|-------------|
| friend DM | `runFriendDmConsumerLoop` |
| notification dispatch | `runNotificationDispatchWorkerLoop` |
| task from file | `runTaskFromFileWorkerLoop` |
| org events (chat/notification) | `runOrgEventsConsumerLoop` (each service) |
