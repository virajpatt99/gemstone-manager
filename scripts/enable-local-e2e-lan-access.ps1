#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Open Windows Firewall for isolated local E2E (Vite :5173 + API :8080)
  only from the private local subnet. Does not change production settings.

.NOTES
  - Keeps gemstone_bizref_verify / existing processes untouched.
  - RemoteAddress = LocalSubnet (RFC1918 peers on the same link).
  - Safe to re-run (idempotent rule replace).
#>
$ErrorActionPreference = "Stop"

$ruleNames = @(
  "Suvarna Local E2E Vite 5173 (LAN subnet)",
  "Suvarna Local E2E API 8080 (LAN subnet)"
)
$ports = @(5173, 8080)

for ($i = 0; $i -lt $ruleNames.Count; $i++) {
  $name = $ruleNames[$i]
  $port = $ports[$i]
  Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
  New-NetFirewallRule `
    -DisplayName $name `
    -Name ("SuvarnaLocalE2E_TCP_{0}" -f $port) `
    -Direction Inbound `
    -Action Allow `
    -Protocol TCP `
    -LocalPort $port `
    -RemoteAddress LocalSubnet `
    -Profile Private, Public `
    -Description "Isolated local E2E only. Allows phone/LAN clients on the same private subnet to reach the local Vite/API. Not for production." `
    | Out-Null
  Write-Host "OK firewall allow TCP $port from LocalSubnet ($name)"
}

# Prefer Private category for the active Wi-Fi (often a phone hotspot marked Public).
$wifi = Get-NetConnectionProfile -InterfaceAlias "Wi-Fi" -ErrorAction SilentlyContinue
if ($wifi -and $wifi.NetworkCategory -eq "Public") {
  try {
    Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Private
    Write-Host "OK Wi-Fi network category set to Private"
  } catch {
    Write-Host "WARN could not set Wi-Fi to Private: $($_.Exception.Message)"
  }
}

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

Write-Host ""
Write-Host "Android URL (same Wi-Fi / hotspot):  http://${lan}:5173/"
Write-Host "Sale MLJ-140:                        http://${lan}:5173/sales/391"
Write-Host "Desktop URL (unchanged):             http://127.0.0.1:5173/"
Write-Host "API health (LAN):                    http://${lan}:8080/api/healthz"
Write-Host "API health (desktop):                http://127.0.0.1:8080/api/healthz"
