# Phase 5 — WAF & rate limits (Cloudflare)

> **Cập nhật:** 2026-06-26  
> **Phụ thuộc:** [phase5-dns-tls.md](./phase5-dns-tls.md)  
> **Tiếp theo:** [phase5-dns-tls.md](./phase5-dns-tls.md) § WebSocket → [phase5-waf-false-positives.md](./phase5-waf-false-positives.md)  
> **CF dashboard spec:** [devops/cloudflare/waf-rate-limit-reference.md](../devops/cloudflare/waf-rate-limit-reference.md)  
> **Nginx backup:** [prod-edge.conf](../devops/nginx/prod-edge.conf) `limit_req`

## Verify

```bash
Login smoke — xem phase5-waf-false-positives.md
P5_LOGIN_BURST_TEST=1 Login smoke — xem phase5-waf-false-positives.md
CF_BASE_URL=https://staging.app.example.com P5_LOGIN_BURST_TEST=1 Login smoke — xem phase5-waf-false-positives.md
```

## Layered defense

| Layer | Policy | Source |
|-------|--------|--------|
| **CF WAF** | OWASP Core Ruleset managed | CF dashboard |
| **CF Rate limit** | `/api/auth/login` **5 req/min/IP** | [waf-rate-limit-reference.md](../devops/cloudflare/waf-rate-limit-reference.md) |
| **Nginx** | `api_login` **5r/m**, `api_general` **10r/s** | `prod-edge.conf` |
| **Gateway** | App rate limit | không đổi JWT contract |

Cross-link: [autoscale-policy.md](../devops/swarm/autoscale-policy.md) · [phase4-oncall-runbook.md](./phase4-oncall-runbook.md) (gateway 5xx).

**Không đổi** auth API contract — chỉ edge policy.

## OWASP Core Ruleset

### Bước 1 — Log only (24h staging)

1. Security → WAF → **Managed rules** → **Cloudflare OWASP Core Ruleset**.
2. Action: **Log** (không block) trên zone staging.
3. Review **Security Events** → ghi [phase5-waf-false-positives.md](./phase5-waf-false-positives.md).

### Bước 2 — Block

1. Sau tune exclusions → OWASP action **Block**.
2. **Bot Fight Mode:** review — tắt hoặc giảm sensitivity staging nếu challenge login/API ([false positives doc](./phase5-waf-false-positives.md)).

**1-node dev:** OWASP trên CF **DEFER** đến khi có `CF_BASE_URL` staging proxied.

## Login rate limit

### Cloudflare (primary khi proxied)

| Field | Value |
|-------|-------|
| URI Path | contains `/api/auth/login` |
| Rate | **5** requests per 1 minute / IP |
| Action | Block (staging test) hoặc Managed Challenge |

### Nginx (backup — origin)

```nginx
limit_req_zone $binary_remote_addr zone=api_login:10m rate=5r/m;
location /api/auth/login {
  limit_req zone=api_login burst=5 nodelay;
  ...
}
```

**Test:** burst wrong password → **429** hoặc challenge; legitimate login → pass.

```bash
P5_LOGIN_BURST_TEST=1 Login smoke — xem phase5-waf-false-positives.md
```

## WebSocket exclusions

Nếu WAF chặn upgrade — custom **Skip** rules:

| Path | Action |
|------|--------|
| `/socket.io/*` | Skip WAF |
| `/voice-socket/*` | Skip WAF |

Chi tiết: [phase5-waf-false-positives.md](./phase5-waf-false-positives.md)

## False positives (tune after smoke)

| Flow | Triệu chứng | Fix |
|------|-------------|-----|
| Chat file upload | 403 | Skip path upload hoặc body rule |
| Large JSON BFF | 403 | OWASP paranoia / exclude bootstrap |
| Socket polling | 403 | WS skip rules |
| Double 429 | CF + nginx | Nới nginx `burst` |

Operator log: [phase5-waf-false-positives.md](./phase5-waf-false-positives.md)

## Smoke checklist

| Check | Doc / live |
|-------|------------|
| Login hợp lệ | JWT/cookie OK |
| Burst login sai | 429/challenge |
| DM send | không 403 |
| WebSocket polling | không 403 |
| Static `/assets/*` | 200 |

## Sign-off P5-WAF

| Todo | Status |
|------|--------|
| OWASP ruleset doc + log→block workflow | **done** |
| Login rate limit CF 5/min + nginx 5r/m | **done** |
| False positives tune doc + WS skip | **done** |
| Live CF WAF | **DEFER** — operator khi có zone |

## Rollback

| Sự cố | Hành động |
|-------|-----------|
| WAF blocks app | OWASP → Log hoặc disable rule |
| Double rate limit | Nới nginx; tune CF threshold |
| Bot fight blocks API | Tắt Bot Fight staging |

## Liên kết

- [phase5-dns-tls.md](./phase5-dns-tls.md)
- [phase4-oncall-runbook.md](./phase4-oncall-runbook.md)
