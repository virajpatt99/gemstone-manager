import { useEffect, useRef } from "react";

/** Same sheet as product delete: Cancel writes nothing; Confirm runs the action once. */
export function ConsequentialConfirm({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  pending = false,
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  pending?: boolean;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const fired = useRef(false);
  useEffect(() => {
    if (open) fired.current = false;
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-end z-[80] p-4">
      <div className="w-full bg-card rounded-3xl p-6 flex flex-col gap-4 border border-primary/20">
        <h3 className="text-xl font-bold text-foreground text-center">{title}</h3>
        <p className="text-muted-foreground text-sm text-center">{body}</p>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (fired.current || pending) return;
            fired.current = true;
            onConfirm();
          }}
          className={`w-full h-14 rounded-2xl font-semibold disabled:opacity-50 ${
            destructive ? "bg-destructive text-white" : "bg-primary text-primary-foreground"
          }`}
        >
          {confirmLabel}
        </button>
        <button type="button" onClick={onCancel} className="w-full h-14 bg-secondary rounded-2xl font-semibold text-foreground">
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
