# Phase 5 — Origin lockdown (CF-only)

> **Cập nhật:** 2026-06-26  
> **Phụ thuộc:** [phase5-voice-udp.md](./phase5-voice-udp.md)  
> **Tiếp theo:** [phase5-cloudflare-cutover-runbook.md](./phase5-cloudflare-cutover-runbook.md)  
> **Operator ref:** [devops/cloudflare/origin-lockdown-reference.md](../devops/cloudflare/origin-lockdown-reference.md)

## Verify

```bash
curl CF 200 + direct IP blocked — OPERATIONS.md
CF_BASE_URL=https://staging.app.example.com curl CF 200 + direct IP blocked — OPERATIONS.md
# Sau apply ufw/SG trên VPS:
P5_ORIGIN_IP=<public-ip> P5_LOCKDOWN_LIVE=1 curl CF 200 + direct IP blocked — OPERATIONS.md
```

## Mục tiêu

| Port | Source | Note |
|------|--------|------|
| **443/tcp** | [Cloudflare IP ranges](https://www.cloudflare.com/ips/) only | HTTPS app/API/WS |
| **22/tcp** | Admin IPs only | Không `0.0.0.0/0` |
| **40000–40010/udp** | `0.0.0.0/0` | Voice media exception (Swarm host publish) |
| **40011–40100/udp** | Deny by default | mediasoup worker range — không publish public |

Direct `https://<ORIGIN_IP>/` phải **fail/timeout** sau lockdown (trừ break-glass grey cloud).

```mermaid
flowchart LR
  user[Internet user] -->|HTTPS 443| cf[Cloudflare]
  cf -->|CF IPs only| origin[Nginx origin]
  user -->|UDP 40000-40010| origin
  attacker[Scanner] -.->|443 blocked| origin
```

## 1-node dev — **WAIVE full lockdown**

Docker Desktop / Windows home:

- **Không** áp dụng CF IP allowlist đầy đủ trên host.
- Mitigation: không publish `:3000` public; chỉ nginx `:443` qua port forward nếu cần; dùng CF orange cloud.
- Ghi **WAIVE** trong gate doc khi sign-off P5 trên Desktop.

## VPS / Linux — áp dụng đầy đủ

### Bước 1 — Fetch CF IPs (monthly cron)

```bash
bash devops/scripts/cloudflare-fetch-ips.sh
# Output: devops/nginx/cloudflare/ips-v4.txt, ips-v6.txt
```

### Bước 2 — Dry-run rồi apply

```bash
bash devops/scripts/cloudflare-origin-lockdown.sh --dry-run
ADMIN_SSH_CIDRS="203.0.113.10/32" sudo bash devops/scripts/cloudflare-origin-lockdown.sh
```

Script: ufw allow **443/tcp** từ mọi CF range + **UDP 40000–40010** public + SSH admin.

**Chỉ apply sau** CF path verified — [phase5-cloudflare-cutover-runbook.md](./phase5-cloudflare-cutover-runbook.md).

### Cloud security group

Nếu không dùng ufw — mirror rules trong [origin-lockdown-reference.md](../devops/cloudflare/origin-lockdown-reference.md).

## Cloudflare Tunnel (alternative)

Không mở 443 public — tunnel tới origin. Out-of-scope mặc định; backlog nếu team chọn.

## Break-glass

| Access | Cách |
|--------|------|
| SSH | Bastion IP trong `ADMIN_SSH_CIDRS` |
| Origin HTTPS debug | Grey cloud `origin.app` record tạm |
| CF bypass | Tắt proxy record — rollback runbook |
| Lock self out | Cloud console widen SG / `ufw disable` emergency |

## Test plan

```bash
# Via CF — must pass
curl -sS -o /dev/null -w '%{http_code}\n' https://staging.app.example.com/api/health

# Direct IP — must fail after lockdown (VPS)
curl -sk --max-time 5 -o /dev/null -w '%{http_code}\n' https://ORIGIN_IP/api/health
# expect 000 timeout / connection refused / 4xx — not 200
```

**1-node WAIVE:** skip direct-IP fail test; `run-p5-lockdown-verify.sh` documents WAIVE.

## Sign-off P5-Lockdown

| Todo | Status |
|------|--------|
| ufw/SG 443 from CF IPs only | **done** (scripts + doc) |
| UDP 40000–40100 public exception | **done** (40000–40010 public; 40100 doc) |
| Direct origin HTTPS blocked | **DEFER** dev WAIVE; live test `P5_LOCKDOWN_LIVE=1` |

## Monthly maintenance

- Re-run `cloudflare-fetch-ips.sh` — CF IP ranges đổi thỉnh thoảng.
- Re-apply ufw/SG nếu có range mới.
- Subscribe [Cloudflare IP changelog](https://www.cloudflare.com/ips/).

## Rollback

```bash
sudo ufw disable   # emergency only — re-enable after fix
# or widen 443 temporarily to 0.0.0.0/0 during incident
```

## Liên kết

- [phase5-cloudflare-cutover-runbook.md](./phase5-cloudflare-cutover-runbook.md)
- [phase4-oncall-runbook.md](./phase4-oncall-runbook.md)
- [phase5-voice-udp.md](./phase5-voice-udp.md)
