# One Go Bus Admin Console (`http://127.0.0.1:8443/admin`)

**Version:** 1.0.1  
**Audience:** Soumabha Majumder (`OWNER`) & Tamalika Das (`EDITOR` / `OWNER`)  
**Access Policy:** **Local workstation only** (`127.0.0.1:8443` loopback). Completely excluded from public JAR/Docker artifacts, public frontend builds, CI deployment images, and public ingress routes (`/admin` and `/api/v1/admin` return `404` on the public backend and Vite dev server).

---

## 0. Quick Start (Recommended Daily Workflow — Zero Certs Required)

1. **Create your private local credentials & DB file (one time per machine):**
   ```bash
   cp .env.admin.example .env.admin.local
   chmod 600 .env.admin.local
   ```
   Open `.env.admin.local` (already gitignored) and fill in:
   - Your personal login (`ADMIN_OWNER_USERNAME`, `ADMIN_OWNER_PASSWORD`, min 8 chars) and optionally Tamalika's (`ADMIN_EDITOR_USERNAME`, `ADMIN_EDITOR_PASSWORD`).
   - Your PostgreSQL target (`LOCAL_DISPOSABLE` or your shared dev Neon branch `NEON_SHARED_DEV`).

2. **Start the console with one command:**
   - **macOS / Linux:** `./start-admin.sh`
   - **Windows PowerShell:** `.\start-admin.ps1`

   On startup, `LocalAdminAutoBootstrap` automatically ensures `admin_ops` schema tables (`V100`–`V101`) exist and syncs the usernames/passwords from `.env.admin.local` (hashed cleanly with BCrypt). Open **`http://127.0.0.1:8443/admin`** and sign in immediately. *(The `-Plocal-admin` Maven profile compiles into an isolated `backend/target-admin/` directory so IDE background builds never conflict with public `backend/target/`.)*

---

## 1. Architecture & Isolation Summary

| Layer | Public Runtime | Local Admin Console |
| --- | --- | --- |
| Entrypoint | `com.smartbus.SmartBusBackendApplication` (`:8080`) | `com.smartbus.admin.LocalAdminApplication` (`http://127.0.0.1:8443/admin`, optional HTTPS via `ADMIN_SSL_ENABLED=true`) |
| Maven Activation | Default build (`excludes com/smartbus/admin/**`, `admin-static/**`, `db/admin-migration/**`, `application-local-admin*.yml`) | Explicit `-Plocal-admin` (`target-admin/`) + Spring profile `local-admin` + `ADMIN_LOCAL_ENABLED=true` |
| Frontend Bundle | `frontend/dist/` (`vite.config.ts`) | `backend/src/main/resources/admin-static/` (`npm --prefix frontend run build:admin`) |
| PostgreSQL Schema & Role | `public.*` via `smartbus_public_runtime` (zero `admin_ops` privileges) | `public.<catalog tables>` + `admin_ops.*` (auto-bootstrapped or via `smartbus_admin_runtime`, zero passenger/AI PII access, append-only `admin_audit_events`) |
| Auth Token | Passenger JWT (`onego_token`) | Dedicated HMAC-SHA256 `onego_admin_local` cookie (or `__Host-onego_admin` when `ADMIN_SSL_ENABLED=true`, `1 hr`, `HttpOnly`, `SameSite=Strict`, `iss=one-go-bus-local-admin`) + SPA `X-XSRF-TOKEN` CSRF |
| Sensitive Action Guard | N/A | Bounded recent-password `X-Admin-Reauth` tokens (`DELETE:{resource}` & `SCHEMA_DRAFT`) + `If-Match` optimistic revision preconditions |

### Deliberately Excluded From This Release
- Passenger management, user accounts (`public.users`, `public.saved_travellers`), ticket bookings, payments, seat holds/locks, Redis caches, AI chat history (`ai_conversations`, `ai_chat_messages`), Spring AI tools, Actuator, and Swagger/OpenAPI.
- Arbitrary runtime SQL consoles or remote admin proxying.

---

## 2. Database Preparation & Least-Privilege Roles

Catalog tables reside in `public` (`V5`, `V6`, `V7`), while admin security, optimistic revisions, custom field value FK tables, schema drafts, and immutable audit logs live in `admin_ops` (`V100`, `V101` under `backend/src/main/resources/db/admin-migration/`).

