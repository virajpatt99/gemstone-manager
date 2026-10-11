import type { LPAPI } from "lpapi-ble";
import { SUPPORTED_PRINTER_MODELS } from "@/lib/labelPrinterConstants";
import { hasWebBluetoothApi, isLabelPrinterSupported } from "@/lib/labelPrinterSupport";
import {
  devLog,
  devWarn,
  gattFailureHint,
  logConnectionStage,
  probeWebBluetoothGatt,
  summarizeBleDevice,
  type BleDeviceWithGatt,
} from "@/lib/labelPrinterDiagnostics";
import {
  connectDtpwebLabelPrinter,
  disconnectDtpwebLabelPrinter,
  getDtpwebLabelPrinterApi,
  isDtpwebCandidateEnvironment,
  isDtpwebLabelPrinterConnected,
} from "@/lib/labelPrinterDtpwebTransport";

export { SUPPORTED_PRINTER_MODELS } from "@/lib/labelPrinterConstants";

/**
 * Name-prefix hints for lpapi-ble background discovery scans.
 * Device picker uses bleFilters "*" → acceptAllDevices (see connectBleLabelPrinter).
 */
const DISCOVERY_BLE_FILTERS = "DP;DT;P;J;LD08;LD0801;SEZNIK";

/** Picker mode: "*" → lpapi-ble clears filters and calls acceptAllDevices. */
const PICKER_BLE_FILTERS = "*";

const DEV = typeof import.meta !== "undefined" && !!import.meta.env?.DEV;

export type LabelPrinterTransport = "ble" | "dtpweb" | null;

export type LabelPrinterConnectionStatus =
  | "unsupported"
  | "disconnected"
  | "connecting"
  | "connected"
  | "printing"
  | "error";

export type LabelPrinterConnectErrorKind =
  | "unsupported"
  | "cancelled"
  | "permission_denied"
  | "no_device_found"
  | "connect_failed"
  | "unknown";

export type LabelPrinterConnectResult =
  | { ok: true; deviceName: string; transport: LabelPrinterTransport }
  | {
      ok: false;
      kind: LabelPrinterConnectErrorKind;
      statusCode?: number;
      detail?: string;
      /** Dev-only failure stage for console diagnostics. */
      stage?: string;
    };

export type LabelPrinterPrintErrorKind =
  | "unsupported"
  | "not_connected"
  | "print_failed"
  | "unknown";

export type LabelPrinterPrintResult =
  | { ok: true; printed: number }
  | { ok: false; kind: LabelPrinterPrintErrorKind };

type LpapiModule = typeof import("lpapi-ble");

let lpapiModulePromise: Promise<LpapiModule> | null = null;
let bleApiInstance: LPAPI | null = null;
let activeTransport: LabelPrinterTransport = null;

async function loadLpapiModule(): Promise<LpapiModule> {
  if (!lpapiModulePromise) {
    lpapiModulePromise = import("lpapi-ble");
  }
  return lpapiModulePromise;
}

async function getBleLabelPrinterApi(): Promise<LPAPI> {
  const mod = await loadLpapiModule();
  if (!bleApiInstance) {
    mod.LPAPI.setLogLevel(DEV ? 3 : 0);
    bleApiInstance = mod.LPAPI.getInstance({
      models: SUPPORTED_PRINTER_MODELS,
      webBLE: true,
      bleFilters: DISCOVERY_BLE_FILTERS,
      logLevel: DEV ? 3 : 0,
    });
    bleApiInstance.setSupportPrefixes(SUPPORTED_PRINTER_MODELS);
    devLog("LPAPI BLE initialized", {
      models: SUPPORTED_PRINTER_MODELS,
      discoveryBleFilters: DISCOVERY_BLE_FILTERS,
      pickerBleFilters: PICKER_BLE_FILTERS,
    });
  }
  return bleApiInstance;
}

export function getActiveLabelPrinterTransport(): LabelPrinterTransport {
  return activeTransport;
}

export async function getLabelPrinterApi(): Promise<LPAPI> {
  if (activeTransport === "dtpweb") {
    const dtpwebApi = getDtpwebLabelPrinterApi();
    if (dtpwebApi) return dtpwebApi;
  }
  return getBleLabelPrinterApi();
}

