export type InsertTextAtFieldOptions = {
  /** When false, only updates value/caret (caller should invoke React `onChange` once). Default true. */
  dispatchInputEvents?: boolean;
};

/** Insert at caret and notify React controlled fields. */
export function insertTextAtField(
  el: HTMLInputElement | HTMLTextAreaElement,
  text: string,
  opts?: InsertTextAtFieldOptions,
): boolean {
  const dispatchInputEvents = opts?.dispatchInputEvents !== false;
  if (!text) return false;

  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  const next = el.value.slice(0, start) + text + el.value.slice(end);

  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(el, next);
  else el.value = next;

  const caret = start + text.length;
  try {
    el.setSelectionRange(caret, caret);
  } catch {
    /* ignore */
  }

  if (dispatchInputEvents) {
    let inputDispatched = false;
    if (typeof InputEvent !== "undefined") {
      try {
        el.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            cancelable: true,
            inputType: "insertText",
            data: text,
          }),
        );
        inputDispatched = true;
      } catch {
        /* JSDOM / older engines */
      }
    }
    if (!inputDispatched) {
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }

    try {
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } catch {
      /* ignore */
    }
  }

  return el.value === next;
}
