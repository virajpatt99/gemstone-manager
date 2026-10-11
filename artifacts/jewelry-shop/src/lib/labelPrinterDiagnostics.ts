/**
 * Development-only diagnostics for Web Bluetooth / GATT printer connection.
 * Logs use [label-printer] prefix — never shown in customer UI.
 */

import type { LPA_Device } from "lpapi-ble";

/** Minimal Web Bluetooth shapes (avoid requiring @types/web-bluetooth in tsconfig). */
type WebBluetoothGattServer = {
  connected: boolean;
  connect: () => Promise<WebBluetoothGattServer>;
  getPrimaryServices: () => Promise<Array<{ uuid: string }>>;
};

type WebBluetoothDevice = {
  id?: string;
  name?: string;
  gatt?: WebBluetoothGattServer | null;
};

const DEV = typeof import.meta !== "undefined" && !!import.meta.env?.DEV;

export type DtpwebConnectionStage =
  | "dtpweb_check_server_started"
  | "dtpweb_check_server_success"
  | "dtpweb_get_printers_started"
  | "dtpweb_get_printers_success"
  | "dtpweb_printer_found"
  | "dtpweb_printer_not_found"
  | "dtpweb_open_printer_started"
  | "dtpweb_open_printer_success"
  | "dtpweb_connection_failed";

export type LabelPrinterConnectionStage =
  | "request_device_started"
  | "request_device_success"
  | "request_device_failed"
  | "request_device_cancelled"
  | "device_selected"
  | "device_filtered_out"
  | "no_gatt"
  | "gatt_probe_started"
  | "gatt_connect_started"
  | "gatt_connect_success"
  | "gatt_connect_failed"
  | "gatt_services_loaded"
  | "gatt_services_failed"
  | "open_printer_started"
  | "open_printer_success"
  | "open_printer_failed"
  | "printer_opened"
  | "printer_not_open_after_success"
  | "print_job_started"
  | "print_job_committed"
  | "print_job_failed";

export type BleDeviceWithGatt = LPA_Device & {
  gattDevice?: WebBluetoothDevice;
  type?: number;
};

export function devLog(message: string, detail?: unknown): void {
  if (!DEV) return;
  if (detail !== undefined) {
    console.info(`[label-printer] ${message}`, detail);
  } else {
    console.info(`[label-printer] ${message}`);
  }
}

export function devWarn(message: string, detail?: unknown): void {
  if (!DEV) return;
  if (detail !== undefined) {
    console.warn(`[label-printer] ${message}`, detail);
  } else {
    console.warn(`[label-printer] ${message}`);
  }
}

export function logConnectionStage(stage: LabelPrinterConnectionStage, detail?: unknown): void {
  devLog(`stage: ${stage}`, detail);
}

export function logDtpwebStage(stage: DtpwebConnectionStage, detail?: unknown): void {
  devLog(`stage: ${stage}`, detail);
}

/** Safe summary of a Web Bluetooth device — no sensitive IDs beyond what the picker already exposes. */
export function summarizeBleDevice(device: BleDeviceWithGatt | WebBluetoothDevice | null | undefined): Record<string, unknown> | null {
  if (!device) return null;

  if ("deviceId" in device && typeof (device as BleDeviceWithGatt).deviceId === "string") {
    const d = device as BleDeviceWithGatt;
    return {
      name: d.name ?? "",
      deviceId: d.deviceId ?? "",
      type: d.type,
      hasGattDevice: !!d.gattDevice,
      gattAvailable: !!d.gattDevice?.gatt,
      gattConnected: d.gattDevice?.gatt?.connected ?? false,
    };
  }

  const raw = device as WebBluetoothDevice;
  return {
    name: raw.name ?? "",
    deviceId: raw.id ?? "",
    gattAvailable: !!raw.gatt,
    gattConnected: raw.gatt?.connected ?? false,
  };
}

/**
 * Inspect GATT availability after picker selection (dev only).
 * Does not replace lpapi-ble openPrinter — used to pinpoint failure stage.
 */
export async function probeWebBluetoothGatt(
  gattDevice: WebBluetoothDevice | undefined,
): Promise<{ ok: true; serviceUuids: string[] } | { ok: false; stage: LabelPrinterConnectionStage; message: string }> {
  if (!DEV) {
    return { ok: true, serviceUuids: [] };
  }

  logConnectionStage("gatt_probe_started");

  if (!gattDevice) {
    return { ok: false, stage: "no_gatt", message: "Selected device has no gattDevice reference." };
  }

  devLog("device selected", summarizeBleDevice(gattDevice));

  if (!gattDevice.gatt) {
    return { ok: false, stage: "no_gatt", message: "Device.gatt is unavailable (not a BLE GATT device?)." };
  }

  devLog("gatt available", { connected: gattDevice.gatt.connected });

  try {
    if (!gattDevice.gatt.connected) {
      logConnectionStage("gatt_connect_started");
      const server = await gattDevice.gatt.connect();
      logConnectionStage("gatt_connect_success", { connected: server.connected });
    } else {
      devLog("gatt already connected", { connected: gattDevice.gatt.connected });
    }

    const services = await gattDevice.gatt.getPrimaryServices();
    const serviceUuids = services.map((s: { uuid: string }) => s.uuid);
    logConnectionStage("gatt_services_loaded", { count: serviceUuids.length, serviceUuids });
    return { ok: true, serviceUuids };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logConnectionStage("gatt_connect_failed", { message, name: err instanceof Error ? err.name : undefined });
    return { ok: false, stage: "gatt_connect_failed", message };
  }
}

/** Map DOMException / GATT errors to actionable dev hints (console only). */
export function gattFailureHint(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("networkerror") || lower.includes("connection failed")) {
    return "GATT connect failed — another app (e.g. WE PRINT) or Windows may hold the BLE link. Close other printer apps, disconnect the printer in Windows Bluetooth settings (do not unpair), then retry Connect Printer in Chrome.";
  }
  if (lower.includes("not found") || lower.includes("service")) {
    return "GATT services not found — ensure optionalServices were granted and the device exposes DeTong print services (ff00/ff10).";
  }
  if (lower.includes("not supported") || lower.includes("not available")) {
    return "Web Bluetooth GATT not available — use Chrome/Edge on localhost or HTTPS.";
  }
  return "See browser console [label-printer] logs and lpapi-ble SDK output for details.";
}
