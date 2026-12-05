# Phase 5 — E2E internet checklist (public hostname)

> **Hostname:** `https://staging.app.example.com` hoặc apex — **không** dùng `atrium.dev`  
> **Smoke curl:** [OPERATIONS.md](../devops/swarm/OPERATIONS.md#smoke-thủ-công)  
> **Voice detail:** [phase5-voice-internet-smoke.md](./phase5-voice-internet-smoke.md)

## Testers

| Role | Network | Device |
|------|---------|--------|
| Tester A | Mobile **LTE** (WiFi off) | Phone / laptop |
| Tester B | Home **WiFi** (khác LAN nếu có thể) | Desktop |

## Pre-check (curl)

```bash
BASE=https://staging.app.example.com   # hoặc apex sau cutover
curl -skf "$BASE/api/health"
curl -skf "$BASE/socket.io/?EIO=4&transport=polling"
curl -sk -o /dev/null -w '%{http_code}\n' -X POST "$BASE/api/auth/login" \
  -H 'Content-Type: application/json' -d '{}'
bash devops/nginx/verify-cf-origin-ssl.sh
```

Tất cả phải **PASS** (login: 400/401 OK, không 5xx) trước manual E2E.

## Manual E2E matrix

| # | Flow | Steps | Pass | Tester | Time |
|---|------|-------|------|--------|------|
| 1 | **HTTPS health** | Mở `https://<hostname>/api/health` | ☐ 200 | | |
| 2 | **Login** | Register/login → dashboard load | ☐ JWT/session OK | | |
| 3 | **BFF bootstrap** | App load không 5xx; org/friends list | ☐ | | |
| 4 | **DM realtime** | A gửi tin → B nhận &lt; 2s | ☐ WS qua CF | | |
| 5 | **DM 15m** | Giữ tab mở ≥ 15 phút, tin vẫn realtime | ☐ | | |
| 6 | **Voice call** | Friend call A↔B, audio 2 chiều ≥ 2 phút | ☐ | | |
| 7 | **WAF** | Upload chat / login không 403 bất thường | ☐ | | |
| 8 | **Mobile** | Spot-check login + DM trên LTE | ☐ | | |

### DevTools checks

| Item | Expected |
|------|----------|
| `/socket.io` | WSS **101** hoặc polling 200 qua CF hostname |
| Login POST | không 429 (trừ burst test) |
| `Server` header | `cloudflare` trên HTML/API |

## Sign-off

| Field | Value |
|-------|-------|
| Hostname tested | |
| Date UTC | |
| Tester A / B | |
| Voice result | PASS / WAIVE TURN / FAIL |
| Operator | |

## 1-node Docker Desktop (dev)

**WAIVE** public internet E2E — không có CF hostname thật.

Thay thế: smoke LAN trong [OPERATIONS.md](../devops/swarm/OPERATIONS.md#smoke-thủ-công) · [voice-staging-smoke.md](../devops/swarm/voice-staging-smoke.md) · [realtime-ha-checklist.md](../devops/swarm/realtime-ha-checklist.md).

## Liên kết

- [ha-baseline-production-phase5-2026-06.md](./ha-baseline-production-phase5-2026-06.md)
- [phase5-cloudflare-cutover-runbook.md](./phase5-cloudflare-cutover-runbook.md)
- [production-cutover-atrium-guide.md](../.cursor/plans/docs/production-cutover-atrium-guide.md)
