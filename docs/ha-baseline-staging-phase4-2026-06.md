# HA Baseline — Staging Phase 4 Prod Scale (2026-06)

> *Script validation phase (`run-p*.sh`, `run-g*.sh`, `run-s3-validation.sh`) đã gỡ sau sign-off. Tái kiểm tra: [OPERATIONS.md](../devops/swarm/OPERATIONS.md#smoke-thủ-công).*

> **Profile:** [single-node-dev-profile.md](./single-node-dev-profile.md)  
> **Master plan:** [phase-4-prod-scale](../.cursor/plans/phase-4-prod-scale/00-master-index.plan.md)  
> **Validation log:** `backup/p4-validation-*.log` (chạy script bên dưới)

## Tóm tắt

| Hạng phần | Trạng thái 1-node |
|-----------|-------------------|
| Baseline doc | [phase4-prod-baseline.md](./phase4-prod-baseline.md) |
| Managed Redis | **DEFER** — `atrium_redis` 1/1 |
| Managed Rabbit | **DEFER** — broker hiện tại |
| Gateway | `API_GATEWAY_REPLICAS=1` stable |
| Workers | Manual runbook — no cron |
| Voice multi-node | **WAIVE** — `VOICE_SERVICE_REPLICAS=1` |
| Alerting | [alerts.yml](../devops/swarm/observability/alerts.yml) + [oncall](./phase4-oncall-runbook.md) |
| DR | [phase4-dr-runbook.md](./phase4-dr-runbook.md) + secrets inventory |

## Gate G4 (2026-06-26)

**Result:** [PASS with conditions](./phase-gate-2026-06-26-g4.md) — approved Phase 5 Cloudflare.

| Validation log | |
|----------------|--|
| P4 scale | `backup/p4-validation-20260626-124259.log` |

## Lệnh verify

```bash
```bash
curl -sf http://127.0.0.1:3000/health
bash devops/scripts/rabbit-queue-depth.sh
# Voice: devops/swarm/voice-staging-smoke.md
```
`docker stack services atrium` + [observability-baseline.md](../devops/swarm/observability-baseline.md)
bash devops/swarm/scale-workers.sh status
bash devops/scripts/check-security-env.sh
```

## WAIVE (Gate G4) — đã sign-off

Xem [phase-gate-2026-06-26-g4.md](./phase-gate-2026-06-26-g4.md). Các mục defer vẫn áp dụng cho prod cutover sau.

## Gate tiếp theo

- ~~[Gate G4](../.cursor/plans/phase-gates/gates/gate-p4-to-p5.plan.md)~~ **PASS 2026-06-26**
- [Phase 5 Cloudflare](../.cursor/plans/phase-5-cloudflare-edge/00-master-index.plan.md)
