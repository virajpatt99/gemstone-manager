const BLOCKED_INPUT_TYPES = new Set([
  "password",
  "number",
  "tel",
  "email",
  "date",
  "datetime-local",
  "time",
  "month",
  "week",
  "file",
  "hidden",
  "checkbox",
  "radio",
  "range",
  "color",
  "submit",
  "button",
  "reset",
]);

function attrOff(el: Element, name: string): boolean {
  const v = el.getAttribute(name);
  return v === "off" || v === "false" || v === "0";
}

/** True when speech / on-screen text keypad may target this element. */
export function isVoiceInputEligible(el: Element | null | undefined): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el || el instanceof HTMLInputElement === false && el instanceof HTMLTextAreaElement === false) {
    return false;
  }
  if (el.disabled || el.readOnly) return false;
  if (attrOff(el, "data-voice") || attrOff(el, "data-osk")) return false;

  if (el instanceof HTMLTextAreaElement) return true;

  const type = (el.getAttribute("type") ?? "text").toLowerCase();
  if (BLOCKED_INPUT_TYPES.has(type)) return false;
  if (el.inputMode === "numeric" || el.inputMode === "decimal") return false;
  if (el.autocomplete === "one-time-code") return false;

  const name = (el.getAttribute("name") ?? "").toLowerCase();
  const id = (el.id ?? "").toLowerCase();
  const testId = (el.getAttribute("data-testid") ?? "").toLowerCase();
  if (/pin|password|otp|barcode|scan/.test(`${name} ${id} ${testId}`)) return false;

  return type === "text" || type === "search" || type === "";
}

/** Props-level check before rendering an in-field mic (mirrors `isVoiceInputEligible`). */
export function isVoiceEligibleFromInputProps(props: {
  type?: string;
  inputMode?: HTMLInputElement["inputMode"];
  disabled?: boolean;
  readOnly?: boolean;
  className?: string;
  "data-voice"?: string;
  "aria-hidden"?: boolean | "true" | "false";
  tabIndex?: number;
}): boolean {
  if (props.disabled || props.readOnly) return false;
  if (props["data-voice"] === "off" || props["data-voice"] === "false") return false;
  if (props["aria-hidden"] === true || props["aria-hidden"] === "true") return false;
  if (props.tabIndex === -1) return false;
  if (props.className?.includes("sr-only")) return false;

  const type = (props.type ?? "text").toLowerCase();
  if (BLOCKED_INPUT_TYPES.has(type)) return false;
  if (props.inputMode === "numeric" || props.inputMode === "decimal") return false;
  return type === "text" || type === "search" || type === "";
}

export function isVoiceEligibleTextareaProps(props: {
  disabled?: boolean;
  readOnly?: boolean;
  className?: string;
  "data-voice"?: string;
  "aria-hidden"?: boolean | "true" | "false";
}): boolean {
  if (props.disabled || props.readOnly) return false;
  if (props["data-voice"] === "off" || props["data-voice"] === "false") return false;
  if (props["aria-hidden"] === true || props["aria-hidden"] === "true") return false;
  if (props.className?.includes("sr-only")) return false;
  return true;
}
