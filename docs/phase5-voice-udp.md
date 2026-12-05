# Phase 5 — Voice UDP origin bypass

> **Cập nhật:** 2026-06-26  
> **Phụ thuộc:** [phase5-cloudflare-websocket.md](./phase5-cloudflare-websocket.md)  
> **Tiếp theo:** [phase5-origin-lockdown.md](./phase5-origin-lockdown.md)  
> **Strategy:** [voice-swarm-scale-strategy.md](./voice-swarm-scale-strategy.md) — `VOICE_SERVICE_REPLICAS=1`  
> **CF DNS media:** [devops/cloudflare/voice-udp-dns-reference.md](../devops/cloudflare/voice-udp-dns-reference.md)  
> **Internet smoke:** [phase5-voice-internet-smoke.md](./phase5-voice-internet-smoke.md)

## Verify

```bash
[phase5-voice-internet-smoke.md](./phase5-voice-internet-smoke.md)
CF_BASE_URL=https://staging.app.example.com [phase5-voice-internet-smoke.md](./phase5-voice-internet-smoke.md)
```

## Traffic split

| Traffic | Path |
|---------|------|
| **Signaling** (HTTPS/WS) | `https://app.example.com` → CF orange → nginx → gateway → voice-service |
| **Media RTP/UDP** | Client → **`ORIGIN_PUBLIC_IP:40000-40010`** trực tiếp — **không** qua Cloudflare |

Cloudflare **không** proxy WebRTC UDP. Orange cloud trên media hostname sẽ **phá** ICE.

```mermaid
flowchart LR
  browser -->|HTTPS WSS| cf[CF proxied app]
  cf --> nginx[Nginx origin]
  nginx --> gw[api-gateway]
  gw --> voice[voice-service]
  browser -->|UDP RTP| origin[ORIGIN_PUBLIC_IP :40000-40010]
```

## DNS — `media.app.example.com` (grey cloud)

| Record | Type | Content | Proxy | Purpose |
|--------|------|---------|-------|---------|
| `media.app` | A | `<ORIGIN_PUBLIC_IP>` | **DNS only** (grey) | Doc / optional STUN reference |
| `app` / `staging.app` | A | `<ORIGIN_IP>` | **Proxied** (orange) | Signaling only — không media UDP |

**Không** bật orange cloud trên `media.*`.

Operator checklist: [voice-udp-dns-reference.md](../devops/cloudflare/voice-udp-dns-reference.md) · [phase5-dns-records-checklist.md](./phase5-dns-records-checklist.md)

## `MEDIASOUP_ANNOUNCED_IP`

Trong `services/voice-service/.env` (**không commit** IP production):

```env
MEDIASOUP_ANNOUNCED_IP=<ORIGIN_PUBLIC_IP>
RTC_MIN_PORT=40000
RTC_MAX_PORT=40100
```

| Môi trường | IP |
|------------|-----|
| Dev LAN (`atrium.dev`) | IP LAN PC — không `127.0.0.1` trong Docker |
| **P5 public / VPS** | **Public WAN IP** elastic/DDNS — không Docker bridge `172.x` |

Client nhận ICE candidates từ voice join response — IP phải **routable từ internet**, không phải Docker internal.

### Elastic IP / DDNS

| Provider | Ghi chú |
|----------|---------|
| VPS elastic IP | Gắn vào VM origin; cập nhật A record + `.env` khi đổi |
| Home DDNS | `MEDIASOUP_ANNOUNCED_IP` = DDNS hostname hoặc IP hiện tại; router forward UDP |

Sau đổi IP:

```bash
bash devops/swarm/build-local-images.sh voice-service
docker service update --force atrium_voice-service
```

## Firewall UDP (public)

Mở trên **host** + cloud security group + router port-forward:

| Port | Protocol | Source | Layer |
|------|----------|--------|-------|
| 40000–40010 | UDP | `0.0.0.0/0` | Internet clients → origin |

### Scripts

```powershell
# Windows origin (Admin)
powershell -ExecutionPolicy Bypass -File devops/scripts/voice-udp-firewall-windows.ps1
```

```bash
# Linux VPS (ufw)
sudo bash devops/scripts/voice-udp-firewall-linux.sh
```

Router: forward UDP **40000–40010** → LAN IP máy chạy Docker (nếu origin behind NAT).

**Lockdown CF-only** trên TCP 443 **không** chặn UDP voice — [phase5-origin-lockdown.md](./phase5-origin-lockdown.md).

## Swarm (không scale trước P5)

- `VOICE_SERVICE_REPLICAS=1`
- UDP `mode: host` trong `docker-stack.yml` (40000–40010)
- `node.labels.voice=true`

## Test plan

### Automated (signaling + UDP publish)

```bash
[phase5-voice-internet-smoke.md](./phase5-voice-internet-smoke.md)
voice-staging-smoke.md §A
```

### Manual — internet 2-user A/V

[phase5-voice-internet-smoke.md](./phase5-voice-internet-smoke.md):

1. User A — LTE; User B — home WiFi.
2. Friend call hoặc org voice channel.
3. `chrome://webrtc-internals` — ICE **connected**; audio 2 chiều.

| Kết quả | Ghi chú |
|---------|---------|
| PASS | P5 voice sign-off |
| Symmetric NAT fail | Backlog **TURN** |
| **1-node dev** | **WAIVE** internet — LAN smoke [voice-staging-smoke.md](../devops/swarm/voice-staging-smoke.md) |

## TURN backlog (out-of-scope P5)

Nếu ICE failed trên một số ISP:

- Deploy coturn trên VPS hoặc managed TURN
- Cập nhật voice-service ICE servers — ticket riêng

## Sign-off P5-Voice

| Todo | Status |
|------|--------|
| `media.app.example.com` DNS only | **done** (doc + CF reference) |
| `MEDIASOUP_ANNOUNCED_IP` public IP | **done** (doc + `.env` operator) |
| Firewall UDP 40000–40010 public | **done** (scripts + doc) |
| 2-user internet A/V | **DEFER** dev — checklist khi `CF_BASE_URL` |

## Rollback

| Sự cố | Hành động |
|-------|-----------|
| Wrong announced IP | Fix `.env`; `docker service update --force atrium_voice-service` |
| UDP blocked | Mở firewall/SG/router; verify `run-p2-voice-smoke.sh` §UDP |
| Signaling OK, no audio | ICE IP / UDP ports / announced IP |
| Orange cloud on media | Grey cloud `media.*` |

## Liên kết

- [phase5-cloudflare-cutover-runbook.md](./phase5-cloudflare-cutover-runbook.md)
- [voice-swarm-scale-strategy.md](./voice-swarm-scale-strategy.md)
