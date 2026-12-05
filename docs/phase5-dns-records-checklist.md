# Phase 5 — DNS records checklist (Cloudflare dashboard)

> **Parent:** [phase5-dns-tls.md](./phase5-dns-tls.md)  
> **Staging plan:** [phase5-staging-hostname-plan.md](./phase5-staging-hostname-plan.md)

## Origin IP

| Field | Value |
|-------|-------|
| Public IPv4 | `________________` |
| Public IPv6 (optional) | `________________` |
| Documented in | ticket / secure store |

## Records — tạo theo thứ tự

### Bước 1 — Grey cloud (verify origin TLS trước)

| Name | Type | Content | Proxy | TTL |
|------|------|---------|-------|-----|
| `staging.app` | A | `<ORIGIN_IP>` | **DNS only** (grey) | 300 |
| `staging.app` | AAAA | `<ORIGIN_IPv6>` | grey | 300 *(nếu có)* |

**Verify origin direct (bypass CF):**

```bash
curl -skI --resolve staging.app.example.com:443:ORIGIN_IP \
  https://staging.app.example.com/api/health
```

### Bước 2 — Orange cloud staging (smoke)

| Name | Type | Content | Proxy | TTL |
|------|------|---------|-------|-----|
| `staging.app` | A | `<ORIGIN_IP>` | **Proxied** (orange) | Auto |

**Không** proxy apex/`app` cho đến khi staging smoke PASS.

### Bước 3 — Production (sau cutover runbook)

| Name | Type | Content | Proxy |
|------|------|---------|-------|
| `app` hoặc `@` | A | `<ORIGIN_IP>` | **Proxied** |

### Bước 4 — Voice media (grey cloud only — P5-Voice)

| Name | Type | Content | Proxy | Plan |
|------|------|---------|-------|------|
| `media.app` | A | `<ORIGIN_PUBLIC_IP>` | **DNS only** (grey) | [phase5-voice-udp.md](./phase5-voice-udp.md) |

**Không** orange-cloud `media.*` — WebRTC UDP không qua CF.

| Name | Proxy | Plan |
|------|-------|------|
| `origin.app` | DNS only | break-glass debug |

## Operator sign-off

| Check | Tick | Date |
|-------|------|------|
| A record staging grey → origin HTTPS OK | ☐ | |
| Orange cloud staging enabled | ☐ | |
| `dig staging.app.example.com` resolves | ☐ | |
| Apex/app still grey until cutover | ☐ | |
| `media.app` grey cloud (voice UDP) | ☐ | |

## Verify

```bash
curl -skf https://staging.app.example.com/api/health
[phase5-voice-internet-smoke.md](./phase5-voice-internet-smoke.md)
P5_STAGING_HOST=staging.app.example.com curl -skf https://staging.app.example.com/api/health
curl -skf https://staging.app.example.com/api/health
```
