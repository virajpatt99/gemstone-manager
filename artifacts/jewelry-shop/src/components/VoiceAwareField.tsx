import * as React from "react";
import { flushSync } from "react-dom";
import { Mic } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLang } from "@/contexts/LangContext";
import { useToast } from "@/hooks/use-toast";
import { useVoiceSearch } from "@/hooks/useVoiceSearch";
import { insertTextAtField } from "@/lib/insertTextAtField";
import {
  isVoiceEligibleFromInputProps,
  isVoiceEligibleTextareaProps,
} from "@/lib/voiceInputEligibility";
import { getSpeechSupportInfo } from "@/lib/speechRecognitionSupport";
import { voiceDiag } from "@/lib/voiceRecognitionDiagnostics";
import { voiceTimingMark } from "@/lib/voiceRecognitionTimings";

function useFieldVoice(
  inputRef: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>,
  onChange?: React.ChangeEventHandler<HTMLInputElement | HTMLTextAreaElement>,
) {
  const { lang, t } = useLang();
  const { toast } = useToast();

  const { listening, interim, start, stop, supported } = useVoiceSearch({
    lang,
    onResult: (text) => {
      const el = inputRef.current;
      if (!el || !text.trim()) return;
      el.focus();
      const trimmed = text.trim();
      const startPos = el.selectionStart ?? el.value.length;
      const needsSpace = startPos > 0 && !/\s/.test(el.value.charAt(startPos - 1));
      const insert = (needsSpace ? " " : "") + trimmed;
      const before = el.value;
      const ok = insertTextAtField(el, insert, { dispatchInputEvents: false });
      if (onChange) {
        flushSync(() => {
          onChange({
            target: el,
            currentTarget: el,
          } as React.ChangeEvent<HTMLInputElement>);
        });
      }
      voiceTimingMark("react-input-updated");
      if (!ok || el.value === before) {
        toast({
          title: "Voice text could not be inserted into this field.",
          description: "Try tapping the field first, then use the mic again.",
          variant: "destructive",
        });
      }
    },
    onError: (msg) => toast({ title: msg, variant: "destructive" }),
  });

  const onMicPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    inputRef.current?.focus();
  };

  const onMicClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (listening) {
      stop();
      return;
    }
    const support = getSpeechSupportInfo();
    if (support.code !== "available") {
      toast({
        title: support.code === "insecure-context" ? support.detail : t("voiceNotSupported"),
        description: support.code === "insecure-context" ? undefined : support.detail,
        variant: "destructive",
      });
      return;
    }
    if (!supported) {
      toast({ title: t("voiceNotSupported"), variant: "destructive" });
      return;
    }
    voiceDiag("mic-click-start");
    inputRef.current?.focus();
    start();
  };

  return { listening, interim, onMicClick, onMicPointerDown };
}

function VoiceInterimHint({
  listening,
  interim,
  listeningLabel,
}: {
  listening: boolean;
  interim: string;
  listeningLabel: string;
}) {
  if (!listening && !interim) return null;
  const showInterim = interim.trim().length > 0;
  return (
    <p
      className="mt-1 truncate text-xs leading-snug text-muted-foreground"
      aria-live="polite"
      aria-atomic="true"
    >
      {showInterim ? (
        <>
          <span className="text-primary/90 font-medium">{interim}</span>
          <span className="opacity-70"> — …</span>
        </>
      ) : (
        <span className="italic opacity-80">{listeningLabel}</span>
      )}
    </p>
  );
}

function InFieldMic({
  listening,
  onMicClick,
  onMicPointerDown,
  label,
}: {
  listening: boolean;
  onMicClick: (e: React.MouseEvent) => void;
  onMicPointerDown: (e: React.PointerEvent) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      aria-pressed={listening}
      onPointerDown={onMicPointerDown}
      onClick={onMicClick}
      className={cn(
        "absolute right-2 top-1/2 z-[2] -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full transition-colors",
        listening
          ? "text-destructive bg-destructive/10"
          : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
      )}
    >
      <Mic size={18} strokeWidth={2} className={listening ? "animate-pulse" : undefined} />
    </button>
  );
}

const VoiceAwareInputWithMic = React.forwardRef<
  HTMLInputElement,
  React.ComponentProps<"input">
>(function VoiceAwareInputWithMic({ className, type, onChange, ...props }, ref) {
  const innerRef = React.useRef<HTMLInputElement>(null);
  React.useImperativeHandle(ref, () => innerRef.current as HTMLInputElement);
  const { t } = useLang();
  const voice = useFieldVoice(innerRef, onChange);

  return (
    <div className="w-full min-w-0 voice-aware-field">
      <div className="relative w-full min-w-0">
        <input type={type} className={cn(className, "pr-10")} ref={innerRef} onChange={onChange} {...props} />
        <InFieldMic
          listening={voice.listening}
          onMicClick={voice.onMicClick}
          onMicPointerDown={voice.onMicPointerDown}
          label={voice.listening ? t("stopListening") : t("tapMicSpeak")}
        />
      </div>
      <VoiceInterimHint listening={voice.listening} interim={voice.interim} listeningLabel={t("listening")} />
    </div>
  );
});
VoiceAwareInputWithMic.displayName = "VoiceAwareInputWithMic";

/** Drop-in `<input>` with Google-style in-field mic (Profile language for speech). */
export const VoiceAwareInput = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  function VoiceAwareInput({ className, type, ...props }, ref) {
    const eligible = isVoiceEligibleFromInputProps({ type, className, ...props });
    if (!eligible) {
      return <input type={type} className={className} ref={ref} {...props} />;
    }
    return <VoiceAwareInputWithMic className={className} type={type} ref={ref} {...props} />;
  },
);
VoiceAwareInput.displayName = "VoiceAwareInput";

const VoiceAwareTextareaWithMic = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(function VoiceAwareTextareaWithMic({ className, onChange, ...props }, ref) {
  const innerRef = React.useRef<HTMLTextAreaElement>(null);
  React.useImperativeHandle(ref, () => innerRef.current as HTMLTextAreaElement);
  const { t } = useLang();
  const voice = useFieldVoice(innerRef, onChange);

  return (
    <div className="w-full min-w-0 voice-aware-field">
      <div className="relative w-full min-w-0">
        <textarea className={cn(className, "pr-10")} ref={innerRef} onChange={onChange} {...props} />
        <button
          type="button"
          tabIndex={-1}
          aria-label={voice.listening ? t("stopListening") : t("tapMicSpeak")}
          aria-pressed={voice.listening}
          onPointerDown={voice.onMicPointerDown}
          onClick={voice.onMicClick}
          className={cn(
            "absolute right-2 top-2 z-[2] flex h-8 w-8 items-center justify-center rounded-full transition-colors",
            voice.listening
              ? "text-destructive bg-destructive/10"
              : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
          )}
        >
          <Mic size={18} strokeWidth={2} className={voice.listening ? "animate-pulse" : undefined} />
        </button>
      </div>
      <VoiceInterimHint listening={voice.listening} interim={voice.interim} listeningLabel={t("listening")} />
    </div>
  );
});

/** Drop-in `<textarea>` with in-field mic (top-right for multi-line). */
export const VoiceAwareTextarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(function VoiceAwareTextarea({ className, ...props }, ref) {
  const eligible = isVoiceEligibleTextareaProps({ className, ...props });
  if (!eligible) {
    return <textarea className={className} ref={ref} {...props} />;
  }
  return <VoiceAwareTextareaWithMic className={className} ref={ref} {...props} />;
});
VoiceAwareTextarea.displayName = "VoiceAwareTextarea";
