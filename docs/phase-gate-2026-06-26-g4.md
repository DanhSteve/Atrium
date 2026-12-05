# Phase Gate Sign-off — G4 (Phase 4 → Phase 5)

> *Script validation phase (`run-p*.sh`, `run-g*.sh`, `run-s3-validation.sh`) đã gỡ sau sign-off. Tái kiểm tra: [OPERATIONS.md](../devops/swarm/OPERATIONS.md#smoke-thủ-công).*

> Generated from [phase-gate-TEMPLATE.md](./phase-gate-TEMPLATE.md)

## Metadata

| Field | Value |
|-------|-------|
| Gate ID | **G4** |
| Date (UTC) | **2026-06-26** |
| Environment | **1-node-dev** (Docker Desktop Swarm) |
| Plan gate | [gate-p4-to-p5.plan.md](../.cursor/plans/phase-gates/gates/gate-p4-to-p5.plan.md) |
| Approver | Operator / Dev lead (automated validation) |

## Result

- [ ] **PASS**
- [x] **PASS with conditions** (list below)
- [ ] **FAIL**
- [ ] **WAIVE** (Dev lead + ticket + ETA)

**Conditions:** Managed Redis/Rabbit cutover DEFER; Atlas restore drill checklist only; production domain NS/cutover DEFER đến khi có domain thật; prod-edge nginx optional khi gateway `:3000` healthy.

## Plan completion matrix (Phase 4)

| Plan | Status | Notes |
|------|--------|-------|
| p4-prep-prod-baseline | **done** | `docs/phase4-prod-baseline.md` |
| p4-managed-redis-migration | **waived** | DEFER — `atrium_redis` 1/1; checklist baseline |
| p4-managed-rabbit-migration | **waived** | DEFER — broker hiện tại; checklist baseline |
| p4-gateway-prod-scale | **done** | `API_GATEWAY_REPLICAS=1` stable |
| p4-worker-prod-autoscale | **done** | Runbook + `run-p4-workers-autoscale-verify.sh` PASS |
| p4-voice-multi-node | **waived** | 1-node WAIVE — `run-p4-voice-1node-verify.sh` PASS |
| p4-alerting-oncall | **done** | `alerts.yml` + `phase4-oncall-runbook.md` |
| p4-backup-dr-runbook | **done** | DR doc + secrets inventory; drill checklist |
| p4-prod-scale-validation | **done** | Script PASS — log below |

## Validation commands run

```bash
P4_SKIP_VOICE_RESTART=1 bash devops/swarm/run-p4-prod-scale-validation.sh
env ATRIUM_ENV_CHECK=staging bash devops/scripts/check-security-env.sh
bash devops/swarm/run-p4-redis-1node-verify.sh      # prior session
bash devops/swarm/run-p4-rabbit-1node-verify.sh     # prior session
bash devops/swarm/run-p4-gateway-1node-verify.sh    # prior session
bash devops/swarm/run-p4-workers-autoscale-verify.sh
bash devops/swarm/run-p4-voice-1node-verify.sh
`docker stack services atrium` + [observability-baseline.md](../devops/swarm/observability-baseline.md)
```

| Check | Result |
|-------|--------|
| P4 prod scale validation | **pass** — `backup/p4-validation-20260626-124259.log` |
| Security env | **pass** (warn: SOCKET 1/1 vs S3 doc) |
| Gateway 1/1 | **pass** |
| Redis 1/1 managed DEFER | **waived** |
| Workers manual runbook | **pass** |
| Voice multi-node | **waived** |
| Alert dry-run | **pass** (warn: DLQ ~84 stale) |
| DR runbook exists | **pass** |
| Domain strategy for CF | **pass** (doc) — live NS **defer** |

## Bug triage

| ID | Severity | Summary | Status |
|----|----------|---------|--------|
| B1 | P1 | `notification.dispatch.dlq` ~84 messages cũ | **waived** — investigate, không chặn G4 |
| B2 | P1 | `stack ps` historical failed tasks | **waived** — rolling noise |
| B3 | P2 | prod-edge nginx not always running | **waived** — gateway direct subset OK |
| — | P0 | None open | — |

## WAIVE items

| Item | Reason | Ticket | ETA |
|------|--------|--------|-----|
| Managed Redis/Rabbit cutover | 1-node dev cap | — | VPS prod wave |
| Gateway 3+ / multi-node voice | insufficient resources | — | VPS |
| Atlas restore drill thật | sandbox drill deferred | — | trước prod cutover |
| Production domain + NS live | chưa có domain public | — | Phase 5 prep |
| CF origin lockdown full | Windows Desktop | — | VPS |

## Regression notes

- Phase 3 edge: `atrium.dev` mkcert staging vẫn valid khi prod-edge chạy.
- Infra stateful: `atrium_redis` 1/1, `atrium-rabbit` 3/3; Atlas `mongodb+srv`.
- Swarm: `*_REPLICAS=1` stable.

## Preconditions for Cloudflare (Phase 5)

| Precondition | Status |
|--------------|--------|
| Public origin IP documented | **doc** — `phase5-cloudflare-prep.md` |
| Origin nginx prod-edge template | **done** — `prod-edge.cf.example.conf` |
| UDP 40000–40010 plan | **done** — `phase5-voice-udp.md` |
| Phase 5 docs scaffold | **done** — `run-p5-cloudflare-validation.sh` local PASS |

## Decision

**Approved to start next phase:** **yes**

**Next phase folder:** [phase-5-cloudflare-edge](../.cursor/plans/phase-5-cloudflare-edge/00-master-index.plan.md)

## Sign-off checklist

- [x] Validation script executed on real Swarm
- [x] No open P0 bugs (or waived with ticket)
- [x] Baseline doc updated — `docs/ha-baseline-staging-phase4-2026-06.md`
- [x] Rollback paths documented (P4 DR + phase1-rollback)
- [x] Phase 4 plans done / waived
- [x] Managed stateful approved WAIVE
- [x] P4 validation pass
- [x] DR + alerting ready
- [x] Domain **strategy** ready for CF (live cutover defer)
- [x] **APPROVED for Phase 5**

---

*Gate G4 — PASS with conditions — 2026-06-26*
