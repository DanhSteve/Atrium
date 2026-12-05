# HA Baseline — Staging Phase 3 Edge Prod-like (2026-06)

> *Script validation phase (`run-p*.sh`, `run-g*.sh`, `run-s3-validation.sh`) đã gỡ sau sign-off. Tái kiểm tra: [OPERATIONS.md](../devops/swarm/OPERATIONS.md#smoke-thủ-công).*

> **Profile:** [single-node-dev-profile.md](./single-node-dev-profile.md)  
> **Master plan:** [phase-3-edge-prod](../.cursor/plans/phase-3-edge-prod/00-master-index.plan.md)  
> **Validation log:** `backup/p3-validation-20260625-151824.log`

## Tóm tắt

| Hạng mục | Trạng thái |
|----------|------------|
| Static SPA (`client/dist` + `prod-edge.conf`) | **PASS** — `GET /` 200 |
| API same-origin `/api` | **PASS** — `gateway-trust` 200 |
| Socket `/socket.io`, `/voice-socket` | **PASS** — polling sid |
| Security headers (HSTS, CSP) | **PASS** trên static responses |
| `TRUST_PROXY=1` gateway | **PASS** |
| Voice automated smoke (HTTPS) | **PASS** — signaling 2 sid, UDP 40000–40010 |
| Swarm services | `atrium_*` 1/1 (1-node cap) |
| Redis | `atrium_redis` 1/1 single instance |

## Edge mode đang dùng

- **Nginx:** [`devops/nginx/prod-edge.conf`](../devops/nginx/prod-edge.conf) trên `:443`
- **Build:** `bash devops/scripts/build-client-static.sh` → `client/dist`
- **Dev HMR:** [`dev-https.conf`](../devops/nginx/dev-https.conf) — tách biệt; dừng trước khi start prod-edge

## Lệnh verify

```bash
bash devops/scripts/build-client-static.sh
# Start prod-edge (stop dev-https nginx on :443 first)
BASE=https://atrium.dev
curl -skf "$BASE/api/health"
curl -skf "$BASE/socket.io/?EIO=4&transport=polling"
```

## Manual còn lại (G3 operator)

- **Voice A/V:** 2 browser profile cùng máy — [phase3-voice-webrtc-runbook.md](./phase3-voice-webrtc-runbook.md) §Smoke 2 profile
- **Public domain TLS:** deferred wave 2 — [phase3-public-domain-checklist.md](./phase3-public-domain-checklist.md)

## Ghi chú 1-node

- `SOCKET_SERVICE_REPLICAS=1` — `check-security-env` WARN S3 (expected, không bump trên dev)
- Không Sentinel 6-container; không bump gateway/socket replica 2+

## Gate tiếp theo

- [Gate G3](./phase-gate-2026-06-25-g3.md) — **PASS** (2026-06-25)
- [Gate G4](../.cursor/plans/phase-gates/gates/gate-p4-to-p5.plan.md) — sau Phase 4 validation
