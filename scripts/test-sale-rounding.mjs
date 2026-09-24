/**
 * Multi-item sale rounding — client totals must match server computeSaleLineItem.
 */
import {
  computeSaleLineItem,
  roundMoney,
  assertSubmittedMoney,
} from "../artifacts/api-server/src/lib/saleCalculation.ts";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const rate = 125000;

function clientStyleLine(netWeight, pcs, mcType, mcVal) {
  const net = parseFloat(netWeight);
  const p = Math.max(1, pcs);
  const rawMetalValue = rate * net * p;
  const rawMaking = mcType === "fixed" ? mcVal * p : (rawMetalValue * mcVal) / 100;
  const rawTaxable = rawMetalValue + rawMaking;
  const rawGst = rawTaxable * 0.03;
  const rawLineTotal = rawTaxable + rawGst;
  return {
    metalValue: roundMoney(rawMetalValue),
    makingChargeAmount: roundMoney(rawMaking),
    taxableValue: roundMoney(rawTaxable),
    gstAmount: roundMoney(rawGst),
    lineTotal: roundMoney(rawLineTotal),
  };
}

const line1 = computeSaleLineItem(
  { pcs: 1, netWeight: "0.153", makingChargeType: "percentage", makingChargeValue: "20", productWeight: "0.153" },
  rate,
);
const line2Fixed = computeSaleLineItem(
  { pcs: 2, netWeight: "0.127", makingChargeType: "percentage", makingChargeValue: "15", productWeight: "0.127" },
  rate,
);

const client1 = clientStyleLine("0.153", 1, "percentage", 20);
const client2 = clientStyleLine("0.127", 2, "percentage", 15);

check("line1_metal", assertSubmittedMoney("metalValue", client1.metalValue, line1.metalValue) === null);
check("line1_total", assertSubmittedMoney("lineTotal", client1.lineTotal, line1.lineTotal) === null);
check("line2_total", assertSubmittedMoney("lineTotal", client2.lineTotal, line2Fixed.lineTotal) === null);

const serverTotal = roundMoney(line1.lineTotal + line2Fixed.lineTotal);
const clientTotal = roundMoney(client1.lineTotal + client2.lineTotal);
check("multi_item_total", assertSubmittedMoney("totalAmount", clientTotal, serverTotal) === null, `server=${serverTotal} client=${clientTotal}`);

if (failed) {
  console.error(`FAILED: ${failed}`);
  process.exit(1);
}
console.log("ALL_SALE_ROUNDING_CHECKS_PASS");