### Local Disposable PostgreSQL vs. Shared Development Neon Branch
- **Local disposable database (default):** Target `127.0.0.1:5439` / database `smartbus_dev` (`ADMIN_DB_TARGET_MODE=LOCAL_DISPOSABLE`). Changes stay strictly on your machine.
- **Approved Shared Dev Neon Branch (opt-in):** Set `ADMIN_DB_TARGET_MODE=NEON_SHARED_DEV`, `ADMIN_DB_SSL_MODE=verify-full` (or `require`), `ADMIN_DB_ALLOWED_HOST=<your-dev-branch-host>`, `ADMIN_DB_ALLOWED_NAME=<your-dev-db>`, and your Neon development branch credentials. Both developers point their own local admin server at that shared dev branch so commits are visible to the teammate. **Never point this console at production.**
- `LocalAdminStartupGuard` fails closed at startup if `prod`/`staging`/`docker` profiles are active, `server.address` is `0.0.0.0`/non-loopback, the JWT key is weak or matches the public sample key, or the JDBC URL host/database fails the configured target allowlist.

---

## 3. Optional Hardening Setup (Loopback HTTPS & Least-Privilege CLI Roles)

For daily local development, Section 0 (`./start-admin.sh` / `.\start-admin.ps1`) is all you need. Follow the steps below only if you want self-signed loopback HTTPS (`__Host-onego_admin`) and dedicated least-privilege PostgreSQL roles:

### macOS / Linux (`bash` / `zsh`)

1. **Generate the loopback TLS keystore & gitignored local `.env.admin.local` secrets:**
   ```bash
   ./backend/scripts/admin-db/setup-local-admin.sh
   ```
   *(Optional certificate trust so macOS Keychain trusts `127.0.0.1` without browser interstitial warnings:)*
   ```bash
   keytool -exportcert -rfc -alias onego-admin \
     -keystore .onego-admin/local-admin.p12 \
     -storepass "$(grep ADMIN_SSL_KEYSTORE_PASSWORD .env.admin.local | cut -d= -f2)" \
     -file .onego-admin/local-admin.crt
   # Add .onego-admin/local-admin.crt to macOS Keychain (Always Trust for SSL)
   ```

2. **Build the isolated Admin React bundle:**
   ```bash
   npm --prefix frontend run build:admin
   ```

3. **Run admin schema migrations (`V100`, `V101`) using migrator/privileged DB credentials, then provision PostgreSQL roles (`01-provision-roles.sql`):**
   ```bash
   set -a && source .env.admin.local && set +a
   ADMIN_DB_RUNTIME_USERNAME=postgres ADMIN_DB_RUNTIME_PASSWORD=<privileged_db_password> \
     bash -c 'cd backend && ./mvnw -Plocal-admin spring-boot:run -Dspring-boot.run.arguments="--cli=migrate"'

   psql "$NEON_OR_LOCAL_ADMIN_URL" \
     -v MIGRATOR_PASSWORD="$ADMIN_DB_MIGRATOR_PASSWORD" \
     -v PUBLIC_PASSWORD="$ADMIN_DB_PUBLIC_RUNTIME_PASSWORD" \
     -v ADMIN_RUNTIME_PASSWORD="$ADMIN_DB_RUNTIME_PASSWORD" \
     -f backend/scripts/admin-db/01-provision-roles.sql
   ```

### Windows PowerShell

```powershell
.\backend\scripts\admin-db\setup-local-admin.ps1
npm --prefix frontend run build:admin
# Source .env.admin.local env vars in PowerShell, run --cli=migrate as migrator,
# apply backend\scripts\admin-db\01-provision-roles.sql, then create developer logins.
```

---

## 4. Account Provisioning & Lifecycle CLI (No Web Sign-Up)

Passphrases must be **15–72 bytes** (BCrypt cost 12, confirmed interactively with masked stdin via `System.console()`). Never pass passwords on CLI arguments or commit them to files.

On a shared development DB, create each developer account **once** (`create-user` stores identities in `admin_ops.admin_users`). Each developer keeps their own random `ADMIN_JWT_SECRET` and `ADMIN_INSTALLATION_ID` locally, while session revocations apply across every connected workstation via `admin_ops.admin_sessions`.

```bash
set -a && source .env.admin.local && set +a
cd backend

# Create Owner account for Soumabha Majumder
./mvnw -Plocal-admin spring-boot:run -Dspring-boot.run.arguments="create-user --username=soumabha --display-name=Soumabha_Majumder --role=OWNER"

# Create Editor (or Owner) account for Tamalika Das
./mvnw -Plocal-admin spring-boot:run -Dspring-boot.run.arguments="create-user --username=tamalika --display-name=Tamalika_Das --role=EDITOR"

# Account management & recovery CLI commands
./mvnw -Plocal-admin spring-boot:run -Dspring-boot.run.arguments="list-users"
./mvnw -Plocal-admin spring-boot:run -Dspring-boot.run.arguments="reset-password --username=tamalika"
./mvnw -Plocal-admin spring-boot:run -Dspring-boot.run.arguments="set-role --username=tamalika --role=OWNER"
./mvnw -Plocal-admin spring-boot:run -Dspring-boot.run.arguments="disable-user --username=tamalika"
./mvnw -Plocal-admin spring-boot:run -Dspring-boot.run.arguments="enable-user --username=tamalika"
./mvnw -Plocal-admin spring-boot:run -Dspring-boot.run.arguments="revoke-sessions --username=ALL"
```

