#!/bin/sh
# P1-Rabbit-A — seed hoặc join cluster (rabbit@hostname)
set -eu

ROLE="${RABBITMQ_CLUSTER_ROLE:-member}"
SEED_HOST="${RABBITMQ_SEED_HOST:-rabbitmq-1}"

export RABBITMQ_ERLANG_COOKIE="${RABBITMQ_ERLANG_COOKIE:?RABBITMQ_ERLANG_COOKIE required}"
export RABBITMQ_DEFAULT_USER="${RABBITMQ_DEFAULT_USER:?}"
export RABBITMQ_DEFAULT_PASS="${RABBITMQ_DEFAULT_PASS:?}"

ENTRYPOINT="/usr/local/bin/docker-entrypoint.sh"

if [ "$ROLE" = "seed" ]; then
  echo "[rabbitmq-cluster] seed node rabbit@$(hostname)"
  exec "$ENTRYPOINT" rabbitmq-server
fi

echo "[rabbitmq-cluster] member rabbit@$(hostname) joining rabbit@${SEED_HOST}"

"$ENTRYPOINT" rabbitmq-server &
server_pid=$!

i=0
while [ "$i" -lt 120 ]; do
  if rabbitmq-diagnostics -q ping 2>/dev/null; then
    break
  fi
  i=$((i + 1))
  sleep 2
done

i=0
while [ "$i" -lt 120 ]; do
  if rabbitmqctl -n "rabbit@${SEED_HOST}" ping 2>/dev/null; then
    break
  fi
  i=$((i + 1))
  sleep 2
done

if rabbitmqctl cluster_status 2>/dev/null | grep -q "rabbit@${SEED_HOST}"; then
  echo "[rabbitmq-cluster] already clustered with ${SEED_HOST}"
else
  rabbitmqctl stop_app
  rabbitmqctl join_cluster "rabbit@${SEED_HOST}"
  rabbitmqctl start_app
  echo "[rabbitmq-cluster] joined rabbit@${SEED_HOST}"
fi

wait "$server_pid"
