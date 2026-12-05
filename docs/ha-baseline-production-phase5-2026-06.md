# HA Baseline — Production Phase 5 Cloudflare Edge (2026-06)

> **Profile:** [single-node-dev-profile.md](./single-node-dev-profile.md)  
> **Master plan:** [phase-5-cloudflare-edge](../.cursor/plans/phase-5-cloudflare-edge/00-master-index.plan.md)  
> **Gate G5:** [phase-gate-2026-06-26-g5.md](./phase-gate-2026-06-26-g5.md) — **PASS with conditions**  
> **Validation log:** `backup/p5-validation-*.log`  
> **E2E manual:** [phase5-e2e-internet-checklist.md](./phase5-e2e-internet-checklist.md)

## Sign-off (2026-06-26)

| Item | Status |
|------|--------|
| P5 validation | **PASS with conditions** — checklist + smoke (script phase đã gỡ) |
| All P5 sub-plans (prep→cutover) | **done** (doc + verify) |
| Public internet E2E | **WAIVE** 1-node — checklist ready |
| Phase 0–5 roadmap | **complete** (doc mode) |

## Tóm tắt

| Hạng mục | Trạng thái |
|----------|------------|
| CF account prep | [phase5-cloudflare-prep.md](./phase5-cloudflare-prep.md) · [token inventory](./phase5-cloudflare-token-inventory.md) · [staging plan](./phase5-staging-hostname-plan.md) |
| DNS/TLS Full strict | [phase5-dns-tls.md](./phase5-dns-tls.md) |
| WAF + login rate limit | [phase5-waf-rules.md](./phase5-waf-rules.md) |
| WebSocket qua CF | [phase5-cloudflare-websocket.md](./phase5-cloudflare-websocket.md) |
| Voice UDP bypass | [phase5-voice-udp.md](./phase5-voice-udp.md) |
| Origin lockdown | **WAIVE** Desktop / doc VPS — [phase5-origin-lockdown.md](./phase5-origin-lockdown.md) |
| Cutover runbook | [phase5-cloudflare-cutover-runbook.md](./phase5-cloudflare-cutover-runbook.md) |
| **P5 validation** | [phase5-e2e-internet-checklist.md](./phase5-e2e-internet-checklist.md) |
| Swarm replica | `*_REPLICAS=1` — không scale bắt buộc sau P5 |

## Kiểm tra (thay script phase đã gỡ)

Xem [devops/swarm/OPERATIONS.md](../devops/swarm/OPERATIONS.md#smoke-thủ-công) và [phase5-e2e-internet-checklist.md](./phase5-e2e-internet-checklist.md).

```bash
# Dev LAN (1-node)
BASE=https://atrium.dev
curl -skf "$BASE/api/health"
curl -skf "$BASE/socket.io/?EIO=4&transport=polling"

# Staging / apex qua CF (sau orange cloud)
BASE=https://staging.app.example.com
curl -skf "$BASE/api/health"
curl -skf "$BASE/socket.io/?EIO=4&transport=polling"
bash devops/nginx/verify-cf-origin-ssl.sh

# Origin lockdown
curl -sS -o /dev/null -w '%{http_code}\n' https://staging.app.example.com/api/health
curl -sk --max-time 5 -o /dev/null -w '%{http_code}\n' https://<VPS_PUBLIC_IP>/api/health
```

Checklist đầy đủ: WAF, voice UDP, cutover rollback — [production-cutover-atrium-guide.md](../.cursor/plans/docs/production-cutover-atrium-guide.md).

## Success criteria (plan matrix)

| Check | 1-node dev | Prod CF cutover |
|-------|------------|-----------------|
| HTTPS `/api/health` | gateway/atrium.dev PASS | CF hostname **200** |
| Login | no 5xx | JWT cookie flow |
| WebSocket DM | polling PASS | message **&lt;2s**, 15m stable |
| Voice remote A/V | **WAIVE** | 2-user LTE+WiFi |
| WAF | doc + verify | no false block |
| Origin lockdown | **WAIVE** Desktop | direct IP blocked |
| Rollback drill | tabletop PASS | grey cloud 5m live |

## WAIVE (1-node Docker Desktop)

- CF zone live cutover apex (chờ domain + VPS)
- Full origin CF-only firewall live
- Internet E2E login/DM/voice 2 testers
- SSL Labs public scan

## Roadmap Phase 0–5

| Phase | Status |
|-------|--------|
| P0 Stabilization | ✅ |
| P1 Stateful HA | ✅ |
| P2 Scale & edge | ✅ |
| P3 Edge prod-like | ✅ |
| P4 Prod scale runbooks | ✅ |
| **P5 Cloudflare** | ✅ **Validation PASS (conditions)** |

## Operator next steps (production)

**Hướng dẫn tổng hợp một file:** [production-cutover-atrium-guide.md](../.cursor/plans/docs/production-cutover-atrium-guide.md)

1. Smoke curl + [phase5-e2e-internet-checklist.md](./phase5-e2e-internet-checklist.md) trên staging
2. [phase5-cloudflare-cutover-runbook.md](./phase5-cloudflare-cutover-runbook.md) apex cutover
3. Manual E2E internet PASS → cập nhật gate G5 → **PASS** (bỏ conditions)

## Liên kết

- [ha-infra-roadmap.md](../devops/swarm/ha-infra-roadmap.md)
- [prod-edge.conf](../devops/nginx/prod-edge.conf) — staging mkcert
- [cloudflare/prod-edge.cf.example.conf](../devops/nginx/cloudflare/prod-edge.cf.example.conf) — production template
