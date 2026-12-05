# Voice Service — Swarm UDP & Scale Strategy (P2-Voice)

> **Cập nhật:** 2026-06-25 (P4 multi-node WAIVE trên 1-node)  
> **Stack:** `docker-stack.yml` → `voice-service`  
> **Signaling:** HTTP/WebSocket qua **api-gateway** (`/voice-socket`) — không publish trực tiếp  
> **Media:** WebRTC UDP **host mode** trên node có `node.labels.voice=true`

## Tóm tắt quyết định (staging)

| Mục | Quyết định |
|-----|------------|
| **`VOICE_SERVICE_REPLICAS`** | **`1`** (default staging single-node) |
| **Multi-replica** | Chỉ khi **≥2 node** có `voice=true`, mỗi node **port range riêng** |
| **Placement** | `node.labels.voice == true` (bắt buộc) |
| **Signaling path** | Client → gateway `:3000/voice-socket` → voice-service `:3005` |
| **Socket-service** | **Không** public (S2 canonical) — DM/call events qua gateway chat socket |

## Vì sao UDP dùng host mode

Swarm **ingress routing mode** chỉ proxy **TCP** published ports. Mediasoup/WebRTC cần **UDP RTP** trên dải port cố định → publish **UDP `mode: host`** để bind trực tiếp lên IP node.

| Layer | Protocol | Publish mode | Port |
|-------|----------|--------------|------|
| REST `/api/voice`, `/api/meetings` | TCP | ingress (via gateway proxy) | 3005 internal |
| Voice signaling (Socket.IO) | WS/TCP | ingress (gateway upgrade) | 3005 internal |
| Mediasoup RTC | **UDP** | **host** | **40000–40010** (stack) |

Trong `docker-stack.yml`:

```yaml
voice-service:
  ports:
    - target: 3005
      published: 3005
      protocol: tcp
      mode: ingress
    - target: 40000
      published: 40000
      protocol: udp
      mode: host
    # … 40001–40010 tương tự
  deploy:
    replicas: ${VOICE_SERVICE_REPLICAS:-1}
    placement:
      constraints:
        - node.labels.voice == true
```

## Port range & mediasoup

| Biến | Default staging | Ghi chú |
|------|-----------------|---------|
| `RTC_MIN_PORT` | `40000` | Khớp UDP published đầu stack |
| `RTC_MAX_PORT` | `40100` | mediasoup worker có thể dùng trong range; stack publish **40000–40010** cho Swarm |
| `MEDIASOUP_ANNOUNCED_IP` | IP LAN host | Client ICE phải trỏ **IP máy user**, không phải Docker bridge |
| `MEDIASOUP_PREFER_TCP` | `true` (Docker Desktop) | Fallback khi UDP NAT Docker Desktop fail |

**Quan trọng:** `services/voice-service/.env` — cập nhật `MEDIASOUP_ANNOUNCED_IP` sau khi đổi WiFi/IP (`devops/scripts/sync-lan-dev-ip.ps1` trên dev LAN).

## Node label `voice=true`

```bash
# Manager — gán label (single-node staging)
docker node update self --label-add voice=true

# Multi-node — worker chuyên voice
docker node update <NODE_ID> --label-add voice=true
docker node inspect <NODE_ID> --format '{{json .Spec.Labels}}'
```

Không có node `voice=true` → task **Pending** (`no suitable node`).

## Scale strategy

### Option A — Staging default: `VOICE_SERVICE_REPLICAS=1`

- Một task trên một node `voice=true`
- UDP 40000–40010 host bind — **đủ** smoke 2-user call
- Phù hợp **single-node Docker Desktop** (14 GB RAM)

### Option B — Multi-replica (prod / ≥2 voice nodes)

**Không** scale >1 trên **cùng node** — **port clash** (host mode bind cùng 40000–40010).

| Node | Label:port strategy |
|------|------------------------|
| `voice-node-1` | 1 replica, UDP 40000–40010 |
| `voice-node-2` | 1 replica, UDP **40111–40121** (stack overlay riêng hoặc compose override) |

Yêu cầu thêm (out-of-scope P2 — document only):

- Client routing tới đúng node host IP (lobby metadata / TURN)
- Hoặc **1 replica per voice node**, gateway signaling LB + sticky room affinity

