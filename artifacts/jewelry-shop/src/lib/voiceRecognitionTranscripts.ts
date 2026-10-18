type ResultLike = {
  isFinal?: boolean;
  length?: number;
  item?(j: number): { transcript?: string; confidence?: number };
  0?: { transcript?: string; confidence?: number };
};

/** Chrome’s default hypothesis (alternative 0). Avoid picking higher-confidence alts — scores are often unreliable. */
export function primaryTranscriptFromResult(result: ResultLike | undefined): string {
  if (!result) return "";
  const alt = typeof result.item === "function" ? result.item(0) : result[0];
  return (alt?.transcript ?? "").trim();
}

/** @deprecated Use primaryTranscriptFromResult — kept for tests comparing behaviour. */
export function bestTranscriptFromResult(result: ResultLike | undefined): string {
  return primaryTranscriptFromResult(result);
}

/** Read final/interim text from a Web Speech API result list (Chrome/Edge). */
export function harvestSpeechResults(
  results: { length: number; item?(i: number): unknown } | null | undefined,
): { finalText: string; interimText: string; combined: string } {
  let finalText = "";
  let interimText = "";
  if (!results || typeof results.length !== "number") {
    return { finalText: "", interimText: "", combined: "" };
  }

  for (let i = 0; i < results.length; i++) {
    const result = (typeof results.item === "function" ? results.item(i) : (results as Record<number, unknown>)[i]) as
      | ResultLike
      | undefined;
    if (!result) continue;

    const piece = primaryTranscriptFromResult(result);
    if (!piece) continue;

    if (result.isFinal) {
      finalText += (finalText ? " " : "") + piece;
    } else {
      interimText += (interimText ? " " : "") + piece;
    }
  }

  finalText = finalText.trim();
  interimText = interimText.trim();
  const combined = (finalText || interimText).trim();
  return { finalText, interimText, combined };
}

/** Final-only text for end-of-session harvest (avoids committing interim). */
export function harvestFinalSpeechResults(
  results: { length: number; item?(i: number): unknown } | null | undefined,
): string {
  return harvestSpeechResults(results).finalText;
}

function getResultAt(
  results: { length: number; item?(i: number): unknown },
  index: number,
): ResultLike | undefined {
  return (typeof results.item === "function"
    ? results.item(index)
    : (results as Record<number, unknown>)[index]) as ResultLike | undefined;
}

export type SpeechResultDeliveryState = {
  /** Count of leading result indices whose finals were already delivered. */
  deliveredFinalCount: number;
};

export type ProcessSpeechResultsOutput = {
  newFinalSegments: string[];
  interimDisplay: string;
  deliveredFinalCount: number;
  resultSlotCount: number;
};

/**
 * Incrementally deliver finals (one segment per newly finalized result slot).
 * Never re-emits earlier finals — fixes duplicate/truncated commits from `full.finalText` fallback.
 */
export function processSpeechResultList(
  results: { length: number; item?(i: number): unknown } | null | undefined,
  state: SpeechResultDeliveryState,
): ProcessSpeechResultsOutput {
  const empty: ProcessSpeechResultsOutput = {
    newFinalSegments: [],
    interimDisplay: "",
    deliveredFinalCount: state.deliveredFinalCount,
    resultSlotCount: 0,
  };
  if (!results || typeof results.length !== "number" || results.length === 0) {
    return empty;
  }

  const newFinalSegments: string[] = [];
  let deliveredFinalCount = state.deliveredFinalCount;
  /** Concatenation of finals already accepted this session (for cumulative-slot dedupe). */
  let deliveredJoined = "";
  for (let i = 0; i < deliveredFinalCount; i++) {
    const prior = primaryTranscriptFromResult(getResultAt(results, i));
    if (prior) deliveredJoined = deliveredJoined ? `${deliveredJoined} ${prior}` : prior;
  }

  for (let i = deliveredFinalCount; i < results.length; i++) {
    const result = getResultAt(results, i);
    if (!result?.isFinal) {
      break;
    }
    let text = primaryTranscriptFromResult(result);
    if (text) {
      // Chrome sometimes emits cumulative finals ("hello" then "hello world").
      const prevNorm = deliveredJoined.trim().toLowerCase();
      const nextNorm = text.trim().toLowerCase();
      if (prevNorm && nextNorm.startsWith(prevNorm)) {
        text = text.trim().slice(deliveredJoined.trim().length).trim();
      } else if (prevNorm && prevNorm.startsWith(nextNorm) && nextNorm.length < prevNorm.length) {
        // Correction that shrinks prior text — skip duplicate shorter slot.
        text = "";
      }
      if (text) {
        newFinalSegments.push(text);
        deliveredJoined = deliveredJoined ? `${deliveredJoined} ${text}` : text;
      }
    }
    deliveredFinalCount = i + 1;
  }

  let interimDisplay = "";
  for (let i = results.length - 1; i >= deliveredFinalCount; i--) {
    const result = getResultAt(results, i);
    if (result && !result.isFinal) {
      interimDisplay = primaryTranscriptFromResult(result);
      break;
    }
  }

  return {
    newFinalSegments,
    interimDisplay,
    deliveredFinalCount,
    resultSlotCount: results.length,
  };
}
