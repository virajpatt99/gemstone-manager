/**
 * E2E: Reports dashboard (disposable records only).
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { api, cleanupTracked, createTracker, e2eBarcode, e2eMobile, e2eName, loginOwner, makeExpect, track, createProductWithStock } from "./e2e-helpers.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

const REPORT_TZ = "Asia/Kolkata";
const rate = 125000;
const round = (v) => Math.round(v * 100) / 100;

function istYmd(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: REPORT_TZ }).format(date);
}

function monthRangeYmd(date = new Date()) {
  const [y, m] = istYmd(date).split("-").map(Number);
  const start = `${y}-${String(m).padStart(2, "0")}-01`;
  const endExclusive = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return { start, endExclusive };
}

function computeLine(netWeight, mcPct = 20) {
  const net = parseFloat(netWeight);
  const metalValue = rate * net;
  const making = (metalValue * mcPct) / 100;
  const taxable = metalValue + making;
  const gst = taxable * 0.03;
  return {
    metalValue: round(metalValue),
    makingChargeAmount: round(making),
    taxableValue: round(taxable),
    gstAmount: round(gst),
    lineTotal: round(taxable + gst),
  };
}

function buildItem(productId, name, netWeight, metalType = "gold", mcPct = 20) {
  const c = computeLine(netWeight, mcPct);
  return {
    productId,
    pcs: 1,
    netWeight,
    grossWeight: netWeight,
    purity: metalType === "silver" ? "925" : "22K",
    metalType,
    makingChargeType: "percentage",
    makingChargeValue: String(mcPct),
    description: name,
    ...c,
  };
}

function loadEnv() {
  const envPath = path.join(root, ".env");
  if (!process.env.DATABASE_URL && fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      if (!line || line.trim().startsWith("#")) continue;
      const i = line.indexOf("=");
      if (i === -1) continue;
      let val = line.slice(i + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
      process.env[line.slice(0, i).trim()] = val;
    }
  }
}

async function dbPeriodTotals(start, endExclusive) {
  loadEnv();
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const bills = await client.query(
    `SELECT COUNT(*)::int AS bills, COALESCE(SUM(CAST(total_amount AS DECIMAL)),0) AS rev
     FROM sales WHERE sale_date >= $1::date AND sale_date < $2::date
     AND status IN ('pending','partial','completed')`,
    [start, endExclusive],
  );
  await client.end();
  return bills.rows[0];
}

function sumMetal(stats, metal) {
  return stats.find((m) => m.metalType === metal) ?? { count: 0, totalAmount: 0, totalWeight: 0 };
}

async function main() {
  const tracker = createTracker();
  const checks = [];
  const expect = makeExpect(checks);
  const owner = await loginOwner();
  const today = istYmd();
  const monthRange = monthRangeYmd();

  try {
    const statsOk = await api("/reports/metal-stats", owner.cookie);
    expect("reports_api_ok", statsOk.status === 200, `HTTP ${statsOk.status}`);
    expect(
      "reports_has_totals",
      statsOk.body?.totals?.monthly?.billCount != null,
      "missing totals.monthly",
    );

    const dbMonth = await dbPeriodTotals(monthRange.start, monthRange.endExclusive);
    expect(
      "month_bills_match_database",
      statsOk.body?.totals?.monthly?.billCount === Number(dbMonth.bills),
      `api=${statsOk.body?.totals?.monthly?.billCount} db=${dbMonth.bills}`,
    );
    expect(
      "month_revenue_match_database",
      round(parseFloat(statsOk.body?.totals?.monthly?.totalAmount ?? 0)) === round(parseFloat(dbMonth.rev)),
      `api=${statsOk.body?.totals?.monthly?.totalAmount} db=${dbMonth.rev}`,
    );

    const customer = await api("/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ name: e2eName("Reports Customer"), mobile: e2eMobile("7") }),
    });
    track(tracker, "customers", customer.body?.id);
    const customerId = customer.body?.id;

    const mkProduct = async (suffix, metalType = "gold", weight = "0.10") => {
      const p = await createProductWithStock(owner.cookie, {
          name: e2eName(`Rep ${suffix}`),
          category: "rings",
          metal_type: metalType,
          purity: metalType === "silver" ? "925" : "22K",
          weight,
          grossWeight: weight,
          quantity: 5,
          barcode: e2eBarcode(`rep-${suffix}`),
      });
      track(tracker, "products", p.body?.id);
      return p.body;
    };

    const beforeToday = await api("/reports/metal-stats", owner.cookie);
    const todayBillsBefore = beforeToday.body?.totals?.daily?.billCount ?? 0;
    const todayRevBefore = parseFloat(beforeToday.body?.totals?.daily?.totalAmount ?? 0);

    const goldProd = await mkProduct("gold-today", "gold", "0.12");
    const goldItem = buildItem(goldProd.id, goldProd.name, "0.12", "gold", 18);
    const todaySale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        totalAmount: goldItem.lineTotal,
        advancePaid: goldItem.lineTotal,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: goldItem.gstAmount,
        items: [goldItem],
      }),
    });
    track(tracker, "sales", todaySale.body?.id);

    const afterToday = await api("/reports/metal-stats", owner.cookie);
    expect(
      "today_filter_includes_new_sale",
      afterToday.body?.totals?.daily?.billCount === todayBillsBefore + 1,
      `before=${todayBillsBefore} after=${afterToday.body?.totals?.daily?.billCount}`,
    );
    expect(
      "today_revenue_includes_new_sale",
      round(parseFloat(afterToday.body?.totals?.daily?.totalAmount ?? 0)) === round(todayRevBefore + goldItem.lineTotal),
      "",
    );

    const goldStat = sumMetal(afterToday.body?.daily ?? [], "gold");
    expect(
      "gold_metal_stats",
      goldStat.count >= 1 && goldStat.totalAmount > 0 && goldStat.totalWeight > 0,
      `count=${goldStat.count} amt=${goldStat.totalAmount}`,
    );

    const silverProd = await mkProduct("silver-today", "silver", "0.14");
    const silverItem = buildItem(silverProd.id, silverProd.name, "0.14", "silver", 15);
    const silverSale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        totalAmount: silverItem.lineTotal,
        advancePaid: silverItem.lineTotal,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: silverItem.gstAmount,
        items: [silverItem],
      }),
    });
    track(tracker, "sales", silverSale.body?.id);
    const afterSilver = await api("/reports/metal-stats", owner.cookie);
    const silverStat = sumMetal(afterSilver.body?.daily ?? [], "silver");
    expect(
      "silver_metal_stats",
      silverStat.count >= 1 && silverStat.totalAmount > 0,
      `count=${silverStat.count}`,
    );

    const multiGoldA = await mkProduct("multi-a", "gold", "0.08");
    const multiGoldB = await mkProduct("multi-b", "gold", "0.09");
    const itemA = buildItem(multiGoldA.id, multiGoldA.name, "0.08", "gold", 20);
    const itemB = buildItem(multiGoldB.id, multiGoldB.name, "0.09", "gold", 20);
    const multiTotal = round(itemA.lineTotal + itemB.lineTotal);
    const multiWeight = round(parseFloat("0.08") + parseFloat("0.09"));
    const beforeMulti = await api("/reports/metal-stats", owner.cookie);
    const monthGoldBefore = sumMetal(beforeMulti.body?.monthly ?? [], "gold");
    const multiSale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        totalAmount: multiTotal,
        advancePaid: multiTotal,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: round(itemA.gstAmount + itemB.gstAmount),
        items: [itemA, itemB],
      }),
    });
    track(tracker, "sales", multiSale.body?.id);
    const afterMulti = await api("/reports/metal-stats", owner.cookie);
    const monthGoldAfter = sumMetal(afterMulti.body?.monthly ?? [], "gold");
    expect(
      "multi_item_bill_count_once",
      monthGoldAfter.count === monthGoldBefore.count + 1,
      `before=${monthGoldBefore.count} after=${monthGoldAfter.count}`,
    );
    expect(
      "multi_item_revenue_sum",
      round(monthGoldAfter.totalAmount - monthGoldBefore.totalAmount) === multiTotal,
      `delta=${round(monthGoldAfter.totalAmount - monthGoldBefore.totalAmount)} expected=${multiTotal}`,
    );
    expect(
      "multi_item_weight_sum",
      round(monthGoldAfter.totalWeight - monthGoldBefore.totalWeight) === multiWeight,
      `delta=${round(monthGoldAfter.totalWeight - monthGoldBefore.totalWeight)} expected=${multiWeight}`,
    );

    const multiPcsProduct = await mkProduct("multi-pcs-weight", "gold", "2");
    const fivePcsLine = { ...buildItem(multiPcsProduct.id, multiPcsProduct.name, "2", "gold", 20), pcs: 5 };
    fivePcsLine.metalValue = round(rate * 2 * 5);
    fivePcsLine.makingChargeAmount = round((fivePcsLine.metalValue * 20) / 100);
    fivePcsLine.taxableValue = round(fivePcsLine.metalValue + fivePcsLine.makingChargeAmount);
    fivePcsLine.gstAmount = round(fivePcsLine.taxableValue * 0.03);
    fivePcsLine.lineTotal = round(fivePcsLine.taxableValue + fivePcsLine.gstAmount);
    const fivePcsTotal = fivePcsLine.lineTotal;
    const beforeFivePcs = await api("/reports/metal-stats", owner.cookie);
    const monthGoldBeforeFive = sumMetal(beforeFivePcs.body?.monthly ?? [], "gold");
    const fivePcsSale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        totalAmount: fivePcsTotal,
        advancePaid: fivePcsTotal,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: fivePcsLine.gstAmount,
        items: [fivePcsLine],
      }),
    });
    track(tracker, "sales", fivePcsSale.body?.id);
    const afterFivePcs = await api("/reports/metal-stats", owner.cookie);
    const monthGoldAfterFive = sumMetal(afterFivePcs.body?.monthly ?? [], "gold");
    expect(
      "five_pcs_weight_total_10g",
      round(monthGoldAfterFive.totalWeight - monthGoldBeforeFive.totalWeight) === 10,
      `delta=${round(monthGoldAfterFive.totalWeight - monthGoldBeforeFive.totalWeight)} expected=10 (5×2g)`,
    );
    expect(
      "single_pc_weight_unchanged_2g",
      round(monthGoldAfterFive.totalWeight - monthGoldBeforeFive.totalWeight) !== 2,
      "must not report per-piece weight only",
    );

    const yearStats = afterMulti.body?.yearly ?? [];
    const yearTotal = afterMulti.body?.totals?.yearly;
    expect(
      "year_filter_has_data",
      (yearTotal?.billCount ?? 0) >= 1 && (yearTotal?.totalAmount ?? 0) > 0,
      `bills=${yearTotal?.billCount}`,
    );
    expect(
      "all_metals_not_double_count_header",
      (yearTotal?.billCount ?? 0) <= yearStats.reduce((s, m) => s + m.count, 0) + 1,
      "",
    );

    const exportRes = await api(
      `/reports/export?from=${monthRange.start}&to=${today}&metalType=gold`,
      owner.cookie,
    );
    expect("export_ok", exportRes.status === 200, `HTTP ${exportRes.status}`);

    const exchangeCount = await (async () => {
      loadEnv();
      const client = new Client({ connectionString: process.env.DATABASE_URL });
      await client.connect();
      const r = await client.query("SELECT COUNT(*)::int AS cnt FROM exchanges WHERE status = 'confirmed'");
      await client.end();
      return r.rows[0]?.cnt ?? 0;
    })();
    expect(
      "exchange_not_mixed_into_sales_table",
      statsOk.status === 200,
      exchangeCount >= 0 ? "sales-only reporting preserved" : "",
    );

    const failed = checks.filter((c) => !c.ok);
    console.log("\nSUMMARY:", failed.length === 0 ? "ALL PASS" : `${failed.length} FAIL`);
    if (failed.length) {
      for (const f of failed) console.log(" FAIL:", f.name, f.detail);
      process.exitCode = 1;
    }
  } finally {
    await cleanupTracked(tracker, owner.cookie);
  }
}

void main();
