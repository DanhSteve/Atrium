# Phase Gate G1 — Phase 1 → Phase 2

> *Script validation phase (`run-p*.sh`, `run-g*.sh`, `run-s3-validation.sh`) đã gỡ sau sign-off. Tái kiểm tra: [OPERATIONS.md](../devops/swarm/OPERATIONS.md#smoke-thủ-công).*

> **Gate ID:** G1  
> **Date:** 2026-06-19  
> **Environment:** Docker Swarm local/staging (`docker-desktop`, single-node)  
> **Orchestrator:** `.cursor/plans/phase-gates/gates/gate-p1-to-p2.plan.md`  
> **Result:** **PASS** (automated); manual browser checklist deferred to operator

## Executive summary

Phase 1 Stateful HA (Mongo Atlas + Redis Sentinel + Rabbit quorum cluster) is complete on staging Swarm. All automated smoke and failover validation passed. No P0 infra bugs block Phase 2 (`p2-prep-replica-baseline`).

**Approved to start Phase 2:** [`phase-2-stateless-scale`](../.cursor/plans/phase-2-stateless-scale/00-master-index.plan.md)

---

## A. Plan completion matrix (Phase 1)

| Plan | Status | Evidence |
|------|--------|----------|
| p1-prep-backup-inventory | **DONE** | `backup/phase1-*`, `docs/phase1-inventory-staging.md` |
| p1-atlas-migration | **DONE** | `tests/p1-atlas-migration.smoke.js` PASS; live Atlas ping |
| p1-redis-sentinel-stack | **DONE** | `atrium-redis` 6/6 tasks |
| p1-redis-client-cutover | **DONE** | `tests/p1-redis-client-cutover.smoke.js` PASS; BFF + socket adapter |
| p1-rabbit-cluster-stack | **DONE** | `atrium-rabbit` 3/3 healthy |
| p1-rabbit-quorum-queues | **DONE** | `tests/p1-rabbit-quorum.smoke.js` PASS |
| p1-swarm-stack-cutover | **DONE** | `tests/p1-swarm-cutover.smoke.js` PASS; no mongo/redis/rabbit in main stack |
| p1-failover-validation | **DONE** | `run-p1-failover-validation.sh` ALL AUTOMATED STEPS PASSED |

Phase 1 master index todos: **all completed** (2026-06-19).

---

## B. Runtime verify (cutover)

```text
docker stack services atrium | grep -E 'mongodb|redis|rabbitmq'
→ (empty — OK)

atrium-redis: 6/6 (master + 2 replica + 3 sentinel)
atrium-rabbit: 3/3 (rabbitmq, rabbitmq-2, rabbitmq-3)
atrium app: 21/22 replicas running
  └─ paddleocr-service 0/1 — insufficient resources (P2/waived for G1)
```

Stacks: `atrium`, `atrium-redis`, `atrium-rabbit`.

---

## C. Automated test results

| Command | Result |
|---------|--------|
| `node tests/p1-atlas-migration.smoke.js` | PASS |
| `node tests/p1-redis-client-cutover.smoke.js` | PASS |
| `node tests/p1-rabbit-quorum.smoke.js` | PASS |
| `node tests/p1-swarm-cutover.smoke.js` | PASS |
| `ATRIUM_ENV_CHECK=staging bash devops/scripts/check-security-env.sh` | PASS |
| `bash devops/swarm/run-p1-failover-validation.sh` | PASS |
| `bash devops/swarm/run-load-smoke.sh` | PASS (20/20 health, socket.io 200) |

Log: `backup/p1-validation-*.log` (latest run 2026-06-19).

### Post-G1-fix verification (same session)

| Check | Result |
|-------|--------|
| Gateway BFF Redis | `sentinel:mymaster`, connected (no NOAUTH) |
| Socket `/health` | `redisAdapter: true`, 2/2 replicas |
| `task-worker` | 1/1, listening `atrium.task.from_file` |

---

## D. Bug triage

### P0 (would FAIL gate) — none open

| Area | Status |
|------|--------|
| Atlas connect all services | OK — 11 DBs ping |
| Redis Sentinel failover | OK — < 30s |
| Rabbit quorum declare / drain | OK — 2/3 kill PASS |
| DM queue message loss | Not observed in automated chaos |
| Gateway / socket core path | OK |

### P1 (conditional PASS — tracked, not blocking Phase 2 prep)

| Issue | Severity | Decision |
|-------|----------|----------|
| `paddleocr-service` 0/1 — Docker Desktop RAM | P1 | Waived for G1; scale when RAM ↑ or disable if OCR not needed |
| Manual browser DM during Sentinel failover | P1 | Operator checklist — not automated |
| Manual Atlas UI primary step-down | P1 | Documented in ha-baseline; Atlas live ping automated |
| Meilisearch not in P1 Swarm stack | Out-of-scope | Phase 2+ search HA |

---

## E. Sign-off checklist

- [x] Phase 1 all plans done / waived (paddleocr)
- [x] Cutover + HA stacks running
- [x] Failover validation pass (automated)
- [x] No P0 infra bugs
- [x] **APPROVED to start Phase 2**

**Tag suggestion:** `phase-gate-g1-pass-2026-06-19`

**Next plan:** [`p2-prep-replica-baseline`](../.cursor/plans/phase-2-stateless-scale/foundation/p2-prep-replica-baseline.plan.md)

---

## References

- [`docs/ha-baseline-staging-2026-06.md`](ha-baseline-staging-2026-06.md)
- [`devops/swarm/ha-infra-roadmap.md`](../devops/swarm/ha-infra-roadmap.md)
- [`devops/swarm/phase1-rollback.md`](../devops/swarm/phase1-rollback.md)
- Phase 1 master: [`.cursor/plans/phase-1-stateful-ha/00-master-index.plan.md`](../.cursor/plans/phase-1-stateful-ha/00-master-index.plan.md)
