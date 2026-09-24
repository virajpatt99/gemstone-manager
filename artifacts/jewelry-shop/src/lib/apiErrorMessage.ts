/** Extract a user-facing message from api-client-react ApiError or unknown throws. */
export function getApiErrorMessage(err: unknown, fallback: string): string {
  if (!err || typeof err !== "object") return fallback;
  const e = err as { data?: { error?: string; message?: string }; message?: string };
  const fromData = e.data?.error ?? e.data?.message;
  if (typeof fromData === "string" && fromData.trim()) return fromData.trim();
  if (typeof e.message === "string" && e.message.trim() && !e.message.startsWith("HTTP ")) {
    return e.message.trim();
  }
  return fallback;
}
