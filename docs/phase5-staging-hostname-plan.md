# Phase 5 — Staging hostname plan (before apex)

> **Quyết định:** Smoke Cloudflare trên **staging** trước khi orange-cloud **apex** / production app hostname.  
> **Parent:** [phase5-cloudflare-prep.md](./phase5-cloudflare-prep.md)

## Hostname map (placeholder → production)

| Phase | Hostname (plan default) | Proxy | DNS record | Done when |
|-------|-------------------------|-------|------------|-----------|
| **P5 smoke** | `staging.app.example.com` | Orange | A → origin IP | TLS + WAF + WS PASS |
| **P5 cutover** | `app.example.com` | Orange | A → origin IP | Cutover runbook T0 |
| **Voice media** | `media.app.example.com` | **DNS only** | A → origin IP | UDP bypass doc |
| **Break-glass** | `origin.app.example.com` | DNS only | A → origin IP | Optional debug |

Thay `example.com` bằng domain thật trước cutover.

## Thứ tự bắt buộc

```mermaid
flowchart LR
  A[staging.app CF proxied] --> B[WAF + WS smoke PASS]
  B --> C[Voice UDP doc verified]
  C --> D[Apex / app proxied]
```

1. **Chỉ** tạo + proxy `staging.app.<domain>` đầu tiên.
2. Chạy `CF_BASE_URL=https://staging.app.<domain> Smoke curl — [OPERATIONS.md](../devops/swarm/OPERATIONS.md#smoke-thủ-công)`.
3. Rollback drill grey-cloud staging ([phase5-cloudflare-cutover-runbook.md](./phase5-cloudflare-cutover-runbook.md)).
4. Sau PASS → mới bật orange cloud `app.<domain>` hoặc apex `@`.

## Không làm

- Orange-cloud apex trước staging smoke.
- Orange-cloud `media.*` (WebRTC UDP).
- Đổi `VITE_API_URL` sang absolute URL — giữ `/api` same-origin.

## Operator sign-off

| Check | Tick | Date |
|-------|------|------|
| Staging hostname chọn | ☐ `staging.app.<domain>` | |
| Apex hostname chọn | ☐ `app.<domain>` | |
| Origin public IP documented | ☐ | |
| Staging smoke PASS | ☐ | |
| Apex cutover scheduled | ☐ | |

## Liên kết

- [phase5-dns-tls.md](./phase5-dns-tls.md)
- [phase5-cloudflare-cutover-runbook.md](./phase5-cloudflare-cutover-runbook.md)
- [run-p5-prep-verify.sh](../devops/swarm/run-p5-prep-verify.sh)
