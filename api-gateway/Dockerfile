# Build context: repo root
#   docker build -f api-gateway/Dockerfile -t atrium-api-gateway:latest .
# Stage cuối (runtime) là image CI publish: không npm CLI, không devDependency.
# Stage dev giữ npm để Compose chạy npm ci / npm run dev (target: dev).

FROM node:20-alpine AS build

WORKDIR /app

ENV npm_config_fetch_retries=10 \
    npm_config_fetch_retry_mintimeout=20000 \
    npm_config_fetch_retry_maxtimeout=120000

# Bản vá HIGH/CRITICAL của Alpine mà tag node:20-alpine chưa kéo theo.
RUN apk upgrade --no-cache

# 3️⃣ Copy dependency files (build context = repo root)
COPY api-gateway/package*.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY shared /shared
RUN cd /shared && npm ci --omit=dev --ignore-scripts
COPY api-gateway/docker-entrypoint.sh /usr/local/bin/api-gateway-entrypoint.sh
RUN sed -i 's/\r$//' /usr/local/bin/api-gateway-entrypoint.sh && \
    chmod +x /usr/local/bin/api-gateway-entrypoint.sh

# OpenAPI: commit sẵn api-gateway/src/swagger/openapi.bundle.json
COPY api-gateway/ .
RUN node /shared/postinstall-link.cjs

FROM build AS dev

FROM node:20-alpine AS runtime

WORKDIR /app

# npm CLI trong base image kéo theo pacote/sigstore/tar — Trivy HIGH/CRITICAL.
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm \
           /usr/local/lib/node_modules/corepack \
 && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack

COPY --from=build /app /app
COPY --from=build /shared /shared
COPY --from=build /usr/local/bin/api-gateway-entrypoint.sh /usr/local/bin/api-gateway-entrypoint.sh

EXPOSE 3000

ENTRYPOINT ["/usr/local/bin/api-gateway-entrypoint.sh"]
CMD ["node", "src/server.js"]
