# One Go Bus — Local Admin Console Bootstrap Helper (Windows PowerShell)
$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "../../..")).Path
$SecretDir = Join-Path $RepoRoot ".onego-admin"
$KeystorePath = Join-Path $SecretDir "local-admin.p12"
$EnvFile = Join-Path $RepoRoot ".env.admin.local"

New-Item -ItemType Directory -Path $SecretDir -Force | Out-Null

function New-RandomString([int]$Length) {
    $bytes = New-Object byte[] $Length
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return [Convert]::ToBase64String($bytes)
}

$KeystorePass = ""
if (-not (Test-Path $KeystorePath)) {
    $rawPass = (New-RandomString 24) -replace '[^A-Za-z0-9]', ''
    $KeystorePass = $rawPass.Substring(0, [Math]::Min(24, $rawPass.Length))
    & keytool -genkeypair `
        -alias onego-admin `
        -keyalg RSA -keysize 2048 `
        -storetype PKCS12 `
        -keystore $KeystorePath `
        -validity 825 `
        -storepass $KeystorePass `
        -keypass $KeystorePass `
        -dname "CN=127.0.0.1, OU=One Go Bus Admin, O=One Go Bus, L=Kolkata, ST=West Bengal, C=IN" `
        -ext "SAN=IP:127.0.0.1,DNS:localhost" `
        -ext "BC=ca:true,pathlen:0" | Out-Null
    Write-Host "Generated local TLS keystore at $KeystorePath"
} else {
    Write-Host "Using existing TLS keystore at $KeystorePath"
}

if (-not (Test-Path $EnvFile)) {
    $JwtSecret = New-RandomString 48
    $RuntimeDbPass = ((New-RandomString 24) -replace '[^A-Za-z0-9]', '').Substring(0, 24)
    $MigratorDbPass = ((New-RandomString 24) -replace '[^A-Za-z0-9]', '').Substring(0, 24)
    $PublicDbPass = ((New-RandomString 24) -replace '[^A-Za-z0-9]', '').Substring(0, 24)
    $InstallId = "onego-admin-$($env:COMPUTERNAME.ToLower())"
    @"
SPRING_PROFILES_ACTIVE=local-admin
ADMIN_LOCAL_ENABLED=true
ADMIN_INSTALLATION_ID=$InstallId
ADMIN_SERVER_ADDRESS=127.0.0.1
ADMIN_SERVER_PORT=8443
ADMIN_SSL_ENABLED=true
ADMIN_SSL_KEYSTORE_PATH=$KeystorePath
ADMIN_SSL_KEYSTORE_PASSWORD=$KeystorePass
ADMIN_JWT_SECRET=$JwtSecret
ADMIN_DB_TARGET_MODE=LOCAL_DISPOSABLE
ADMIN_DB_ALLOWED_HOST=127.0.0.1
ADMIN_DB_PORT=5439
ADMIN_DB_ALLOWED_NAME=smartbus_dev
ADMIN_DB_SSL_MODE=disable
ADMIN_DB_RUNTIME_USERNAME=smartbus_admin_runtime
ADMIN_DB_RUNTIME_PASSWORD=$RuntimeDbPass
ADMIN_DB_MIGRATOR_USERNAME=smartbus_migrator
ADMIN_DB_MIGRATOR_PASSWORD=$MigratorDbPass
ADMIN_DB_PUBLIC_RUNTIME_PASSWORD=$PublicDbPass
"@ | Set-Content -Path $EnvFile -Encoding UTF8
    Write-Host "Created $EnvFile. Lock NTFS permissions to current user."
} else {
    Write-Host "$EnvFile already exists — left untouched."
}
