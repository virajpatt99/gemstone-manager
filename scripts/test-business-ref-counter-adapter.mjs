// Run: npm exec --prefix scripts tsx -- scripts/test-business-ref-counter-adapter.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BUSINESS_REF_COUNTER_UPSERT_MARKERS,
  createPostgresBusinessRefCounterAdapter,
  parseBusinessRefCounterLastValue,
} from "../artifacts/api-server/src/lib/businessRefCounter.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const adapterSource = fs.readFileSync(
  path.join(root, "artifacts/api-server/src/lib/businessRefCounter.ts"),
  "utf8",
);

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

function createMockTx(handler) {
  const calls = [];
  return {
    calls,
    async execute(query) {
      calls.push(query);
      return handler(query, calls.length);
    },
  };
}

async function expectThrows(fn, expectedSubstring) {
  try {
    await fn();
    return false;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return msg.includes(expectedSubstring);
  }
}

// SQL shape (source + markers; Drizzle SQL objects are opaque in mocks)
for (const marker of BUSINESS_REF_COUNTER_UPSERT_MARKERS) {
  check(`sql_marker_${marker.slice(0, 12).replace(/\W/g, "_")}`, adapterSource.includes(marker));
}
const shapeTx = createMockTx(() => ({ rows: [{ last_value: 1 }] }));
await createPostgresBusinessRefCounterAdapter(shapeTx).reserveNext("GR");
check("sql_execute_called", shapeTx.calls.length === 1 && shapeTx.calls[0] != null);

// First value
const firstTx = createMockTx(() => ({ rows: [{ last_value: 1 }] }));
const first = await createPostgresBusinessRefCounterAdapter(firstTx).reserveNext("PUR");
check("first_value_one", first === 1);

// Increment (simulated DB returning 2 on second call)
let grCalls = 0;
const incTx = createMockTx(() => {
  grCalls += 1;
  return { rows: [{ last_value: grCalls }] };
});
const incAdapter = createPostgresBusinessRefCounterAdapter(incTx);
const a = await incAdapter.reserveNext("GR");
const b = await incAdapter.reserveNext("GR");
check("increment_monotonic", a === 1 && b === 2);
check("increment_two_executes", incTx.calls.length === 2);

// String-valued result
const strTx = createMockTx(() => ({ rows: [{ last_value: "15" }] }));
const strVal = await createPostgresBusinessRefCounterAdapter(strTx).reserveNext("GC");
check("parse_string_last_value", strVal === 15);

check("parse_number_last_value", parseBusinessRefCounterLastValue(7) === 7);
check("parse_string_direct", parseBusinessRefCounterLastValue("10000") === 10000);

// Missing / invalid results
check(
  "missing_row",
  await expectThrows(
    () => createPostgresBusinessRefCounterAdapter(createMockTx(() => ({ rows: [] }))).reserveNext("GR"),
    "no row returned",
  ),
);
check(
  "missing_last_value",
  await expectThrows(
    () =>
      createPostgresBusinessRefCounterAdapter(createMockTx(() => ({ rows: [{}] }))).reserveNext("GR"),
    "missing last_value",
  ),
);
check(
  "invalid_zero",
  await expectThrows(() => Promise.resolve(parseBusinessRefCounterLastValue(0)), "invalid last_value"),
);
check(
  "invalid_negative",
  await expectThrows(() => Promise.resolve(parseBusinessRefCounterLastValue(-1)), "invalid last_value"),
);
check(
  "invalid_nan_string",
  await expectThrows(() => Promise.resolve(parseBusinessRefCounterLastValue("abc")), "invalid last_value"),
);

// Empty namespace (no execute)
const emptyTx = createMockTx(() => ({ rows: [{ last_value: 1 }] }));
check(
  "empty_namespace",
  await expectThrows(
    () => createPostgresBusinessRefCounterAdapter(emptyTx).reserveNext("   "),
    "BUSINESS_REF_NAMESPACE_REQUIRED",
  ),
);
check("empty_namespace_no_execute", emptyTx.calls.length === 0);
// Namespace trim (still one execute; bound param is trimmed in JS before sql)
const trimTx = createMockTx(() => ({ rows: [{ last_value: 1 }] }));
await createPostgresBusinessRefCounterAdapter(trimTx).reserveNext("  GT  ");
check("namespace_trimmed_one_execute", trimTx.calls.length === 1);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll business ref counter adapter checks passed");
