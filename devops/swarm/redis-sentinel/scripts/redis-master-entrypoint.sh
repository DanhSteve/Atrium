#!/bin/sh
set -eu
REDIS_PASSWORD="${REDIS_PASSWORD:?REDIS_PASSWORD required}"
exec redis-server /usr/local/etc/redis/redis.conf --requirepass "$REDIS_PASSWORD"
