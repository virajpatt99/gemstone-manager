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
import {
  decideSpeechRecognitionEndAction,
  interimCommitOnSessionEnd,
} from "@/lib/voiceRecognitionSessionPolicy";

interface UseVoiceSearchOptions {
  lang: Language;
  onResult: (text: string) => void;
  onError?: (msg: string) => void;
}

const NO_TRANSCRIPT_MESSAGE =
  "No speech was recognized. Check Profile language matches how you speak, then try again in a quiet place.";

/** Delay before re-arming after the browser ends a continuous session. */
const RESTART_DELAY_MS = 120;

export function useVoiceSearch({ lang, onResult, onError }: UseVoiceSearchOptions) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const silenceControllerRef = useRef<VoiceSilenceStopController | null>(null);
  const deliveredFinalCountRef = useRef(0);
  const deliveredJoinedRef = useRef("");
  const lastInterimRef = useRef("");
  const hasAnyFinalRef = useRef(false);
  const userStoppingRef = useRef(false);
  const autoStoppingRef = useRef(false);
  /** True from Start until user/auto/error ends the mic session (survives browser onend). */
  const wantListeningRef = useRef(false);
  /** Suppress empty-transcript toast after an intentional user stop. */
  const endedByUserRef = useRef(false);
  const sessionFinishedRef = useRef(false);
  const startingRef = useRef(false);
  const restartCountRef = useRef(0);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionGenerationRef = useRef(0);
  const onResultRef = useRef(onResult);
  const onErrorRef = useRef(onError);
  const armRecognitionRef = useRef<(opts: { isRestart: boolean }) => void>(() => {});
  const stopRef = useRef<() => void>(() => {});

  onResultRef.current = onResult;
  onErrorRef.current = onError;

  const SR = typeof window !== "undefined" ? getSpeechRecognitionConstructor() : null;
  const supported =
    typeof window !== "undefined" && getSpeechSupportInfo().code === "available";

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current != null) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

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
    deliveredJoinedRef.current = deliveredJoinedRef.current
      ? `${deliveredJoinedRef.current} ${text}`
      : text;
    voiceTimingMark("first-final-deliver");
    voiceDiag("deliver", { source, length: text.length });
    onResultRef.current(text);
    return true;
  }, []);

  const failSession = useCallback((message: string, source: string) => {
    voiceDiag("fail", { source, message });
    onErrorRef.current?.(message);
  }, []);

  const commitPendingInterim = useCallback(
    (source: string) => {
      const leftover = interimCommitOnSessionEnd(
        lastInterimRef.current,
        deliveredJoinedRef.current,
      );
      lastInterimRef.current = "";
      setInterim("");
      if (leftover) {
        deliverTranscript(leftover, source);
      }
    },
    [deliverTranscript],
  );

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
        lastInterimRef.current = "";
        setInterim("");
      } else if (processed.interimDisplay) {
        voiceTimingMark("first-interim");
        lastInterimRef.current = processed.interimDisplay;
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

  const finishListeningSession = useCallback(
    (source: string, opts?: { showEmptyError?: boolean }) => {
      if (sessionFinishedRef.current) {
        voiceDiag("finish-already-done", { source });
        return;
      }
      sessionFinishedRef.current = true;
      clearRestartTimer();
      wantListeningRef.current = false;
      clearSilenceController();
      commitPendingInterim(`interim-${source}`);
      startingRef.current = false;
      setListening(false);
      setInterim("");
      lastInterimRef.current = "";
      userStoppingRef.current = false;
      autoStoppingRef.current = false;
      if (opts?.showEmptyError && !hasAnyFinalRef.current && !endedByUserRef.current) {
        failSession(NO_TRANSCRIPT_MESSAGE, `${source}-empty`);
      }
      voiceTimingLogSummary();
      voiceDiag("session-finished", { source, hasAnyFinal: hasAnyFinalRef.current });
      releaseVoiceRecognitionSession(stopRef.current);
    },
    [clearRestartTimer, clearSilenceController, commitPendingInterim, failSession],
  );

  const stop = useCallback(() => {
    endedByUserRef.current = true;
    userStoppingRef.current = true;
    autoStoppingRef.current = false;
    wantListeningRef.current = false;
    voiceDiag("user-stop");
    clearRestartTimer();
    clearSilenceController();
    flushResultsBeforeStop("pre-stop-manual");
    commitPendingInterim("interim-manual-stop");
    requestRecognitionStop("manual");
    startingRef.current = false;
    setListening(false);
    setInterim("");
    lastInterimRef.current = "";
    // Mark finished so onend does not toast / double-release.
    sessionFinishedRef.current = true;
    userStoppingRef.current = false;
    releaseVoiceRecognitionSession(stop);
  }, [
    clearRestartTimer,
    clearSilenceController,
    flushResultsBeforeStop,
    commitPendingInterim,
    requestRecognitionStop,
  ]);

  stopRef.current = stop;

  useEffect(() => {
    return () => {
      endedByUserRef.current = true;
      userStoppingRef.current = true;
      wantListeningRef.current = false;
      sessionGenerationRef.current += 1;
      voiceDiag("unmount-abort");
      clearRestartTimer();
      clearSilenceController();
      try {
        recognitionRef.current?.abort();
      } catch {
        /* ignore */
      }
      recognitionRef.current = null;
      releaseVoiceRecognitionSession(stop);
    };
  }, [stop, clearSilenceController, clearRestartTimer]);

  const armRecognition = useCallback(
    (opts: { isRestart: boolean }) => {
      if (!wantListeningRef.current || userStoppingRef.current || autoStoppingRef.current) {
        return;
      }
      const support = getSpeechSupportInfo();
      if (support.code !== "available" || !SR) {
        finishListeningSession("arm-unsupported", { showEmptyError: false });
        if (support.code !== "available") {
          onErrorRef.current?.(support.detail);
        }
        return;
      }

      const sessionGeneration = sessionGenerationRef.current;
      const isCurrentSession = () =>
        sessionGenerationRef.current === sessionGeneration && wantListeningRef.current;

      if (!opts.isRestart) {
        deliveredFinalCountRef.current = 0;
        deliveredJoinedRef.current = "";
        lastInterimRef.current = "";
        hasAnyFinalRef.current = false;
        restartCountRef.current = 0;
      } else {
        // New browser result list after re-arm — do not re-emit prior finals.
        deliveredFinalCountRef.current = 0;
        restartCountRef.current += 1;
      }

      const previousRecognition = recognitionRef.current;
      recognitionRef.current = null;
      try {
        // Detach handlers before abort so a stale onend cannot schedule a second re-arm.
        if (previousRecognition) {
          previousRecognition.onresult = null;
          previousRecognition.onerror = null;
          previousRecognition.onend = null;
          previousRecognition.onspeechstart = null;
          previousRecognition.onspeechend = null;
          previousRecognition.onsoundend = null;
          previousRecognition.abort();
        }
      } catch {
        /* ignore */
      }

      const speechLocale = resolveSpeechRecognitionLocale(lang);
      const rec = new SR();
      rec.lang = speechLocale;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      // Best-effort: browsers still end sessions; we re-arm in onend when allowed.
      rec.continuous = true;

      if (!opts.isRestart) {
        clearSilenceController();
        const silenceController = createVoiceSilenceStopController((reason) => {
          if (sessionGenerationRef.current !== sessionGeneration) return;
          if (userStoppingRef.current || sessionFinishedRef.current) return;
          autoStoppingRef.current = true;
          wantListeningRef.current = false;
          voiceDiag("auto-stop", { reason });
          if (reason === "max-duration") {
            onErrorRef.current?.(messageForVoiceAutoStop("max-duration"));
          }
          clearRestartTimer();
          requestRecognitionStop(reason, rec);
          // onend completes finishListeningSession once
        });
        silenceControllerRef.current = silenceController;
        silenceController.start();
      }

      voiceDiag(opts.isRestart ? "restart" : "start", {
        speechLocale,
        profileLang: lang,
        continuous: true,
        restartCount: restartCountRef.current,
      });

      rec.onresult = (e: {
        resultIndex: number;
        results: { length: number; item?(i: number): unknown };
      }) => {
        if (!isCurrentSession()) return;
        silenceControllerRef.current?.bumpActivity();
        applyProcessedResults(
          e.results,
          opts.isRestart ? "onresult-restart" : "onresult",
          e.resultIndex,
        );
      };

      rec.onspeechstart = () => {
        if (!isCurrentSession()) return;
        silenceControllerRef.current?.bumpActivity();
        voiceDiag("onspeechstart");
        setListening(true);
      };

      rec.onspeechend = () => {
        if (!isCurrentSession()) return;
        voiceDiag("onspeechend");
        silenceControllerRef.current?.bumpActivity();
      };

      rec.onsoundend = () => {
        if (!isCurrentSession()) return;
        voiceDiag("onsoundend");
        silenceControllerRef.current?.bumpActivity();
      };

      rec.onerror = (e: { error?: string }) => {
        if (sessionGenerationRef.current !== sessionGeneration) return;
        const code = e.error ?? "";
        voiceDiag("onerror", {
          code,
          userStopping: userStoppingRef.current,
          wantListening: wantListeningRef.current,
        });

        if (code === "aborted") {
          return;
        }

        // no-speech commonly precedes onend; keep re-arming while still listening.
        if (code === "no-speech") {
          return;
        }

        if (userStoppingRef.current && code === "network") {
          return;
        }

        wantListeningRef.current = false;
        clearRestartTimer();
        clearSilenceController();
        startingRef.current = false;
        setListening(false);
        setInterim("");
        lastInterimRef.current = "";
        userStoppingRef.current = false;
        autoStoppingRef.current = false;
        sessionFinishedRef.current = true;

        const msg = messageForSpeechRecognitionError(code);
        if (msg) failSession(msg, `onerror-${code}`);
        releaseVoiceRecognitionSession(stopRef.current);
      };

      rec.onend = () => {
        if (sessionGenerationRef.current !== sessionGeneration) {
          voiceDiag("onend-stale-ignored");
          return;
        }

        if (rec.results?.length) {
          applyProcessedResults(rec.results, "onend");
        }

        if (sessionFinishedRef.current) {
          voiceDiag("onend-after-finished");
          if (recognitionRef.current === rec) recognitionRef.current = null;
          return;
        }

        const action = decideSpeechRecognitionEndAction({
          wantListening: wantListeningRef.current,
          userStopping: userStoppingRef.current,
          autoStopping: autoStoppingRef.current,
          restartCount: restartCountRef.current,
        });

        voiceDiag("onend", {
          action,
          hasAnyFinal: hasAnyFinalRef.current,
          restartCount: restartCountRef.current,
        });

        if (recognitionRef.current === rec) {
          recognitionRef.current = null;
        }

        if (action === "restart") {
          clearRestartTimer();
          restartTimerRef.current = setTimeout(() => {
            restartTimerRef.current = null;
            if (!wantListeningRef.current || userStoppingRef.current || autoStoppingRef.current) {
              return;
            }
            startingRef.current = true;
            try {
              armRecognitionRef.current({ isRestart: true });
            } catch (err) {
              startingRef.current = false;
              const message = err instanceof Error ? err.message : String(err);
              voiceDiag("restart-failed", { message });
              finishListeningSession("restart-failed", {
                showEmptyError: !hasAnyFinalRef.current,
              });
            }
          }, RESTART_DELAY_MS);
          return;
        }

        finishListeningSession("onend", {
          showEmptyError: !endedByUserRef.current && !hasAnyFinalRef.current,
        });
      };

      recognitionRef.current = rec;

      try {
        rec.start();
        voiceTimingMark(opts.isRestart ? "recognition-restart" : "recognition-start");
        startingRef.current = false;
        setListening(true);
        voiceDiag("listening", { isRestart: opts.isRestart });
      } catch (err) {
        startingRef.current = false;
        setListening(false);
        recognitionRef.current = null;
        const message = err instanceof Error ? err.message : String(err);
        voiceDiag(opts.isRestart ? "restart-start-failed" : "start-failed", { message });

        if (opts.isRestart && /already started/i.test(message)) {
          clearRestartTimer();
          restartTimerRef.current = setTimeout(() => {
            restartTimerRef.current = null;
            if (wantListeningRef.current) {
              armRecognitionRef.current({ isRestart: true });
            }
          }, RESTART_DELAY_MS * 2);
          return;
        }

        wantListeningRef.current = false;
        clearSilenceController();
        sessionFinishedRef.current = true;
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
        releaseVoiceRecognitionSession(stopRef.current);
      }
    },
    [
      SR,
      lang,
      applyProcessedResults,
      clearSilenceController,
      clearRestartTimer,
      failSession,
      finishListeningSession,
      requestRecognitionStop,
    ],
  );

  armRecognitionRef.current = armRecognition;

  const start = useCallback(async () => {
    if (startingRef.current || listening || wantListeningRef.current) {
      return;
    }
    const support = getSpeechSupportInfo();
    if (support.code !== "available") {
      onErrorRef.current?.(support.detail);
      return;
    }

    if (!SR) {
      onErrorRef.current?.("Voice input requires Chrome or Edge on desktop or Android.");
      return;
    }

    startingRef.current = true;
    claimVoiceRecognitionSession(stop);

    sessionGenerationRef.current += 1;
    userStoppingRef.current = false;
    autoStoppingRef.current = false;
    endedByUserRef.current = false;
    sessionFinishedRef.current = false;
    wantListeningRef.current = true;
    setInterim("");
    voiceTimingResetSession();
    clearRestartTimer();

    armRecognition({ isRestart: false });
  }, [SR, listening, stop, armRecognition, clearRestartTimer]);

  return { listening, interim, supported, start, stop };
}
