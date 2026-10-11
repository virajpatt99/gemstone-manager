/**
 * Optional Windows dtpweb local-assistant transport (DeTong).
 * Uses the official HTTP WebAPI — no npm dtpweb package required.
 */
import type { LPAPI } from "lpapi-ble";
import { SUPPORTED_PRINTER_MODELS } from "@/lib/labelPrinterConstants";
import { devLog, logDtpwebStage } from "@/lib/labelPrinterDiagnostics";

/** Block draw/commit until physical dtpweb print is explicitly approved. */
export const DTPWEB_PRINT_JOBS_ENABLED = false;

const LOCAL_HOST = "127.0.0.1";
const DEFAULT_HTTP_PORT = 15216;
const REQUEST_TIMEOUT_MS = 8000;
const OPEN_PRINTER_TIMEOUT_MS = 20000;
const COMMIT_JOB_TIMEOUT_MS = 60000;
const DTPWEB_JOB_NAME = "dtpweb";
const DTPWEB_PRINT_ACTION = 4096;
/** DrawText font — SimHei is enumerated by dtpweb GetFontNames on this host (黑体 is not). */
const DTPWEB_DEFAULT_FONT_NAME = "SimHei";

/** Test-only override — production always uses {@link DTPWEB_PRINT_JOBS_ENABLED}. */
let printJobsEnabledForTests: boolean | undefined;

/** Convert label mm coordinates to dtpweb 0.01 mm HTTP units (×100). */
export function mmToDtpwebUnits(mm: number): number {
  return Math.round(mm * 100);
}

type DtpwebJsonResponse<T = unknown> = {
  statusCode: number;
  resultInfo?: T;
};

export type DtpwebServerInfo = {
  version?: string;
  dtpwebVersion?: string;
  lpapiVersion?: string;
  httpPort?: number;
  httpsPort?: number;
  hostname?: string;
  bthFunction?: boolean;
};

export type DtpwebPrinterDevice = {
  type: number;
  ip?: string;
  hostname?: string;
  name: string;
  deviceName?: string;
  isOnline?: boolean;
  deviceDPI?: number;
  deviceDPIy?: number;
  deviceWidth?: number;
  macAddress?: string;
};

export type DtpwebConnectResult =
  | { ok: true; deviceName: string; api: LPAPI; httpPort: number }
  | {
      ok: false;
      stage:
        | "dtpweb_unavailable"
        | "dtpweb_check_server_failed"
        | "dtpweb_get_printers_failed"
        | "dtpweb_printer_not_found"
        | "dtpweb_open_printer_failed";
      detail?: string;
      statusCode?: number;
    };

type DtpwebStartJobParams = {
  width: number;
  height: number;
  orientation: number;
  scaleUnit: number;
  jobName: string;
  action: number;
};

type DtpwebDrawTextParams = {
  text: string;
  x: number;
  y: number;
  width: number;
  fontHeight: number;
  fontName: string;
  autoReturn: number;
};

type DtpwebDrawQrParams = {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  eccLevel: number;
};

type DtpwebQueuedDraw =
  | { kind: "text"; params: DtpwebDrawTextParams }
  | { kind: "qr"; params: DtpwebDrawQrParams };

type DtpwebAdapterState = {
  httpPort: number;
  printer: DtpwebPrinterDevice;
  opened: boolean;
  jobStarted: boolean;
  pendingStartJob: DtpwebStartJobParams | null;
  pendingDraws: DtpwebQueuedDraw[];
};

function isPrintJobsEnabled(): boolean {
  return printJobsEnabledForTests ?? DTPWEB_PRINT_JOBS_ENABLED;
}

let dtpwebAdapter: LPAPI | null = null;
let dtpwebAdapterState: DtpwebAdapterState | null = null;

export function isDtpwebCandidateEnvironment(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof fetch === "function" &&
    window.isSecureContext
  );
}

function buildQueryString(query?: Record<string, string | number | boolean | undefined>): string {
  const params = new URLSearchParams();
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && typeof value !== "object") {
        params.set(key, String(value));
      }
    }
  }
  return params.toString();
}

function buildUrl(httpPort: number, path: string, query?: Record<string, string | number | boolean | undefined>): string {
  const qs = buildQueryString(query);
  return `http://${LOCAL_HOST}:${httpPort}/${path}${qs ? `?${qs}` : ""}`;
}

