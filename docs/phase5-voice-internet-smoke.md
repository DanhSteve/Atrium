# Phase 5 — Voice internet smoke (2-user A/V)

> **Parent:** [phase5-voice-udp.md](./phase5-voice-udp.md)  
> **Prerequisites:** signaling qua CF staging PASS · UDP firewall mở · `MEDIASOUP_ANNOUNCED_IP` = public IP

## Tiền đề operator

| Check | Tick |
|-------|------|
| `staging.app.example.com` orange cloud — login + DM OK | ☐ |
| `MEDIASOUP_ANNOUNCED_IP` = WAN IP elastic/DDNS | ☐ |
| Router port-forward UDP 40000–40010 → origin host | ☐ |
| Windows/Linux firewall UDP 40000–40010 inbound | ☐ |
| `media.app.example.com` grey cloud (optional doc) | ☐ |
| `atrium_voice-service` 1/1 | ☐ |

```bash
[phase5-voice-internet-smoke.md](./phase5-voice-internet-smoke.md)
CF_BASE_URL=https://staging.app.example.com [phase5-voice-internet-smoke.md](./phase5-voice-internet-smoke.md)
```

## Test matrix

| User | Network | Device |
|------|---------|--------|
| **A** | Mobile **LTE** (tắt WiFi) | Phone hoặc laptop hotspot client |
| **B** | Home **WiFi** (khác ISP/LAN) | Desktop hoặc laptop |

Cả hai mở `https://staging.app.example.com` (hoặc apex sau cutover).

## Luồng khuyến nghị — Friend call (B1)

1. Login user A (LTE) và user B (WiFi).
2. DM → **Gọi thoại** → Accept.
3. **Verify audio** 2 chiều ≥ 2 phút.
4. Mute / unmute / hangup.

## ICE verification

Trên Chrome: `chrome://webrtc-internals`

| Field | Expected |
|-------|----------|
| ICE connection state | `connected` hoặc `completed` |
| Selected candidate pair | **host** hoặc **srflx** với IP:port trong 40000–40010 |
| Signaling | WSS qua `staging.app.example.com/voice-socket` |

## Kết quả

| Outcome | Action |
|---------|--------|
| **PASS** | Ghi sign-off trong bảng dưới |
| Audio one-way | Kiểm tra `MEDIASOUP_ANNOUNCED_IP`, firewall, router forward |
| ICE failed | Symmetric NAT → backlog **TURN** ([phase5-voice-udp.md](./phase5-voice-udp.md)) |
| Signaling OK, no RTP | UDP blocked ISP hoặc wrong announced IP |

## Sign-off

| Check | Pass | Date | Operator |
|-------|------|------|----------|
| User A LTE + User B WiFi audio | ☐ | | |
| webrtc-internals ICE connected | ☐ | | |
| Signaling qua CF hostname | ☐ | | |

## 1-node Docker Desktop (dev)

**WAIVE** internet 2-user — không có public IP ổn định / router forward trên máy dev.

Thay thế: LAN 2-user theo [voice-staging-smoke.md](../devops/swarm/voice-staging-smoke.md) §B.

## Liên kết

- [voice-staging-smoke.md](../devops/swarm/voice-staging-smoke.md)
- [phase5-cloudflare-cutover-runbook.md](./phase5-cloudflare-cutover-runbook.md)
