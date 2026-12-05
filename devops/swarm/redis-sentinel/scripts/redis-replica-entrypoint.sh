#!/bin/sh
# P1-Redis-A — replica waits for master then joins replication set
set -eu

MASTER_HOST="${REDIS_MASTER_HOST:-redis-master}"
MASTER_PORT="${REDIS_MASTER_PORT:-6379}"
REDIS_PASSWORD="${REDIS_PASSWORD:?REDIS_PASSWORD required}"

echo "[redis-replica] waiting for ${MASTER_HOST}:${MASTER_PORT}..."
TRIES=0
until redis-cli -h "$MASTER_HOST" -p "$MASTER_PORT" -a "$REDIS_PASSWORD" --no-auth-warning ping 2>/dev/null | grep -q PONG; do
  TRIES=$((TRIES + 1))
  if [ "$TRIES" -ge 90 ]; then
    echo "[redis-replica] master not reachable" >&2
    exit 1
  fi
  sleep 1
done

echo "[redis-replica] joining replication..."
exec redis-server \
  --replicaof "$MASTER_HOST" "$MASTER_PORT" \
  --requirepass "$REDIS_PASSWORD" \
  --masterauth "$REDIS_PASSWORD" \
  --appendonly yes \
  --appendfsync everysec \
  --dir /data \
  --port 6379 \
  --bind 0.0.0.0 \
  --protected-mode no
