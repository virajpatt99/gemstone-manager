/**
 * Inspect a TCP listen port on Windows (no credentials). Returns null when idle.
 */
import { execFileSync } from "node:child_process";

const EXPECTED_BIZREF_DB = "gemstone_bizref_verify";

export { EXPECTED_BIZREF_DB };

function runPowerShell(script) {
  return execFileSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { encoding: "utf8", maxBuffer: 1024 * 1024 },
  ).trim();
}

/** @returns {{ pid: number, processName: string, commandLine: string } | null} */
export function describeWindowsListenPort(port) {
  if (process.platform !== "win32") {
    return null;
  }
  const ps = `
$conn = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $conn) { exit 0 }
$listenPid = $conn.OwningProcess
$p = Get-CimInstance Win32_Process -Filter "ProcessId=$listenPid" -ErrorAction SilentlyContinue
if (-not $p) { Write-Output ("PID=" + $listenPid); exit 0 }
$cmd = [string]$p.CommandLine
if ($cmd.Length -gt 400) { $cmd = $cmd.Substring(0,400) + '...' }
Write-Output ("PID=" + $listenPid)
Write-Output ("NAME=" + $p.Name)
Write-Output ("CMD=" + $cmd)
`;
  let out;
  try {
    out = runPowerShell(ps);
  } catch {
    return null;
  }
  if (!out) return null;
  const lines = out.split(/\r?\n/).filter(Boolean);
  const pidLine = lines.find((l) => l.startsWith("PID="));
  if (!pidLine) return null;
  const pid = Number(pidLine.slice(4));
  if (!Number.isFinite(pid)) return null;
  const nameLine = lines.find((l) => l.startsWith("NAME="));
  const cmdLine = lines.find((l) => l.startsWith("CMD="));
  return {
    pid,
    processName: nameLine?.slice(5) ?? "unknown",
    commandLine: cmdLine?.slice(4) ?? "",
  };
}

/** True when PID (or ancestor) is @workspace/api-server dev.mjs — safe to stop for bizref E2E. */
export function isWorkspaceApiServerDevListener(listenPid) {
  if (process.platform !== "win32") return false;
  const ps = `
function Test-ApiDev([int]$ListenPid) {
  $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$ListenPid" -ErrorAction SilentlyContinue
  if (-not $proc) { return $false }
  $cmd = [string]$proc.CommandLine
  if ($cmd -notmatch 'dev\\.mjs') { return $false }
  $id = $ListenPid
  for ($i = 0; $i -lt 12; $i++) {
    $p = Get-CimInstance Win32_Process -Filter "ProcessId=$id" -ErrorAction SilentlyContinue
    if (-not $p) { break }
    if ([string]$p.CommandLine -match '@workspace/api-server') { return $true }
    if (-not $p.ParentProcessId -or $p.ParentProcessId -le 0) { break }
    $id = $p.ParentProcessId
  }
  return $false
}
if (Test-ApiDev ${listenPid}) { Write-Output 'YES' } else { Write-Output 'NO' }
`;
  try {
    return runPowerShell(ps) === "YES";
  } catch {
    return false;
  }
}

export function stopProcessPid(pid) {
  if (process.platform !== "win32") return;
  runPowerShell(`Stop-Process -Id ${pid} -Force -ErrorAction Stop`);
}

function sleepMs(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    /* busy wait for short port-release polling */
  }
}

export function waitForPortFree(port, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const busy = describeWindowsListenPort(port);
    if (!busy) return;
    sleepMs(400);
  }
  throw new Error(`Port ${port} still in LISTEN state after ${timeoutMs}ms`);
}
