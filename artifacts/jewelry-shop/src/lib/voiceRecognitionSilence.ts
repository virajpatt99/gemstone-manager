/** Idle time after last speech / recognition result before auto-stopping. */
export const VOICE_SILENCE_AFTER_MS = 10_000;
/** @deprecated Speech-end no longer uses a shorter stop window; kept for test overrides. */
export const VOICE_SPEECH_END_GRACE_MS = 10_000;
/** Hard cap so recognition cannot run indefinitely. */
export const VOICE_MAX_SESSION_MS = 120_000;

export type VoiceAutoStopReason = "silence" | "max-duration" | "speech-end-grace";

/** User-facing message when auto-stop hits the session time cap. */
export function messageForVoiceAutoStop(reason: "max-duration"): string {
  if (reason !== "max-duration") {
    return "Voice listening stopped. Tap the mic to continue.";
  }
  const seconds = Math.round(VOICE_MAX_SESSION_MS / 1000);
  return `Voice listening stopped after ${seconds} seconds. Tap the mic to continue.`;
}

export type VoiceClock = {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
};

const defaultClock: VoiceClock = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

export type VoiceSilenceStopController = {
  start: () => void;
  bumpActivity: () => void;
  scheduleSpeechEndGrace: () => void;
  clear: () => void;
};

export function createVoiceSilenceStopController(
  onStop: (reason: VoiceAutoStopReason) => void,
  opts?: {
    silenceMs?: number;
    speechEndGraceMs?: number;
    maxMs?: number;
    clock?: VoiceClock;
  },
): VoiceSilenceStopController {
  const silenceMs = opts?.silenceMs ?? VOICE_SILENCE_AFTER_MS;
  const speechEndGraceMs = opts?.speechEndGraceMs ?? VOICE_SPEECH_END_GRACE_MS;
  const maxMs = opts?.maxMs ?? VOICE_MAX_SESSION_MS;
  const clock = opts?.clock ?? defaultClock;

  let silenceTimer: unknown = null;
  let maxTimer: unknown = null;

  const clearSilence = () => {
    if (silenceTimer != null) {
      clock.clearTimeout(silenceTimer);
      silenceTimer = null;
    }
  };

  const scheduleSilence = (ms: number, reason: VoiceAutoStopReason) => {
    clearSilence();
    silenceTimer = clock.setTimeout(() => {
      silenceTimer = null;
      onStop(reason);
    }, ms);
  };

  return {
    start() {
      clearSilence();
      if (maxTimer != null) clock.clearTimeout(maxTimer);
      maxTimer = clock.setTimeout(() => {
        maxTimer = null;
        onStop("max-duration");
      }, maxMs);
      scheduleSilence(silenceMs, "silence");
    },
    bumpActivity() {
      scheduleSilence(silenceMs, "silence");
    },
    scheduleSpeechEndGrace() {
      scheduleSilence(silenceMs, "silence");
    },
    clear() {
      clearSilence();
      if (maxTimer != null) {
        clock.clearTimeout(maxTimer);
        maxTimer = null;
      }
    },
  };
}
