# Phase 5 — DNS & TLS (Cloudflare)

> **Cập nhật:** 2026-06-26  
> **Phụ thuộc:** [phase5-cloudflare-prep.md](./phase5-cloudflare-prep.md)  
> **Tiếp theo:** [phase5-waf-rules.md](./phase5-waf-rules.md)  
> **DNS checklist:** [phase5-dns-records-checklist.md](./phase5-dns-records-checklist.md)  
> **Origin nginx:** [devops/nginx/cloudflare/README.md](../devops/nginx/cloudflare/README.md)

## Verify

```bash
BASE=https://staging.app.example.com   # hoặc https://atrium.dev (dev)
curl -skf "$BASE/api/health"
curl -skf "$BASE/socket.io/?EIO=4&transport=polling"
bash devops/nginx/verify-cf-origin-ssl.sh
```

```bash
bash devops/scripts/install-cf-origin-cert.sh --check
```

## DNS records (A/AAAA + proxy)

Chi tiết operator: [phase5-dns-records-checklist.md](./phase5-dns-records-checklist.md)

| Name | Type | Content | Proxy | Ghi chú |
|------|------|---------|-------|---------|
| `staging.app` | A | `<ORIGIN_PUBLIC_IP>` | **Proxied** (sau grey verify) | Smoke đầu tiên |
| `staging.app` | AAAA | `<ORIGIN_IPv6>` | same | Nếu origin có IPv6 |
| `app` hoặc `@` | A | `<ORIGIN_PUBLIC_IP>` | **Proxied** | Sau staging PASS |
| `media.app` | A | `<ORIGIN_PUBLIC_IP>` | **DNS only** | Voice plan — không orange |
| `origin.app` | A | `<ORIGIN_PUBLIC_IP>` | **DNS only** | Optional break-glass |

**Thứ tự:** grey cloud staging → origin HTTPS OK → orange cloud staging → apex sau cutover.

## TTL

| Giai đoạn | TTL |
|-----------|-----|
| **T-24h cutover** | 300s trên records apex |
| Steady state | Auto (CF proxied) hoặc 300–3600 |

## SSL/TLS — Full (strict)

### Cloudflare dashboard

| Setting | Value |
|---------|-------|
| SSL/TLS encryption mode | **Full (strict)** |
| Always Use HTTPS | **On** |
| Automatic HTTPS Rewrites | **On** |
| Minimum TLS Version | **1.2** |

Client TLS terminate tại CF; origin phải có cert hợp lệ (Origin CA).

### Origin cert (nginx)

1. CF → SSL/TLS → **Origin Server** → Create Certificate (15y).
2. Hostnames: `app.example.com`, `*.app.example.com`, `staging.app.example.com`.
3. Install:

```bash
bash devops/scripts/install-cf-origin-cert.sh /path/to/cert.pem /path/to/key.pem
bash devops/nginx/verify-cf-origin-ssl.sh
```

Paths: `devops/nginx/certs/cf-origin.pem` + `cf-origin-key.pem` (**gitignore**).

Nginx template: [prod-edge.cf.example.conf](../devops/nginx/cloudflare/prod-edge.cf.example.conf).

Staging LAN pre-CF: [prod-edge.conf](../devops/nginx/prod-edge.conf) + mkcert `atrium.dev`.

### Workflow

1. Lower TTL 300s (T-24h cutover).
2. Create + install Origin CA cert.
3. A record **grey cloud** → `curl --resolve` origin HTTPS test.
4. Enable **orange cloud** staging.
5. Set **Full (strict)** + Always Use HTTPS.

```bash
curl -sS -I https://staging.app.example.com/api/health
# expect 200 via CF
```

## WebSocket (P5-WS)

| Item | Cấu hình |
|------|----------|
| CF Network | WebSockets **ON** (default proxied) |
| Nginx | `proxy_read_timeout 3600s` trên `/socket.io/` |
| Client | `VITE_SOCKET_USE_GATEWAY=true`; same-origin WSS |
| Gateway | `TRUST_PROXY=1`; `SOCKET_SERVICE_REPLICAS=1` OK |

## Client env (production build)

```
VITE_API_URL=/api
VITE_SOCKET_USE_GATEWAY=true
```

Build: `bash devops/scripts/build-client-static.sh`

## Staging smoke

```bash
curl -skf https://staging.app.example.com/api/health
curl -sS -I https://staging.app.example.com/api/health/gateway-trust
curl -sS "https://staging.app.example.com/socket.io/?EIO=4&transport=polling"
```

**1-node dev:** smoke curl PASS (dev LAN); live CF **DEFER** đến khi có domain.

## Sign-off P5-DNS

| Todo | Status |
|------|--------|
| DNS A/AAAA + orange cloud doc | **done** — [dns-records-checklist](./phase5-dns-records-checklist.md) |
| Full strict + origin cert | **done** — template + install script |
| Staging resolves via CF | **done** — verify script; live defer |

## Rollback

| Bước | Hành động |
|------|-----------|
| TLS lỗi | Grey cloud; kiểm tra Origin CA hostname |
| DNS sai | Revert A record; chờ TTL |
| Catastrophic | Revert NS registrar |

## Liên kết

- [phase5-staging-hostname-plan.md](./phase5-staging-hostname-plan.md)
- [phase5-cloudflare-cutover-runbook.md](./phase5-cloudflare-cutover-runbook.md)
- [lan-https-atrium.dev.md](./lan-https-atrium.dev.md)
