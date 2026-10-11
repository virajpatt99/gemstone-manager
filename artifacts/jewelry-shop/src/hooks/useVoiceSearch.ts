import { useState, useRef, useCallback, useEffect } from "react";
import type { Language } from "@/lib/i18n";
import { resolveSpeechRecognitionLocale } from "@/lib/speechLocale";
import { messageForSpeechRecognitionError } from "@/lib/voiceRecognitionErrors";
import {
  claimVoiceRecognitionSession,
  releaseVoiceRecognitionSession,
} from "@/lib/voiceRecognitionCoordinator";
import {
  getSpeechRecognitionConstructor,
  getSpeechSupportInfo,
} from "@/lib/speechRecognitionSupport";
import { voiceDiag } from "@/lib/voiceRecognitionDiagnostics";
import {
  voiceTimingLogSummary,
  voiceTimingMark,
  voiceTimingResetSession,
} from "@/lib/voiceRecognitionTimings";
import { processSpeechResultList } from "@/lib/voiceRecognitionTranscripts";
import {
  createVoiceSilenceStopController,
  messageForVoiceAutoStop,
  type VoiceSilenceStopController,
} from "@/lib/voiceRecognitionSilence";

interface UseVoiceSearchOptions {
  lang: Language;
  onResult: (text: string) => void;
  onError?: (msg: string) => void;
}

const NO_TRANSCRIPT_MESSAGE =
  "No speech was recognized. Check Profile language matches how you speak, then try again in a quiet place.";