function mapConnectError(statusCode: number): LabelPrinterConnectErrorKind {
  if (statusCode === 24) return "permission_denied";
  if (statusCode === 25) return "cancelled";
  if (statusCode === 2) return "no_device_found";
  if (statusCode === 4 || statusCode === 5 || statusCode === 6 || statusCode === 3) {
    return "connect_failed";
  }
  if (statusCode === 19) return "connect_failed";
  return "unknown";
}

export function getLabelPrinterConnectionStatus(api: LPAPI | null): LabelPrinterConnectionStatus {
  if (!isLabelPrinterSupported()) return "unsupported";
  if (!api) return "disconnected";
  if (isLabelPrinterConnected(api)) return "connected";
  return "disconnected";
}

function pickSelectedDevice(
  resultDevices: BleDeviceWithGatt[],
  pickerDevices: BleDeviceWithGatt[],
): BleDeviceWithGatt | null {
  if (resultDevices.length > 0) {
    return resultDevices[0] ?? null;
  }
  if (pickerDevices.length > 0) {
    logConnectionStage("device_filtered_out", {
      pickerDevice: summarizeBleDevice(pickerDevices[0]),
      note: "lpapi-ble getPrinters() was empty after picker — using deviceFound callback device.",
    });
    return pickerDevices[0] ?? null;
  }
  return null;
}

async function connectBleLabelPrinter(): Promise<LabelPrinterConnectResult> {
  if (!hasWebBluetoothApi()) {
    return { ok: false, kind: "unsupported", stage: "ble_unavailable" };
  }

  const mod = await loadLpapiModule();
  const api = await getBleLabelPrinterApi();

  if (api.isPrinterOpened() || api.isConnected()) {
    const info = api.getPrinterInfo();
    const name = info?.name ?? info?.deviceName ?? "Printer";
    activeTransport = "ble";
    devLog("Already connected (BLE)", { name, isPrinterOpened: api.isPrinterOpened(), isConnected: api.isConnected() });
    return { ok: true, deviceName: name, transport: "ble" };
  }

  const pickerDevices: BleDeviceWithGatt[] = [];

  logConnectionStage("request_device_started", { bleFilters: PICKER_BLE_FILTERS });

  const request = await api.requestDevice({
    webBLE: true,
    models: SUPPORTED_PRINTER_MODELS,
    bleFilters: PICKER_BLE_FILTERS,
    deviceFound: (devices) => {
      pickerDevices.length = 0;
      pickerDevices.push(...(devices as BleDeviceWithGatt[]));
      logConnectionStage("device_selected", summarizeBleDevice(pickerDevices[0]));
    },
  });

  const resultMessage = mod.LPAPI.getResultMessage(request.statusCode);
  devLog("requestDevice result", {
    statusCode: request.statusCode,
    message: resultMessage,
    resultDevices: request.resultInfo?.map((d) => summarizeBleDevice(d as BleDeviceWithGatt)),
    pickerDevices: pickerDevices.map((d) => summarizeBleDevice(d)),
  });

  if (request.statusCode !== 0) {
    const kind = mapConnectError(request.statusCode);
    logConnectionStage(kind === "cancelled" ? "request_device_cancelled" : "request_device_failed", {
      statusCode: request.statusCode,
      kind,
    });
    return {
      ok: false,
      kind,
      statusCode: request.statusCode,
      detail: resultMessage,
      stage: kind === "cancelled" ? "request_device_cancelled" : "request_device_failed",
    };
  }

  logConnectionStage("request_device_success");

  const resultDevices = (request.resultInfo ?? []) as BleDeviceWithGatt[];
  const device = pickSelectedDevice(resultDevices, pickerDevices);

  if (!device?.deviceId) {
    devWarn("No device after picker — model filter may have rejected the selection", {
      resultDevices,
      pickerDevices,
    });
    return {
      ok: false,
      kind: "no_device_found",
      statusCode: 2,
      detail: resultMessage,
      stage: "device_filtered_out",
    };
  }

  const gattDevice = device.gattDevice;
  if (DEV && gattDevice) {
    const probe = await probeWebBluetoothGatt(gattDevice);
    if (!probe.ok) {
      devWarn("GATT probe failed before openPrinter", {
        stage: probe.stage,
        message: probe.message,
        hint: gattFailureHint(probe.message),
      });
    }
  } else if (DEV) {
    devWarn("No gattDevice on selected device — openPrinter will rely on WebBLEAdapter device map", {
      device: summarizeBleDevice(device),
    });
  }

  logConnectionStage("open_printer_started", summarizeBleDevice(device));

  const open = await api.openPrinter({
    name: device.name,
    deviceId: device.deviceId,
    webBLE: true,
    models: SUPPORTED_PRINTER_MODELS,
    checkDeviceName: false,
    tryTimes: 5,
    delayTime: 300,
  });

  const openMessage = mod.LPAPI.getResultMessage(open.statusCode);
  devLog("openPrinter result", {
    statusCode: open.statusCode,
    message: openMessage,
    printerInfo: open.resultInfo,
    isPrinterOpened: api.isPrinterOpened(),
    isConnected: api.isConnected(),
  });

  if (open.statusCode !== 0) {
    const kind = mapConnectError(open.statusCode);
    logConnectionStage("open_printer_failed", { statusCode: open.statusCode, kind, message: openMessage });
    devWarn("connection failed", {
      stage: "open_printer_failed",
      statusCode: open.statusCode,
      hint:
        open.statusCode === 4 || open.statusCode === 5 || open.statusCode === 6
          ? gattFailureHint(openMessage)
          : undefined,
    });
    return {
      ok: false,
      kind,
      statusCode: open.statusCode,
      detail: openMessage,
      stage: "open_printer_failed",
    };
  }

  if (!api.isPrinterOpened() && !api.isConnected()) {
    logConnectionStage("printer_not_open_after_success", {
      isPrinterOpened: api.isPrinterOpened(),
      isConnected: api.isConnected(),
      note: "openPrinter returned OK but IsConnected is false — likely checkPrinterInfo / GATT characteristics failed inside SDK.",
    });
    return {
      ok: false,
      kind: "connect_failed",
      statusCode: open.statusCode,
      detail: "Printer handshake did not complete.",
      stage: "printer_not_open_after_success",
    };
  }

  logConnectionStage("open_printer_success");
  logConnectionStage("printer_opened", {
    isPrinterOpened: api.isPrinterOpened(),
    isConnected: api.isConnected(),
  });

  activeTransport = "ble";
  const info = open.resultInfo ?? api.getPrinterInfo();
  const deviceName = info?.name ?? info?.deviceName ?? device.name ?? "Printer";
  devLog("Printer connected (BLE)", { deviceName });
  return { ok: true, deviceName, transport: "ble" };
}

