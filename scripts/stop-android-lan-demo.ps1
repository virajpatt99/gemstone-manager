<#
.SYNOPSIS
  Stop local Android LAN demo processes on :5173 / :8080 when they are workspace dev servers.

.DESCRIPTION
  Refuses to kill unknown listeners. Does not touch production, Render, or databases.
  Firewall rules are left in place (LocalSubnet only); re-run enable-local-e2e-lan-access.ps1 anytime.
#>
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Stop-WorkspaceListener([int]$Port, [string]$Hint) {
  $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $conn) {
    Write-Host "Port $Port: not listening"
    return
  }
  $procId = [int]$conn.OwningProcess
  $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$procId" -ErrorAction SilentlyContinue
  $cmd = [string]($proc.CommandLine)
  if ($cmd -notmatch $Hint -and $cmd -notmatch "vite|api-server|jewelry-shop|pnpm") {
    Write-Host "Port $Port: refusing to stop PID $procId (command not recognized as workspace demo). Cmd=$cmd"
    return
  }
  Write-Host "Port $Port: stopping PID $procId"
  Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 1
}

Write-Host "=== Stopping Suvarna Android LAN demo ===" -ForegroundColor Cyan
Stop-WorkspaceListener -Port 5173 -Hint "jewelry-shop|vite"
Stop-WorkspaceListener -Port 8080 -Hint "api-server"

# Child node processes sometimes remain
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
  Where-Object {
    $_.CommandLine -match "artifacts\\jewelry-shop|artifacts/jewelry-shop|@workspace/jewelry-shop" -and
    $_.CommandLine -match "vite"
  } |
  ForEach-Object {
    Write-Host "Stopping leftover Vite PID $($_.ProcessId)"
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
  }

Write-Host "Done. Database gemstone_bizref_verify was not modified."
Write-Host "Restart anytime: .\scripts\start-android-lan-demo.ps1"
