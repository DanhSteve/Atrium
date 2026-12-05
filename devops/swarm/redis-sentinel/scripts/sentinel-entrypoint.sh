#!/bin/sh
# P1-Redis-A — generate sentinel.conf then run redis-sentinel
set -eu

REDIS_PASSWORD="${REDIS_PASSWORD:?REDIS_PASSWORD required}"
MASTER_HOST="${REDIS_MASTER_HOST:-redis-master}"
MASTER_PORT="${REDIS_MASTER_PORT:-6379}"
SENTINEL_NAME="${REDIS_SENTINEL_NAME:-mymaster}"
QUORUM="${REDIS_SENTINEL_QUORUM:-2}"

CONF=/data/sentinel.conf
mkdir -p /data

cat >"$CONF" <<EOF
port 26379
dir /data
sentinel monitor ${SENTINEL_NAME} ${MASTER_HOST} ${MASTER_PORT} ${QUORUM}
sentinel auth-pass ${SENTINEL_NAME} ${REDIS_PASSWORD}
sentinel down-after-milliseconds ${SENTINEL_NAME} 5000
sentinel failover-timeout ${SENTINEL_NAME} 10000
sentinel parallel-syncs ${SENTINEL_NAME} 1
sentinel resolve-hostnames yes
sentinel announce-hostnames yes
EOF

echo "[redis-sentinel] monitoring ${SENTINEL_NAME} @ ${MASTER_HOST}:${MASTER_PORT} quorum=${QUORUM}"
exec redis-sentinel "$CONF" --sentinel