export function useVoiceSearch({ lang, onResult, onError }: UseVoiceSearchOptions) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const silenceControllerRef = useRef<VoiceSilenceStopController | null>(null);
  const deliveredFinalCountRef = useRef(0);
  const hasAnyFinalRef = useRef(false);
  const userStoppingRef = useRef(false);
  const autoStoppingRef = useRef(false);
  const sessionGenerationRef = useRef(0);
  const onResultRef = useRef(onResult);
  const onErrorRef = useRef(onError);

  onResultRef.current = onResult;
  onErrorRef.current = onError;

  const SR = typeof window !== "undefined" ? getSpeechRecognitionConstructor() : null;
  const supported =
    typeof window !== "undefined" && getSpeechSupportInfo().code === "available";

  const clearSilenceController = useCallback(() => {
    silenceControllerRef.current?.clear();
    silenceControllerRef.current = null;
  }, []);

  const deliverTranscript = useCallback((raw: string, source: string) => {
    const text = raw.trim();
    if (!text) {
      voiceDiag("deliver-skipped-empty", { source });
      return false;
    }
    hasAnyFinalRef.current = true;
    voiceTimingMark("first-final-deliver");
    voiceDiag("deliver", { source, length: text.length });
    onResultRef.current(text);
    return true;
  }, []);

  const failSession = useCallback((message: string, source: string) => {
    voiceDiag("fail", { source, message });
    onErrorRef.current?.(message);
  }, []);

  const applyProcessedResults = useCallback(
    (
      results: { length: number; item?(i: number): unknown } | null | undefined,
      source: string,
      resultIndex?: number,
    ) => {
      const processed = processSpeechResultList(results, {
        deliveredFinalCount: deliveredFinalCountRef.current,
      });
      deliveredFinalCountRef.current = processed.deliveredFinalCount;

      voiceDiag("process-results", {
        source,
        resultIndex,
        slotCount: processed.resultSlotCount,
        newFinalCount: processed.newFinalSegments.length,
        deliveredFinalCount: processed.deliveredFinalCount,
        interimLength: processed.interimDisplay.length,
      });

      if (processed.newFinalSegments.length > 0) {
        for (const segment of processed.newFinalSegments) {
          deliverTranscript(segment, `${source}-final`);
        }
        setInterim("");
      } else if (processed.interimDisplay) {
        voiceTimingMark("first-interim");
        setInterim(processed.interimDisplay);
      }
    },
    [deliverTranscript],
  );

  const flushResultsBeforeStop = useCallback(
    (source: string, rec?: { results?: { length: number; item?(i: number): unknown } }) => {
      const target = rec ?? recognitionRef.current;
      if (!target?.results?.length) return;
      applyProcessedResults(target.results, source);
    },
    [applyProcessedResults],
  );

  const requestRecognitionStop = useCallback(
    (from: string, rec?: { stop?: () => void; results?: { length: number; item?(i: number): unknown } }) => {
      voiceDiag("request-stop", { from });
      const target = rec ?? recognitionRef.current;
      flushResultsBeforeStop(`pre-stop-${from}`, target ?? undefined);
      try {
        target?.stop?.();
      } catch {
        /* already stopped */
      }
    },
    [flushResultsBeforeStop],
  );

  const stop = useCallback(() => {
    userStoppingRef.current = true;
    autoStoppingRef.current = false;
    voiceDiag("user-stop");
    clearSilenceController();
    requestRecognitionStop("manual");
    setListening(false);
    releaseVoiceRecognitionSession(stop);
  }, [clearSilenceController, requestRecognitionStop]);

  useEffect(() => {
    return () => {
      userStoppingRef.current = true;
      sessionGenerationRef.current += 1;
      voiceDiag("unmount-abort");
      clearSilenceController();
      try {
        recognitionRef.current?.abort();
      } catch {
        /* ignore */
      }
      recognitionRef.current = null;
      releaseVoiceRecognitionSession(stop);
    };
  }, [stop, clearSilenceController]);

  const start = useCallback(async () => {
    const support = getSpeechSupportInfo();
    if (support.code !== "available") {
      onErrorRef.current?.(support.detail);
      return;
    }

    if (!SR) {
      onErrorRef.current?.("Voice input requires Chrome or Edge on desktop or Android.");
      return;
    }

    claimVoiceRecognitionSession(stop);

    const sessionGeneration = ++sessionGenerationRef.current;
    const isCurrentSession = () => sessionGenerationRef.current === sessionGeneration;

    userStoppingRef.current = false;
    autoStoppingRef.current = false;
    hasAnyFinalRef.current = false;
    deliveredFinalCountRef.current = 0;
    setInterim("");
    voiceTimingResetSession();
    clearSilenceController();

    const previousRecognition = recognitionRef.current;
    recognitionRef.current = null;
    try {
      previousRecognition?.abort();
    } catch {
      /* ignore */
    }

    const speechLocale = resolveSpeechRecognitionLocale(lang);
    const rec = new SR();
    rec.lang = speechLocale;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.continuous = true;

    const silenceController = createVoiceSilenceStopController((reason) => {
      if (!isCurrentSession() || userStoppingRef.current) return;
      autoStoppingRef.current = true;
      voiceDiag("auto-stop", { reason });
      if (reason === "max-duration") {
        onErrorRef.current?.(messageForVoiceAutoStop("max-duration"));
      }
      requestRecognitionStop(reason, rec);
      setListening(false);
    });
    silenceControllerRef.current = silenceController;
    silenceController.start();

    voiceDiag("start", { speechLocale, profileLang: lang, continuous: true });

    rec.onresult = (e: { resultIndex: number; results: { length: number; item?(i: number): unknown } }) => {
      if (!isCurrentSession()) return;
      silenceController.bumpActivity();
      applyProcessedResults(e.results, "onresult", e.resultIndex);
    };

    rec.onspeechstart = () => {
      if (!isCurrentSession()) return;
      silenceController.bumpActivity();
      voiceDiag("onspeechstart");
      setListening(true);
    };

    rec.onspeechend = () => {
      if (!isCurrentSession()) return;
      voiceDiag("onspeechend");
      silenceController.bumpActivity();
    };

    rec.onsoundend = () => {
      if (!isCurrentSession()) return;
      voiceDiag("onsoundend");
      silenceController.bumpActivity();
    };

    rec.onerror = (e: { error?: string }) => {
      if (!isCurrentSession()) return;
      const code = e.error ?? "";
      voiceDiag("onerror", { code, userStopping: userStoppingRef.current });
      clearSilenceController();
      setListening(false);
      setInterim("");

      if (code === "aborted") {
        userStoppingRef.current = false;
        autoStoppingRef.current = false;
        return;
      }

      if (userStoppingRef.current && (code === "no-speech" || code === "network")) {
        userStoppingRef.current = false;
        autoStoppingRef.current = false;
        return;
      }

      userStoppingRef.current = false;
      autoStoppingRef.current = false;

      if (code === "no-speech") {
        if (!hasAnyFinalRef.current) {
          const msg = messageForSpeechRecognitionError(code);
          if (msg) failSession(msg, "onerror-no-speech");
        }
        return;
      }

      const msg = messageForSpeechRecognitionError(code);
      if (msg) failSession(msg, `onerror-${code}`);
    };

    rec.onend = () => {
      if (!isCurrentSession()) {
        voiceDiag("onend-stale-ignored");
        return;
      }
      clearSilenceController();
      voiceDiag("onend-start", {
        hasAnyFinal: hasAnyFinalRef.current,
        userStopping: userStoppingRef.current,
        autoStopping: autoStoppingRef.current,
      });

      if (rec.results?.length) {
        applyProcessedResults(rec.results, "onend");
      }

      const userCancelled = userStoppingRef.current;
      if (!hasAnyFinalRef.current && !userCancelled) {
        failSession(NO_TRANSCRIPT_MESSAGE, "onend-empty");
      }

      setListening(false);
      setInterim("");
      userStoppingRef.current = false;
      autoStoppingRef.current = false;
      if (recognitionRef.current === rec) {
        recognitionRef.current = null;
      }
      voiceTimingLogSummary();
      voiceDiag("onend-complete", { hasAnyFinal: hasAnyFinalRef.current });
    };

    recognitionRef.current = rec;

    try {
      rec.start();
      voiceTimingMark("recognition-start");
      setListening(true);
      voiceDiag("listening");
    } catch (err) {
      clearSilenceController();
      setListening(false);
      recognitionRef.current = null;
      const message = err instanceof Error ? err.message : String(err);
      voiceDiag("start-failed", { message });
      if (/not-allowed|permission/i.test(message)) {
        failSession(
          "Microphone permission denied. Allow microphone access for this site, then tap the mic again.",
          "start-permission",
        );
      } else if (/already started/i.test(message)) {
        failSession(
          "Voice recognition is already running. Tap the mic again to stop, then retry.",
          "start-already-started",
        );
      } else {
        failSession(`Could not start voice recognition: ${message}`, "start-exception");
      }
    }
  }, [
    SR,
    lang,
    stop,
    deliverTranscript,
    failSession,
    clearSilenceController,
    requestRecognitionStop,
    applyProcessedResults,
  ]);

  return { listening, interim, supported, start, stop };
}
