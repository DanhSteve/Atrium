# Single-node dev profile — Docker Desktop 1 máy

> **Áp dụng:** Môi trường hiện tại của team — **một** máy dev chạy Docker Swarm.  
> Cấu hình Swarm / Redis / RabbitMQ **đã ở mức tối đa có thể chạy ổn định** trên máy này; Phase 3–5 **không** yêu cầu bump replica hay HA stack nặng hơn trừ khi có VPS/node thứ hai.

## Cap hiện tại (baseline)

| Thành phần | Cấu hình dev 1-node | Ghi chú |
|------------|---------------------|---------|
| **Swarm** | 1 node (`docker-desktop`) | Không multi-node placement |
| **api-gateway** | `API_GATEWAY_REPLICAS=1` | Bump 2+ gây `insufficient resources` khi rolling |
| **socket-service** | `SOCKET_SERVICE_REPLICAS=1` | Redis adapter vẫn bật; HA 2+ chỉ khi có RAM |
| **Workers** | `*_REPLICAS=1` | Autoscale = runbook/doc, không cron tự động |
| **voice-service** | `VOICE_SERVICE_REPLICAS=1` | UDP host 40000–40010; không scale multi-node |
| **Redis** | `atrium_redis` single trong stack `atrium` | `REDIS_HOST=redis`; **không** `REDIS_SENTINELS` / stack `atrium-redis` 6 container |
| **RabbitMQ** | Stack `atrium-rabbit` tối thiểu hoặc 1 broker trong stack app | Giữ quorum policy trong code; **không** bắt buộc 3 node trên 1 máy |
| **MongoDB** | Atlas (`mongodb+srv://`) | Không đổi |

## Ảnh hưởng Phase 3–5

| Phase | Làm trên 1-node dev | WAIVE / defer (ghi gate doc) |
|-------|---------------------|------------------------------|
| **P3** | Edge prod-like, static SPA, nginx, voice 2 **profile** cùng máy | Smoke 2 máy LAN optional; gateway 2+ regression → kiểm tra `1/1` stable |
| **P4** | Prep baseline, alerting doc, DR checklist Atlas, **doc** scale strategy | Managed Redis/Rabbit cutover; gateway 3+; multi-node voice; worker autoscale cron |
| **P5** | CF DNS/TLS/WAF/WS **có thể** trỏ origin = IP máy/VPS | Origin lockdown SG phức tạp — đơn giản hóa trên Desktop |

## P5 sign-off — Cloudflare (doc + local verify)

| Check | 1-node dev | Ghi chú |
|-------|------------|---------|
| Phase 5 docs | `docs/phase5-*.md` | Prep → cutover runbook |
| Local validation | `P5_LOCAL_ONLY=1 Smoke curl — [OPERATIONS.md](../devops/swarm/OPERATIONS.md#smoke-thủ-công)` | atrium.dev pre-CF |
| CF cutover apex | **DEFER** | Cần domain + public IP |
| Origin lockdown | **WAIVE** Desktop | VPS: `cloudflare-origin-lockdown.sh` |
| Voice internet A/V | **WAIVE** | UDP public + TURN backlog |

Chi tiết: [ha-baseline-production-phase5-2026-06.md](./ha-baseline-production-phase5-2026-06.md).

## Khi nào bỏ profile này

- Có **≥2** Swarm worker (VPS/cloud) và RAM đủ cho replica 2+.
- Khi đó: bật lại target trong [phase-4-prod-scale](../.cursor/plans/phase-4-prod-scale/00-master-index.plan.md) (managed stateful, gateway 3+, multi-node voice).

## P4 sign-off — voice multi-node (WAIVE)

| Check | 1-node dev | Ghi chú |
|-------|------------|---------|
| `VOICE_SERVICE_REPLICAS` | **1** (stack default) | Không scale >1 cùng node — UDP host port clash |
| `node.labels.voice=true` | **docker-desktop** | `docker node inspect self --format '{{index .Spec.Labels "voice"}}'` |
| Multi-node Option B | **WAIVE** | Chỉ khi ≥2 node `voice=true` + port range riêng / node |
| Automated verify | `[voice-staging-smoke.md](../devops/swarm/voice-staging-smoke.md)` | Gồm P2 voice smoke (skip restart) |
| Manual 2-user A/V | Optional / G3 WAIVE | [voice-staging-smoke.md](../devops/swarm/voice-staging-smoke.md) §B |

Chi tiết: [voice-swarm-scale-strategy.md](./voice-swarm-scale-strategy.md) §P4.

## Liên kết

- [phase-3-edge-prod](../.cursor/plans/phase-3-edge-prod/00-master-index.plan.md)
- [phase-4-prod-scale](../.cursor/plans/phase-4-prod-scale/00-master-index.plan.md)
- [phase4-prod-baseline.md](./phase4-prod-baseline.md)
- [ha-baseline-production-phase5-2026-06.md](./ha-baseline-production-phase5-2026-06.md)
- [phase-gate-2026-06-26-g4.md](./phase-gate-2026-06-26-g4.md)
- [phase1-rollback.md](../devops/swarm/phase1-rollback.md)
- [autoscale-policy.md](../devops/swarm/autoscale-policy.md)
