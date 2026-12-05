# Phase 3 — Edge inventory (staging, 1-node dev)

> **Ngày inventory:** 2026-06-23  
> **Plan:** [p3-prep-edge-inventory](../.cursor/plans/phase-3-edge-prod/foundation/p3-prep-edge-inventory.plan.md)  
> **Profile:** [single-node-dev-profile.md](./single-node-dev-profile.md)  
> **Baseline log:** `backup/p3-prep-verify-baseline-20260623.log`

## Tóm tắt

| Hạng mục | Hiện trạng | Gap P3 |
|----------|------------|--------|
| Nginx dev (`dev-https.conf`) | Có — Vite + gateway | Giữ nguyên cho dev HMR |
| Nginx staging API (`staging-swarm-edge.conf`) | Có — chỉ `/api`, WS | Legacy; smoke chính = prod-edge |
| `prod-edge.conf` | **Có** — static SPA + hardened proxy | ✅ G1, G4 |
| `client/dist` production build | **Có** — `build-client-static.sh` | ✅ G2, G3 |
| `TRUST_PROXY=1` gateway | **Có** | ✅ |
| Security headers (HSTS/CSP) | **Có** trên prod-edge static | ✅ G5 |
| Voice UDP / RTC ports | Publish 40000–40010; automated smoke PASS | G7 manual 2-profile (operator) |
| Verify LAN HTTPS full | **PASS** với prod-edge (`GET /` 200) | ✅ G6 |

---

## Infra snapshot (1-node)

**Swarm node:** `docker-desktop` (1 node, Leader)

**Stacks:**

| Stack | Services |
|-------|----------|
| `atrium` | 22 (app + `atrium_redis`) |
| `atrium-rabbit` | 3 (`rabbitmq` … — cluster trên 1 máy) |

**Replica chính (mục tiêu 1/1):**

| Service | Replicas | Ghi chú |
|---------|----------|---------|
| `atrium_api-gateway` | 1/1 | `API_GATEWAY_REPLICAS=1` |
| `atrium_socket-service` | 1/1 | `SOCKET_SERVICE_REPLICAS=1`, adapter bật |
| `atrium_redis` | 1/1 | Single Redis — `REDIS_SENTINELS` comment |
| `atrium_voice-service` | 1/1 | UDP host 40000–40010 |
| Workers | 1/1 | Cap RAM |

**Redis (root `.env`):** `REDIS_HOST=redis`, `REDIS_USE_AUTH=true`, Sentinel **tắt** (comment). Không chạy stack `atrium-redis` 6 container.

**Rabbit:** `RABBITMQ_URL` → `rabbitmq:5672`, `RABBITMQ_QUORUM_QUEUES=true`, stack `atrium-rabbit` 3/3.

---

## Ma trận mode (edge)

| | Dev LAN | Staging prod-like (P3 target) | Future public (P4/P5) |
|--|---------|------------------------------|------------------------|
| **Entry URL** | `https://atrium.dev` | `https://atrium.dev` | `https://app.<domain>` |
| **Nginx config** | [`devops/nginx/dev-https.conf`](../devops/nginx/dev-https.conf) | [`devops/nginx/prod-edge.conf`](../devops/nginx/prod-edge.conf) | CF + origin `prod-edge` |
| **SPA** | Vite `:5173` proxy `/` | `client/dist` static `try_files` | static + CF cache |
| **API** | `/api` → `127.0.0.1:3000` | `/api` → gateway | CF → nginx → gateway |
| **WebSocket** | `/socket.io`, `/voice-socket` → gateway | Same | CF → origin (timeout ≥120s) |
| **TLS cert** | mkcert `certs/atrium.dev+3.pem` | Same (staging) | LE / CF origin (deferred) |
| **Voice media** | UDP host 40000–40010 | Same | UDP public IP bypass CF |
| **HMR** | `VITE_HMR_*` wss :443 | **Không** (static build) | Không |

---

## File inventory (edge-related)

| File | Vai trò | Ghi chú |
|------|---------|---------|
| [`devops/nginx/dev-https.conf`](../devops/nginx/dev-https.conf) | Dev: Vite + gateway | Đang dùng khi `start-lan-https-dev.bat` |
| [`devops/nginx/staging-swarm-edge.conf`](../devops/nginx/staging-swarm-edge.conf) | API/WS only; `/` → redirect health | Legacy |
| [`devops/nginx/prod-edge.conf`](../devops/nginx/prod-edge.conf) | Static SPA + API/WS hardened | P3 smoke chính |
| [`devops/scripts/build-client-static.sh`](../devops/scripts/build-client-static.sh) | `npm run build` với `VITE_API_URL=/api` | |
| [`devops/nginx/verify-prod-edge.sh`](../devops/nginx/verify-prod-edge.sh) | Verify prod-edge | |
| [`devops/swarm/run-p3-edge-prod-validation.sh`](../devops/swarm/run-p3-edge-prod-validation.sh) | P3 sign-off script | |
| [`devops/swarm/staging-nginx-edge.md`](../devops/swarm/staging-nginx-edge.md) | Runbook P2 | Cập nhật sau prod-edge |
| [`docs/lan-https-atrium.dev.md`](./lan-https-atrium.dev.md) | Checklist LAN | |
| [`client/.env`](../client/.env) | `VITE_API_URL=/api`, `VITE_SOCKET_USE_GATEWAY=true`, HMR wss | Không commit secret |
| [`api-gateway/.env`](../api-gateway/.env) | `TRUST_PROXY=1`, `CORS_ORIGIN` có `atrium.dev` | |
| Root [`.env`](../.env) | Replica=1, Redis single, Rabbit URL | |

