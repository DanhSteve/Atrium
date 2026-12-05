# Build context: repo root
#   docker build -f services/user-service/Dockerfile -t atrium-user-service:latest .
# Stage cuối (runtime) là image CI publish: không npm CLI, không devDependency.
# Stage dev giữ npm để Compose chạy npm ci / npm run dev (target: dev).

FROM node:20-alpine AS build

WORKDIR /app

ENV npm_config_fetch_retries=10 \
    npm_config_fetch_retry_mintimeout=20000 \
    npm_config_fetch_retry_maxtimeout=120000

RUN apk upgrade --no-cache

COPY services/user-service/package*.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY shared /shared
RUN cd /shared && npm ci --omit=dev --ignore-scripts
COPY services/user-service/ .
RUN test -s package.json && node -e "JSON.parse(require('fs').readFileSync('package.json','utf8'))"
RUN node /shared/postinstall-link.cjs

FROM build AS dev

FROM node:20-alpine AS runtime

WORKDIR /app

RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm \
           /usr/local/lib/node_modules/corepack \
 && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack

COPY --from=build /app /app
COPY --from=build /shared /shared

EXPOSE 3004

CMD ["node", "src/server.js"]
