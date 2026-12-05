# Phase Gate Sign-off — G5 (Phase 5 Cloudflare validation)

> *Script validation phase (`run-p*.sh`, `run-g*.sh`, `run-s3-validation.sh`) đã gỡ sau sign-off. Tái kiểm tra: [OPERATIONS.md](../devops/swarm/OPERATIONS.md#smoke-thủ-công).*

> Generated from [phase-gate-TEMPLATE.md](./phase-gate-TEMPLATE.md)

## Metadata

| Field | Value |
|-------|-------|
| Gate ID | **G5** |
| Date (UTC) | **2026-06-26** |
| Environment | **1-node-dev** (Docker Desktop Swarm) |
| Plan | [p5-cloudflare-validation](../.cursor/plans/phase-5-cloudflare-edge/validation/p5-cloudflare-validation.plan.md) |
| Approver | Operator / Dev lead (automated validation) |

## Result

- [ ] **PASS** (public E2E + apex cutover)
- [x] **PASS with conditions**
- [ ] **FAIL**
- [ ] **WAIVE**

**Conditions:** Public internet E2E (login/DM/voice LTE+WiFi) **DEFER** đến khi `CF_BASE_URL` live; apex cutover **DEFER**; SSL Labs **DEFER**; origin lockdown live **DEFER** trên Desktop.

## Phase 5 plan matrix

| Plan | Status | Verify |
|------|--------|--------|
| p5-prep-cloudflare | **done** | `run-p5-prep-verify.sh` |
| p5-cloudflare-dns-tls | **done** | `run-p5-dns-tls-verify.sh` |
| p5-waf-rate-limit | **done** | `run-p5-waf-verify.sh` |
| p5-cloudflare-websocket | **done** | `run-p5-ws-verify.sh` |
| p5-voice-udp-origin-bypass | **done** | `run-p5-voice-verify.sh` |
| p5-origin-firewall-cf-only | **done** | `run-p5-lockdown-verify.sh` |
| p5-cloudflare-cutover-runbook | **done** | `run-p5-cutover-verify.sh` |
| **p5-cloudflare-validation** | **done** | `run-p5-cloudflare-validation.sh` |

## Validation commands

```bash
P5_LOCAL_ONLY=1 Smoke curl — [OPERATIONS.md](../devops/swarm/OPERATIONS.md#smoke-thủ-công)
bash devops/swarm/run-p5-cutover-rollback-drill.sh
env ATRIUM_ENV_CHECK=staging bash devops/scripts/check-security-env.sh
```

| Check | Result |
|-------|--------|
| P5 cloudflare validation | **pass** — `backup/p5-validation-*.log` |
| All P5 sub-verify scripts | **pass** |
| E2E internet manual | **waived** (1-node) — checklist doc |
| Phase 0–5 roadmap docs | **pass** |

## Roadmap

**Phase 0–5 infrastructure roadmap:** doc + automated validation **complete** trên profile 1-node dev. Production CF cutover là bước operator khi có domain/VPS.

## Liên kết

- [ha-baseline-production-phase5-2026-06.md](./ha-baseline-production-phase5-2026-06.md)
- [phase-gate-2026-06-26-g4.md](./phase-gate-2026-06-26-g4.md)