*(Protection against lockout: the CLI prevents disabling or demoting the last active `OWNER` account.)*

---

## 5. Starting & Stopping the Admin Console

```bash
# Terminal start (loopback HTTPS only on 127.0.0.1:8443)
set -a && source .env.admin.local && set +a
cd backend && ./mvnw -Plocal-admin spring-boot:run
```

Open **`https://127.0.0.1:8443/admin`** in a dedicated browser profile separate from `localhost:5173`. Stop cleanly with `Ctrl+C` (`SIGTERM`).

---

## 6. Daily Workflows

1. **Add / Edit / Duplicate a Bus Service (`/admin/services/new`):**
   - Click **Add Bus**.
   - **Step 1 (Operator):** Choose an existing operator or create one inline (`Government` or `Private`).
   - **Step 2 (Route & Direction):** Create a new directional route (`UP`/`DOWN`/`Circular`), attach to an existing route, or **Copy Existing Route Pattern** cleanly when adding an operator/service onto an existing corridor without mutating the original operator's stop list.
   - **Step 3 (Ordered Stops):** Append stops or create a new stop inline with validated West Bengal coordinates; drag rows or use keyboard **Up/Down** arrows to set exact `1..N` sequences and `pickupAllowed` / `dropoffAllowed` flags.
   - **Step 4 (Service Details & Custom Fields):** Enter coach, AC/seat type, departures, frequency, duration, `min_fare_inr`, verification status (`VERIFIED`, `PARTIAL`, `DIRECTORY_ONLY`, `UNVERIFIED`), and any active custom fields.
   - **Step 5 (Review & Save):** Saves atomically in one transaction and immediately reflects across public `/api/v1/catalog/**` Search, Routes, and Results.
2. **Table Explorer (`/admin/tables/:resource`):**
   - Browse all 7 catalog tables (`Rows`, `Columns`, `Relationships` tabs), click any underlined Foreign Key cell to jump directly to parent/child records with **Return to prior filter/page**, and create/edit/delete rows through the same validated domain rules.
3. **Concurrent Edits (`HTTP 409 Conflict`):**
   - Updates, stop reorders, and deletes send `If-Match` revisions tracked in `admin_ops.catalog_revisions`. If another developer saved a change first, the conflict modal displays the latest database state side-by-side before saving again.
4. **Owner-Only Deletion:**
   - Every delete button previews exact child cascades or blocking FKs (`/api/v1/admin/{resource}/{key}/impact`) and requires an `OWNER` re-authentication password check bound specifically to `(DELETE:{resource}, targetKey)`.
5. **Data Checks (`/admin/checks`), Custom Fields (`/admin/fields`), Schema Changes (`/admin/schema`), and Activity (`/admin/activity`):**
   - **Data Checks** flag directory-only routes, missing stop orders, unmapped stops, probable duplicate stops, out-of-range coordinates, and endpoint mismatches.
   - **Custom Fields** (`OWNER`) create typed metadata stored in per-table FK value tables (`admin_ops.*_custom_values`).
   - **Schema Changes** (`OWNER`) draft reviewed Flyway migrations (`V{max+1}__...sql`), compute collision checks & JPA/JDBC impact warnings, export `.sql` for migrator execution, and verify against `information_schema` before marking `VERIFIED_IN_DB`.

---

## 7. Security & Public Exclusion Checklist

Before deploying or releasing public builds:
1. Run `cd backend && ./mvnw test` — verify `PublicAdminExclusionTest` confirms `404` on `/admin/**` and `/api/v1/admin/**`.
2. Package & inspect public JAR (`cd backend && ./mvnw clean package && jar tf target/backend-0.0.1-SNAPSHOT.jar | grep -iE "admin|local-admin"`): confirm only `PublicAdminBlockFilter.class` appears (zero admin controllers/services/static assets/migrations).
3. Inspect public frontend bundle (`npm --prefix frontend run build && grep -ri "AdminOverviewPage" frontend/dist/`): expect zero matches.
4. Confirm `.env.admin*`, `.onego-admin/`, `*.p12`, and `backend/src/main/resources/admin-static/` remain untracked by `git status`.