**Client build env (cho `p3-spa`):** giữ `VITE_API_URL=/api`, `VITE_SOCKET_USE_GATEWAY=true`; không cần `VITE_HMR_*` trên path static.

---

## Gap checklist (P3)

| # | Gap | Status |
|---|-----|--------|
| G1 | `prod-edge.conf` (static + hardened proxy) | ✅ Done |
| G2 | `npm run build` + serve `client/dist` | ✅ Done |
| G3 | `index.html` `Cache-Control: no-cache` | ✅ Done |
| G4 | Rate limit / `client_max_body_size` / gzip | ✅ Done |
| G5 | HSTS + CSP baseline nginx | ✅ Done |
| G6 | Verify `/` khi Vite off | ✅ prod-edge |
| G7 | Voice 2-profile smoke sign-off | Automated PASS; manual A/V operator |
| G8 | `MEDIASOUP_ANNOUNCED_IP` / firewall UDP doc | ✅ [phase3-voice-webrtc-runbook.md](./phase3-voice-webrtc-runbook.md) |
| G9 | Public domain / LE cert | Deferred wave 2 — [checklist](./phase3-public-domain-checklist.md) |
| G10 | Bump gateway/socket replica 2+ | **Out of scope** — [single-node-dev-profile](./single-node-dev-profile.md) |

---

## Voice / WebRTC

| Item | Giá trị |
|------|---------|
| Swarm UDP publish | `40000`–`40010` host mode ([`docker-stack.yml`](../docker-stack.yml)) |
| `RTC_MIN_PORT` / `RTC_MAX_PORT` | `40000` / `40010` (`services/voice-service/.env`) |
| Signaling | HTTPS/WSS qua nginx → gateway → voice-service |
| Media | UDP trực tiếp host (không qua nginx) |
| `MEDIASOUP_ANNOUNCED_IP` | LAN/Docker IPs (sync script) — **không** `127.0.0.1` trong container |
| Replica | `VOICE_SERVICE_REPLICAS=1` |

---

## Baseline verify (trước thay đổi P3)

**Lệnh:**

```powershell
powershell -ExecutionPolicy Bypass -File devops/nginx/verify-lan-https.ps1 -BaseUrl https://atrium.dev
```

**Kết quả 2026-06-23:**

| Check | Kết quả | Ghi chú |
|-------|---------|---------|
| `GET /` | **502** | Nginx chạy; **Vite :5173 không chạy** — expected với `dev-https.conf` |
| `GET /api/health/gateway-trust` | **200** | `TRUST_PROXY` path OK |
| `GET /api/health` (no auth) | **401** | Gateway reachable |
| `GET http://127.0.0.1:3000/health` | **200** | Direct gateway |
| Socket `/socket.io` polling | **OK** (sid) | |
| Socket `/voice-socket` polling | **OK** (sid) | |

**Kết luận baseline:** Edge API + realtime **đạt** qua `https://atrium.dev`. Frontend path **phụ thuộc Vite** — P3 chuyển smoke chính sang **static build** (`prod-edge.conf`).

Chi tiết raw: `backup/p3-prep-verify-baseline-20260623.log`

---

## Thứ tự plan con P3 (đã xác nhận)

1. [p3-voice-webrtc-prod-readiness](../.cursor/plans/phase-3-edge-prod/voice/p3-voice-webrtc-prod-readiness.plan.md) — song song prep
2. [p3-spa-production-build](../.cursor/plans/phase-3-edge-prod/client/p3-spa-production-build.plan.md)
3. [p3-nginx-prod-hardening](../.cursor/plans/phase-3-edge-prod/edge/p3-nginx-prod-hardening.plan.md)
4. [p3-trust-proxy-headers](../.cursor/plans/phase-3-edge-prod/security/p3-trust-proxy-headers.plan.md)
5. [p3-edge-prod-validation](../.cursor/plans/phase-3-edge-prod/validation/p3-edge-prod-validation.plan.md)
6. [p3-public-domain-tls-deferred](../.cursor/plans/phase-3-edge-prod/domain/p3-public-domain-tls-deferred.plan.md) — wave 2

---

## Sign-off prep

- [x] Inventory doc (file này)
- [x] Gap matrix + infra cap 1-node
- [x] Baseline verify ghi nhận (partial — documented)
- [x] P3 prod-edge implemented — [ha-baseline-staging-phase3-2026-06.md](./ha-baseline-staging-phase3-2026-06.md)
