/**
 * Focused tests for local PostgreSQL inet_server_addr() loopback recognition.
 * Run: node scripts/test-local-loopback-server-addr.mjs
 */
import { isLocalLoopbackServerAddr } from "./lib/business-ref-local-db.mjs";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

check("accept_127_0_0_1", isLocalLoopbackServerAddr("127.0.0.1"));
check("accept_127_0_0_1_slash_32", isLocalLoopbackServerAddr("127.0.0.1/32"));
check("accept_ipv6_loopback", isLocalLoopbackServerAddr("::1"));
check("accept_ipv6_loopback_cidr", isLocalLoopbackServerAddr("::1/128"));
check("reject_non_loopback_ipv4", !isLocalLoopbackServerAddr("192.168.1.10"));
check("reject_non_loopback_cidr", !isLocalLoopbackServerAddr("10.0.0.5/32"));
check("reject_public_ipv4", !isLocalLoopbackServerAddr("8.8.8.8"));
check("null_addr_ok_for_socket", isLocalLoopbackServerAddr(null));
check("empty_addr_ok", isLocalLoopbackServerAddr(""));

const preflight = readFileSync(
  path.join(root, "scripts/preflight-local-active-huid-duplicates.mjs"),
  "utf8",
);
check("preflight_uses_helper", preflight.includes("isLocalLoopbackServerAddr"));
check(
  "preflight_no_exact_only_compare",
  !preflight.includes('!["127.0.0.1", "::1"].includes(addr)'),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll local loopback addr checks passed");
