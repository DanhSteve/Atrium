# Perf baseline — staging Swarm (2026-06)

> Snapshot S0 stabilization. Cập nhật sau mỗi lần rotate secrets hoặc redeploy stack.

**Ngày ghi:** 2026-06-11  
**Môi trường:** Docker Swarm staging (`atrium`)  
**Ghi chú:** Metric runtime điền sau khi stack chạy — dùng lệnh bên dưới.

## 1. Service health (desired vs running)

```bash
docker stack services atrium
docker stack ps atrium --no-trunc
```

| Service | Desired | Running | Ghi chú |
|---------|--------:|--------:|---------|
| api-gateway | 1 | _fill_ | |
| socket-service | 2 | _fill_ | `SOCKET_IO_REDIS_ADAPTER=true` |
| chat-service | 1 | _fill_ | |
| auth-service | 1 | _fill_ | |
| redis | 1 | _fill_ | |
| rabbitmq | 1 | _fill_ | |
| mongo | 1 | _fill_ | |

**Pass:** không service restart loop; running = desired.

## 2. Health endpoints

| Endpoint | Kỳ vọng |
|----------|---------|
| `GET /health` (gateway) | 200 |
| `GET /api/health/gateway-trust` | 200 |
| `GET /health` (auth, chat, socket nội bộ) | 200 |

```bash
curl -sS -o /dev/null -w "%{http_code}" http://localhost:3000/health
curl -sS -o /dev/null -w "%{http_code}" http://localhost:3000/api/health/gateway-trust
```

## 3. RabbitMQ queue depth (nominal idle ≈ 0)

Queues theo [observability-baseline.md](../devops/swarm/observability-baseline.md):

- `atrium.task.from_file`
- `atrium.notification.dispatch`
- `atrium.webhook.delivery`

```bash
# Rabbit management UI hoặc rabbitmqctl trên container
docker exec "$(docker ps -q -f name=atrium_rabbitmq)" rabbitmqctl list_queues name messages 2>/dev/null || true
```

| Queue | Messages (idle) |
|-------|----------------:|
| atrium.task.from_file | _fill_ |
| atrium.notification.dispatch | _fill_ |
| atrium.webhook.delivery | _fill_ |

## 4. API latency p95 (ước lượng)

Đo Chrome Network hoặc log gateway trên flow boot:

| Flow | Endpoints chính | p95 (ms) |
|------|-------------------|----------|
| App boot | `/api/auth/me`, `/api/users/me`, friends, notifications | _fill_ |
| Dashboard | org list, tasks, meetings | _fill_ |

**Ngưỡng S3:** p95 ổn định ±20% so với cột này sau chaos/load test.

## 5. Realtime (socket-service)

| Metric | Giá trị |
|--------|---------|
| Replicas | 2 (staging target) |
| Redis adapter | enabled |
| Reconnect sau kill 1 task | _fill_ pass/fail |

Xem [realtime-ha-checklist.md](../devops/swarm/realtime-ha-checklist.md).

## 6. Secrets & security gate

```bash
ATRIUM_ENV_CHECK=staging bash devops/scripts/check-security-env.sh
```

| Check | Kết quả (2026-06-11) |
|-------|----------------------|
| `check-security-env.sh` staging | pass sau rotate S0 (2026-06-11) |
| Login sau rotate JWT | token cũ → 401 |

## 7. Lệnh thu thập nhanh (copy-paste)

```bash
date -Iseconds
docker stack services atrium
docker service logs atrium_api-gateway --tail 20
docker service logs atrium_socket-service --tail 20
ATRIUM_ENV_CHECK=staging bash devops/scripts/check-security-env.sh
```

## Changelog

| Ngày | Thay đổi |
|------|----------|
| 2026-06-11 | Khởi tạo baseline S0; metric runtime pending stack deploy |
