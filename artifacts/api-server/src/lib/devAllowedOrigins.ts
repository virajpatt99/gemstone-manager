const DEV_LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1"]);

/** Quick-tunnel host suffixes (development only). Not used in production. */
const DEV_TUNNEL_HOST_SUFFIXES = [
  ".trycloudflare.com",
  ".ngrok-free.app",
  ".ngrok.io",
  ".ngrok.app",
  ".loca.lt",
] as const;

function parseIpv4Octets(hostname: string): [number, number, number, number] | null {
  const parts = hostname.split(".");
  if (parts.length !== 4) return null;

  const octets: number[] = [];
  for (const part of parts) {
    if (!/^(?:\d|[1-9]\d|1\d\d|2[0-4]\d|25[0-5])$/.test(part)) return null;
    octets.push(Number(part));
  }

  return octets as [number, number, number, number];
}

/** RFC1918 private IPv4 — LAN Vite access in development. */
export function isPrivateLanHostname(hostname: string): boolean {
  const octets = parseIpv4Octets(hostname);
  if (!octets) return false;
  const [a, b] = octets;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

function extraDevHostsFromEnv(): Set<string> {
  const raw = process.env.DEV_EXTRA_ORIGIN_HOSTS?.trim();
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isDevTunnelHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return DEV_TUNNEL_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

/** Whether an Origin/Referer hostname may call mutating /api routes in development. */
export function isAllowedDevelopmentOriginHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (DEV_LOOPBACK_HOSTS.has(host)) return true;
  if (isPrivateLanHostname(host)) return true;
  if (isDevTunnelHostname(host)) return true;
  if (extraDevHostsFromEnv().has(host)) return true;
  return false;
}
