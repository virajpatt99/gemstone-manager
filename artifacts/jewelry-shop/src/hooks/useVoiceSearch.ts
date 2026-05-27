import { useState, useRef } from "react";

const LANG_MAP: Record<string, string> = { en: "en-IN", gu: "gu-IN", hi: "hi-IN" };

interface UseVoiceSearchOptions {
  lang: string;
  onResult: (text: string) => void;
  onError?: (msg: string) => void;
}

export function useVoiceSearch({ lang, onResult, onError }: UseVoiceSearchOptions) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const recognitionRef = useRef<any>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastInterimRef = useRef("");
  const gotFinalRef = useRef(false);

  const SR = typeof window !== "undefined"
    ? ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
    : null;

  const supported = !!SR;

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const start = async () => {
    if (!SR) {
      onError?.("Voice input requires Chrome or Edge browser. Firefox and Safari are not supported.");
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onError?.("Microphone not available. Open the app directly in your browser (not inside an embedded frame). On mobile, use Chrome.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
    } catch (err: any) {
      const name = err?.name;
      const msg = name === "NotAllowedError" || name === "PermissionDeniedError"
        ? "Microphone permission denied. Tap the lock icon in your browser's address bar and allow microphone access, then try again."
        : name === "NotFoundError"
        ? "No microphone found. Please connect a microphone and try again."
        : "Could not access microphone. Please check your browser settings.";
      onError?.(msg);
      return;
    }

    recognitionRef.current?.stop();
    gotFinalRef.current = false;
    lastInterimRef.current = "";

    const rec = new SR();
    rec.lang = LANG_MAP[lang] ?? "hi-IN";
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    rec.continuous = false;

    rec.onresult = (e: any) => {
      let finalText = "";
      let interimText = "";

      for (let i = 0; i < e.results.length; i++) {
        const result = e.results[i];
        let best = result[0].transcript;
        let bestConf = result[0].confidence ?? 0;
        for (let j = 1; j < result.length; j++) {
          if ((result[j].confidence ?? 0) > bestConf) {
            bestConf = result[j].confidence;
            best = result[j].transcript;
          }
        }
        if (result.isFinal) {
          finalText += best;
        } else {
          interimText += best;
        }
      }

      if (finalText) {
        gotFinalRef.current = true;
        lastInterimRef.current = "";
        setInterim("");
        onResult(finalText.trim());
      } else if (interimText) {
        lastInterimRef.current = interimText.trim();
        setInterim(interimText.trim());
      }
    };

    rec.onerror = (e: any) => {
      setListening(false);
      setInterim("");
      stopStream();
      const code = e.error;
      if (code === "not-allowed" || code === "service-not-allowed") {
        onError?.("Microphone access blocked. Please allow microphone permission in your browser.");
      } else if (code === "no-speech") {
        if (lastInterimRef.current) {
          onResult(lastInterimRef.current);
        } else {
          onError?.("No speech detected. Please speak closer to the microphone.");
        }
      } else if (code === "audio-capture") {
        onError?.("No microphone found. Please connect a microphone.");
      } else if (code === "network") {
        onError?.("Voice recognition needs an internet connection.");
      } else if (code !== "aborted") {
        onError?.(`Voice error: ${code}`);
      }
    };

    rec.onend = () => {
      if (!gotFinalRef.current && lastInterimRef.current) {
        onResult(lastInterimRef.current);
      }
      setListening(false);
      setInterim("");
      stopStream();
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      stopStream();
    }
  };

  const stop = () => {
    recognitionRef.current?.stop();
    setListening(false);
    setInterim("");
    stopStream();
  };

  return { listening, interim, supported, start, stop };
}
