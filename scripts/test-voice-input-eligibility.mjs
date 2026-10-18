/**
 * Unit checks for voice search helpers.
 * Run from repo root: npm exec --prefix scripts tsx ../scripts/test-voice-input-eligibility.mjs
 */
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
globalThis.document = dom.window.document;
globalThis.HTMLInputElement = dom.window.HTMLInputElement;
globalThis.HTMLTextAreaElement = dom.window.HTMLTextAreaElement;
globalThis.Event = dom.window.Event;
globalThis.InputEvent = dom.window.InputEvent;

import { isVoiceInputEligible } from "../artifacts/jewelry-shop/src/lib/voiceInputEligibility.ts";
import { resolveSpeechRecognitionLocale, speechLocaleForLang } from "../artifacts/jewelry-shop/src/lib/speechLocale.ts";
import { messageForSpeechRecognitionError } from "../artifacts/jewelry-shop/src/lib/voiceRecognitionErrors.ts";
import {
  bestTranscriptFromResult,
  harvestFinalSpeechResults,
  harvestSpeechResults,
  primaryTranscriptFromResult,
  processSpeechResultList,
} from "../artifacts/jewelry-shop/src/lib/voiceRecognitionTranscripts.ts";
import {
  createVoiceSilenceStopController,
  messageForVoiceAutoStop,
  VOICE_SILENCE_AFTER_MS,
} from "../artifacts/jewelry-shop/src/lib/voiceRecognitionSilence.ts";
import {
  decideSpeechRecognitionEndAction,
  interimCommitOnSessionEnd,
} from "../artifacts/jewelry-shop/src/lib/voiceRecognitionSessionPolicy.ts";
import { insertTextAtField } from "../artifacts/jewelry-shop/src/lib/insertTextAtField.ts";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const checks = [];

function check(name, ok) {
  checks.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
}

function mockInput(attrs = {}) {
  const el = document.createElement("input");
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "type") el.type = v;
    else el.setAttribute(k, String(v));
  }
  return el;
}

check("speech en-IN", speechLocaleForLang("en") === "en-IN");
check("speech gu-IN", speechLocaleForLang("gu") === "gu-IN");
check("speech hi-IN", speechLocaleForLang("hi") === "hi-IN");
check("resolve locale en", resolveSpeechRecognitionLocale("en") === "en-IN");
check("resolve locale gu", resolveSpeechRecognitionLocale("gu") === "gu-IN");
check("resolve locale hi", resolveSpeechRecognitionLocale("hi") === "hi-IN");

check("text input eligible", isVoiceInputEligible(mockInput({ type: "text" })));
check("password blocked", !isVoiceInputEligible(mockInput({ type: "password" })));

const networkMsg = messageForSpeechRecognitionError("network");
check(
  "network message not generic internet only",
  networkMsg.includes("speech recognition service") && !networkMsg.match(/^Voice recognition needs an internet connection\.$/),
);
check("aborted silent", messageForSpeechRecognitionError("aborted") === null);
check("not-allowed message", messageForSpeechRecognitionError("not-allowed")?.includes("Microphone"));

const mockResults = {
  length: 2,
  item(i) {
    if (i === 0) return { isFinal: false, length: 1, item: () => ({ transcript: "hello" }) };
    return { isFinal: true, length: 1, item: () => ({ transcript: " world" }) };
  },
};
const harvested = harvestSpeechResults(mockResults);
check(
  "harvest final and interim",
  harvested.finalText === "world" && harvested.interimText === "hello",
);

check(
  "primary alternative is index 0",
  primaryTranscriptFromResult({
    length: 2,
    item(j) {
      return j === 0 ? { transcript: "ring", confidence: 0.2 } : { transcript: "Ring", confidence: 0.9 };
    },
  }) === "ring",
);
check(
  "bestTranscript alias matches primary",
  bestTranscriptFromResult({
    length: 1,
    item: () => ({ transcript: "bangle" }),
  }) === "bangle",
);

check(
  "harvest final only helper",
  harvestFinalSpeechResults(mockResults) === "world",
);

