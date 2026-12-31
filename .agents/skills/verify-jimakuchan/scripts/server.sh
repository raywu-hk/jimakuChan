#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd "$(dirname "$0")" && pwd)
ROOT_DIR=$(CDPATH= cd "$SCRIPT_DIR/../../../.." && pwd)
RUN_DIR="$SCRIPT_DIR/../.run"
PID_FILE="$RUN_DIR/server.pid"
LOG_FILE="$RUN_DIR/server.log"

fail() {
  printf '%s\n' "verify-jimakuchan: $*" >&2
  exit 1
}

listener_pid() {
  lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null || true
}

require_tools() {
  for tool in lsof curl; do
    command -v "$tool" >/dev/null 2>&1 || fail "required command not found: $tool"
  done
}

doctor() {
  [ -f "$PID_FILE" ] || fail "no server PID file; run start first"
  IFS= read -r server_pid < "$PID_FILE" || fail "cannot read server PID"
  case "$server_pid" in
    ''|*[!0-9]*) fail "invalid server PID in $PID_FILE" ;;
  esac
  kill -0 "$server_pid" 2>/dev/null || fail "recorded server PID $server_pid is not running"

  owners=$(listener_pid 4444)
  [ "$owners" = "$server_pid" ] || fail "port 4444 is not owned only by recorded PID $server_pid (found: ${owners:-none})"

  status=$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' http://localhost:4444/) || fail "root route request failed"
  [ "$status" = 200 ] || fail "root route returned HTTP $status, expected 200"
  printf 'Ready: PID %s owns port 4444; / returned HTTP 200.\n' "$server_pid"
}

start() {
  require_tools
  [ ! -e "$PID_FILE" ] || fail "run state already exists; inspect it with doctor or stop before starting"
  owners=$(listener_pid 4444)
  [ -z "$owners" ] || fail "port 4444 is already owned by PID(s) $owners; refusing to drive it"

  mkdir -p "$RUN_DIR"
  "$ROOT_DIR/node_modules/.bin/vp" dev --host localhost --port 4444 --strictPort > "$LOG_FILE" 2>&1 &
  server_pid=$!
  printf '%s\n' "$server_pid" > "$PID_FILE"

  attempt=0
  while [ "$attempt" -lt 50 ]; do
    if ! kill -0 "$server_pid" 2>/dev/null; then
      printf '%s\n' 'Server exited before it became ready:' >&2
      sed -n '1,80p' "$LOG_FILE" >&2 || true
      rm -f "$PID_FILE"
      fail "server did not start"
    fi

    owners_4444=$(listener_pid 4444)
    status=$(curl --silent --output /dev/null --write-out '%{http_code}' http://localhost:4444/ 2>/dev/null || true)
    if [ "$owners_4444" = "$server_pid" ] && [ "$status" = 200 ]; then
      printf 'Ready: started PID %s; / returned HTTP 200.\n' "$server_pid"
      return 0
    fi
    sleep 0.2
    attempt=$((attempt + 1))
  done

  kill "$server_pid" 2>/dev/null || true
  rm -f "$PID_FILE"
  fail "server did not become ready; inspect $LOG_FILE"
}

stop() {
  [ -f "$PID_FILE" ] || fail "no recorded server; nothing to stop"
  IFS= read -r server_pid < "$PID_FILE" || fail "cannot read server PID"
  case "$server_pid" in
    ''|*[!0-9]*) fail "invalid server PID in $PID_FILE" ;;
  esac

  if kill -0 "$server_pid" 2>/dev/null; then
    owners=$(listener_pid 4444)
    [ "$owners" = "$server_pid" ] || fail "port 4444 is not owned only by recorded PID $server_pid (found: ${owners:-none}); refusing to stop"
    kill "$server_pid"
    attempt=0
    while kill -0 "$server_pid" 2>/dev/null && [ "$attempt" -lt 50 ]; do
      sleep 0.1
      attempt=$((attempt + 1))
    done
    kill -0 "$server_pid" 2>/dev/null && fail "PID $server_pid did not stop; run state was kept"
  else
    owners=$(listener_pid 4444)
    [ -z "$owners" ] || fail "port 4444 has another owner ($owners); refusing cleanup"
  fi

  owners=$(listener_pid 4444)
  [ -z "$owners" ] || fail "port 4444 is still in use by PID(s) $owners; run state was kept"
  rm -f "$PID_FILE" "$LOG_FILE"
  rmdir "$RUN_DIR" 2>/dev/null || true
  printf "Stopped PID %s and removed this run's temporary state.\n" "$server_pid"
}

case "${1:-}" in
  start) start ;;
  doctor) require_tools; doctor ;;
  stop) require_tools; stop ;;
  *) fail "usage: $0 start|doctor|stop" ;;
esac