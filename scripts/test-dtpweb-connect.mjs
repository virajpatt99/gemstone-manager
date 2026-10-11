/**
 * Live read-only dtpweb connect smoke test (checkServer → getPrinters → openPrinter).
 * Does NOT call startJob / drawText / commitJob.
 * Run: node node_modules/.pnpm/tsx@4.21.0/node_modules/tsx/dist/cli.mjs --tsconfig artifacts/jewelry-shop/tsconfig.json scripts/test-dtpweb-connect.mjs
 */
import {
  connectDtpwebLabelPrinter,
  pickSupportedDtpwebPrinter,
  probeDtpwebServer,
  resetDtpwebTransportForTests,
} from "../artifacts/jewelry-shop/src/lib/labelPrinterDtpwebTransport.ts";

globalThis.window = {
  isSecureContext: true,
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
};

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

resetDtpwebTransportForTests();

const server = await probeDtpwebServer();
check("checkServer", server.ok, server.ok ? server.serverInfo?.version : server.detail);
if (!server.ok) {
  process.exit(1);
}

const response = await fetch(`http://127.0.0.1:${server.httpPort}/lpapi/GetPrinters?onlyOnline=true&onlyLocal=true&onlySupported=true`, {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
  body: "",
});
const printersBody = await response.json();
const printers = printersBody.resultInfo?.printers ?? [];
check("getPrinters", printersBody.statusCode === 0, `count=${printers.length}`);

const picked = pickSupportedDtpwebPrinter(printers);
check("find_ld0801", picked?.name?.includes("LD0801"), picked?.name ?? "not found");

const connect = await connectDtpwebLabelPrinter();
check(
  "openPrinter",
  connect.ok,
  connect.ok ? connect.deviceName : `${connect.stage}: ${connect.detail}`,
);

if (connect.ok) {
  console.log("\nConnect Printer → dtpweb → openPrinter: SUCCESS (no print job sent)");
} else {
  console.log("\nConnect Printer → dtpweb → openPrinter: FAILED at", connect.stage, connect.detail);
}

process.exit(failed > 0 ? 1 : 0);
