# Atlas Staging Config (P1-Mongo)

> **Không chứa secret.** Credential chỉ trong `services/*/.env`.

**Cập nhật:** 2026-06-12  
**Runbook:** [`devops/swarm/p1-atlas-migration-runbook.md`](../devops/swarm/p1-atlas-migration-runbook.md)

## Cluster

| Field | Staging value |
|-------|---------------|
| Provider | MongoDB Atlas |
| Tier | M10+ (3 electable nodes) |
| Connection | `mongodb+srv://` |
| Host (masked) | `cluster0.***.mongodb.net` |
| TLS | Auto (driver) |
| `retryWrites` | `true` (trong [`shared/config/mongo.js`](../shared/config/mongo.js)) |

## Logical databases

| Database | Service(s) |
|----------|------------|
| `auth_db` | auth-service |
| `user_db` | user-service |
| `organization_db` | organization-service |
| `friend_db` | friend-service |
| `chat_db` | chat-service (`CHAT_MONGODB_URI`) |
| `task_db` | task-service |
| `notification_db` | notification-service |
| `document_db` | document-service |
| `voice_db` | voice-service |
| `role_permission_db` | role-permission-service |

> **Đã gỡ:** `ai_task_db` / `AI_TASK_MONGODB_URI` (ai-task-service + worker không còn trong repo).

## Database user model

- Một Atlas user staging với `readWrite` trên các DB trên (hoặc user riêng/DB nếu policy yêu cầu)
- URI per service: cùng host/user, khác path database
- **Không** commit password vào repo

## Network access

| Môi trường | Allowlist |
|------------|-----------|
| Dev LAN | IP dev machine / `0.0.0.0/0` tạm (staging only) |
| Swarm staging | Egress IP node manager / NAT gateway |

Verify từ container (log service sau deploy):

```bash
docker service logs atrium_auth-service --tail 30 | grep -i atlas
# Mong đợi: [MongoDB] Using Atlas connection (mongodb+srv://)
```

## Atlas console checklist

- [x] Project + cluster tồn tại (staging đang dùng `mongodb+srv`)
- [ ] Tier M10+ confirmed (upgrade nếu đang M0/M2) — xác nhận trên Atlas console
- [x] Replica set reachable (shard host `ac-svttvoh-shard-00-*.ccaayy0.mongodb.net` trong service logs)
- [ ] Continuous backup enabled — xác nhận trên Atlas console
- [x] IP allowlist cho phép dev/staging (ping + `mongorestore-atlas --verify-only` pass)
- [x] 11 logical DB có collections trên Atlas (2026-06-12 verify)

## Cutover status

| Item | Status |
|------|--------|
| Services on `mongodb+srv://` | Yes — audit URI trong `.env` (không `mongodb:27017`) |
| `CHAT_MONGODB_URI` explicit | Yes |
| `mongodb:27017` in service `.env` | None |
| Service logs `[MongoDB] Using Atlas connection` | auth-service, chat-service verified |
| `mongodb` service in stack | Removed — P1-Cutover (`docker-stack.yml`) |
