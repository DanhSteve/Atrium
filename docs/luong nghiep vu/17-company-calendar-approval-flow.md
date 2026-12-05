# Flow lịch Company và hộp duyệt (Calendar + Approvals)

- **Nhóm:** 2 — Company
- **FE path:** `/app/company/calendar`, `/app/company/approvals`
- **BE service:** **không** có calendar-service. Calendar = FE compose. Approvals = `project-service`
- **Route neo:** `client/src/pages/Calendar/CalendarPage.jsx`, `client/src/features/spaceModules/SpaceCalendarModule.jsx`, `client/src/features/approvals/ApprovalInboxPage.jsx`, `client/src/services/api/projectAPI.js`

## Bước 1: Bóc tách kỹ thuật (Code Breakdown)

### Calendar
- `CalendarPage` / `SpaceCalendarModule` gộp:
  - task deadline từ `GET /api/tasks` (project-service)
  - meeting từ `GET /api/meetings` (voice-service)
  - sự kiện **local** `localStorage` (`calendar:events`) — `CALENDAR_WRITE_ENABLED` phụ thuộc capability `calendarEventService` (thường tắt)
- Filter kind: `all` | `meeting` | `deadline` | `local`.
- Không sinh REST `/api/calendar`.

### Approvals
- Inbox: `projectAPI.listApprovalInbox(orgId, { status: 'pending' })` → `GET /api/projects/approvals/inbox`
- Quyết định: `POST /api/projects/approvals/:requestId/decide`
- Policy: `/api/projects/approval-policies` (admin/project settings)
- Trang còn gợi ý AI drafts (link sang Projects) — không phải calendar API.

## Bước 2: Cắt nghĩa nghiệp vụ (Explain Like I Am New)

1. User mở lịch Company: thấy hạn task + cuộc họp (+ ghi chú local trên máy).
2. Không có “tạo event server” trừ khi capability calendar được bật (hiện không có service).
3. Mở Approvals: danh sách yêu cầu duyệt dự án / change-request đang pending theo org.
4. Approve / reject gọi project-service; requester chờ bước khác thì chỉ xem.

### Rule nghiệp vụ chính
- Calendar là **FE compose** — cấm bịa calendar-service trong docs/API.
- Inbox duyệt thuộc **Projects domain**, UI đặt ở Company cho tiện.
- Thiếu `orgId` → inbox rỗng, không gọi API.

## Bước 3: Sequence Diagram (Mermaid)

```mermaid
sequenceDiagram
    actor User as User
    participant Client as Client
    participant Gateway as ApiGateway
    participant ProjectSvc as ProjectService
    participant VoiceSvc as VoiceService
    participant Local as BrowserLocalStorage

    User->>Client: Mo /app/company/calendar
    par Compose
        Client->>Gateway: GET /api/tasks
        Gateway->>ProjectSvc: Deadlines
        Client->>Gateway: GET /api/meetings
        Gateway->>VoiceSvc: Meetings
        Client->>Local: Doc event local
    end
    Client-->>User: Lich gop

    User->>Client: Mo /app/company/approvals
    Client->>Gateway: GET /api/projects/approvals/inbox
    Gateway->>ProjectSvc: Pending theo orgId
    alt Co quyen
        ProjectSvc-->>Client: Danh sach
        User->>Client: Approve/Reject
        Client->>Gateway: POST /api/projects/approvals/:id/decide
    else Thieu orgId
        Client-->>User: Inbox rong
    end
```

## Bước 4: Review độ tin cậy và điểm mù

- Điểm tốt: không bịa service; inbox neo `projectAPI`; calendar Me tái sử dụng cùng page (`24`).
- Điểm mù: localStorage không đồng bộ máy khác; task/meeting lỗi một nhánh → lịch thiếu; capability `calendarEventService` dễ hiểu nhầm là đã có BE.

## Sơ đồ PNG chi tiết

Chưa có PNG. Nguồn: `images/17-company-calendar-approval-flow.mmd`.

## Phụ lục Gold Standard (bổ sung chi tiết endpoint)

### Calendar (đọc)
- `GET /api/tasks` (project-service)
- `GET /api/meetings` (voice-service)
- Local only: không có POST calendar

### Approvals
- `GET /api/projects/approvals/inbox?organizationId=&status=pending`
- `POST /api/projects/approvals/:requestId/decide`
- `POST /api/projects/approvals/:requestId/cancel`
- `GET/POST /api/projects/approval-policies`

### Edge cases
- Không orgId: không fetch inbox.
- Không quyền duyệt: FE `noAccess` / API `403`.
