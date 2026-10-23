import { Bluetooth, Link2Off, Loader2 } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import { useLabelPrinter } from "@/contexts/LabelPrinterContext";

type Props = {
  /** When true, omit outer card padding (for embedding in Print Tag section). */
  embedded?: boolean;
};

/** Printer connection controls for the Print Tag section — no technical branding. */
export function LabelPrinterControls({ embedded = false }: Props) {
  const { t } = useLang();
  const { isSupported, status, deviceName, isBusy, connect, disconnect } = useLabelPrinter();

  if (!isSupported) {
    return (
      <p className="text-xs text-muted-foreground">{t("printerUnsupported")}</p>
    );
  }

  const connected = status === "connected" || status === "printing";
  const connecting = status === "connecting";

  const statusText = connected
    ? t("printerConnected")
    : connecting
      ? t("connectingPrinter")
      : t("printerNotConnected");

  const controlClass =
    "inline-flex h-11 w-full min-w-0 items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-3 text-sm font-semibold disabled:opacity-50 sm:w-auto";

  return (
    <div className={embedded ? "flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" : "flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card/80 p-3 sm:flex-row sm:items-center sm:justify-between"}>
      <p className="flex min-w-0 items-center gap-2 text-sm leading-snug text-muted-foreground">
        <span className={`h-2 w-2 shrink-0 rounded-full ${connected ? "bg-emerald-500" : "bg-muted-foreground/40"}`} aria-hidden />
        <span className="min-w-0">
          <span className="font-medium text-foreground">{t("printerStatusLabel")}: </span>
          {connected && deviceName ? `${statusText} (${deviceName})` : statusText}
        </span>
      </p>
      {connected ? (
        <button
          type="button"
          onClick={() => void disconnect()}
          disabled={isBusy}
          className={controlClass}
        >
          {isBusy ? <Loader2 size={15} className="animate-spin" /> : <Link2Off size={15} />}
          {t("disconnectPrinter")}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void connect()}
          disabled={isBusy}
          className={controlClass}
        >
          {isBusy ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Bluetooth size={15} aria-hidden />
          )}
          {connecting ? t("connectingPrinter") : t("connectPrinter")}
        </button>
      )}
    </div>
  );
}
