# LAN HTTPS — legacy note

> **SoT mới:** Traefik Swarm + split host — xem [`edge-traefik-split-domain.md`](edge-traefik-split-domain.md).  
> `https://atrium.dev` (FE) + `https://api.atrium.dev` (API). **Không** dual-run host Nginx trên 80/443 cùng Traefik.

Tài liệu dưới đây giữ lại cho tham chiếu lịch sử (host Nginx + Vite HMR). Chỉ dùng khi rollback tạm, không phải luồng deploy chuẩn.

## Legacy kiến trúc (đã retire khỏi SoT)

```
Browser https://atrium.dev
    │
    ▼
Nginx :443 (mkcert)          ← thay bằng Traefik edge-stack.yml
    ├─ /              → Vite :5173
    ├─ /api/          → api-gateway :3000
    ├─ /socket.io/    → api-gateway
    ├─ /voice-socket/ → api-gateway
    └─ /uploads/      → api-gateway
```

## Rollback tạm (hotfix)

1. `docker stack rm edge` (hoặc scale Traefik = 0).  
2. Publish lại gateway: `docker service update --publish-add published=3000,target=3000 atrium_api-gateway`.  
3. Chạy host Nginx + `cd client && npm run dev` như trước (scripts local `devops/nginx/`).  
4. Client relative `VITE_API_URL=/api` nếu cần same-origin tạm.

## Liên kết

- SoT: [`edge-traefik-split-domain.md`](edge-traefik-split-domain.md)  
- Stack: [`../edge-stack.yml`](../edge-stack.yml), [`../docker-stack.yml`](../docker-stack.yml)
