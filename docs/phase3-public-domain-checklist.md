# Phase 3 — Public domain checklist (deferred → Phase 5)

> **Wave 2** — không block Gate G3. Triển khai thật khi có domain + Phase 5.

## Checklist trước cutover

- [ ] Domain đăng ký; NS trỏ Cloudflare ([phase5-cloudflare-prep.md](./phase5-cloudflare-prep.md))
- [ ] Origin public IP ổn định (elastic / DDNS)
- [ ] Chọn cert: **Cloudflare Origin CA** (khuyến nghị khi orange cloud) hoặc Let's Encrypt
- [ ] `prod-edge.conf` / [cloudflare origin paths](../devops/nginx/cloudflare/README.md)
- [ ] `TRUST_PROXY=1` trên api-gateway (đã P3)
- [ ] Client `VITE_API_URL=/api` — same-origin qua CF hostname
- [ ] SSL Labs ≥ A- sau cutover staging

## Cert options

| Option | Khi dùng |
|--------|----------|
| **CF Origin CA** | Full (strict) + proxied orange cloud |
| **Let's Encrypt** | Grey cloud direct origin hoặc certbot standalone |
| **mkcert** | Chỉ `atrium.dev` dev LAN — giữ P3 staging |

## Liên kết Phase 5

- [phase5-dns-tls.md](./phase5-dns-tls.md)
- [phase5-cloudflare-cutover-runbook.md](./phase5-cloudflare-cutover-runbook.md)
