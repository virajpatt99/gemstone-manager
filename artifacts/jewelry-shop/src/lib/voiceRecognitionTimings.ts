import { voiceDiag } from "@/lib/voiceRecognitionDiagnostics";

export type VoiceTimingMark =
  | "recognition-start"
  | "recognition-restart"
  | "first-interim"
  | "first-final-deliver"
  | "react-input-updated";

const marks = new Map<VoiceTimingMark, number>();
let sessionT0 = 0;

function enabled(): boolean {
  if (!import.meta.env.DEV || typeof performance === "undefined") return false;
  try {
    return localStorage.getItem("voiceDiag") === "1";
  } catch {
    return false;
  }
}

export function voiceTimingResetSession(): void {
  if (!enabled()) return;
  sessionT0 = performance.now();
  marks.clear();
  voiceDiag("timing-session-reset");
}

export function voiceTimingMark(name: VoiceTimingMark): void {
  if (!enabled()) return;
  if (sessionT0 === 0) {
    sessionT0 = performance.now();
  }
  const elapsedMs = Math.round(performance.now() - sessionT0);
  if (!marks.has(name)) {
    marks.set(name, elapsedMs);
    voiceDiag("timing-mark", { mark: name, ms: elapsedMs });
  }
}

export function voiceTimingLogSummary(): void {
  if (!enabled() || marks.size === 0) return;
  const ordered: VoiceTimingMark[] = [
    "recognition-start",
    "recognition-restart",
    "first-interim",
    "first-final-deliver",
    "react-input-updated",
  ];
  const summary: Record<string, number | null> = {};
  for (const key of ordered) {
    summary[key] = marks.has(key) ? marks.get(key)! : null;
  }
  const interimToFinal =
    summary["first-interim"] != null && summary["first-final-deliver"] != null
      ? summary["first-final-deliver"]! - summary["first-interim"]!
      : null;
  const finalToReact =
    summary["first-final-deliver"] != null && summary["react-input-updated"] != null
      ? summary["react-input-updated"]! - summary["first-final-deliver"]!
      : null;
  voiceDiag("timing-summary", {
    ...summary,
    ms_interim_to_final: interimToFinal,
    ms_final_to_react: finalToReact,
  });
}
