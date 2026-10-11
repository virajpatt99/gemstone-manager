/** Maps Web Speech API `error` codes to user-facing messages (not all mean “no internet”). */
export function messageForSpeechRecognitionError(
  code: string,
  opts?: { userCancelled?: boolean },
): string | null {
  if (!code) return null;
  if (code === "aborted") {
    return opts?.userCancelled ? null : null;
  }
  if (code === "not-allowed") {
    return "Microphone access blocked. Allow microphone for this site in your browser settings, then try again.";
  }
  if (code === "service-not-allowed") {
    return "Speech recognition is not allowed here. Open the shop in Chrome or Edge over HTTPS (or localhost).";
  }
  if (code === "no-speech") {
    return "No speech detected. Hold the mic button and speak closer to the microphone.";
  }
  if (code === "audio-capture") {
    return "No microphone found or the microphone is in use by another app.";
  }
  if (code === "language-not-supported") {
    return "This speech language is not supported on this device. Try English or another browser.";
  }
  if (code === "network") {
    return "The browser could not reach its speech recognition service. This is separate from normal web browsing—try Chrome/Edge, turn off VPN/ad blockers, or check firewall rules. Wi‑Fi alone does not guarantee speech works.";
  }
  if (code === "bad-grammar") {
    return "Speech recognition could not process audio. Try again or switch language.";
  }
  return `Voice recognition error (${code}). Try Chrome or Edge on desktop or Android.`;
}
