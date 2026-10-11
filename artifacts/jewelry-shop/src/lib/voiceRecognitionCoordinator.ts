type SessionStop = () => void;

let activeStop: SessionStop | null = null;

/** Stops any other field’s recognition before starting a new session. */
export function claimVoiceRecognitionSession(stop: SessionStop): void {
  if (activeStop && activeStop !== stop) {
    try {
      activeStop();
    } catch {
      /* ignore */
    }
  }
  activeStop = stop;
}

export function releaseVoiceRecognitionSession(stop: SessionStop): void {
  if (activeStop === stop) {
    activeStop = null;
  }
}
