# Build context: repo root
#   docker build -f services/voice-service/Dockerfile -t atrium-voice-service:latest .
# mediasoup yêu cầu Node >= 22.
# bookworm: bullseye-security apt 404 (ffmpeg/python3-pip) làm CI build exit 100.
# Stage cuối (runtime) là image CI publish: không npm CLI, không compiler.
# Stage dev giữ npm và toolchain để entrypoint còn fallback npm ci (target: dev).

FROM node:22-bookworm AS build

WORKDIR /app

# mediasoup postinstall: pip --target invoke/meson (PEP 668 trên bookworm)
ENV DEBIAN_FRONTEND=noninteractive \
    npm_config_fetch_retries=10 \
    npm_config_fetch_retry_mintimeout=20000 \
    npm_config_fetch_retry_maxtimeout=120000 \
    PIP_BREAK_SYSTEM_PACKAGES=1

RUN apt-get update && \
    apt-get upgrade -y --no-install-recommends && \
    apt-get install -y --no-install-recommends \
      ca-certificates \
      python3 \
      python3-pip \
      make \
      g++ \
      pkg-config \
      libssl-dev \
      ffmpeg && \
    rm -rf /var/lib/apt/lists/*

COPY services/voice-service/package*.json ./

RUN npm ci --omit=dev --ignore-scripts \
 && npm rebuild mediasoup --foreground-scripts
RUN test -x node_modules/mediasoup/worker/out/Release/mediasoup-worker \
  || (echo "mediasoup-worker build failed in image" && exit 1)
RUN mkdir -p /opt/voice-prebuilt && cp -a node_modules /opt/voice-prebuilt/

COPY shared /shared
RUN cd /shared && npm ci --omit=dev --ignore-scripts
COPY services/voice-service/docker-entrypoint.sh /usr/local/bin/voice-docker-entrypoint.sh
RUN sed -i 's/\r$//' /usr/local/bin/voice-docker-entrypoint.sh && \
    chmod +x /usr/local/bin/voice-docker-entrypoint.sh

COPY services/voice-service/ .
RUN node /shared/postinstall-link.cjs

FROM build AS dev

FROM node:22-bookworm AS runtime

WORKDIR /app

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && \
    apt-get upgrade -y --no-install-recommends && \
    apt-get install -y --no-install-recommends ca-certificates ffmpeg && \
    rm -rf /var/lib/apt/lists/* && \
    rm -rf /usr/local/lib/node_modules/npm \
           /usr/local/lib/node_modules/corepack && \
    rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack

COPY --from=build /app /app
COPY --from=build /shared /shared
COPY --from=build /opt/voice-prebuilt /opt/voice-prebuilt
COPY --from=build /usr/local/bin/voice-docker-entrypoint.sh /usr/local/bin/voice-docker-entrypoint.sh

EXPOSE 3005

ENTRYPOINT ["/usr/local/bin/voice-docker-entrypoint.sh"]
