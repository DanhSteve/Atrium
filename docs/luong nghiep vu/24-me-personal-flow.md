# Flow suite Me (cá nhân)

- **Nhóm:** 5 — Me
- **FE path:** `/app/me/dashboard`, `/app/me/calendar`, `/app/me/settings`
- **BE service:** tái sử dụng user / BFF / task / meeting — không có me-service
- **Route neo:** `client/src/App.jsx` (nhánh `/app/me`), `11-user-profile-flow.md`, `15-bootstrap-bff-flow.md`, `17-company-calendar-approval-flow.md`

## Bước 1: Bóc tách kỹ thuật (Code Breakdown)

### Dashboard
- `DashboardPage` `suiteScope="me"`
- Shell: `GET /api/bootstrap?suite=me` (BFF) + `GET /api/reports/v1/dashboard/me`
- Profile: `GET /api/users/me` (`11`)

### Calendar
- Cùng `CalendarPage` như Company — compose `GET /api/tasks` + `GET /api/meetings` + localStorage.
- **Không** có calendar-service. Chi tiết rule: [`17`](17-company-calendar-approval-flow.md).

### Settings
- `SettingsPage` — đổi hồ sơ / mật khẩu / email / preference → `/api/users/me`, `/api/auth/change-password`, `/api/auth/change-email/request`.

### Legacy
- `/profile` → `/app/me/dashboard`; `/calendar` → `/app/me/calendar`; `/settings` → `/app/me/settings`.

## Bước 2: Cắt nghĩa nghiệp vụ (Explain Like I Am New)

1. User vào “của tôi”: tổng quan cá nhân, không phải home phòng ban.
2. Lịch cá nhân: hạn task + họp + ghi chú máy này.
3. Settings: sửa hồ sơ và bảo mật tài khoản (chỉ của mình).
4. Badge bạn bè / thông báo vẫn từ bootstrap (`15`).

### Rule nghiệp vụ chính
- Self-only cho update profile/password.
- Calendar Me = cùng compose với Company, khác **suite path**.
- Không sinh REST `/api/me`.

## Bước 3: Sequence Diagram (Mermaid)

```mermaid
sequenceDiagram
    actor User as User
    participant Client as Client
    participant Gateway as ApiGateway
    participant BFF as GatewayBFF
    participant UserSvc as UserService

    User->>Client: Mo /app/me/dashboard
    Client->>Gateway: GET /api/bootstrap?suite=me
    Gateway->>BFF: Aggregate
    BFF-->>Client: user badges company
    Client->>Gateway: GET /api/users/me
    Gateway->>UserSvc: Profile
    UserSvc-->>Client: Ho so

    User->>Client: /app/me/calendar
    Note over Client: Compose nhu 17 task + meeting + local

    User->>Client: /app/me/settings
    Client->>Gateway: PATCH /api/users/me
    alt Self
        UserSvc-->>Client: 200
    else Khac userId
        UserSvc-->>Client: 403
    end
```

## Bước 4: Review độ tin cậy và điểm mù

- Điểm tốt: không nhân đôi API; calendar rule một chỗ (`17`).
- Điểm mù: dashboard Me vs Communicate overview dễ trùng widget; local calendar không sync thiết bị.

## Sơ đồ PNG chi tiết

Chưa có PNG. Nguồn: `images/24-me-personal-flow.mmd`.

## Phụ lục Gold Standard

### Endpoint
- `GET /api/bootstrap?suite=me`
- `GET /api/reports/v1/dashboard/me`
- `GET/PATCH /api/users/me`
- `POST /api/auth/change-password`, `POST /api/auth/change-email/request`
- Đọc lịch: `GET /api/tasks`, `GET /api/meetings`

### Edge cases
- Chưa login: redirect `/login`. Profile thiếu: bootstrap `404/503`.
