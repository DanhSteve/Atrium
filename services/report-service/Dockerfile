# Build context: repo root
#   docker build -f services/report-service/Dockerfile -t atrium-report-service:latest .
# Stage cuối (runtime) là image CI publish: không npm CLI, không devDependency.
# Chưa có package-lock.json — dùng npm install --omit=dev cho đến khi có lockfile.

FROM node:20-alpine AS build

WORKDIR /app

ENV npm_config_fetch_retries=10 \
    npm_config_fetch_retry_mintimeout=20000 \
    npm_config_fetch_retry_maxtimeout=120000

COPY services/report-service/package*.json ./
RUN npm install --omit=dev --ignore-scripts

COPY shared /shared
RUN cd /shared && npm ci --omit=dev --ignore-scripts
COPY services/report-service/ .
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

EXPOSE 3026

CMD ["node", "src/server.js"]