async function dtpwebPost<T = unknown>(
  httpPort: number,
  path: string,
  query?: Record<string, string | number | boolean | undefined>,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<DtpwebJsonResponse<T>> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const qs = buildQueryString(query);
  try {
    const response = await fetch(buildUrl(httpPort, path, query), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
      body: qs,
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) {
      return { statusCode: response.status, resultInfo: text as T };
    }
    try {
      return JSON.parse(text) as DtpwebJsonResponse<T>;
    } catch {
      return { statusCode: -1, resultInfo: text as T };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { statusCode: -1, resultInfo: message as T };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function probeDtpwebServer(): Promise<
  | { ok: true; httpPort: number; serverInfo: DtpwebServerInfo }
  | { ok: false; detail: string; statusCode?: number }
> {
  logDtpwebStage("dtpweb_check_server_started");
  const initial = await dtpwebPost<DtpwebServerInfo>(DEFAULT_HTTP_PORT, "local/ServerInfo");
  if (initial.statusCode !== 0 || !initial.resultInfo) {
    logDtpwebStage("dtpweb_connection_failed", {
      step: "check_server",
      statusCode: initial.statusCode,
      resultInfo: initial.resultInfo,
    });
    return {
      ok: false,
      detail: typeof initial.resultInfo === "string" ? initial.resultInfo : "dtpweb assistant not responding",
      statusCode: initial.statusCode,
    };
  }

  const httpPort = initial.resultInfo.httpPort ?? DEFAULT_HTTP_PORT;
  const serverInfo =
    httpPort === DEFAULT_HTTP_PORT
      ? initial.resultInfo
      : (await dtpwebPost<DtpwebServerInfo>(httpPort, "local/ServerInfo")).resultInfo ?? initial.resultInfo;

  logDtpwebStage("dtpweb_check_server_success", {
    version: serverInfo.version,
    httpPort,
    httpsPort: serverInfo.httpsPort,
  });
  return { ok: true, httpPort, serverInfo };
}

/** Mirrors dtpweb checkPlugin — positive ServerInfo response means assistant is ready. */
export async function checkDtpwebPlugin(httpPort: number): Promise<boolean> {
  const result = await probeDtpwebServer();
  return result.ok && result.httpPort === httpPort;
}

export function pickSupportedDtpwebPrinter(printers: DtpwebPrinterDevice[]): DtpwebPrinterDevice | null {
  const prefixes = SUPPORTED_PRINTER_MODELS.split(";").map((p) => p.trim()).filter(Boolean);
  const candidates = printers.filter((printer) => {
    if (printer.isOnline === false) return false;
    const name = (printer.name || printer.deviceName || "").trim();
    if (!name) return false;
    // Windows spooler queue — not the dtpweb BLE target.
    if (/label printer/i.test(name)) return false;
    if (printer.type === 0) return false;
    return prefixes.some((prefix) => name.toUpperCase().includes(prefix.toUpperCase()));
  });
  return candidates[0] ?? null;
}

async function registerSupportedPrinters(httpPort: number): Promise<void> {
  await dtpwebPost(httpPort, "lpapi/SetSupportedPrinters", {
    supportedPrinters: SUPPORTED_PRINTER_MODELS,
  });
}

async function enrichPrinterDevice(
  httpPort: number,
  printer: DtpwebPrinterDevice,
): Promise<DtpwebPrinterDevice> {
  const info = await dtpwebPost<DtpwebPrinterDevice>(httpPort, "lpapi/GetDeviceInfo", {
    printerName: printer.name,
  });
  if (info.statusCode === 0 && info.resultInfo && typeof info.resultInfo === "object") {
    return { ...printer, ...info.resultInfo, name: printer.name };
  }
  return printer;
}

async function getDtpwebPrinters(httpPort: number): Promise<DtpwebPrinterDevice[]> {
  logDtpwebStage("dtpweb_get_printers_started");
  await registerSupportedPrinters(httpPort);
  const response = await dtpwebPost<{ printers?: DtpwebPrinterDevice[] }>(httpPort, "lpapi/GetPrinters", {
    onlyOnline: true,
    onlyLocal: true,
    onlySupported: true,
  });
  if (response.statusCode !== 0) {
    logDtpwebStage("dtpweb_connection_failed", {
      step: "get_printers",
      statusCode: response.statusCode,
      resultInfo: response.resultInfo,
    });
    return [];
  }
  const printers = response.resultInfo?.printers ?? [];
  logDtpwebStage("dtpweb_get_printers_success", { count: printers.length });
  return printers;
}

async function openDtpwebPrinter(httpPort: number, printer: DtpwebPrinterDevice): Promise<DtpwebJsonResponse<unknown>> {
  logDtpwebStage("dtpweb_open_printer_started", { name: printer.name, type: printer.type });
  const params: Record<string, string | number | boolean | undefined> = {
    name: printer.name,
    deviceName: printer.deviceName ?? printer.name,
    type: printer.type,
    ip: printer.ip,
    deviceDPI: printer.deviceDPI,
    deviceDPIy: printer.deviceDPIy,
    deviceWidth: printer.deviceWidth,
  };
  const result = await dtpwebPost(httpPort, "lpapi/OpenPrinter", params, OPEN_PRINTER_TIMEOUT_MS);
  if (result.statusCode === 0) {
    logDtpwebStage("dtpweb_open_printer_success", { name: printer.name });
  } else {
    logDtpwebStage("dtpweb_connection_failed", {
      step: "open_printer",
      statusCode: result.statusCode,
      resultInfo: result.resultInfo,
    });
  }
  return result;
}

function resetDtpwebJobState(state: DtpwebAdapterState): void {
  state.jobStarted = false;
  state.pendingStartJob = null;
  state.pendingDraws = [];
}

function createDtpwebApiAdapter(state: DtpwebAdapterState): LPAPI {
  const requestLpapi = async <T,>(
    action: string,
    params?: Record<string, string | number | boolean | undefined>,
    timeoutMs = REQUEST_TIMEOUT_MS,
  ) => dtpwebPost<T>(state.httpPort, `lpapi/${action}`, params, timeoutMs);

  const adapter = {
    isPrinterOpened: () => state.opened,
    isConnected: () => state.opened,
    getPrinterInfo: () => ({
      name: state.printer.name,
      deviceName: state.printer.deviceName ?? state.printer.name,
    }),
    closePrinter: async () => {
      await requestLpapi("ClosePrinter");
      resetDtpwebJobState(state);
      state.opened = false;
      return true;
    },
    startJob: (options?: { width?: number; height?: number; orientation?: number }) => {
      if (!isPrintJobsEnabled()) return undefined;
      if (!state.opened || !options) return undefined;

      resetDtpwebJobState(state);
      state.pendingStartJob = {
        width: mmToDtpwebUnits(options.width ?? 0),
        height: mmToDtpwebUnits(options.height ?? 0),
        orientation: options.orientation ?? 0,
        scaleUnit: 1,
        jobName: DTPWEB_JOB_NAME,
        action: DTPWEB_PRINT_ACTION,
      };
      state.jobStarted = true;
      return {};
    },
    drawText: (options?: {
      text?: string;
      x?: number;
      y?: number;
      width?: number;
      fontHeight?: number;
      autoReturn?: number;
    }) => {
      if (!isPrintJobsEnabled()) return false;
      if (!state.jobStarted || !options?.text) return false;

      state.pendingDraws.push({
        kind: "text",
        params: {
          text: options.text,
          x: mmToDtpwebUnits(options.x ?? 0),
          y: mmToDtpwebUnits(options.y ?? 0),
          width: mmToDtpwebUnits(options.width ?? 0),
          fontHeight: mmToDtpwebUnits(options.fontHeight ?? 0),
          fontName: DTPWEB_DEFAULT_FONT_NAME,
          autoReturn: options.autoReturn ?? 0,
        },
      });
      return true;
    },
    drawQRCode: (options?: {
      text?: string;
      x?: number;
      y?: number;
      width?: number;
      height?: number;
      eccLevel?: number;
    }) => {
      if (!isPrintJobsEnabled()) return false;
      if (!state.jobStarted || !options?.text) return false;

      state.pendingDraws.push({
        kind: "qr",
        params: {
          text: options.text,
          x: mmToDtpwebUnits(options.x ?? 0),
          y: mmToDtpwebUnits(options.y ?? 0),
          width: mmToDtpwebUnits(options.width ?? 0),
          height: mmToDtpwebUnits(options.height ?? 0),
          eccLevel: options.eccLevel ?? 0,
        },
      });
      return true;
    },
    commitJob: async () => {
      if (!isPrintJobsEnabled()) {
        return { statusCode: 19, resultInfo: "DTPWEB_PRINT_JOBS_DISABLED" };
      }
      if (!state.jobStarted || !state.pendingStartJob) {
        return { statusCode: 8, resultInfo: "ERROR_START_JOB" };
      }

      const textDrawCount = state.pendingDraws.filter((d) => d.kind === "text").length;
      const qrDrawCount = state.pendingDraws.filter((d) => d.kind === "qr").length;
      devLog("dtpweb print: job queued", {
        startJob: state.pendingStartJob,
        drawTextCount: textDrawCount,
        drawQrCount: qrDrawCount,
      });

      const commitStartedAt = performance.now();
      devLog("dtpweb print: StartJob request", { params: state.pendingStartJob });
      const startResult = await requestLpapi("StartJob", state.pendingStartJob);
      devLog("dtpweb print: StartJob response", {
        statusCode: startResult.statusCode,
        resultInfo: startResult.resultInfo,
      });
      if (startResult.statusCode !== 0) {
        resetDtpwebJobState(state);
        return startResult;
      }

      let drawTextIndex = 0;
      for (const draw of state.pendingDraws) {
        if (draw.kind === "text") {
          drawTextIndex += 1;
          devLog("dtpweb print: DrawText request", {
            index: drawTextIndex,
            params: draw.params,
          });
        } else {
          devLog("dtpweb print: Draw2DQRCode request", { params: draw.params });
        }
        const drawResult =
          draw.kind === "text"
            ? await requestLpapi("DrawText", draw.params)
            : await requestLpapi("Draw2DQRCode", draw.params);
        devLog(
          draw.kind === "text" ? "dtpweb print: DrawText response" : "dtpweb print: Draw2DQRCode response",
          { statusCode: drawResult.statusCode, resultInfo: drawResult.resultInfo },
        );
        if (drawResult.statusCode !== 0) {
          resetDtpwebJobState(state);
          return drawResult;
        }
      }

      devLog("dtpweb print: CommitJob request", {});
      const commitResult = await requestLpapi("CommitJob", undefined, COMMIT_JOB_TIMEOUT_MS);
      devLog("dtpweb print: CommitJob response", {
        statusCode: commitResult.statusCode,
        resultInfo: commitResult.resultInfo,
        elapsedMs: Math.round(performance.now() - commitStartedAt),
      });
      resetDtpwebJobState(state);
      return commitResult;
    },
  };
  return adapter as unknown as LPAPI;
}

export function getDtpwebLabelPrinterApi(): LPAPI | null {
  return dtpwebAdapter;
}

export function isDtpwebLabelPrinterConnected(api: LPAPI | null): boolean {
  return !!api && api === dtpwebAdapter && !!dtpwebAdapterState?.opened;
}

export async function connectDtpwebLabelPrinter(): Promise<DtpwebConnectResult> {
  if (!isDtpwebCandidateEnvironment()) {
    return { ok: false, stage: "dtpweb_unavailable", detail: "Not a secure browser context" };
  }

  const server = await probeDtpwebServer();
  if (!server.ok) {
    return { ok: false, stage: "dtpweb_check_server_failed", detail: server.detail, statusCode: server.statusCode };
  }

  const printers = await getDtpwebPrinters(server.httpPort);
  if (!printers.length) {
    return { ok: false, stage: "dtpweb_get_printers_failed", detail: "No printers returned" };
  }

  const picked = pickSupportedDtpwebPrinter(printers);
  if (!picked) {
    logDtpwebStage("dtpweb_printer_not_found", {
      available: printers.map((p) => ({ name: p.name, type: p.type, isOnline: p.isOnline })),
    });
    return { ok: false, stage: "dtpweb_printer_not_found", detail: "No supported DeTong label printer in assistant list" };
  }

  logDtpwebStage("dtpweb_printer_found", { name: picked.name, type: picked.type, isOnline: picked.isOnline });

  const device = await enrichPrinterDevice(server.httpPort, picked);
  const opened = await openDtpwebPrinter(server.httpPort, device);
  if (opened.statusCode !== 0) {
    return {
      ok: false,
      stage: "dtpweb_open_printer_failed",
      detail: typeof opened.resultInfo === "string" ? opened.resultInfo : "openPrinter failed",
      statusCode: opened.statusCode,
    };
  }

  dtpwebAdapterState = {
    httpPort: server.httpPort,
    printer: device,
    opened: true,
    jobStarted: false,
    pendingStartJob: null,
    pendingDraws: [],
  };
  dtpwebAdapter = createDtpwebApiAdapter(dtpwebAdapterState);
  return { ok: true, deviceName: device.name, api: dtpwebAdapter, httpPort: server.httpPort };
}

export async function disconnectDtpwebLabelPrinter(): Promise<void> {
  if (dtpwebAdapter) {
    try {
      await dtpwebAdapter.closePrinter();
    } catch {
      // ignore
    }
  }
  dtpwebAdapter = null;
  dtpwebAdapterState = null;
}

/** Test-only reset — used by unit tests. */
export function resetDtpwebTransportForTests(): void {
  dtpwebAdapter = null;
  dtpwebAdapterState = null;
}

/** Test-only — temporarily enable print-job HTTP without changing {@link DTPWEB_PRINT_JOBS_ENABLED}. */
export function setDtpwebPrintJobsEnabledForTests(enabled: boolean | undefined): void {
  printJobsEnabledForTests = enabled;
}
