#!/usr/bin/env bash
set -euo pipefail

MONGO_HOST="${MONGO_HOST:-mongo}"
MONGO_PORT="${MONGO_PORT:-27017}"

log() { printf '[mongo-init] %s\n' "$*"; }

for _ in $(seq 1 120); do
  if mongosh --host "$MONGO_HOST" --port "$MONGO_PORT" --quiet --eval "db.adminCommand({ping:1}).ok" >/dev/null 2>&1; then
    log "mongo reachable"
    break
  fi
  sleep 1
done

mongosh --host "$MONGO_HOST" --port "$MONGO_PORT" --quiet --eval '
try {
  rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "mongo:27017" }] });
} catch (e) {
  if (e.codeName !== "AlreadyInitialized") throw e;
  print("replica set already initialized");
}'

for _ in $(seq 1 180); do
  if mongosh --host "$MONGO_HOST" --port "$MONGO_PORT" --quiet --eval "if (db.hello().isWritablePrimary) { quit(0) } else { quit(1) }" >/dev/null 2>&1; then
    log "rs0 primary ready"
    exit 0
  fi
  sleep 1
done

log "ERROR: rs0 did not become primary"
exit 1