export async function connectLabelPrinter(): Promise<LabelPrinterConnectResult> {
  if (!isLabelPrinterSupported()) {
    return { ok: false, kind: "unsupported" };
  }

  if (activeTransport === "dtpweb") {
    const dtpwebApi = getDtpwebLabelPrinterApi();
    if (dtpwebApi && isDtpwebLabelPrinterConnected(dtpwebApi)) {
      const info = dtpwebApi.getPrinterInfo();
      return {
        ok: true,
        deviceName: info?.name ?? info?.deviceName ?? "Printer",
        transport: "dtpweb",
      };
    }
  }

  if (activeTransport === "ble") {
    const ble = bleApiInstance;
    if (ble && (ble.isPrinterOpened() || ble.isConnected())) {
      const info = ble.getPrinterInfo();
      return {
        ok: true,
        deviceName: info?.name ?? info?.deviceName ?? "Printer",
        transport: "ble",
      };
    }
  }

  if (isDtpwebCandidateEnvironment()) {
    devLog("Attempting dtpweb transport first");
    const dtpweb = await connectDtpwebLabelPrinter();
    if (dtpweb.ok) {
      activeTransport = "dtpweb";
      return { ok: true, deviceName: dtpweb.deviceName, transport: "dtpweb" };
    }
    devLog("dtpweb transport unavailable — falling back to BLE if supported", {
      stage: dtpweb.stage,
      detail: dtpweb.detail,
    });
  }

  return connectBleLabelPrinter();
}

export async function disconnectLabelPrinter(): Promise<void> {
  if (activeTransport === "dtpweb") {
    devLog("Disconnecting dtpweb printer");
    await disconnectDtpwebLabelPrinter();
    activeTransport = null;
    return;
  }

  if (!bleApiInstance) return;
  devLog("Disconnecting BLE printer");
  try {
    await bleApiInstance.closePrinter();
  } catch (err) {
    devWarn("closePrinter error (ignored)", err);
  }
  activeTransport = null;
}

export function isLabelPrinterConnected(api: LPAPI | null): boolean {
  if (!api) return false;
  if (activeTransport === "dtpweb") {
    return isDtpwebLabelPrinterConnected(api);
  }
  return api.isPrinterOpened() || api.isConnected();
}
