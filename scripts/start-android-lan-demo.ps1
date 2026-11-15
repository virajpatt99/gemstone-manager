<#
.SYNOPSIS
  Start the permanent Android / LAN staff practice demo (isolated gemstone_bizref_verify).

.DESCRIPTION
  - Ensures API on :8080 targets gemstone_bizref_verify only (GEMSTONE_LOCAL_API=1, STORAGE_MOCK=1).
  - Ensures Vite frontend on :5173 (proxies /api to local API).
  - Applies LocalSubnet firewall rules via enable-local-e2e-lan-access.ps1 (elevated).
  - Prints the current LAN IP URL (IP may change between hotspot sessions).

  Does NOT use production Supabase credentials or production customer data.
#>
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$env:GEMSTONE_LOCAL_API = "1"
$env:STORAGE_MOCK = "1"
$env:NODE_ENV = "development"

Write-Host "=== Suvarna Android LAN demo ===" -ForegroundColor Cyan

# Load local password into session without printing it
$siblingCandidates = @(
  (Join-Path $root ".env.local"),
  (Join-Path $root "artifacts\api-server\.env.local"),
  "C:\Users\ASUS\Downloads\Application Dev\Gemstone-Manager-wt-inventory-upgrade\.env.local"
)
foreach ($p in $siblingCandidates) {
  if (-not (Test-Path $p)) { continue }
  Get-Content $p | ForEach-Object {
    if ($_ -match '^\s*#' -or $_ -notmatch '=') { return }
    $k, $v = $_.Split('=', 2)
    $key = $k.Trim()
    $val = $v.Trim().Trim('"')
    if ($key -in @('PGPASSWORD', 'GEMSTONE_LOCAL_PGPASSWORD', 'GEMSTONE_LOCAL_DATABASE_URL') -and $val) {
      Set-Item -Path "Env:$key" -Value $val
    }
  }
}
if (-not $env:PGPASSWORD -and $env:GEMSTONE_LOCAL_PGPASSWORD) {
  $env:PGPASSWORD = $env:GEMSTONE_LOCAL_PGPASSWORD
}
if (-not $env:PGPASSWORD -and -not $env:GEMSTONE_LOCAL_DATABASE_URL) {
  Write-Host "ERROR: Set PGPASSWORD or GEMSTONE_LOCAL_PGPASSWORD for local postgres (gemstone_bizref_verify only)." -ForegroundColor Red
  exit 1
}

Write-Host "Ensuring API -> gemstone_bizref_verify on :8080 ..."
node --input-type=module -e "import { ensureBizrefVerifyApi } from './scripts/lib/ensure-bizref-verify-api.mjs'; const r = await ensureBizrefVerifyApi({ allowRestart: true }); console.log(JSON.stringify({ action: r.action, database: r.healthz.body?.database }));"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# Frontend on 5173
$feListening = (Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1)
if (-not $feListening) {
  Write-Host "Starting jewelry-shop Vite on :5173 ..."
  $logDir = Join-Path $root ".local-e2e-logs"
  New-Item -ItemType Directory -Force -Path $logDir | Out-Null
  $feOut = Join-Path $logDir "vite-lan-demo.out.log"
  $feErr = Join-Path $logDir "vite-lan-demo.err.log"
  $feEnv = @{
    PORT = "5173"
    BASE_PATH = "/"
    NODE_ENV = "development"
  }
  $arg = "npm exec -- pnpm --filter @workspace/jewelry-shop dev"
  Start-Process -FilePath "cmd.exe" -ArgumentList @("/d","/s","/c", $arg) -WorkingDirectory $root `
    -WindowStyle Hidden -RedirectStandardOutput $feOut -RedirectStandardError $feErr
  $deadline = (Get-Date).AddMinutes(2)
  do {
    Start-Sleep -Seconds 2
    try {
      $code = (Invoke-WebRequest -Uri "http://127.0.0.1:5173/" -UseBasicParsing -TimeoutSec 3).StatusCode
      if ($code -eq 200) { break }
    } catch { }
  } while ((Get-Date) -lt $deadline)
}

try {
  $health = (Invoke-WebRequest -Uri "http://127.0.0.1:8080/api/healthz" -UseBasicParsing -TimeoutSec 8).Content
  Write-Host "API healthz: $health"
} catch {
  Write-Host "ERROR: API healthz failed: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}

# Firewall + LAN IP (elevated helper)
$fw = Join-Path $root "scripts\enable-local-e2e-lan-access.ps1"
Write-Host "Applying LocalSubnet firewall rules (UAC prompt if needed) ..."
Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoProfile","-ExecutionPolicy","Bypass","-File",$fw) -Verb RunAs -Wait

$lan = Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.InterfaceAlias -eq "Wi-Fi" -and $_.IPAddress -notlike "127.*" } |
  Select-Object -First 1 -ExpandProperty IPAddress
if (-not $lan) {
  $lan = Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object {
      $_.IPAddress -match '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)' -and
      $_.InterfaceAlias -notmatch 'WSL|Loopback|vEthernet'
    } |
    Select-Object -First 1 -ExpandProperty IPAddress
}

$note = @"
Android / visitor phone URL:  http://${lan}:5173/
Sale practice (MLJ-140):      http://${lan}:5173/sales/391
Desktop URL:                  http://127.0.0.1:5173/
API (PC only / health):       http://127.0.0.1:8080/api/healthz
Database:                     gemstone_bizref_verify (isolated)
Login (local demo):           8306409871 / PIN 1234

Hotspot: phone shares Wi-Fi → PC joins that hotspot → open the Android URL above.
Firewall: TCP 5173 + 8080 from LocalSubnet only.
Stop:     .\scripts\stop-android-lan-demo.ps1
"@
$note | Set-Content (Join-Path $root ".local-e2e-logs\android-lan-demo-url.txt") -Encoding UTF8
Write-Host ""
Write-Host $note -ForegroundColor Green