**Staging quyết định:** giữ **Option A** cho đến khi có **≥2 worker node** `voice=true` (ví dụ 2 VM Oracle).

## Client routing

```
Browser
  ├─ Signaling: GET/WS  https://atrium.dev/voice-socket  (gateway → voice:3005)
  ├─ REST:       https://atrium.dev/api/voice/*          (gateway)
  └─ Media UDP:  host IP :40000-40010                        (trực tiếp node, không qua Nginx)
```

- **Nginx không proxy UDP** — xem [`devops/swarm/staging-nginx-edge.md`](../devops/swarm/staging-nginx-edge.md)
- Dev LAN: [`docs/lan-https-atrium.dev.md`](lan-https-atrium.dev.md) (nếu có)

## RAM / single-node limits

Voice reservation **192M** (+ mediasoup worker CPU). Trên Docker Desktop thiếu RAM:

1. Giữ `VOICE_SERVICE_REPLICAS=1`
2. Scale down worker replica tạm (`scale-workers.sh down`) trước khi deploy voice
3. Tắt `ollama`, `paddleocr` nếu không test AI

## Rollback

```bash
# Về 1 replica + đảm bảo label
docker node update self --label-add voice=true
docker service scale atrium_voice-service=1
# hoặc .env VOICE_SERVICE_REPLICAS=1 + deploy-stack.sh
```

## Liên kết

| Tài liệu | Mục đích |
|----------|----------|
| [`devops/swarm/voice-staging-smoke.md`](../devops/swarm/voice-staging-smoke.md) | Smoke 2-user + restart |
| [`devops/swarm/run-p2-voice-smoke.sh`](../devops/swarm/run-p2-voice-smoke.sh) | Automated pre-checks |
| [`docs/phase2-replica-inventory-staging.md`](phase2-replica-inventory-staging.md) | Replica inventory |
| [`docs/phase4-prod-baseline.md`](phase4-prod-baseline.md) | P4 cap + WAIVE multi-node |
| [`validation/p2-scale-load-validation`](../.cursor/plans/phase-2-stateless-scale/validation/p2-scale-load-validation.plan.md) | Phase 2 sign-off checklist |

## P4 sign-off (1-node dev)

| Check | Status |
|-------|--------|
| `VOICE_SERVICE_REPLICAS=1` | **PASS** — `atrium_voice-service` 1/1 |
| `node.labels.voice=true` | **PASS** — `docker-desktop` |
| `docker-stack.yml` placement | **PASS** — `node.labels.voice == true` |
| Multi-node Option B | **WAIVE** — chỉ khi ≥2 node `voice=true` |
| Automated verify | `[voice-staging-smoke.md](../devops/swarm/voice-staging-smoke.md)` |

**Prod VPS (khi có node thứ 2):**

1. `docker node update <worker-id> --label-add voice=true`
2. Mỗi node: **1 replica** + UDP port range **không trùng** (ví dụ node-2: 40111–40121)
3. `MEDIASOUP_ANNOUNCED_IP` = public/LAN IP **của node đó** (hoặc doc LB + TURN)
4. Smoke cross-node: 2 user trên 2 room khác node — [voice-staging-smoke.md](../devops/swarm/voice-staging-smoke.md)

Xem [single-node-dev-profile.md](single-node-dev-profile.md) §P4 · [phase4-prod-baseline.md](phase4-prod-baseline.md).

## P5 — Public UDP bypass (Cloudflare)

| Traffic | Path |
|---------|------|
| Signaling | `https://app.example.com` → CF → nginx → gateway |
| Media UDP | Client → `ORIGIN_PUBLIC_IP:40000-40010` (host mode) |

| Mục | Doc |
|-----|-----|
| `media.app.example.com` grey cloud | [phase5-voice-udp.md](phase5-voice-udp.md) |
| `MEDIASOUP_ANNOUNCED_IP` public WAN | `services/voice-service/.env` |
| Firewall UDP public | `devops/scripts/voice-udp-firewall-*.ps1/sh` |
| Verify | `[phase5-voice-internet-smoke.md](./phase5-voice-internet-smoke.md)` |
| Internet 2-user smoke | [phase5-voice-internet-smoke.md](phase5-voice-internet-smoke.md) |

**1-node dev:** internet A/V **WAIVE** — giữ LAN smoke [voice-staging-smoke.md](../devops/swarm/voice-staging-smoke.md).
