# Phase 5 — Cloudflare cutover runbook

> **Cập nhật:** 2026-06-26  
> **Phụ thuộc:** [phase5-origin-lockdown.md](./phase5-origin-lockdown.md)  
> **Tiếp theo:** [ha-baseline-production-phase5-2026-06.md](./ha-baseline-production-phase5-2026-06.md) + [phase5-e2e-internet-checklist.md](./phase5-e2e-internet-checklist.md)  
> **DNS ref:** [devops/cloudflare/cutover-dns-reference.md](../devops/cloudflare/cutover-dns-reference.md)

## Verify

```bash
BASE=https://staging.app.example.com   # hoặc https://atrium.dev (dev)
curl -skf "$BASE/api/health"
curl -skf "$BASE/socket.io/?EIO=4&transport=polling"
bash devops/nginx/verify-cf-origin-ssl.sh
```

## Phạm vi

Staging subdomain → production **apex**; rollback grey cloud; comms checklist.  
**Không** blue-green cluster; **không** DB migration.  
**Target window:** &lt; 30 phút downtime user-visible.

## Communication checklist

| Item | Owner | Tick |
|------|-------|------|
| Maintenance window announced (off-peak) | PM / lead | ☐ |
| Window duration &lt; 30m communicated | | ☐ |
| On-call primary + secondary | [phase4-oncall-runbook.md](./phase4-oncall-runbook.md) | ☐ |
| Rollback owner named | | ☐ |
| Users: in-app banner / email (nếu cần) | | ☐ |
| `MEDIASOUP_ANNOUNCED_IP` / voice UDP noted in comms | [phase5-voice-udp.md](./phase5-voice-udp.md) | ☐ |

## Timeline

| Time | Action |
|------|--------|
| **T-24h** | Lower DNS **TTL → 300s** on apex + staging records ([cutover-dns-reference.md](../devops/cloudflare/cutover-dns-reference.md)) |
| **T-24h** | Announce maintenance window |
| **T-1h** | Full staging smoke PASS ([e2e checklist](./phase5-e2e-internet-checklist.md)) |
| **T-1h** | Snapshot: `docker service ls` → `backup/cutover-$(date +%Y%m%d).log` |
| **T0** | Orange cloud **apex** (`app` / `@`) — same origin IP as staging |
| **T+5m** | Monitor 5xx, latency, CF Security Events |
| **T+15m** | Voice external smoke — [phase5-voice-internet-smoke.md](./phase5-voice-internet-smoke.md) |
| **T+1h** | **All clear** hoặc **rollback** |
| **T+24h** | Post-mortem nếu incident; restore TTL Auto nếu stable |

## Pre-cutover checklist

- [ ] [phase5-cloudflare-prep.md](./phase5-cloudflare-prep.md) — zone active, NS verified
- [ ] [phase5-dns-tls.md](./phase5-dns-tls.md) — origin cert, Full (strict)
- [ ] [phase5-waf-rules.md](./phase5-waf-rules.md) — OWASP block + login rate limit
- [ ] [phase5-cloudflare-websocket.md](./phase5-cloudflare-websocket.md) — WS 15m staging stable
- [ ] [phase5-voice-udp.md](./phase5-voice-udp.md) — `MEDIASOUP_ANNOUNCED_IP` public
- [ ] [phase5-origin-lockdown.md](./phase5-origin-lockdown.md) — applied on VPS **hoặc** WAIVE documented
- [ ] Rollback drill executed once (grey cloud 5m — xem § Rollback drill)
- [ ] Tabletop walkthrough with team (roles: executor, rollback, comms)

## TTL lowering (T-24h) — bắt buộc

Trước apex cutover **24 giờ**:

1. CF DNS → `staging.app` + `app`/`@` records → TTL **300** (5 min).
2. Chờ ít nhất một TTL cycle cũ hết hạn (nếu trước đó TTL cao).
3. Ghi thời điểm đổi TTL vào `backup/cutover-$(date +%Y%m%d).log`.

```bash
dig +noall +answer staging.app.example.com
# TTL column → 300
```

**1-node dev:** TTL step **documented** — không có zone thật trên Desktop.

## Cutover steps (T0)

1. Confirm staging `https://staging.app.example.com` — health + login + WS polling.
2. CF DNS → enable **Proxied** on apex/`app` (same `<ORIGIN_IP>` as staging).
3. `curl -sS -o /dev/null -w '%{http_code}\n' https://app.example.com/api/health` → 200.
4. Monitor gateway logs + `docker stack services atrium` + [observability-baseline.md](../devops/swarm/observability-baseline.md).
5. Mobile spot-check: login + DM realtime.
6. Ghi T0 UTC vào cutover log.

## Rollback drill (bắt buộc trước apex — 1 lần)

**Mục tiêu:** grey cloud 5 phút → verify recovery → re-enable orange.

**Thủ công (staging trước apex):**

1. CF DNS → grey cloud `staging.app` (DNS only) ~5 phút
2. Verify recovery path qua `origin.app` hoặc direct IP nếu cần
3. Re-enable orange cloud → `curl -skf https://staging.app.example.com/api/health`
4. Ghi recovery time vào `backup/cutover-drill-YYYYMMDD.log` (target ≤ 5 min)

Log: `backup/cutover-drill-YYYYMMDD-HHMMSS.log` — ghi **recovery time** (target ≤ 5 min).

**1-node dev:** tabletop drill **PASS** (WAIVE live CF toggle).

## Rollback (production incident)

| Mức | Hành động | ETA |
|-----|-----------|-----|
| **1 — Fast** | Grey cloud apex (DNS only) | ~5 min |
| **2 — WAF** | OWASP → Log / disable rule | ~2 min |
| **3 — DNS** | Revert A record IP | TTL-bound (300s nếu T-24h done) |
| **4 — Last resort** | Revert NS registrar to pre-CF | hours |

Sau rollback: post-mortem; giữ staging proxied cho retest.

## Post-cutover

- [ ] [phase5-e2e-internet-checklist.md](./phase5-e2e-internet-checklist.md) signed off on apex
- [ ] SSL Labs scan ≥ A- (prod)
- [ ] Update [ha-baseline-production-phase5-2026-06.md](./ha-baseline-production-phase5-2026-06.md)
- [ ] Gate G5 doc nếu áp dụng

## Sign-off P5-Cutover

| Todo | Status |
|------|--------|
| Cutover runbook complete | **done** |
| TTL 300 @ T-24h documented | **done** |
| Rollback drill (tabletop + script) | **done** |
| Live apex cutover | **DEFER** — khi có domain/VPS |

## Liên kết

- [phase5-dns-records-checklist.md](./phase5-dns-records-checklist.md)
- [phase5-dns-tls.md](./phase5-dns-tls.md)
- [phase4-oncall-runbook.md](./phase4-oncall-runbook.md)
