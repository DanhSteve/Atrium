# Atrium — 4 sơ đồ luồng hệ thống

## 1. Biên → Gateway → Microservice

**Đường đi:** Trình duyệt → Nginx (HTTPS) → Gateway (JWT + định tuyến + gắn token nội bộ) → microservice → Mongo/Redis → JSON về trình duyệt.

```mermaid
flowchart TB
  subgraph edge [Bien_Nginx]
    Browser[Trinh_duyet]
    Nginx[Nginx_HTTPS_443]
    UI[Giao_dien_Vite]
  end

  subgraph gw [Gateway]
    JWT[Verify_JWT]
    Route[Dinh_tuyen_URL]
    Headers[Gan_x_user_id_va_token_noi_bo]
    Proxy[Proxy_toi_dich_vu]
  end

  subgraph svc [Microservice]
    Trust[Kiem_token_noi_bo]
    AuthZ[Phan_quyen_user]
    Logic[Xu_ly_nghiep_vu]
    Store[(Mongo_Redis)]
  end

  Browser --> Nginx
  Nginx -->|trang_web| UI
  Nginx -->|request_va_socket| JWT
  JWT --> Route --> Headers --> Proxy --> Trust --> AuthZ --> Logic --> Store
  Logic -->|JSON| Browser

  Route -->|auth| Auth[auth-service]
  Route -->|users| User[user-service]
  Route -->|friends| Friend[friend-service]
  Route -->|organizations| Org[organization-service]
  Route -->|messages_chat| Chat[chat-service]
  Route -->|voice_meetings| Voice[voice-service]
  Route -->|tasks| Task[task-service]
  Route -->|documents| Doc[document-service]
  Route -->|notifications| Notif[notification-service]
  Route -->|socket.io| Sock[socket-service]
```

---

## 2. Xác thực request (JWT + token nội bộ)

**Đường đi:** Request vào Gateway → xác thực JWT → gắn `x-user_id` + token nội bộ → microservice chỉ xử lý khi token nội bộ khớp; sai JWT/token thì 401/403.

```mermaid
flowchart TB
  Browser[Trinh_duyet]
  Nginx[Nginx_HTTPS]
  GW[Gateway]
  CheckJWT{JWT_hop_le}
  Inject[Gan_header_noi_bo]
  Svc[Microservice]
  CheckTok{Token_noi_bo_khop}
  Biz[Xu_ly_nghiep_vu]
  OK[Tra_JSON]
  E401[401]
  E403[403]

  Browser --> Nginx --> GW --> CheckJWT
  CheckJWT -->|khong| E401
  CheckJWT -->|co| Inject --> Svc --> CheckTok
  CheckTok -->|khong| E403
  CheckTok -->|co| Biz --> OK --> Browser
```

---

## 3. Voice: mic → ghi âm → STT → tóm tắt họp

**Đường đi:** Mic WebRTC → mediasoup → FFmpeg (ghi) / STT tap → MinIO + RabbitMQ → worker ghi âm / STT → PATCH meeting (ready / transcript / summary).

```mermaid
flowchart LR
  subgraph room [Phong_voice]
    Mic[Mic_WebRTC]
    SFU[mediasoup_Producer]
    RecBtn[Ghi_am_start_stop]
    AiBtn[AI_summary_bat]
  end

  subgraph capture [voice_service]
    Plain[PlainTransport]
    FFmpeg[FFmpeg_WebM]
    Upload[MinIO_put]
    SttTap[STT_tap]
    Patch[PATCH_meeting]
  end

  subgraph queues [RabbitMQ]
    QRec[voice_recording_process]
    QStt[voice_stt_chunk]
    QSum[voice_summary_process]
  end

  subgraph workers [Compose_workers]
    RecW[voice_recording_worker]
    SttW[voice_stt_worker]
  end

  Mic --> SFU
  RecBtn --> Plain
  SFU --> Plain
  Plain --> FFmpeg --> Upload --> QRec --> RecW
  RecW --> Upload
  RecW --> Patch

  AiBtn --> SttTap
  SFU --> SttTap
  SttTap --> QStt --> SttW --> Patch
  Patch --> QSum --> SttW --> Patch
```

---

## 4. Chat realtime

**Đường đi:** Trình duyệt gửi tin qua Gateway → chat-service lưu → publish nội bộ tới socket-service → đẩy event realtime về các client. (Pipeline `summary-service` chat đã gỡ — không trộn với tóm tắt họp voice.)

```mermaid
flowchart LR
  Client[Trinh_duyet]
  GW[Gateway]
  Chat[chat-service]
  Sock[socket-service]

  Client -->|REST_messages| GW --> Chat
  Client -->|Socket_IO_chat| GW --> Sock
  Chat -->|publish_noi_bo| Sock
  Sock -->|event_tin_nhan| Client
```
