import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AppLanguage } from "@workspace/jewellery-items";
import type { LPAPI } from "lpapi-ble";
import { useLang } from "@/contexts/LangContext";
import { useToast } from "@/hooks/use-toast";
import {
  connectLabelPrinter,
  disconnectLabelPrinter,
  getActiveLabelPrinterTransport,
  getLabelPrinterApi,
  getLabelPrinterConnectionStatus,
  isLabelPrinterConnected,
  type LabelPrinterConnectionStatus,
  type LabelPrinterConnectErrorKind,
} from "@/lib/labelPrinterService";
import { DTPWEB_PRINT_JOBS_ENABLED } from "@/lib/labelPrinterDtpwebTransport";
import { isLabelPrinterSupported } from "@/lib/labelPrinterSupport";
import { printLabelTagForProduct } from "@/lib/labelTagPrintJob";
import type { StickerProduct } from "@/lib/stickerProduct";

type PendingPrint = {
  products: StickerProduct[];
  lang: AppLanguage;
};

type LabelPrinterContextValue = {
  isSupported: boolean;
  status: LabelPrinterConnectionStatus;
  deviceName: string | null;
  isBusy: boolean;
  connect: () => Promise<boolean>;
  disconnect: () => Promise<void>;
  printTags: (products: StickerProduct[], lang: AppLanguage) => Promise<boolean>;
};

const LabelPrinterContext = createContext<LabelPrinterContextValue | null>(null);

function connectErrorMessage(kind: LabelPrinterConnectErrorKind, t: (key: string) => string): string {
  switch (kind) {
    case "unsupported":
      return t("printerUnsupported");
    case "cancelled":
      return t("printerCancelled");
    case "permission_denied":
      return t("printerPermissionDenied");
    case "no_device_found":
      return t("printerNoDeviceFound");
    case "connect_failed":
      return t("printerConnectFailed");
    default:
      return t("printerConnectFailed");
  }
}

export function LabelPrinterProvider({ children }: { children: ReactNode }) {
  const { t } = useLang();
  const { toast } = useToast();
  const [api, setApi] = useState<LPAPI | null>(null);
  const [status, setStatus] = useState<LabelPrinterConnectionStatus>(
    isLabelPrinterSupported() ? "disconnected" : "unsupported",
  );
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const pendingPrintRef = useRef<PendingPrint | null>(null);

  const refreshStatus = useCallback((nextApi: LPAPI | null = api) => {
    setStatus(getLabelPrinterConnectionStatus(nextApi));
    if (nextApi && isLabelPrinterConnected(nextApi)) {
      const info = nextApi.getPrinterInfo();
      setDeviceName(info?.name ?? info?.deviceName ?? deviceName);
    } else if (!nextApi || !isLabelPrinterConnected(nextApi)) {
      setDeviceName(null);
    }
  }, [api, deviceName]);

  useEffect(() => {
    if (!isLabelPrinterSupported()) return;
    setStatus("disconnected");
  }, []);

  const runPrintJob = useCallback(
    async (products: StickerProduct[], lang: AppLanguage): Promise<boolean> => {
      if (!isLabelPrinterSupported()) {
        toast({ title: t("printerUnsupported"), variant: "destructive" });
        return false;
      }

      const printer = api ?? (await getLabelPrinterApi());
      if (!isLabelPrinterConnected(printer)) {
        toast({ title: t("printerNotConnected"), variant: "destructive" });
        return false;
      }

      if (getActiveLabelPrinterTransport() === "dtpweb" && !DTPWEB_PRINT_JOBS_ENABLED) {
        toast({ title: t("printerConnected"), description: t("printerPrintPending") });
        return false;
      }

      setIsBusy(true);
      setStatus("printing");

      let printed = 0;
      try {
        for (const product of products) {
          const result = await printLabelTagForProduct(printer, product, lang);
          if (!result.ok) {
            toast({ title: t("printerPrintFailed"), variant: "destructive" });
            return false;
          }
          printed += 1;
        }
        toast({
          title: printed === 1 ? t("tagPrinted") : t("tagsPrinted").replace("{count}", String(printed)),
        });
        return true;
      } catch {
        toast({ title: t("printerPrintFailed"), variant: "destructive" });
        return false;
      } finally {
        setIsBusy(false);
        refreshStatus(printer);
      }
    },
    [api, refreshStatus, t, toast],
  );

  const connect = useCallback(async (): Promise<boolean> => {
    if (!isLabelPrinterSupported()) {
      toast({ title: t("printerUnsupported"), variant: "destructive" });
      return false;
    }

    setIsBusy(true);
    setStatus("connecting");
    try {
      const result = await connectLabelPrinter();
      if (!result.ok) {
        toast({
          title: connectErrorMessage(result.kind, t),
          variant: result.kind === "cancelled" ? "default" : "destructive",
        });
        if (import.meta.env?.DEV) {
          console.warn("[label-printer] connection failed:", {
            kind: result.kind,
            stage: "stage" in result ? result.stage : undefined,
            statusCode: "statusCode" in result ? result.statusCode : undefined,
            detail: "detail" in result ? result.detail : undefined,
          });
        }
        setStatus("disconnected");
        return false;
      }

      const printer = await getLabelPrinterApi();
      setApi(printer);
      setDeviceName(result.deviceName);
      if (import.meta.env?.DEV) {
        console.info("[label-printer] connected via", result.transport, result.deviceName);
      }
      setStatus("connected");
      toast({ title: t("printerConnected") });

      const pending = pendingPrintRef.current;
      if (pending) {
        pendingPrintRef.current = null;
        return runPrintJob(pending.products, pending.lang);
      }
      return true;
    } catch {
      toast({ title: t("printerConnectFailed"), variant: "destructive" });
      setStatus("error");
      return false;
    } finally {
      setIsBusy(false);
    }
  }, [runPrintJob, t, toast]);

  const disconnect = useCallback(async () => {
    setIsBusy(true);
    try {
      await disconnectLabelPrinter();
      pendingPrintRef.current = null;
      setDeviceName(null);
      setStatus(isLabelPrinterSupported() ? "disconnected" : "unsupported");
    } finally {
      setIsBusy(false);
    }
  }, []);

  const printTags = useCallback(
    async (products: StickerProduct[], lang: AppLanguage): Promise<boolean> => {
      if (!products.length) return false;

      if (!isLabelPrinterSupported()) {
        toast({ title: t("printerUnsupported"), variant: "destructive" });
        return false;
      }

      const printer = api ?? (await getLabelPrinterApi().catch(() => null));
      if (!printer || !isLabelPrinterConnected(printer)) {
        pendingPrintRef.current = { products, lang };
        toast({ title: t("printerNotConnected") });
        return connect();
      }

      return runPrintJob(products, lang);
    },
    [api, connect, runPrintJob, t, toast],
  );

  const value = useMemo<LabelPrinterContextValue>(
    () => ({
      isSupported: isLabelPrinterSupported(),
      status,
      deviceName,
      isBusy,
      connect,
      disconnect,
      printTags,
    }),
    [connect, deviceName, disconnect, isBusy, printTags, status],
  );

  return <LabelPrinterContext.Provider value={value}>{children}</LabelPrinterContext.Provider>;
}

export function useLabelPrinter(): LabelPrinterContextValue {
  const ctx = useContext(LabelPrinterContext);
  if (!ctx) {
    throw new Error("useLabelPrinter must be used within LabelPrinterProvider");
  }
  return ctx;
}
