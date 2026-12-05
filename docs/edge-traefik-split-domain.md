# Traefik edge — split host (`atrium.dev` / `api.atrium.dev`)

SoT edge: **Traefik in Docker Swarm** (`edge-stack.yml`).  
Không chạy host Nginx (`devops/nginx/dev-https.conf`) song song trên 80/443.

```text
Browser
  https://atrium.dev                 → Traefik → web-client:80 (SPA)
  https://api.atrium.dev/api/...     → Traefik → api-gateway:3000
  https://api.atrium.dev/socket.io   → Traefik → socket-edge:3017 (HAProxy sticky)
                                         → tasks.socket-service (scale ≥2)
Microservices                        → overlay enterprise-network (không public)
```

> **Sticky:** browser socket **không** đi VIP `socket-service` qua gateway (gây ping timeout khi replicas≥2). S2S vẫn dùng `http://socket-service:3017`.

## Local (chưa có IP/DNS public)

### 1. Hosts

```text
127.0.0.1 atrium.dev api.atrium.dev
```

Trên Windows cần chỉnh `C:\Windows\System32\drivers\etc\hosts` **Run as Administrator**.  
Smoke không có dòng `api.atrium.dev`: `curl --resolve api.atrium.dev:443:127.0.0.1 …`.

### 2. mkcert

```bash
mkcert -cert-file certs/cert.pem -key-file certs/key.pem \
  atrium.dev api.atrium.dev localhost 127.0.0.1
```

Traefik đọc [`traefik/dynamic/tls.yml`](../traefik/dynamic/tls.yml) → `/certs/cert.pem`.

### 3. Dừng host Nginx

Nếu còn `nginx … -c dev-https.conf`, **stop** trước khi deploy edge (tránh chiếm 443).

### 4. Env (root `.env`)

```env
DOMAIN=atrium.dev
FRONTEND_URL=https://atrium.dev
CORS_ORIGIN=https://atrium.dev
TRUST_PROXY=1
```

### 5. Build FE image

```bash
docker build -f client/Dockerfile \
  --build-arg VITE_API_URL=https://api.atrium.dev/api \
  --build-arg VITE_SOCKET_URL=https://api.atrium.dev \
  --build-arg VITE_SOCKET_USE_GATEWAY=true \
  --build-arg VITE_VOICE_SIGNAL_URL=https://api.atrium.dev \
  -t atrium-client:latest ./client
```

### 6. Deploy

Từ **repo root** trên Swarm manager (bind mount `./certs`, `./traefik/dynamic`):

```bash
docker network create --driver overlay --attachable edge-public 2>/dev/null || true
docker stack deploy -c edge-stack.yml edge
# rồi app stack (đã có labels Traefik trên web-client + api-gateway):
SKIP_SECURITY_ENV_CHECK=1 bash devops/swarm/deploy-stack.sh
# hoặc: docker stack deploy -c docker-stack.yml atrium
```

`api-gateway` **không** publish `:3000` ra host — vào qua Traefik. Debug tạm:

```bash
docker service update --publish-add published=3000,target=3000 atrium_api-gateway
```

### 7. Verify

```bash
curl -sk --resolve api.atrium.dev:443:127.0.0.1 -w "%{http_code}\n" https://api.atrium.dev/api/health
# Kỳ vọng: JSON từ gateway (có thể 401 nếu /api/health yêu cầu JWT — miễn không 404/502 Traefik)
curl -skI --resolve atrium.dev:443:127.0.0.1 https://atrium.dev/ | head -5
# Browser (sau khi hosts đủ): https://atrium.dev — Network API/WS host = api.atrium.dev
```

### FE-only update

```bash
docker build -f client/Dockerfile … -t atrium-client:latest ./client
docker service update --force --update-parallelism 1 --update-order start-first atrium_web-client
```

## Cutover prod (có Public IP + domain)

1. DNS: `A @` và `A api` → Public IP VPS.  
2. `.env`: `DOMAIN=your.tld`, `FRONTEND_URL=https://your.tld`, `CORS_ORIGIN=https://your.tld`.  
3. Rebuild FE với `VITE_*=https://api.your.tld…`.  
4. Bật Let’s Encrypt trong `edge-stack.yml` (uncomment `certificatesresolvers.le.*`) + thêm label  
   `traefik.http.routers.*.tls.certresolver=le` trên `web-client` / `api-gateway`.  
5. Bỏ mount mkcert `/certs` khi LE ổn định (tuỳ chọn).  
6. **Không** sửa code Host rules — chỉ env + DNS + cert.

## Bảo mật ngắn

- Docker sock Traefik: `:ro`; dashboard tắt. Prod: cân nhắc socket-proxy.  
- Không expose Redis / MinIO / Qdrant / Mongo ra Internet.  
- `VITE_*` không chứa secret.
