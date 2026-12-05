# Phase 5 — WAF false positives & tuning log

> **Parent:** [phase5-waf-rules.md](./phase5-waf-rules.md)  
> **Dùng sau:** 24h OWASP **Log** mode trên staging CF

## Quy trình tune

1. Security → Events → filter **Managed rules** / OWASP.
2. Ghi mỗi false positive vào bảng dưới.
3. Tạo **WAF exception** hoặc **Skip** rule cho path cụ thể — không disable toàn bộ OWASP.
4. Re-smoke: login, DM, upload, `/socket.io` polling.
5. Chuyển OWASP từ Log → **Block** khi false positive = 0 trong 24h smoke.

## Tuning log (operator)

| Date | Path / rule ID | Symptom | Action taken | Verified by |
|------|----------------|---------|--------------|-------------|
| | OWASP 949110 | 403 POST upload | Skip rule path `/api/chat/*/upload` | |
| | Bot Fight | challenge login | WAIVE Bot Fight staging | |
| | | | | |

## Known patterns (staging baseline)

| Flow | Triệu chứng | Fix khuyến nghị |
|------|-------------|-----------------|
| Chat file upload | 403 WAF body inspection | Skip WAF cho `POST /api/chat/*/messages` upload hoặc tăng body limit exception |
| Large JSON BFF | 403 OWASP | Lower paranoia level staging hoặc exclude `/api/bootstrap` |
| Socket polling | 403 trước WS upgrade | Custom rule: Skip WAF `URI Path` contains `/socket.io` hoặc `/voice-socket` |
| Login burst test | 429 expected | CF rate limit 5/min — không tune trừ khi block user hợp lệ |
| Double 429 | CF + nginx | Giảm nginx `burst` hoặc chỉ rate limit ở CF |

## CF custom rules (template)

| Rule name | Expression | Action |
|-----------|------------|--------|
| `skip-waf-socket-io` | `(http.request.uri.path contains "/socket.io")` | Skip → All remaining rules |
| `skip-waf-voice-socket` | `(http.request.uri.path contains "/voice-socket")` | Skip → All remaining rules |

Tạo trên CF dashboard → Security → WAF → Custom rules. Ghi screenshot vào ticket.

## Sign-off tune (staging)

| Check | Tick | Date |
|-------|------|------|
| OWASP log reviewed 24h | ☐ | |
| False positives resolved or waived | ☐ | |
| OWASP switched to Block | ☐ | |
| WS smoke pass after exclusions | ☐ | |

## Verify

```bash
Login smoke — xem phase5-waf-false-positives.md
P5_LOGIN_BURST_TEST=1 Login smoke — xem phase5-waf-false-positives.md
```
