#!/usr/bin/env bash
set -euo pipefail

# One Go Bus — Local Admin Console Bootstrap Helper (macOS / Linux)
# Creates loopback HTTPS keystore (SAN IP:127.0.0.1, DNS:localhost) and strong random secrets
# inside a gitignored directory (.onego-admin/). Never commits secrets to git.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
SECRET_DIR="$REPO_ROOT/.onego-admin"
KEYSTORE_PATH="$SECRET_DIR/local-admin.p12"
ENV_FILE="$REPO_ROOT/.env.admin.local"

mkdir -p "$SECRET_DIR"
chmod 700 "$SECRET_DIR"

if [ ! -f "$KEYSTORE_PATH" ]; then
  KEYSTORE_PASS="$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 28)"
  keytool -genkeypair \
    -alias onego-admin \
    -keyalg RSA -keysize 2048 \
    -storetype PKCS12 \
    -keystore "$KEYSTORE_PATH" \
    -validity 825 \
    -storepass "$KEYSTORE_PASS" \
    -keypass "$KEYSTORE_PASS" \
    -dname "CN=127.0.0.1, OU=One Go Bus Admin, O=One Go Bus, L=Kolkata, ST=West Bengal, C=IN" \
    -ext "SAN=IP:127.0.0.1,DNS:localhost" \
    -ext "BC=ca:true,pathlen:0" >/dev/null 2>&1
  chmod 600 "$KEYSTORE_PATH"
  echo "Generated local TLS keystore at $KEYSTORE_PATH"
else
  echo "Using existing TLS keystore at $KEYSTORE_PATH"
  KEYSTORE_PASS="${ADMIN_SSL_KEYSTORE_PASSWORD:-}"
fi

if [ ! -f "$ENV_FILE" ]; then
  JWT_SECRET="$(openssl rand -base64 48 | tr -d '\n')"
  RUNTIME_DB_PASS="$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 24)"
  MIGRATOR_DB_PASS="$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 24)"
  PUBLIC_DB_PASS="$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 24)"
  INSTALL_ID="onego-admin-$(hostname -s 2>/dev/null || echo dev)"
  cat > "$ENV_FILE" <<EOF
SPRING_PROFILES_ACTIVE=local-admin
ADMIN_LOCAL_ENABLED=true
ADMIN_INSTALLATION_ID=$INSTALL_ID
ADMIN_SERVER_ADDRESS=127.0.0.1
ADMIN_SERVER_PORT=8443
ADMIN_SSL_ENABLED=true
ADMIN_SSL_KEYSTORE_PATH=$KEYSTORE_PATH
ADMIN_SSL_KEYSTORE_PASSWORD=$KEYSTORE_PASS
ADMIN_JWT_SECRET=$JWT_SECRET
ADMIN_DB_TARGET_MODE=LOCAL_DISPOSABLE
ADMIN_DB_ALLOWED_HOST=127.0.0.1
ADMIN_DB_PORT=5439
ADMIN_DB_ALLOWED_NAME=smartbus_dev
ADMIN_DB_SSL_MODE=disable
ADMIN_DB_RUNTIME_USERNAME=smartbus_admin_runtime
ADMIN_DB_RUNTIME_PASSWORD=$RUNTIME_DB_PASS
ADMIN_DB_MIGRATOR_USERNAME=smartbus_migrator
ADMIN_DB_MIGRATOR_PASSWORD=$MIGRATOR_DB_PASS
ADMIN_DB_PUBLIC_RUNTIME_PASSWORD=$PUBLIC_DB_PASS
EOF
  chmod 600 "$ENV_FILE"
  echo "Created $ENV_FILE (chmod 600). Review DB credentials before starting."
else
  echo "$ENV_FILE already exists — left untouched."
fi

echo ""
echo "Next steps:"
echo "  1. Trust $KEYSTORE_PATH certificate in your browser/OS or export CRT with keytool -exportcert."
echo "  2. Build Admin UI:   npm --prefix frontend run build:admin"
echo "  3. Run DB migrations: cd backend && ./mvnw -Plocal-admin spring-boot:run -Dspring-boot.run.arguments='--cli=migrate'"
echo "  4. Create accounts:   cd backend && ./mvnw -Plocal-admin spring-boot:run -Dspring-boot.run.arguments='create-user --role=OWNER'"
echo "  5. Start Admin Web:   cd backend && ./mvnw -Plocal-admin spring-boot:run"