const twoPhaseResults = {
  length: 2,
  item(i) {
    if (i === 0) return { isFinal: true, length: 1, item: () => ({ transcript: "hello" }) };
    return { isFinal: false, length: 1, item: () => ({ transcript: "world" }) };
  },
};
let deliveryState = { deliveredFinalCount: 0 };
const phase1 = processSpeechResultList(twoPhaseResults, deliveryState);
deliveryState = { deliveredFinalCount: phase1.deliveredFinalCount };
check("incremental final phase1", phase1.newFinalSegments.join(" ") === "hello" && phase1.interimDisplay === "world");
const phase2 = processSpeechResultList(twoPhaseResults, deliveryState);
check(
  "no duplicate final on interim tick",
  phase2.newFinalSegments.length === 0 && phase2.interimDisplay === "world",
);

const twoFinalSlots = {
  length: 2,
  item(i) {
    return {
      isFinal: true,
      length: 1,
      item: () => ({ transcript: i === 0 ? "gold" : "ring" }),
    };
  },
};
const bothFinals = processSpeechResultList(twoFinalSlots, { deliveredFinalCount: 0 });
check(
  "multiple final slots in order",
  bothFinals.newFinalSegments.join(" ") === "gold ring" && bothFinals.deliveredFinalCount === 2,
);

const cumulativeSlots = {
  length: 2,
  item(i) {
    return {
      isFinal: true,
      length: 1,
      item: () => ({ transcript: i === 0 ? "hello" : "hello world" }),
    };
  },
};
const cumulative = processSpeechResultList(cumulativeSlots, { deliveredFinalCount: 0 });
check(
  "cumulative finals dedupe prefix",
  cumulative.newFinalSegments.join(" ") === "hello world" && cumulative.deliveredFinalCount === 2,
);

const delivered = [];
const immediate = processSpeechResultList(twoPhaseResults, { deliveredFinalCount: 0 });
for (const seg of immediate.newFinalSegments) {
  delivered.push(seg);
}
check("final chunks available on first process pass", delivered.join(" ") === "hello");

let deliveryState2 = { deliveredFinalCount: immediate.deliveredFinalCount };
const secondPass = processSpeechResultList(twoPhaseResults, deliveryState2);
check("second pass adds no duplicate finals", secondPass.newFinalSegments.length === 0);

function collectDeliveriesAcrossPasses(results, passLabels) {
  let state = { deliveredFinalCount: 0 };
  const segments = [];
  for (const _label of passLabels) {
    const processed = processSpeechResultList(results, state);
    state = { deliveredFinalCount: processed.deliveredFinalCount };
    segments.push(...processed.newFinalSegments);
  }
  return segments;
}

const triplePass = collectDeliveriesAcrossPasses(twoFinalSlots, ["onresult", "pre-stop", "onend"]);
check(
  "flush and onend never duplicate finals",
  triplePass.join(" ") === "gold ring" && triplePass.length === 2,
);

const sessionOne = processSpeechResultList(twoPhaseResults, { deliveredFinalCount: 0 });
check("session one delivers once", sessionOne.newFinalSegments.join(" ") === "hello");

const repeatPhrase = {
  length: 1,
  item: () => ({
    isFinal: true,
    length: 1,
    item: () => ({ transcript: "bangle" }),
  }),
};
const firstUtterance = processSpeechResultList(repeatPhrase, { deliveredFinalCount: 0 });
const secondUtterance = processSpeechResultList(repeatPhrase, { deliveredFinalCount: 0 });
check(
  "intentional repeat in a new session delivers again",
  firstUtterance.newFinalSegments[0] === "bangle" && secondUtterance.newFinalSegments[0] === "bangle",
);

check("inactivity timeout is 10 seconds", VOICE_SILENCE_AFTER_MS === 10_000);
check("max-duration message mentions limit", messageForVoiceAutoStop("max-duration").includes("120"));

let autoStopReason = null;
const pending = [];
const fakeClock = {
  setTimeout(fn, ms) {
    const id = pending.length + 1;
    pending.push({
      id,
      ms,
      fn: () => {
        const idx = pending.findIndex((p) => p.id === id);
        if (idx >= 0) pending.splice(idx, 1);
        fn();
      },
    });
    return id;
  },
  clearTimeout(id) {
    const idx = pending.findIndex((p) => p.id === id);
    if (idx >= 0) pending.splice(idx, 1);
  },
};
const silenceCtrl = createVoiceSilenceStopController((r) => {
  autoStopReason = r;
}, { silenceMs: 500, speechEndGraceMs: 200, maxMs: 10_000, clock: fakeClock });

