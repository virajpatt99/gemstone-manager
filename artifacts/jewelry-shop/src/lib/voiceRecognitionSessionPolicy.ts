/**
 * Pure session policy for Web Speech recognition.
 * Browsers end sessions even with continuous=true; callers may re-arm until the user/auto-stop ends listening.
 */

export type VoiceEndAction = "restart" | "finish";

export function decideSpeechRecognitionEndAction(opts: {
  /** User still wants this mic session active. */
  wantListening: boolean;
  userStopping: boolean;
  autoStopping: boolean;
  /** Hard ceiling on browser re-arms within one user session. */
  restartCount: number;
  maxRestarts?: number;
}): VoiceEndAction {
  const maxRestarts = opts.maxRestarts ?? 40;
  if (!opts.wantListening || opts.userStopping || opts.autoStopping) {
    return "finish";
  }
  if (opts.restartCount >= maxRestarts) {
    return "finish";
  }
  return "restart";
}

/**
 * When a session truly ends, promote leftover interim text that never became final.
 * Dedupes against text already delivered this user session.
 */
export function interimCommitOnSessionEnd(
  interimRaw: string,
  alreadyDeliveredJoined: string,
): string | null {
  const interim = interimRaw.trim();
  if (!interim) return null;

  const prev = alreadyDeliveredJoined.trim();
  const prevNorm = prev.toLowerCase();
  const nextNorm = interim.toLowerCase();

  if (!prevNorm) return interim;

  if (nextNorm === prevNorm) return null;

  if (nextNorm.startsWith(prevNorm)) {
    const rest = interim.slice(prev.length).trim();
    return rest || null;
  }

  if (prevNorm.startsWith(nextNorm) && nextNorm.length < prevNorm.length) {
    return null;
  }

  return interim;
}
