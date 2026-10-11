/**
 * Lightweight dtpweb transport logic tests (mocked fetch — no printer I/O).
 * Run: npx tsx --tsconfig artifacts/jewelry-shop/tsconfig.json scripts/test-dtpweb-transport.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  pickSupportedDtpwebPrinter,
  resetDtpwebTransportForTests,
  connectDtpwebLabelPrinter,
  isDtpwebCandidateEnvironment,
  DTPWEB_PRINT_JOBS_ENABLED,
  mmToDtpwebUnits,
  setDtpwebPrintJobsEnabledForTests,
} from "../artifacts/jewelry-shop/src/lib/labelPrinterDtpwebTransport.ts";
import { STICKER_PRINT_CONFIG } from "../artifacts/jewelry-shop/src/lib/stickerPrintConfig.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

function mockFetch(handler) {
  globalThis.fetch = handler;
}

function jsonResponse(body, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  });
}

function parseUrlQuery(url) {
  const parsed = new URL(String(url));
  return Object.fromEntries(parsed.searchParams.entries());
}

function connectMockHandler(overrides = {}) {
  return async (url) => {
    const s = String(url);
    if (s.includes("local/ServerInfo")) {
      return jsonResponse({ statusCode: 0, resultInfo: { httpPort: 15216, version: "test" } });
    }
    if (s.includes("SetSupportedPrinters")) {
      return jsonResponse({ statusCode: 0, resultInfo: "LPA_OK" });
    }
    if (s.includes("GetPrinters")) {
      return jsonResponse({
        statusCode: 0,
        resultInfo: {
          printers: [{ type: 5, name: "LD0801-Y6073210160", isOnline: true, deviceDPI: 203, deviceWidth: 384 }],
        },
      });
    }
    if (s.includes("GetDeviceInfo")) {
      return jsonResponse({
        statusCode: 0,
        resultInfo: { type: 9, name: "LD0801-Y6073210160", deviceDPI: 203, deviceWidth: 384 },
      });
    }
    if (s.includes("OpenPrinter")) {
      return jsonResponse({ statusCode: 0, resultInfo: true });
    }
    if (s.includes("ClosePrinter")) {
      return jsonResponse({ statusCode: 0, resultInfo: true });
    }
    if (overrides.handler) {
      return overrides.handler(url);
    }
    return jsonResponse({ statusCode: -1 }, 500);
  };
}

async function connectMockPrinter(overrides = {}, { reset = true, installFetch = true } = {}) {
  if (reset) resetDtpwebTransportForTests();
  if (installFetch) mockFetch(connectMockHandler(overrides));
  const result = await connectDtpwebLabelPrinter();
  check("connect_for_print_tests", result.ok === true, result.ok ? "" : JSON.stringify(result));
  return result.api;
}

// Minimal browser globals for transport module
globalThis.window = {
  isSecureContext: true,
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
};

check("dtpweb_print_jobs_disabled", DTPWEB_PRINT_JOBS_ENABLED === false);
check("dtpweb_candidate_env", isDtpwebCandidateEnvironment() === true);
check("mm_to_units_15x10", mmToDtpwebUnits(15) === 1500 && mmToDtpwebUnits(10) === 1000);

check(
  "pick_supported_ld0801",
  pickSupportedDtpwebPrinter([
    { type: 5, name: "LD0801-Y6073210160", isOnline: true },
  ])?.name === "LD0801-Y6073210160",
);

check(
  "pick_rejects_windows_queue_name",
  pickSupportedDtpwebPrinter([
    { type: 0, name: "LD0801 Label Printer", isOnline: true },
  ]) === null,
);

check(
  "pick_rejects_offline",
  pickSupportedDtpwebPrinter([
    { type: 5, name: "LD0801-Y6073210160", isOnline: false },
  ]) === null,
);

resetDtpwebTransportForTests();
mockFetch(async (url) => {
  if (String(url).includes("local/ServerInfo")) {
    return jsonResponse({ statusCode: 0, resultInfo: { httpPort: 15216, version: "test" } });
  }
  if (String(url).includes("SetSupportedPrinters")) {
    return jsonResponse({ statusCode: 0, resultInfo: "LPA_OK" });
  }
  if (String(url).includes("GetPrinters")) {
    return jsonResponse({ statusCode: 0, resultInfo: { printers: [] } });
  }
  return jsonResponse({ statusCode: -1 }, 500);
});
const noPrinters = await connectDtpwebLabelPrinter();
check("connect_no_printers", !noPrinters.ok && noPrinters.stage === "dtpweb_get_printers_failed");

resetDtpwebTransportForTests();
mockFetch(async () => jsonResponse({ statusCode: 9, resultInfo: "fail" }, 500));
const checkFail = await connectDtpwebLabelPrinter();
check("connect_check_server_fail", !checkFail.ok && checkFail.stage === "dtpweb_check_server_failed");

resetDtpwebTransportForTests();
mockFetch(async (url) => {
  if (String(url).includes("local/ServerInfo")) {
    return jsonResponse({ statusCode: 0, resultInfo: { httpPort: 15216 } });
  }
  if (String(url).includes("SetSupportedPrinters")) {
    return jsonResponse({ statusCode: 0 });
  }
  if (String(url).includes("GetPrinters")) {
    return jsonResponse({
      statusCode: 0,
      resultInfo: { printers: [{ type: 0, name: "Microsoft Print to PDF", isOnline: true }] },
    });
  }
  return jsonResponse({ statusCode: -1 }, 500);
});
const notFound = await connectDtpwebLabelPrinter();
check("connect_printer_not_found", !notFound.ok && notFound.stage === "dtpweb_printer_not_found");

resetDtpwebTransportForTests();
mockFetch(async (url) => {
  if (String(url).includes("local/ServerInfo")) {
    return jsonResponse({ statusCode: 0, resultInfo: { httpPort: 15216 } });
  }
  if (String(url).includes("SetSupportedPrinters")) {
    return jsonResponse({ statusCode: 0 });
  }
  if (String(url).includes("GetPrinters")) {
    return jsonResponse({
      statusCode: 0,
      resultInfo: { printers: [{ type: 5, name: "LD0801-Y6073210160", isOnline: true, deviceDPI: 203, deviceWidth: 384 }] },
    });
  }
  if (String(url).includes("GetDeviceInfo")) {
    return jsonResponse({ statusCode: 0, resultInfo: { type: 9, name: "LD0801-Y6073210160", deviceDPI: 203, deviceWidth: 384 } });
  }
  if (String(url).includes("OpenPrinter")) {
    return jsonResponse({ statusCode: 0, resultInfo: true });
  }
  return jsonResponse({ statusCode: -1 }, 500);
});
const openOk = await connectDtpwebLabelPrinter();
check("connect_open_printer_success", openOk.ok === true && openOk.deviceName === "LD0801-Y6073210160");

resetDtpwebTransportForTests();
mockFetch(async (url) => {
  if (String(url).includes("local/ServerInfo")) {
    return jsonResponse({ statusCode: 0, resultInfo: { httpPort: 15216 } });
  }
  if (String(url).includes("SetSupportedPrinters")) {
    return jsonResponse({ statusCode: 0 });
  }
  if (String(url).includes("GetPrinters")) {
    return jsonResponse({
      statusCode: 0,
      resultInfo: { printers: [{ type: 5, name: "LD0801-Y6073210160", isOnline: true }] },
    });
  }
  if (String(url).includes("GetDeviceInfo")) {
    return jsonResponse({ statusCode: 0, resultInfo: { type: 9, name: "LD0801-Y6073210160" } });
  }
  if (String(url).includes("OpenPrinter")) {
    return jsonResponse({ statusCode: 3, resultInfo: "LPA_NOSUPPORTED_PRINTER" });
  }
  return jsonResponse({ statusCode: -1 }, 500);
});
const openFail = await connectDtpwebLabelPrinter();
check("connect_open_printer_fail", !openFail.ok && openFail.stage === "dtpweb_open_printer_failed");

// --- Print-job adapter tests (mocked HTTP only; gate stays false in production) ---

resetDtpwebTransportForTests();
setDtpwebPrintJobsEnabledForTests(undefined);
mockFetch(connectMockHandler());
const gatedApi = await connectMockPrinter();
check("gate_blocks_start_job", gatedApi.startJob({ width: 15, height: 10, orientation: 0 }) === undefined);
check("gate_blocks_draw_text", gatedApi.drawText({ text: "MLJ", x: 0.35, y: 0.35, width: 7, fontHeight: 1.7 }) === false);
check("gate_blocks_commit", (await gatedApi.commitJob()).statusCode === 19);

setDtpwebPrintJobsEnabledForTests(true);
const capturedRequests = [];
mockFetch(async (url, init) => {
  capturedRequests.push({ url: String(url), init });
  const s = String(url);
  if (s.includes("local/ServerInfo")) {
    return jsonResponse({ statusCode: 0, resultInfo: { httpPort: 15216 } });
  }
  if (s.includes("SetSupportedPrinters") || s.includes("GetPrinters") || s.includes("GetDeviceInfo") || s.includes("OpenPrinter")) {
    return connectMockHandler()(url);
  }
  if (s.includes("StartJob")) {
    return jsonResponse({ statusCode: 0, resultInfo: true });
  }
  if (s.includes("DrawText")) {
    return jsonResponse({ statusCode: 0, resultInfo: true });
  }
  if (s.includes("Draw2DQRCode")) {
    return jsonResponse({ statusCode: 0, resultInfo: true });
  }
  if (s.includes("CommitJob")) {
    return jsonResponse({ statusCode: 0, resultInfo: { printed: true } });
  }
  return jsonResponse({ statusCode: -1 }, 500);
});

const apiNoStart = await connectMockPrinter({}, { reset: true, installFetch: false });
check(
  "draw_before_start_blocked",
  apiNoStart.drawText({ text: "x", x: 0, y: 0, width: 1, fontHeight: 1 }) === false,
);

const apiPipeline = await connectMockPrinter({}, { reset: true, installFetch: false });
const job = apiPipeline.startJob({ width: 15, height: 10, orientation: 0 });
check("start_job_local_success", job !== undefined);
check(
  "draw_text_coord_conversion",
  apiPipeline.drawText({
    text: "MLJ",
    x: 0.35,
    y: 0.35,
    width: 7.65,
    fontHeight: 1.7,
    autoReturn: 0,
  }) === true,
);
check(
  "draw_text_autoreturn_preserved",
  apiPipeline.drawText({
    text: "Ring Name",
    x: 0.35,
    y: 2.13,
    width: 7.65,
    fontHeight: 1.35,
    autoReturn: 1,
  }) === true,
);
check(
  "draw_qrcode_mapping",
  apiPipeline.drawQRCode({
    text: "SKU123",
    x: 8.3,
    y: 1.65,
    width: 7,
    height: 7,
    eccLevel: 0,
  }) === true,
);

capturedRequests.length = 0;
const commitOk = await apiPipeline.commitJob();
check("commit_job_success", commitOk.statusCode === 0);

const startReq = capturedRequests.find((r) => r.url.includes("StartJob"));
const textReqs = capturedRequests.filter((r) => r.url.includes("DrawText"));
const qrReq = capturedRequests.find((r) => r.url.includes("Draw2DQRCode"));
const commitReq = capturedRequests.find((r) => r.url.includes("CommitJob"));

check("http_start_job_request", !!startReq);
check("http_draw_text_requests", textReqs.length === 2);
check("http_draw2d_qrcode_request", !!qrReq && !qrReq.url.includes("DrawQRCode"));
check("http_commit_job_request", !!commitReq);

if (startReq) {
  const q = parseUrlQuery(startReq.url);
  check("start_job_width_1500", q.width === "1500");
  check("start_job_height_1000", q.height === "1000");
  check("start_job_orientation_0", q.orientation === "0");
  check("start_job_scale_unit", q.scaleUnit === "1");
  check("start_job_name", q.jobName === "dtpweb");
  check("start_job_action_4096", q.action === "4096");
}

if (textReqs[0]) {
  const q = parseUrlQuery(textReqs[0].url);
  check("draw_text_x_units", q.x === String(mmToDtpwebUnits(0.35)));
  check("draw_text_y_units", q.y === String(mmToDtpwebUnits(0.35)));
  check("draw_text_width_units", q.width === String(mmToDtpwebUnits(7.65)));
  check("draw_text_font_height_units", q.fontHeight === String(mmToDtpwebUnits(1.7)));
  check("draw_text_autoreturn_0", q.autoReturn === "0");
  check("draw_text_content", q.text === "MLJ");
}

if (textReqs[1]) {
  const q = parseUrlQuery(textReqs[1].url);
  check("draw_text_autoreturn_1", q.autoReturn === "1");
}

if (qrReq) {
  const q = parseUrlQuery(qrReq.url);
  check("qr_x_units", q.x === String(mmToDtpwebUnits(8.3)));
  check("qr_y_units", q.y === String(mmToDtpwebUnits(1.65)));
  check("qr_width_units", q.width === String(mmToDtpwebUnits(7)));
  check("qr_height_units", q.height === String(mmToDtpwebUnits(7)));
  check("qr_ecc_level_0", q.eccLevel === "0");
  check("qr_text", q.text === "SKU123");
}

// StartJob failure
setDtpwebPrintJobsEnabledForTests(true);
const apiStartFail = await connectMockPrinter({
  handler: (url) => {
    if (String(url).includes("StartJob")) {
      return jsonResponse({ statusCode: 8, resultInfo: "ERROR_START_JOB" });
    }
    return jsonResponse({ statusCode: 0, resultInfo: true });
  },
});
apiStartFail.startJob({ width: 15, height: 10, orientation: 0 });
apiStartFail.drawText({ text: "MLJ", x: 0.35, y: 0.35, width: 7, fontHeight: 1.7 });
const startFailResult = await apiStartFail.commitJob();
check("start_job_failure", startFailResult.statusCode === 8);

// DrawText failure
setDtpwebPrintJobsEnabledForTests(true);
const apiDrawFail = await connectMockPrinter({
  handler: (url) => {
    if (String(url).includes("DrawText")) {
      return jsonResponse({ statusCode: 10, resultInfo: "INVALID_FONT_NAME" });
    }
    return jsonResponse({ statusCode: 0, resultInfo: true });
  },
});
apiDrawFail.startJob({ width: 15, height: 10, orientation: 0 });
apiDrawFail.drawText({ text: "MLJ", x: 0.35, y: 0.35, width: 7, fontHeight: 1.7 });
const drawFailResult = await apiDrawFail.commitJob();
check("draw_text_failure", drawFailResult.statusCode === 10);

// QR failure
setDtpwebPrintJobsEnabledForTests(true);
const apiQrFail = await connectMockPrinter({
  handler: (url) => {
    if (String(url).includes("Draw2DQRCode")) {
      return jsonResponse({ statusCode: 1, resultInfo: "PARAM_ERROR" });
    }
    return jsonResponse({ statusCode: 0, resultInfo: true });
  },
});
apiQrFail.startJob({ width: 15, height: 10, orientation: 0 });
apiQrFail.drawQRCode({ text: "SKU", x: 1, y: 1, width: 7, height: 7, eccLevel: 0 });
const qrFailResult = await apiQrFail.commitJob();
check("qr_failure", qrFailResult.statusCode === 1);

// CommitJob failure
setDtpwebPrintJobsEnabledForTests(true);
const apiCommitFail = await connectMockPrinter({
  handler: (url) => {
    if (String(url).includes("CommitJob")) {
      return jsonResponse({ statusCode: 16, resultInfo: "ERROR_PRINTER_NOT_AVAILABLE" });
    }
    return jsonResponse({ statusCode: 0, resultInfo: true });
  },
});
apiCommitFail.startJob({ width: 15, height: 10, orientation: 0 });
apiCommitFail.drawQRCode({ text: "SKU", x: 1, y: 1, width: 7, height: 7, eccLevel: 0 });
const commitFailResult = await apiCommitFail.commitJob();
check("commit_job_failure", commitFailResult.statusCode === 16);

// dtpweb unavailable — BLE fallback preserved (static)
const printerService = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/labelPrinterService.ts"),
  "utf8",
);
const labelTagPrintJob = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/labelTagPrintJob.ts"),
  "utf8",
);
const labelDesignConfig = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/labelDesignConfig.ts"),
  "utf8",
);
const labelDesignLayout = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/labelDesignLayout.ts"),
  "utf8",
);
const stickerPreview = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/components/StickerPrintPreview.tsx"),
  "utf8",
);
const dtpwebTransport = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/labelPrinterDtpwebTransport.ts"),
  "utf8",
);

check("ble_path_preserved", printerService.includes("connectBleLabelPrinter") && printerService.includes("requestDevice"));
check("dtpweb_try_first", printerService.includes("connectDtpwebLabelPrinter") && printerService.includes("falling back to BLE"));
check("ble_fallback_on_dtpweb_fail", printerService.includes("connectBleLabelPrinter"));
check("label_tag_print_job_untouched", !labelTagPrintJob.includes("dtpweb"));
check("layout_15x10_unchanged", labelDesignConfig.includes("widthMm: 15") && labelDesignConfig.includes("heightMm: 10"));
check("layout_mm_unchanged", labelDesignLayout.includes("LPAPI_USES_MILLIMETRES"));
check("a4_unchanged", STICKER_PRINT_CONFIG.stickerWidthMm === 32 && stickerPreview.includes("size: A4 portrait"));
check("commit_job_timeout_60s", dtpwebTransport.includes("COMMIT_JOB_TIMEOUT_MS = 60000"));
check("production_gate_still_false", DTPWEB_PRINT_JOBS_ENABLED === false);

resetDtpwebTransportForTests();
setDtpwebPrintJobsEnabledForTests(undefined);

if (failed) {
  console.error(`\n${failed} dtpweb transport check(s) failed`);
  process.exit(1);
}
console.log("\nAll dtpweb transport checks passed");
