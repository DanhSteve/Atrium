# Runbook — Org message search (Mongo)

Org channel message search dùng **MongoDB** trong `chat-service` (`searchOrgMessages`). Meilisearch đã gỡ khỏi stack và code.

## Read path

```http
GET /api/messages/search?organizationId=…&q=…&roomId=…&pageToken=…&limit=…&fields=summary
```

- Gateway: `chat:read`
- Filter: `organizationId` + `allowedRoomIds` (org ACL) + soft-delete/recall
- Plaintext: Mongo `$regex` trên `content`
- Encrypted (`encV`): scan ≤ `CHAT_SEARCH_SCAN_CAP` rồi post-filter sau decrypt
- Pagination: `pageToken` (createdAt + `_id`) — không đổi contract

## Env (chat-service)

| Biến | Ý nghĩa |
|------|---------|
| `MESSAGE_SEARCH_ENGINE` | Giữ `mongo` (tương thích cũ; không còn Meili) |
| `CHAT_SEARCH_SCAN_CAP` | Giới hạn scan khi content mã hóa (mặc định 400) |
| `MESSAGE_SEARCH_RANK` | `on` (mặc định) — BM25-lite re-rank trong page; `off` để sort createdAt thuần |

**Không** cần `MEILI_*`, indexer, hay publish RabbitMQ cho search.

Ranking chỉ áp trong batch của request hiện tại (không đổi `pageToken` createdAt+_id).

## Smoke

1. Login `https://atrium.dev`
2. Search tin kênh org với từ khóa đã biết → 200 + hits
3. Gửi tin mới → search lại thấy (không cần indexer)

## Troubleshooting

| Triệu chứng | Hướng xử lý |
|-------------|-------------|
| Search chậm org lớn | Hẹp `roomId`; giữ `limit`; xem index Mongo trên Message |
| Encrypted miss | Tăng `CHAT_SEARCH_SCAN_CAP` có kiểm soát hoặc search trong room hẹp |
| 401/403 | JWT / `chat:read` / membership org |
