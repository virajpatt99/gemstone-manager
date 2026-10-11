/** Enable in dev: localStorage.setItem("voiceDiag", "1") then reload. */
export function voiceDiag(stage: string, detail?: Record<string, unknown>): void {
  if (!import.meta.env.DEV || typeof window === "undefined") return;
  try {
    if (localStorage.getItem("voiceDiag") !== "1") return;
  } catch {
    return;
  }
  console.info(`[voice:${stage}]`, detail ?? "");
}
