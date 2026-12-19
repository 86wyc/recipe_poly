#!/usr/bin/env bash
set -euo pipefail
set -m
cd "$(dirname "$0")/.."

BACKEND_PORT=3000
FRONTEND_PORT=3001
BACKEND_PID=""
FRONTEND_PID=""
CLEANING=0

# --- preflight: ports must be free before we start -------------------------
port_owner() {
  ss -ltnpH "sport = :$1" 2>/dev/null | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u | head -n1
}
port_listening() {
  ss -ltnH "sport = :$1" 2>/dev/null | grep -q .
}
for p in "$BACKEND_PORT" "$FRONTEND_PORT"; do
  if port_listening "$p"; then
    owner=$(port_owner "$p" || true)
    if [ -n "$owner" ]; then
      echo "ERROR: port $p is already in use (pid $owner: $(ps -o cmd= -p "$owner" 2>/dev/null || echo unknown))"
    else
      echo "ERROR: port $p is already in use (listener owned by another user; no pid visible)"
    fi
    echo "       free it and retry, or stop the other dev session."
    exit 1
  fi
done

backend_up()  { curl -fsS -o /dev/null --max-time 2 "http://127.0.0.1:$BACKEND_PORT/health" 2>/dev/null; }
frontend_up() { curl -fsS -o /dev/null --max-time 2 "http://127.0.0.1:$FRONTEND_PORT/" 2>/dev/null; }

group_alive() { [ -n "$1" ] && kill -0 -- "-$1" 2>/dev/null; }

# --- cleanup: single EXIT path, re-entry guarded ---------------------------
cleanup() {
  local rc=$?
  [ "$CLEANING" = "1" ] && return
  CLEANING=1
  trap - EXIT INT TERM
  echo
  echo "Stopping..."
  for pid in "$BACKEND_PID" "$FRONTEND_PID"; do
    group_alive "$pid" && kill -TERM -- "-$pid" 2>/dev/null || true
  done
  for _ in $(seq 1 30); do
    if ! group_alive "$BACKEND_PID" && ! group_alive "$FRONTEND_PID"; then break; fi
    sleep 0.1
  done
  for pid in "$BACKEND_PID" "$FRONTEND_PID"; do
    group_alive "$pid" && kill -KILL -- "-$pid" 2>/dev/null || true
  done
  # post-KILL: poll ~1s for groups/ports to clear, warn if still held
  for _ in $(seq 1 10); do
    if ! group_alive "$BACKEND_PID" && ! group_alive "$FRONTEND_PID" \
       && ! port_listening "$BACKEND_PORT" && ! port_listening "$FRONTEND_PORT"; then
      break
    fi
    sleep 0.1
  done
  for p in "$BACKEND_PORT" "$FRONTEND_PORT"; do
    if port_listening "$p"; then
      echo "WARNING: port $p still held after cleanup (pid $(port_owner "$p" || echo unknown))"
    fi
  done
  for pid in "$BACKEND_PID" "$FRONTEND_PID"; do
    [ -n "$pid" ] && wait "$pid" 2>/dev/null || true
  done
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "Starting backend :$BACKEND_PORT"
npm run dev </dev/null &
BACKEND_PID=$!

echo "Starting frontend :$FRONTEND_PORT"
npm --prefix frontend run dev </dev/null &
FRONTEND_PID=$!

ready=0
for _ in $(seq 1 45); do
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
    echo "ERROR: backend exited during startup"
    rc=0; wait "$BACKEND_PID" || rc=$?; [ "$rc" -eq 0 ] && rc=1; exit "$rc"
  fi
  if ! kill -0 "$FRONTEND_PID" 2>/dev/null; then
    echo "ERROR: frontend exited during startup"
    rc=0; wait "$FRONTEND_PID" || rc=$?; [ "$rc" -eq 0 ] && rc=1; exit "$rc"
  fi
  if backend_up && frontend_up; then ready=1; break; fi
  sleep 1
done

if [ "$ready" != "1" ]; then
  echo "ERROR: not ready after 45s (see output above)"
  exit 1
fi

echo
echo "Ready:"
echo "  Frontend http://localhost:$FRONTEND_PORT"
echo "  Backend  http://localhost:$BACKEND_PORT"
echo "Ctrl+C to stop both"

set +e
wait -n "$BACKEND_PID" "$FRONTEND_PID"
rc=$?
# a dev session is not supposed to end by itself; even rc=0 is unexpected here
[ "$rc" -eq 0 ] && rc=1
exit "$rc"
