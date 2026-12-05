# Flow Bootstrap / Gateway BFF (shell sau đăng nhập)

- **Nhóm:** 0 — Nền tảng (Foundation)
- **FE path:** mọi suite sau login (`/app/*`) — client hydrate shell từ BFF, không gọi lần lượt từng service cho user/org/badge
- **BE service:** `api-gateway` BFF (không phải microservice riêng)
- **Route neo:** `api-gateway/src/bff/routes.js`, `api-gateway/src/bff/bootstrap.service.js`, `api-gateway/src/bff/bootstrap.handler.js`

## Bước 1: Bóc tách kỹ thuật (Code Breakdown)

### Điểm vào
- `GET /api/bootstrap?suite=` — JWT, **không** qua permission middleware (cố ý).
- `GET /api/reports/v1/dashboard/me` — JWT, report-service dashboard read model (không BFF).
- `GET /api/projects/:projectId/overview` — BFF bọc overview project.
- Sau permission: `GET /api/organizations/:orgId/documents-overview` (BFF). Org UI: `my-profile` / `structure` / `accessible-channel-ids` (proxy org-service, không BFF shell).

### Middleware và tầng xử lý
- Gateway verify JWT → `handleBootstrap`.
- Cache Redis key `bff:bootstrap:<userId>:<suite|default>` (TTL `BFF_BOOTSTRAP_CACHE_TTL_SEC`, kẹp 15–120s, mặc định 45).
- `buildBootstrap` S2S (trusted headers) song song:
  - `GET {user}/api/users/me`
  - `GET {org}/api/organizations/my`
  - `GET {notif}/api/notifications?scope=personal&limit=1`
  - `GET {friend}/api/friends/pending`
- `suite` query: enrichment fail-open (`bootstrapEnrichment.js`) — upcoming meetings / task stats theo suite.

### Dữ liệu
- Không có DB BFF. Aggregate từ user / organization / notification / friend (+ project khi overview).
- Flag `singleOrgMode` từ `@enterprise/shared/config/singleCompany`.
- `partial.*` khi một nhánh downstream lỗi — không fail cả shell trừ khi profile user thiếu.

## Bước 2: Cắt nghĩa nghiệp vụ (Explain Like I Am New)

1. User vừa login xong, SPA cần biết: tôi là ai, công ty nào, có bao nhiêu lời mời bạn / thông báo chưa đọc.
2. Client gọi **một** `GET /api/bootstrap` thay vì 4 request riêng.
3. Single-company: payload có `company` = org đầu tiên + `singleOrgMode` — UI ẩn org picker.
4. Nếu chọn suite (`communicate` / `company` / …), BFF cố gắn thêm lịch họp / thống kê task; lỗi enrichment không làm sập bootstrap.
5. Dashboard / org admin có thể gọi thêm summary / shell — vẫn BFF, vẫn JWT.

### Rule nghiệp vụ chính
- Không có `userId` từ JWT → `401`.
- Profile user không lấy được → `404` hoặc `503` (không bịa user).
- Org / notif / friend lỗi → list rỗng + `partial` true (fail-open từng phần).
- Enrichment lỗi → log + fail-open.

## Bước 3: Sequence Diagram (Mermaid)

```mermaid
sequenceDiagram
    actor User as User
    participant Client as Client
    participant Gateway as ApiGateway
    participant Redis as BffRedis
    participant UserSvc as UserService
    participant OrgSvc as OrganizationService
    participant NotifSvc as NotificationService
    participant FriendSvc as FriendService

    User->>Client: Vao /app sau login
    Client->>Gateway: GET /api/bootstrap?suite=communicate
    Gateway->>Gateway: Verify JWT
    Gateway->>Redis: bff:bootstrap userId suite

    alt Cache HIT
        Gateway-->>Client: 200 + X-Bff-Cache HIT
    else Cache miss
        par Downstream
            Gateway->>UserSvc: GET /api/users/me
            Gateway->>OrgSvc: GET /api/organizations/my
            Gateway->>NotifSvc: GET /api/notifications
            Gateway->>FriendSvc: GET /api/friends/pending
        end
        alt Profile thieu
            Gateway-->>Client: 404/503
        else Hop le
            Gateway->>Redis: SET TTL
            Gateway-->>Client: user company badges singleOrgMode
        end
    end
```

## Bước 4: Review độ tin cậy và điểm mù

- Điểm tốt: một round-trip shell; fail-open từng phần; cache + coalesce; không nhét business HTTP vào `shared/`.
- Điểm mù: cache stale sau đổi membership/role (TTL ngắn giảm rủi ro); bootstrap bypass permission — chỉ được dùng cho dữ liệu shell đã authorize ở downstream; `task` statistics trong enrichment vẫn gọi `/api/tasks/statistics` trên **project-service**.

## Sơ đồ PNG chi tiết

Chưa có PNG riêng. Dùng mermaid ở Bước 3. Nguồn chỉnh sửa: `images/15-bootstrap-bff-flow.mmd`.

## Phụ lục Gold Standard (bổ sung chi tiết endpoint)

### Endpoint chính
- `GET /api/bootstrap` query: `suite` (optional).
- `GET /api/reports/v1/dashboard/me` — không query org (merge multi-org trong RM).
- `GET /api/projects/:projectId/overview`
- `GET /api/organizations/:orgId/documents-overview`
- Org REST (không BFF): `GET …/my-profile`, `GET …/structure?view=nav|full`

### Payload bootstrap (whitelist ý)
- `user` (id, email, displayName, avatar, systemRole, mustChangePassword, …)
- `organizations[]`, `company`, `singleOrgMode`
- `badges.notificationsUnreadPersonal`, `badges.friendPending`
- `friendsPending`, `partial`, optional `enrichment`

### Middleware
- Public BFF: JWT, không permission map.
- documents-overview: sau permission + org-service vẫn check membership.

### Edge cases
- 401 thiếu user JWT.
- 404/503 profile unavailable.
- Downstream org/notif/friend down: `partial` + dữ liệu rỗng, vẫn 200 nếu có user.