silenceCtrl.start();
check("silence timer scheduled on start", pending.some((p) => p.ms === 500));
silenceCtrl.bumpActivity();
check("bump reschedules silence", pending.filter((p) => p.ms === 500).length === 1);
silenceCtrl.scheduleSpeechEndGrace();
check("speech-end keeps full silence window", pending.some((p) => p.ms === 500) && !pending.some((p) => p.ms === 200));
silenceCtrl.bumpActivity();
check("activity under silence window does not stop", autoStopReason === null);
const silenceJob = pending.find((p) => p.ms === 500);
silenceJob.fn();
check("silence window triggers stop", autoStopReason === "silence");
silenceCtrl.clear();
check("clear removes pending timers", pending.length === 0);

autoStopReason = null;
pending.length = 0;
const longPauseCtrl = createVoiceSilenceStopController((r) => {
  autoStopReason = r;
}, { silenceMs: 10_000, maxMs: 600_000, clock: fakeClock });
longPauseCtrl.start();
check("10s pause timer on start", pending.some((p) => p.ms === 10_000));
longPauseCtrl.bumpActivity();
check("bump resets 10s without stopping early", autoStopReason === null && pending.some((p) => p.ms === 10_000));
const longJob = pending.find((p) => p.ms === 10_000);
longJob.fn();
check("10s inactivity auto-stops", autoStopReason === "silence");
longPauseCtrl.clear();

const input = document.createElement("input");
input.value = "abc";
input.setSelectionRange(3, 3);
let inputEvents = 0;
input.addEventListener("input", () => {
  inputEvents += 1;
});
check("insert at caret", insertTextAtField(input, " xyz") === true);
check("insert updates value", input.value === "abc xyz");
check("insert dispatches input", inputEvents >= 1);

inputEvents = 0;
insertTextAtField(input, "!", { dispatchInputEvents: false });
check("voice path skips duplicate native input events", inputEvents === 0 && input.value.endsWith("!"));

const inputPreserved = document.createElement("input");
inputPreserved.value = "typed by user";
insertTextAtField(inputPreserved, " more", { dispatchInputEvents: false });
check(
  "insert never clears prior user text",
  inputPreserved.value === "typed by user more",
);

check(
  "restart after browser onend while still listening",
  decideSpeechRecognitionEndAction({
    wantListening: true,
    userStopping: false,
    autoStopping: false,
    restartCount: 0,
  }) === "restart",
);
check(
  "finish when user stopped",
  decideSpeechRecognitionEndAction({
    wantListening: false,
    userStopping: true,
    autoStopping: false,
    restartCount: 2,
  }) === "finish",
);
check(
  "finish on silence auto-stop",
  decideSpeechRecognitionEndAction({
    wantListening: false,
    userStopping: false,
    autoStopping: true,
    restartCount: 1,
  }) === "finish",
);
check(
  "finish after restart ceiling",
  decideSpeechRecognitionEndAction({
    wantListening: true,
    userStopping: false,
    autoStopping: false,
    restartCount: 40,
    maxRestarts: 40,
  }) === "finish",
);

check(
  "commit interim when no finals yet",
  interimCommitOnSessionEnd("gold ring", "") === "gold ring",
);
check(
  "interim commit skips exact duplicate of delivered",
  interimCommitOnSessionEnd("gold ring", "gold ring") === null,
);
check(
  "interim commit takes only new suffix after delivered",
  interimCommitOnSessionEnd("gold ring pendant", "gold ring") === "pendant",
);
check(
  "interim commit ignores shorter correction of delivered",
  interimCommitOnSessionEnd("gold", "gold ring") === null,
);
check("empty interim commits nothing", interimCommitOnSessionEnd("  ", "hello") === null);

const voiceHookPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../artifacts/jewelry-shop/src/hooks/useVoiceSearch.ts",
);
const voiceHookSrc = readFileSync(voiceHookPath, "utf8");
check(
  "hook re-arms after browser onend",
  voiceHookSrc.includes("decideSpeechRecognitionEndAction") &&
    voiceHookSrc.includes('action === "restart"') &&
    voiceHookSrc.includes("interimCommitOnSessionEnd"),
);
check(
  "hook does not claim unbroken continuous API",
  voiceHookSrc.includes("browsers still end sessions") ||
    voiceHookSrc.includes("re-arm"),
);

const failed = checks.filter((c) => !c.ok).length;
console.log(`\nVoice helpers: ${checks.length - failed}/${checks.length} passed`);
process.exit(failed ? 1 : 0);
