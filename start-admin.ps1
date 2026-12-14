# One-command local launcher for One Go Bus Admin Console (Windows PowerShell)
$ErrorActionPreference = "Stop"

$RepoRoot = $PSScriptRoot
$EnvFile = Join-Path $RepoRoot ".env.admin.local"
$ExampleFile = Join-Path $RepoRoot ".env.admin.example"
$AdminHtml = Join-Path $RepoRoot "backend/src/main/resources/admin-static/admin.html"

function New-JwtSecret {
    $bytes = New-Object byte[] 48
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return [Convert]::ToBase64String($bytes)
}

if (-not (Test-Path $EnvFile)) {
    $content = Get-Content $ExampleFile -Raw
    $content = $content -replace "ADMIN_JWT_SECRET=replace_with_random_secret", ("ADMIN_JWT_SECRET=" + (New-JwtSecret))
    Set-Content -Path $EnvFile -Value $content -Encoding UTF8
    Write-Host "Created .env.admin.local. Please set ADMIN_OWNER_PASSWORD and database credentials inside it, then re-run .\start-admin.ps1."
    exit 1
}

Get-Content $EnvFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
        $idx = $line.IndexOf("=")
        $name = $line.Substring(0, $idx).Trim()
        $val = $line.Substring($idx + 1).Trim()
        if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
            $val = $val.Substring(1, $val.Length - 2)
        }
        [Environment]::SetEnvironmentVariable($name, $val, "Process")
    }
}

$pw = [Environment]::GetEnvironmentVariable("ADMIN_OWNER_PASSWORD", "Process")
if ([string]::IsNullOrWhiteSpace($pw) -or $pw.StartsWith("replace_with_")) {
    Write-Host "Please open .env.admin.local and set ADMIN_OWNER_USERNAME and ADMIN_OWNER_PASSWORD (min 8 chars), then re-run .\start-admin.ps1."
    exit 1
}

$targetMode = [Environment]::GetEnvironmentVariable("ADMIN_DB_TARGET_MODE", "Process")
if ([string]::IsNullOrWhiteSpace($targetMode)) { $targetMode = "LOCAL_DISPOSABLE" }
$targetMode = $targetMode.ToUpperInvariant()
[Environment]::SetEnvironmentVariable("ADMIN_DB_TARGET_MODE", $targetMode, "Process")

if ($targetMode -eq "NEON_SHARED_DEV") {
    $curPort = [Environment]::GetEnvironmentVariable("ADMIN_DB_PORT", "Process")
    if ([string]::IsNullOrWhiteSpace($curPort) -or $curPort -eq "5439") {
        [Environment]::SetEnvironmentVariable("ADMIN_DB_PORT", "5432", "Process")
    }
    $curSsl = [Environment]::GetEnvironmentVariable("ADMIN_DB_SSL_MODE", "Process")
    if ([string]::IsNullOrWhiteSpace($curSsl) -or $curSsl -eq "disable") {
        [Environment]::SetEnvironmentVariable("ADMIN_DB_SSL_MODE", "require", "Process")
    }
}

$rawDbUrl = [Environment]::GetEnvironmentVariable("ADMIN_DB_URL", "Process")
if ($rawDbUrl -and $rawDbUrl.StartsWith("postgresql://")) {
    [Environment]::SetEnvironmentVariable("ADMIN_DB_URL", "jdbc:" + $rawDbUrl, "Process")
}

$dbHost = [Environment]::GetEnvironmentVariable("ADMIN_DB_ALLOWED_HOST", "Process"); if (-not $dbHost) { $dbHost = "127.0.0.1" }
$dbPort = [Environment]::GetEnvironmentVariable("ADMIN_DB_PORT", "Process"); if (-not $dbPort) { $dbPort = "5439" }
$dbName = [Environment]::GetEnvironmentVariable("ADMIN_DB_ALLOWED_NAME", "Process"); if (-not $dbName) { $dbName = "smartbus_dev" }
$dbUser = [Environment]::GetEnvironmentVariable("ADMIN_DB_RUNTIME_USERNAME", "Process"); if (-not $dbUser) { $dbUser = "postgres" }
$dbPass = [Environment]::GetEnvironmentVariable("ADMIN_DB_RUNTIME_PASSWORD", "Process"); if (-not $dbPass) { $dbPass = "dev_postgres_local_only" }

function Test-TcpPort([string]$h, [int]$p) {
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $ar = $client.BeginConnect($h, $p, $null, $null)
        $ok = $ar.AsyncWaitHandle.WaitOne(800, $false)
        if ($ok) { $client.EndConnect($ar); $client.Close(); return $true }
        $client.Close(); return $false
    } catch { return $false }
}

if ($targetMode -eq "LOCAL_DISPOSABLE" -and ($dbHost -eq "127.0.0.1" -or $dbHost -eq "localhost")) {
    if (-not (Test-TcpPort $dbHost ([int]$dbPort))) {
        $dockerCmd = Get-Command docker -ErrorAction SilentlyContinue
        if ($dockerCmd) {
            $container = "onego-admin-local-pg"
            $existing = (& docker ps -a --format "{{.Names}}" 2>$null) -contains $container
            if ($existing) {
                Write-Host "Starting existing local admin Postgres container '$container'..."
                & docker start $container | Out-Null
            } else {
                Write-Host "Starting disposable local Postgres 18 container '$container' on 127.0.0.1:$dbPort..."
                & docker run -d --name $container `
                    -p "127.0.0.1:${dbPort}:5432" `
                    -v onego_admin_local_pgdata:/var/lib/postgresql `
                    -e "POSTGRES_DB=$dbName" `
                    -e "POSTGRES_USER=$dbUser" `
                    -e "POSTGRES_PASSWORD=$dbPass" `
                    pgvector/pgvector:pg18 | Out-Null
            }
            for ($i = 0; $i -lt 30; $i++) {
                if (Test-TcpPort "127.0.0.1" ([int]$dbPort)) { break }
                Start-Sleep -Seconds 1
            }
            if (-not (Test-TcpPort $dbHost ([int]$dbPort))) {
                throw "Local Postgres container '$container' did not open 127.0.0.1:$dbPort."
            }
        } else {
            throw "No PostgreSQL database is listening on ${dbHost}:${dbPort} and Docker was not found."
        }
    }
}

if (-not (Test-Path $AdminHtml)) {
    Write-Host "Building One Go Bus Admin frontend bundle..."
    & npm --prefix (Join-Path $RepoRoot "frontend") run build:admin
}

$proto = if ([Environment]::GetEnvironmentVariable("ADMIN_SSL_ENABLED", "Process") -eq "true") { "https" } else { "http" }
$addr = [Environment]::GetEnvironmentVariable("ADMIN_SERVER_ADDRESS", "Process"); if (-not $addr) { $addr = "127.0.0.1" }
$port = [Environment]::GetEnvironmentVariable("ADMIN_SERVER_PORT", "Process"); if (-not $port) { $port = "8443" }

Write-Host ""
Write-Host "Starting One Go Bus Admin Console at: $proto://${addr}:${port}/admin"
Write-Host ""

Set-Location (Join-Path $RepoRoot "backend")
& .\mvnw.cmd -Plocal-admin clean spring-boot:run
