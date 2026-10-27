/**
 * Client-style line preview: fixed making charge before metal rate is entered.
 */
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

function previewLine(metalRate, netWeight, mcType, mcVal, pcs = 1) {
  const net = parseFloat(netWeight);
  const p = Math.max(1, pcs);
  const rate = parseFloat(String(metalRate)) || 0;
  const rawMetalValue = rate > 0 && net > 0 ? rate * net * p : 0;
  const mc = Math.max(0, parseFloat(String(mcVal)) || 0);
  const rawMaking = mcType === "fixed" ? mc * p : rawMetalValue > 0 ? (rawMetalValue * mc) / 100 : 0;
  return Math.round(rawMaking * 100) / 100;
}

check("fixed_making_without_rate", previewLine(0, "20.13", "fixed", 5000) === 5000);
check("fixed_making_with_rate", previewLine(15000, "20.13", "fixed", 5000) === 5000);
check("percent_without_rate", previewLine(0, "20.13", "percentage", 10) === 0);

if (failed) process.exit(1);
console.log("ALL_SALE_MAKING_CHARGE_PREVIEW_CHECKS_PASS");
