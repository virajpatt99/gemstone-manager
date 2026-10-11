/** Resolve avatar URL from API (camelCase or snake_case) for display. */
export function pickUserAvatarUrl(user: {
  avatarUrl?: string | null;
  avatar_url?: string | null;
} | null | undefined): string | null {
  const raw = user?.avatarUrl ?? user?.avatar_url ?? null;
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Same-origin relative storage URLs work as-is; absolute URLs unchanged. */
export function resolveAvatarDisplaySrc(avatarUrl: string | null | undefined, cacheKey?: string | number): string | null {
  if (!avatarUrl) return null;
  const base = avatarUrl.startsWith("http") || avatarUrl.startsWith("/") ? avatarUrl : `/${avatarUrl.replace(/^\//, "")}`;
  if (cacheKey == null) return base;
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}v=${encodeURIComponent(String(cacheKey))}`;
}
