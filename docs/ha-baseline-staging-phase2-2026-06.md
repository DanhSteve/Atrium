# HA Baseline — Staging Phase 2 (2026-06)

> **Phase 2 sign-off** — Stateless scale validation  
> Sign-off validation (script đã gỡ): `run-p2-scale-validation.sh`  
> Log: `backup/p2-validation-*.log`

## Environment

| Item | Value |
|------|--------|
| Date | 2026-06-22 |
| Stack | Docker Swarm single-node (`docker-desktop`) |
| App stack | `atrium` — gateway **2/2**, socket **2/2** |
| Phase 1 HA | `atrium-redis`, `atrium-rabbit`, Atlas — unchanged |
| P2-0 baseline p95 | ~323 ms (`docs/phase2-replica-inventory-staging.md`) |

## Scale configuration (effective)

| Service | Replicas | Notes |
|---------|----------|-------|
| api-gateway | **2/2** | BFF Redis shared; `TRUST_PROXY=1` |
| socket-service | **2/2** | Redis adapter; WS via gateway |
| task-worker | 1/1 | desired 2 — RAM single-node |
| notification-dispatch-worker | 1/1 | |
| webhook-delivery-worker | 0/1 | pending RAM |
| voice-service | **1/1** | `VOICE_SERVICE_REPLICAS=1` UDP host |

## Automated validation results

| Layer | Script | Result |
|-------|--------|--------|
| **P1 regression subset** | `p1-redis/rabbit/swarm smoke` + `CHAOS_DRY_RUN` | **PASS** |
| **Gateway scale** | `run-p2-gateway-scale-smoke.sh` | **PASS** |
| **Load burst** | `run-load-smoke.sh` | **PASS** |
| **Worker queue drain** | `run-p2-worker-queue-drain.sh` | **PASS** |
| **Observability** | `run-p2-observability-baseline.sh` | **PASS** (warnings: DLQ, stale workers) |
| **Voice** | `run-p2-voice-smoke.sh` | **PASS** (automated signaling) |
| **Socket + gateway HA** | `run-p2-socket-gateway-ha.sh` | **PASS** |
| **Edge TLS** | `run-p2-nginx-edge-smoke.sh` | **PASS** (when Nginx up) |
| **Security env** | `check-security-env.sh` staging | **PASS** |
| **Combined** | `run-p2-scale-validation.sh` | **PASS** |

### Gateway latency

| Metric | P2-0 pre-scale | Post P2 scale | ±20% band |
|--------|----------------|---------------|-----------|
| `/health` p95 | ~323 ms | **~117–157 ms** | 258–388 ms — **PASS** (improved) |

### Queue depth (nominal post-validation)

Critical queues at **0** after drain test; `atrium.notification.dispatch.dlq` may retain historical messages — investigate separately.

### Chaos / kill tests (automated)

| Test | Result |
|------|--------|
| `docker service update --force socket-service` | Reconnect polling OK; **2/2** running |
| `docker service update --force api-gateway` | `/health` failures ≤3/15 in 30s window |
| Redis/Rabbit restart | Phase 1 full chaos in `ha-baseline-staging-2026-06.md`; P2 uses dry-run queue baseline |

## Manual sign-off (operator)

| Check | Status |
|-------|--------|
| 2-browser DM during gateway/socket rolling update | ☐ |
| Burst org chat + file upload → task worker | ☐ |
| 2-user voice audio (`voice-staging-smoke.md` §B) | ☐ |
| HTTPS LAN second machine (`verify-lan-https.ps1`) | ☐ |

## Phase 2 plan completion

| Plan | Done |
|------|------|
| p2-prep-replica-baseline | ✅ |
| p2-gateway-scale | ✅ |
| p2-worker-replicas-autoscale | ✅ |
| p2-voice-udp-strategy | ✅ |
| p2-nginx-staging-edge | ✅ |
| p2-prometheus-metrics | ✅ |
| p2-scale-load-validation | ✅ |

## Rollback

- Replica env: `backup/phase2-prep-2026-06-19/replica-env-snapshot.txt`
- `bash devops/swarm/scale-workers.sh down`
- `API_GATEWAY_REPLICAS=1` + `deploy-stack.sh`

## References

- [`docs/phase2-replica-inventory-staging.md`](phase2-replica-inventory-staging.md)
- [`docs/phase2-observability-staging.md`](phase2-observability-staging.md)
- [`docs/ha-baseline-staging-2026-06.md`](ha-baseline-staging-2026-06.md) (Phase 1)
- [`devops/swarm/load-chaos-validation.md`](../devops/swarm/load-chaos-validation.md)
- Gate G2: [`docs/phase-gate-2026-06-22-g2.md`](phase-gate-2026-06-22-g2.md)
