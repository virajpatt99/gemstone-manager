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

  return (
    <div className={embedded ? "space-y-2" : "rounded-xl border border-border bg-card/80 p-2.5 space-y-2"}>
      <div className="flex flex-wrap items-center gap-2">
        {connected ? (
          <>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
              {t("printerConnected")}
            </span>
            <button
              type="button"
              onClick={() => void disconnect()}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 py-2 text-xs font-semibold disabled:opacity-50"
            >
              {isBusy ? <Loader2 size={13} className="animate-spin" /> : <Link2Off size={13} />}
              {t("disconnectPrinter")}
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => void connect()}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 py-2 text-xs font-semibold disabled:opacity-50"
          >
            {isBusy ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Bluetooth size={13} aria-hidden />
            )}
            {connecting ? t("connectingPrinter") : t("connectPrinter")}
          </button>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{t("printerStatusLabel")}: </span>
        {connected && deviceName ? `${statusText} (${deviceName})` : statusText}
      </p>
    </div>
  );
}
