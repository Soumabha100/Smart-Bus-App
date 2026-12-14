#!/usr/bin/env bash
set -euo pipefail

# One-command local launcher for One Go Bus Admin Console (macOS / Linux)
# Starts strictly on 127.0.0.1:8443 using credentials stored safely in .env.admin.local

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$REPO_ROOT/.env.admin.local"
EXAMPLE_FILE="$REPO_ROOT/.env.admin.example"
ADMIN_HTML="$REPO_ROOT/backend/src/main/resources/admin-static/admin.html"

if [ ! -f "$ENV_FILE" ]; then
  cp "$EXAMPLE_FILE" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  SECRET="$(openssl rand -base64 48 | tr -d '\n')"
  # Replace default secret placeholder cleanly without external dependencies
  TMP_FILE="$(mktemp)"
  sed "s|^ADMIN_JWT_SECRET=.*|ADMIN_JWT_SECRET=$SECRET|" "$ENV_FILE" > "$TMP_FILE"
  mv "$TMP_FILE" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "Created .env.admin.local (chmod 600)."
  echo "Set your ADMIN_OWNER_PASSWORD and database credentials in .env.admin.local, then re-run ./start-admin.sh."
  exit 1
fi

while IFS= read -r line || [ -n "$line" ]; do
  line="${line%$'\r'}"
  [[ -z "${line// }" || "$line" =~ ^[[:space:]]*# || "$line" != *=* ]] && continue
  key="${line%%=*}"
  key="${key//[[:space:]]/}"
  val="${line#*=}"
  if [[ "$val" =~ ^\"(.*)\"$ ]]; then val="${BASH_REMATCH[1]}"; fi
  if [[ "$val" =~ ^\'(.*)\'$ ]]; then val="${BASH_REMATCH[1]}"; fi
  export "$key=$val"
done < "$ENV_FILE"

if [ -z "${ADMIN_JWT_SECRET:-}" ] || [ "${ADMIN_JWT_SECRET:-}" = "replace_with_random_secret" ]; then
  SECRET="$(openssl rand -base64 48 | tr -d '\n')"
  TMP_FILE="$(mktemp)"
  grep -v '^ADMIN_JWT_SECRET=' "$ENV_FILE" > "$TMP_FILE" || true
  printf '\nADMIN_JWT_SECRET=%s\n' "$SECRET" >> "$TMP_FILE"
  mv "$TMP_FILE" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  export ADMIN_JWT_SECRET="$SECRET"
fi

if [ -z "${ADMIN_OWNER_PASSWORD:-}" ] || [[ "${ADMIN_OWNER_PASSWORD:-}" == replace_with_* ]]; then
  echo "Please open .env.admin.local and set ADMIN_OWNER_USERNAME and ADMIN_OWNER_PASSWORD (min 8 chars), then re-run ./start-admin.sh."
  exit 1
fi

TARGET_MODE="$(printf '%s' "${ADMIN_DB_TARGET_MODE:-LOCAL_DISPOSABLE}" | tr '[:lower:]' '[:upper:]')"
export ADMIN_DB_TARGET_MODE="$TARGET_MODE"

if [ "$TARGET_MODE" = "NEON_SHARED_DEV" ]; then
  if [ -z "${ADMIN_DB_PORT:-}" ] || [ "${ADMIN_DB_PORT:-}" = "5439" ]; then
    export ADMIN_DB_PORT="5432"
  fi
  if [ -z "${ADMIN_DB_SSL_MODE:-}" ] || [ "${ADMIN_DB_SSL_MODE:-}" = "disable" ]; then
    export ADMIN_DB_SSL_MODE="require"
  fi
fi

if [[ "${ADMIN_DB_URL:-}" == postgresql://* ]]; then
  export ADMIN_DB_URL="jdbc:${ADMIN_DB_URL}"
fi

DB_HOST="${ADMIN_DB_ALLOWED_HOST:-127.0.0.1}"
DB_PORT="${ADMIN_DB_PORT:-5439}"
DB_NAME="${ADMIN_DB_ALLOWED_NAME:-smartbus_dev}"
DB_USER="${ADMIN_DB_RUNTIME_USERNAME:-postgres}"
DB_PASS="${ADMIN_DB_RUNTIME_PASSWORD:-dev_postgres_local_only}"

port_listening() {
  if command -v nc >/dev/null 2>&1; then
    nc -z "$1" "$2" >/dev/null 2>&1
  else
    python3 -c "import socket,sys; s=socket.socket(); s.settimeout(1); s.connect((sys.argv[1], int(sys.argv[2]))); s.close()" "$1" "$2" >/dev/null 2>&1
  fi
}

if [ "$TARGET_MODE" = "LOCAL_DISPOSABLE" ] && [[ "$DB_HOST" = "127.0.0.1" || "$DB_HOST" = "localhost" ]]; then
  if ! port_listening "$DB_HOST" "$DB_PORT"; then
    if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
      CONTAINER_NAME="onego-admin-local-pg"
      if docker ps -a --format '{{.Names}}' | grep -qx "$CONTAINER_NAME"; then
        echo "Starting existing local admin Postgres container '$CONTAINER_NAME'..."
        docker start "$CONTAINER_NAME" >/dev/null
      else
        echo "Starting a disposable local Postgres 18 container '$CONTAINER_NAME' on 127.0.0.1:$DB_PORT..."
        docker run -d --name "$CONTAINER_NAME" \
          -p "127.0.0.1:${DB_PORT}:5432" \
          -v onego_admin_local_pgdata:/var/lib/postgresql \
          -e "POSTGRES_DB=${DB_NAME}" \
          -e "POSTGRES_USER=${DB_USER}" \
          -e "POSTGRES_PASSWORD=${DB_PASS}" \
          pgvector/pgvector:pg18 >/dev/null
      fi

      echo -n "Waiting for local Postgres on 127.0.0.1:$DB_PORT"
      for _ in $(seq 1 30); do
        if [ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER_NAME" 2>/dev/null || echo false)" != "true" ]; then
          echo ""
          echo "ERROR: Local Postgres container '$CONTAINER_NAME' exited unexpectedly:"
          docker logs --tail 20 "$CONTAINER_NAME" 2>&1 || true
          exit 1
        fi
        if docker exec "$CONTAINER_NAME" pg_isready -U "$DB_USER" -d "$DB_NAME" >/dev/null 2>&1 && port_listening "127.0.0.1" "$DB_PORT"; then
          echo " ready."
          break
        fi
        echo -n "."
        sleep 1
      done

      if ! port_listening "$DB_HOST" "$DB_PORT"; then
        echo ""
        echo "ERROR: Local Postgres container '$CONTAINER_NAME' did not open 127.0.0.1:$DB_PORT."
        echo "Tip: Check port conflicts or run 'docker rm -f $CONTAINER_NAME' to recreate it cleanly."
        exit 1
      fi
    else
      echo "ERROR: No PostgreSQL database is listening on $DB_HOST:$DB_PORT, and Docker is not available."
      echo "Either start PostgreSQL/Docker locally, OR configure NEON_SHARED_DEV in .env.admin.local."
      exit 1
    fi
  fi
fi

if [ ! -f "$ADMIN_HTML" ]; then
  echo "Building One Go Bus Admin frontend bundle..."
  npm --prefix "$REPO_ROOT/frontend" run build:admin
fi

PROTO="http"
if [ "${ADMIN_SSL_ENABLED:-false}" = "true" ]; then
  PROTO="https"
fi

echo ""
echo "Starting One Go Bus Admin Console at: $PROTO://${ADMIN_SERVER_ADDRESS:-127.0.0.1}:${ADMIN_SERVER_PORT:-8443}/admin"
echo "(Private loopback only — excluded from public builds)"
echo ""

cd "$REPO_ROOT/backend"
exec ./mvnw -Plocal-admin clean spring-boot:run
