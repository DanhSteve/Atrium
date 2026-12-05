# Phase Gate Sign-off — G3 (Phase 3 → Phase 4)

> *Script validation phase (`run-p*.sh`, `run-g*.sh`, `run-s3-validation.sh`) đã gỡ sau sign-off. Tái kiểm tra: [OPERATIONS.md](../devops/swarm/OPERATIONS.md#smoke-thủ-công).*

> Generated from [phase-gate-TEMPLATE.md](./phase-gate-TEMPLATE.md)

## Metadata

| Field | Value |
|-------|-------|
| Gate ID | **G3** |
| Date (UTC) | 2026-06-25 |
| Environment | **1-node-dev** (Docker Desktop Swarm) |
| Plan gate | [gate-p3-to-p4](../.cursor/plans/phase-gates/gates/gate-p3-to-p4.plan.md) |
| Approver | Dev team (automated validation + operator WAIVE) |

## Result

- [x] **PASS with conditions** (voice manual A/V WAIVE — automated signaling PASS)

## Plan completion matrix (Phase 3)

| Plan | Status | Notes |
|------|--------|-------|
| p3-prep-edge-inventory | **done** | [phase3-edge-inventory-staging.md](./phase3-edge-inventory-staging.md) |
| p3-voice-webrtc-prod-readiness | **done** | Automated smoke PASS; manual 2-profile WAIVE §Voice |
| p3-spa-production-build | **done** | `client/dist` + `build-client-static.sh` |
| p3-nginx-prod-hardening | **done** | [prod-edge.conf](../devops/nginx/prod-edge.conf) active |
| p3-trust-proxy-headers | **done** | HSTS/CSP + `TRUST_PROXY=1` |
| p3-public-domain-tls-deferred | **waived** | Wave 2 — [phase3-public-domain-checklist.md](./phase3-public-domain-checklist.md) |
| p3-edge-prod-validation | **done** | `run-p3-edge-prod-validation.sh` PASS |

**Master index:** [phase-3-edge-prod](../.cursor/plans/phase-3-edge-prod/00-master-index.plan.md) — all todos implemented.

## Validation commands run

```bash
bash devops/swarm/run-p3-edge-prod-validation.sh
bash devops/nginx/verify-prod-edge.sh https://atrium.dev
bash devops/swarm/run-g3-p2-subset-validation.sh
BASE_URL=https://atrium.dev SKIP_VOICE_RESTART=1 bash devops/swarm/run-p2-voice-smoke.sh
env ATRIUM_ENV_CHECK=staging bash devops/scripts/check-security-env.sh
```

| Check | Result |
|-------|--------|
| P3 edge prod validation | **pass** — `backup/p3-validation-20260625-155223.log` |
| Static SPA `GET /` | **pass** — 200 via prod-edge |
| HSTS + CSP | **pass** |
| `gateway-trust` | **pass** |
| Socket `/socket.io`, `/voice-socket` | **pass** |
| G3 P2 subset (1/1 gateway) | **pass** |
| Voice automated (signaling 2 sid, UDP) | **pass** |
| Security env | **pass** (WARN `SOCKET_SERVICE_REPLICAS=1` — expected 1-node) |
| Full `run-p2-scale-validation.sh` | **n/a** — requires gateway≥2; replaced by G3 subset |

## Bug triage

| ID | Severity | Summary | Status |
|----|----------|---------|--------|
| — | — | No open P0/P1 blocking G3 | — |

## WAIVE items

| Item | Reason | Ticket | ETA |
|------|--------|--------|-----|
| Voice manual 2-profile A/V | Automated signaling + UDP PASS; operator browser smoke optional | — | Before prod cutover |
| Smoke 2 máy LAN | Optional per P3 master — 1-node primary = 2 profile cùng máy | — | LAN optional |
| `verify-lan-https.ps1` full | Dev path uses Vite; smoke chính = `verify-prod-edge.sh` | — | N/A |
| `SOCKET_SERVICE_REPLICAS=1` | 1-node cap — không bump replica | — | VPS |
| Public domain TLS | Deferred wave 2 (P3 plan) | — | Pre-P5 or VPS |

## Regression notes

- **P2 subset (1-node):** Gateway/socket/redis **1/1** stable; socket polling OK; P1 redis smoke OK.
- **P3 edge:** Static SPA không phụ thuộc Vite HMR; `dev-https.conf` tách biệt.
- **Infra:** `atrium_redis` single; không Sentinel 6-container; Rabbit stack hiện tại ổn định.

## Decision

**Approved to start next phase:** **yes**

**Next phase folder:** [phase-4-prod-scale](../.cursor/plans/phase-4-prod-scale/00-master-index.plan.md)  
**Baseline:** [ha-baseline-staging-phase3-2026-06.md](./ha-baseline-staging-phase3-2026-06.md) · P4 prep: [ha-baseline-staging-phase4-2026-06.md](./ha-baseline-staging-phase4-2026-06.md)

## Sign-off checklist

- [x] Validation script/checklist executed on real Swarm
- [x] No open P0 bugs
- [x] Baseline doc updated (`docs/ha-baseline-staging-phase3-2026-06.md`)
- [x] Rollback: revert prod-edge → `dev-https.conf` documented in [staging-nginx-edge.md](../devops/swarm/staging-nginx-edge.md)

---

**APPROVED for Phase 4** — managed stateful + prod scale runbooks (1-node defer per profile).
