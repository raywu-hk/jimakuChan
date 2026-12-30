#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd "$(dirname "$0")" && pwd)
ROOT_DIR=$(CDPATH= cd "$SCRIPT_DIR/../../../.." && pwd)
RUN_DIR="$SCRIPT_DIR/../.run"
PID_FILE="$RUN_DIR/server.pid"
LOG_FILE="$RUN_DIR/server.log"
CERT_MARKER="$RUN_DIR/generated-certs"

fail() {
  printf '%s\n' "verify-jimakuchan-v2: $*" >&2
  exit 1
}

listener_pid() {
  lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null || true
}

require_tools() {
  for tool in python3 openssl lsof curl; do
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

  for port in 4443 4444; do
    owners=$(listener_pid "$port")
    [ "$owners" = "$server_pid" ] || fail "port $port is not owned only by recorded PID $server_pid (found: ${owners:-none})"
  done

  status=$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' http://localhost:4444/v2/) || fail "v2 route request failed"
  [ "$status" = 200 ] || fail "v2 route returned HTTP $status, expected 200"
  printf 'Ready: PID %s owns ports 4443 and 4444; /v2/ returned HTTP 200.\n' "$server_pid"
}

start() {
  require_tools
  [ ! -e "$PID_FILE" ] || fail "run state already exists; inspect it with doctor or stop before starting"
  [ ! -e "$CERT_MARKER" ] || fail "stale certificate marker exists; inspect .run before starting"

  for port in 4443 4444; do
    owners=$(listener_pid "$port")
    [ -z "$owners" ] || fail "port $port is already owned by PID(s) $owners; refusing to drive it"
  done

  if [ ! -e "$ROOT_DIR/localhost.pem" ] && [ ! -e "$ROOT_DIR/localhost-key.pem" ]; then
    create_certificates=1
  elif [ -f "$ROOT_DIR/localhost.pem" ] && [ -f "$ROOT_DIR/localhost-key.pem" ]; then
    create_certificates=0
  else
    fail "only one localhost certificate file exists; refusing to overwrite it"
  fi

  mkdir -p "$RUN_DIR"
  if [ "$create_certificates" -eq 1 ]; then
    if ! openssl req -x509 -newkey rsa:2048 -nodes -days 1 \
      -keyout "$ROOT_DIR/localhost-key.pem" -out "$ROOT_DIR/localhost.pem" \
      -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost'; then
      rm -f "$ROOT_DIR/localhost.pem" "$ROOT_DIR/localhost-key.pem"
      fail "could not create the temporary localhost certificate pair"
    fi
    : > "$CERT_MARKER"
  fi

  python3 "$ROOT_DIR/run_server.py" > "$LOG_FILE" 2>&1 &
  server_pid=$!
  printf '%s\n' "$server_pid" > "$PID_FILE"

  attempt=0
  while [ "$attempt" -lt 50 ]; do
    if ! kill -0 "$server_pid" 2>/dev/null; then
      printf '%s\n' 'Server exited before it became ready:' >&2
      sed -n '1,80p' "$LOG_FILE" >&2 || true
      rm -f "$PID_FILE"
      if [ -f "$CERT_MARKER" ]; then
        rm -f "$ROOT_DIR/localhost.pem" "$ROOT_DIR/localhost-key.pem" "$CERT_MARKER"
      fi
      fail "server did not start"
    fi

    owners_4443=$(listener_pid 4443)
    owners_4444=$(listener_pid 4444)
    status=$(curl --silent --output /dev/null --write-out '%{http_code}' http://localhost:4444/v2/ 2>/dev/null || true)
    if [ "$owners_4443" = "$server_pid" ] && [ "$owners_4444" = "$server_pid" ] && [ "$status" = 200 ]; then
      printf 'Ready: started PID %s; /v2/ returned HTTP 200.\n' "$server_pid"
      return 0
    fi
    sleep 0.2
    attempt=$((attempt + 1))
  done

  kill "$server_pid" 2>/dev/null || true
  rm -f "$PID_FILE"
  if [ -f "$CERT_MARKER" ]; then
    rm -f "$ROOT_DIR/localhost.pem" "$ROOT_DIR/localhost-key.pem" "$CERT_MARKER"
  fi
  fail "server did not become ready; inspect $LOG_FILE"
}

stop() {
  [ -f "$PID_FILE" ] || fail "no recorded server; nothing to stop"
  IFS= read -r server_pid < "$PID_FILE" || fail "cannot read server PID"
  case "$server_pid" in
    ''|*[!0-9]*) fail "invalid server PID in $PID_FILE" ;;
  esac

  if kill -0 "$server_pid" 2>/dev/null; then
    for port in 4443 4444; do
      owners=$(listener_pid "$port")
      [ "$owners" = "$server_pid" ] || fail "port $port is not owned only by recorded PID $server_pid (found: ${owners:-none}); refusing to stop"
    done
    kill "$server_pid"
    attempt=0
    while kill -0 "$server_pid" 2>/dev/null && [ "$attempt" -lt 50 ]; do
      sleep 0.1
      attempt=$((attempt + 1))
    done
    kill -0 "$server_pid" 2>/dev/null && fail "PID $server_pid did not stop; run state was kept"
  else
    for port in 4443 4444; do
      owners=$(listener_pid "$port")
      [ -z "$owners" ] || fail "port $port has another owner ($owners); refusing cleanup"
    done
  fi

  for port in 4443 4444; do
    owners=$(listener_pid "$port")
    [ -z "$owners" ] || fail "port $port is still in use by PID(s) $owners; run state was kept"
  done

  if [ -f "$CERT_MARKER" ]; then
    rm -f "$ROOT_DIR/localhost.pem" "$ROOT_DIR/localhost-key.pem" "$CERT_MARKER"
  fi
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