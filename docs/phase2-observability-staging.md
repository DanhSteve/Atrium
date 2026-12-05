# P2-Obs — staging metrics baseline + alert thresholds

> **Cập nhật:** 2026-06-22  
> **Scripts:** `devops/swarm/run-p2-observability-baseline.sh`, `devops/scripts/rabbit-queue-depth.sh`  
> **Optional stack:** `devops/swarm/observability/` (Prometheus + node-exporter)

## Mục tiêu

| Metric | Nguồn | Tần suất |
|--------|-------|----------|
| Queue depth (6 queue + DLQ) | `rabbit-queue-depth.sh` | Manual / cron 5–15 phút |
| desired vs running replicas | `docker service ls` | Cùng baseline script |
| Container restarts / OOM | `docker stack ps` | Cùng baseline script |
| Gateway `/health` p95 | curl burst | Cùng baseline script |
| Socket reconnect rate | Log grep (manual) | Khi test realtime HA |

## Queue inventory

| Queue | Nominal idle | Scale-out (autoscale-policy) | Alert |
|-------|--------------|------------------------------|-------|
| `atrium.friend.dm` | 0 | — | **> 20** 5m → critical |
| `atrium.task.from_file` | 0 | depth + DB locks | **> 50** 10m → warning |
| `atrium.notification.dispatch` | 0 | **> 200** | warning |
| `atrium.webhook.delivery` | 0 | **> 200** | warning |
| `*.dlq` | 0 | — | **> 0** 15m → warning |

## Gateway latency

| Phase | p95 `/health` | Ghi chú |
|-------|---------------|---------|
| P2-0 pre-scale | ~323 ms | `docs/phase2-replica-inventory-staging.md` |
| P2-Gateway post-scale | ~198–277 ms | 2 replica |
| Alert threshold | **> 500 ms** 5m | Hoặc > +20% baseline đo lại |

## Swarm health

| Check | PASS | WARN | FAIL |
|-------|------|------|------|
| Replica gap (desired > running) | 0 | 1 service < 10m | nhiều service hoặc > 30m |
| Restart loop | không | 1 task / giờ | liên tục Failed |
| OOMKilled | không | 1 lần | lặp lại |
| Queue consumers = 0 | — | — | worker queue 5m |

## Commands

```bash
# Full baseline export (JSON + prometheus text + alert check)
bash devops/swarm/observability/export-swarm-metrics.sh

# Queue only
bash devops/scripts/rabbit-queue-depth.sh
bash devops/scripts/rabbit-queue-depth.sh --format json
bash devops/scripts/rabbit-queue-depth.sh --format prometheus

# Optional Prometheus UI (sau deploy-observability-stack.sh)
# http://127.0.0.1:9090
```

## Cron gợi ý (manager node)

```bash
# /etc/cron.d/atrium-obs — mỗi 15 phút
*/15 * * * * root cd /path/Atrium && bash devops/swarm/observability/export-swarm-metrics.sh >> /var/log/atrium-obs.log 2>&1
```

## Snapshot output

Baseline script ghi (nếu `OBS_WRITE_SNAPSHOT=1`):

```
backup/phase2-obs-YYYY-MM-DD/
  metrics.json
  metrics.prom
  alert-status.txt
```

## Prometheus alerts (optional stack)

File [`devops/swarm/observability/alerts.yml`](../devops/swarm/observability/alerts.yml) mirror bảng trên. Cần textfile metrics từ `export-swarm-metrics.sh` khi bật metrics-writer hoặc chạy baseline + copy `.prom` vào node-exporter textfile dir.

## P4 on-call (prod / 1-node dry-run)

| Script | Mục đích |
|--------|----------|
| ``docker stack services atrium` + [observability-baseline.md](../devops/swarm/observability-baseline.md)` | Threshold check không cần Prometheus |
| `P4_SIMULATE_QUEUE_BURST=1 `docker stack services atrium` + [observability-baseline.md](../devops/swarm/observability-baseline.md)` | Synthetic queue alert path |

Runbook: [phase4-oncall-runbook.md](phase4-oncall-runbook.md) — alert → scale / rollback.

## Socket reconnect (manual)

```bash
docker service logs atrium_socket-service --since 10m 2>&1 | grep -ci disconnect
```

Không có metric tự động — đếm log khi chạy `realtime-ha-checklist.md`.

## Liên kết

- [`observability-baseline.md`](../devops/swarm/observability-baseline.md)
- [`autoscale-policy.md`](../devops/swarm/autoscale-policy.md)
- [`phase4-oncall-runbook.md`](phase4-oncall-runbook.md)
- [`phase2-replica-inventory-staging.md`](phase2-replica-inventory-staging.md)
