export type SpeechSupportCode =
  | "available"
  | "insecure-context"
  | "api-unavailable"
  | "ios-webkit";

export type SpeechSupportInfo = {
  code: SpeechSupportCode;
  /** English diagnostic for logs; UI should use i18n toasts where possible. */
  detail: string;
};

function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getSpeechRecognitionConstructor(): (new () => any) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    SpeechRecognition?: new () => any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    webkitSpeechRecognition?: new () => any;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function getSpeechSupportInfo(): SpeechSupportInfo {
  if (typeof window === "undefined") {
    return { code: "api-unavailable", detail: "Not in a browser environment." };
  }

  if (!window.isSecureContext) {
    return {
      code: "insecure-context",
      detail: "Speech recognition requires HTTPS or localhost (secure context).",
    };
  }

  const SR = getSpeechRecognitionConstructor();
  if (!SR) {
    if (isIosDevice()) {
      return {
        code: "ios-webkit",
        detail: "Safari on iPhone/iPad does not expose the Web Speech recognition API for web apps.",
      };
    }
    return {
      code: "api-unavailable",
      detail: "This browser does not support the Web Speech recognition API (use Chrome or Edge).",
    };
  }

  return { code: "available", detail: "Web Speech recognition API is available." };
}
