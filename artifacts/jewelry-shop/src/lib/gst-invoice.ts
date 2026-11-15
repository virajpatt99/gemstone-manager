import { formatPurityLabel } from "./purity";
import type { Language } from "./i18n";
import { getInvoiceLabels, getPaymentMethodLabel } from "./invoice-i18n";
import { lineItemDisplayName, productDisplayName } from "./itemDisplay";
import { amountWordsCore } from "./amount-in-words";
import {
  INVOICE_FIELD_ID,
  ROWS_PER_PAGE,
  TABLE_CELL_ID,
  TABLE_COL_WIDTHS,
  buildInvoiceStyles,
  derivePaymentStatus,
  escapeHtml,
  planFrontPages,
  truncateText,
  type FrontPagePlan,
  type InvoiceFieldId,
  type TableCellId,
} from "./invoice-template-layout";
import {
  BIS_LOGO_ASSET,
  INVOICE_BACK_BANKS,
  INVOICE_BACK_CARE,
  INVOICE_BACK_SHOP,
  INVOICE_BACK_TERMS,
  MLJ_LOGO_ASSET,
} from "./invoice-back-content";

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  upi: "UPI",
  bank_transfer: "Bank Transfer",
  card: "Card",
  mixed: "Mixed Payment",
};

const SHOP = {
  nameLine1: "MAVJIBHAI LAXMANBHAI",
  nameLine2: "JEWELLERS",
  /** Exact locality line between shop name and address (Gujarati). */
  localityGu: "(મેઘપુર વાળા)",
  address: "Opp. Minerva Colddrinks, Nr. Soni Bazar, MG Road, Veraval, Gujarat - 362265",
  phone: "+91 99259 64441",
  gstin: "24AUPPP9571N1ZL",
  state: "Gujarat",
  categories: "GOLD | DIAMOND | SILVER | PLATINUM | CUSTOM JEWELLERY",
  footerThanks: "THANK YOU FOR YOUR TRUST AND SUPPORT",
  footerTagline: "TRADITION | PURITY | RELATIONSHIPS",
};

/** Default HSN for jewellery (precious metal articles). Override per item via InvoiceItem.hsnCode when stored on product. */
export const JEWELLERY_HSN_CODE = "7113";
const DEFAULT_HSN_CODE = JEWELLERY_HSN_CODE;

/** Display-only whole-rupee formatting (half-up). Storage remains 2dp. */
const fmtPlain = (v: number) => {
  const rounded = v >= 0 ? Math.round(v) : -Math.round(-v);
  return rounded.toLocaleString("en-IN", { maximumFractionDigits: 0 });
};

const fmtWt = (v: number) =>
  v.toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export type InvoiceItem = {
  name: string;
  purity?: string | null;
  metalType?: string | null;
  pcs: number;
  grossWeight: string | number;
  netWeight: string | number;
  metalRate?: number;
  metalValue: number;
  makingChargeAmount: number;
  makingChargePercent?: number | null;
  taxableValue: number;
  gstAmount?: number;
  lineTotal?: number;
  hsnCode?: string | null;
  barcode?: string | null;
  productId?: number | null;
  /** Optional Hallmark Unique ID for this invoice line. */
  huid?: string | null;
  /** Snapshotted sale-line pricing. Absent on older invoices, which stay metal plus making charge. */
  pricingMode?: string | null;
  /** Per-piece pre-GST design price. Set only for fixed design pricing. */
  designPrice?: number | null;
};

export type InvoiceCustomer = {
  name: string;
  mobile?: string | null;
  address?: string | null;
  city?: string | null;
  gstin?: string | null;
  state?: string | null;
  customerId?: number | string | null;
  orderId?: string | null;
};

export type InvoiceSnapshot = {
  /** Display invoice heading — includes Gold/Silver book when known (e.g. Gold · MLJ-031). */
  invoiceNo: string;
  /** Stored MLJ-### without book prefix (when available). */
  invoiceNumberRaw?: string | null;
  invoiceBook?: "gold" | "silver" | null;
  date: string;
  customer: InvoiceCustomer;
  items: InvoiceItem[];
  metalRate: number;
  subtotal: number;
  gst: number;
  total: number;
  advancePaid: number;
  remaining: number;
  paymentMethod: string;
  salesPerson?: string | null;
  paymentReference?: string | null;
  paymentStatus?: string | null;
  documentType?: "sale" | "exchange";
  originalSaleRef?: string | null;
  exchangeOriginalValue?: number;
  exchangeDifferenceDirection?: string | null;
  exchangeAdjustmentAmount?: number;
};

/** Explicit semantic map — each property renders into its named invoice field. */
export type InvoiceFieldValues = {
  invoiceNumber: string;
  invoiceDate: string;
  invoiceState: string;
  shopGstin: string;
  customerName: string;
  customerAddress: string;
  customerMobile: string;
  customerGstin: string;
  customerState: string;
  customerId: string;
  orderId: string;
  amountWords: string;
  paymentMode: string;
  paymentReference: string;
  salesPerson: string;
  paymentStatus: string;
  netAmount: string;
  cgst: string;
  sgst: string;
  igst: string;
  tcs: string;
  totalAmount: string;
  amountPaid: string;
  balanceDue: string;
};

/** One table row — each property maps to its named column. */
export type InvoiceItemRowValues = {
  sno: string | number;
  barcode: string;
  description: string;
  hsn: string;
  pcs: string | number;
  grossWeight: string | number;
  netWeight: string | number;
  rate: string;
  making: string;
  amount: string;
  taxable: string;
};

function assetUrl(path: string): string {
  const base = (import.meta.env?.BASE_URL || "/").replace(/\/?$/, "/");
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}${base}${path.replace(/^\//, "")}`;
}

function num(v: unknown): number {
  return parseFloat(String(v)) || 0;
}

type InfoTableRow = {
  leftLabel: string;
  leftValue: unknown;
  leftFieldId?: InvoiceFieldId;
  leftBold?: boolean;
  leftTall?: boolean;
  rightLabel?: string;
  rightValue?: unknown;
  rightFieldId?: InvoiceFieldId;
  rightBold?: boolean;
};

function infoCell(
  kind: "lbl" | "val",
  text: unknown,
  opts?: { fieldId?: InvoiceFieldId; bold?: boolean; tall?: boolean },
): string {
  const cls = [
    kind,
    opts?.bold ? "bold" : "",
    opts?.tall ? "tall" : "",
  ].filter(Boolean).join(" ");
  const v = text == null || text === "" ? "" : escapeHtml(text);
  const field = opts?.fieldId ? ` data-invoice-field="${opts.fieldId}"` : "";
  return `<td class="${cls}"${field}>${v}</td>`;
}

function renderPairInfoTable(rows: InfoTableRow[]): string {
  const body = rows.map((row) => `<tr>
    ${infoCell("lbl", row.leftLabel)}
    ${infoCell("val", row.leftValue, {
      fieldId: row.leftFieldId,
      bold: row.leftBold,
      tall: row.leftTall,
    })}
    ${infoCell("lbl", row.rightLabel ?? "")}
    ${infoCell("val", row.rightValue ?? "", {
      fieldId: row.rightFieldId,
      bold: row.rightBold,
    })}
  </tr>`).join("");
  return `<table class="inv-info-table"><tbody>${body}</tbody></table>`;
}

function renderItemCell(
  cellId: TableCellId,
  value: unknown,
  opts?: { desc?: boolean; num?: boolean; totalRow?: boolean },
): string {
  const v = value == null || value === "" ? "" : escapeHtml(value);
  const cls = [
    opts?.desc ? "desc" : "",
    opts?.num ? "num" : "",
  ].filter(Boolean).join(" ");
  return `<td class="${cls}" data-invoice-field="${cellId}">${v}</td>`;
}

function buildItemRowValues(
  item: InvoiceItem,
  sale: InvoiceSnapshot,
  serial: number,
  lang: Language,
): InvoiceItemRowValues {
  const fixedDesign = item.pricingMode === "fixed_design_price" && item.designPrice != null && item.designPrice > 0;
  const lineRate = fixedDesign
    ? item.designPrice!
    : (item.metalRate != null && item.metalRate > 0 ? item.metalRate : sale.metalRate);
  // Use sale-line HSN when present. Do not invent 7113 for legacy lines missing a snapshot.
  const storedHsn = item.hsnCode != null ? String(item.hsnCode).trim() : "";
  const hsn = storedHsn || "";
  // Product name/description only — HUID is shown under Customer GSTIN (Option C), not here.
  const rawDescription = item.purity
    ? `${item.name} (${formatPurityLabel(item.metalType, item.purity, lang)})`
    : item.name;
  return {
    sno: serial,
    barcode: truncateText(item.barcode ?? "", 24),
    description: rawDescription,
    hsn,
    pcs: item.pcs,
    grossWeight: item.grossWeight,
    netWeight: item.netWeight,
    rate: fmtPlain(lineRate),
    making: fmtPlain(fixedDesign ? 0 : num(item.makingChargeAmount)),
    amount: fmtPlain(fixedDesign ? 0 : num(item.metalValue)),
    taxable: fmtPlain(num(item.taxableValue)),
  };
}

function renderItemRow(row: InvoiceItemRowValues): string {
  return `<tr class="inv-item-row">
    ${renderItemCell(TABLE_CELL_ID.sno, row.sno, { num: true })}
    ${renderItemCell(TABLE_CELL_ID.barcode, row.barcode)}
    ${renderItemCell(TABLE_CELL_ID.description, row.description, { desc: true })}
    ${renderItemCell(TABLE_CELL_ID.hsn, row.hsn)}
    ${renderItemCell(TABLE_CELL_ID.pcs, row.pcs, { num: true })}
    ${renderItemCell(TABLE_CELL_ID.grossWeight, row.grossWeight, { num: true })}
    ${renderItemCell(TABLE_CELL_ID.netWeight, row.netWeight, { num: true })}
    ${renderItemCell(TABLE_CELL_ID.rate, row.rate, { num: true })}
    ${renderItemCell(TABLE_CELL_ID.making, row.making, { num: true })}
    ${renderItemCell(TABLE_CELL_ID.amount, row.amount, { num: true })}
    ${renderItemCell(TABLE_CELL_ID.taxable, row.taxable, { num: true })}
  </tr>`;
}

function renderItemTotalRow(sale: InvoiceSnapshot, L: ReturnType<typeof getInvoiceLabels>): string {
  const totalPcs = sale.items.reduce((a, it) => a + (parseInt(String(it.pcs)) || 0), 0);
  const totalGr = sale.items.reduce((a, it) => {
    const pcs = parseInt(String(it.pcs)) || 1;
    return a + num(it.grossWeight) * pcs;
  }, 0);
  const totalNet = sale.items.reduce((a, it) => {
    const pcs = parseInt(String(it.pcs)) || 1;
    return a + num(it.netWeight) * pcs;
  }, 0);
  return `<tr class="inv-item-row inv-total-row">
    ${renderItemCell(TABLE_CELL_ID.sno, "")}
    ${renderItemCell(TABLE_CELL_ID.barcode, "")}
    ${renderItemCell(TABLE_CELL_ID.description, L.totalAmount.replace(":", ""), { desc: true })}
    ${renderItemCell(TABLE_CELL_ID.hsn, "")}
    ${renderItemCell(TABLE_CELL_ID.pcs, totalPcs, { num: true })}
    ${renderItemCell(TABLE_CELL_ID.grossWeight, fmtWt(totalGr), { num: true })}
    ${renderItemCell(TABLE_CELL_ID.netWeight, fmtWt(totalNet), { num: true })}
    ${renderItemCell(TABLE_CELL_ID.rate, "")}
    ${renderItemCell(TABLE_CELL_ID.making, "")}
    ${renderItemCell(TABLE_CELL_ID.amount, "")}
    ${renderItemCell(TABLE_CELL_ID.taxable, fmtPlain(sale.subtotal), { num: true })}
  </tr>`;
}

function tableHeaderLabel(label: string): string {
  return label.replace(/<br\s*\/?>/gi, " ").replace(/:/g, "").trim();
}

function renderTableHead(L: ReturnType<typeof getInvoiceLabels>): string {
  const th = (id: TableCellId, label: string) =>
    `<th style="width:${TABLE_COL_WIDTHS[id]}">${escapeHtml(tableHeaderLabel(label))}</th>`;
  return `<thead><tr>
    ${th(TABLE_CELL_ID.sno, L.sNo)}
    ${th(TABLE_CELL_ID.barcode, "Item Code / Barcode")}
    ${th(TABLE_CELL_ID.description, L.productDescription.replace(":", ""))}
    ${th(TABLE_CELL_ID.hsn, L.hsnCode.replace(":", ""))}
    ${th(TABLE_CELL_ID.pcs, L.pcs.replace(":", ""))}
    ${th(TABLE_CELL_ID.grossWeight, "Gr. Wt.")}
    ${th(TABLE_CELL_ID.netWeight, "Net Wt.")}
    ${th(TABLE_CELL_ID.rate, L.rate.replace(":", ""))}
    ${th(TABLE_CELL_ID.making, "Making / Labour")}
    ${th(TABLE_CELL_ID.amount, L.amount.replace(":", ""))}
    ${th(TABLE_CELL_ID.taxable, L.taxableValue.replace(":", ""))}
  </tr></thead>`;
}

function renderTableSpacerRow(): string {
  return `<tr class="inv-row-spacer"><td colspan="11"></td></tr>`;
}

function renderItemsTable(
  plan: FrontPagePlan<InvoiceItem>,
  sale: InvoiceSnapshot,
  lang: Language,
): string {
  const L = getInvoiceLabels(lang);
  const rows = plan.items.map((it, i) =>
    renderItemRow(buildItemRowValues(it, sale, plan.startSerial + i, lang)),
  );
  const totalRow = plan.showTotals ? renderItemTotalRow(sale, L) : "";
  const spacerRow = plan.showTotals ? renderTableSpacerRow() : "";
  return `<div class="inv-table-wrap">
    <table class="inv-items">
      ${renderTableHead(L)}
      <tbody>${rows.join("")}${totalRow}${spacerRow}</tbody>
    </table>
  </div>`;
}

export function buildInvoiceFieldValues(sale: InvoiceSnapshot, lang: Language): InvoiceFieldValues {
  const L = getInvoiceLabels(lang);
  const dateStr = sale.date
    ? new Date(sale.date + "T12:00:00").toLocaleDateString("en-GB")
    : new Date().toLocaleDateString("en-GB");
  const cgst = sale.gst / 2;
  const sgst = sale.gst / 2;
  // Invoice shows city only — never fall back to address when city is missing.
  const cityOnly = sale.customer.city != null ? String(sale.customer.city).trim() : "";
  const paymentStatus = sale.paymentStatus?.trim() || derivePaymentStatus(sale);

  return {
    invoiceNumber: sale.invoiceNo,
    invoiceDate: dateStr,
    invoiceState: SHOP.state,
    shopGstin: SHOP.gstin,
    customerName: truncateText(sale.customer.name, 48),
    customerAddress: truncateText(cityOnly, 120),
    customerMobile: sale.customer.mobile ?? "",
    customerGstin: sale.customer.gstin ?? "",
    customerState: sale.customer.state ?? "",
    customerId: sale.customer.customerId != null ? String(sale.customer.customerId) : "",
    orderId: sale.customer.orderId ?? "",
    amountWords: truncateText(`${amountWordsCore(sale.total, lang)} ${L.only}`, 220),
    paymentMode: getPaymentMethodLabel(lang, sale.paymentMethod),
    paymentReference: truncateText(sale.paymentReference ?? "", 48),
    salesPerson: truncateText(sale.salesPerson?.trim() || L.self, 48),
    paymentStatus,
    netAmount: fmtPlain(sale.subtotal),
    cgst: fmtPlain(cgst),
    sgst: fmtPlain(sgst),
    igst: "-",
    tcs: "-",
    totalAmount: fmtPlain(sale.total),
    amountPaid: fmtPlain(sale.advancePaid),
    balanceDue: fmtPlain(Math.max(0, sale.remaining)),
  };
}

function renderHeader(mljLogo: string, bisLogo: string): string {
  // First-page header: approved 3-column layout (logo | shop text + locality/address | BIS).
  // Duplicate-name removal applies to the second-page header only.
  return `<div class="inv-header">
    <img class="inv-mlj-logo" src="${escapeHtml(mljLogo)}" alt="MLJ" />
    <div>
      <div class="inv-shop-name">${escapeHtml(SHOP.nameLine1)}<br/><span class="inv-shop-sub">${escapeHtml(SHOP.nameLine2)}</span></div>
      <div class="inv-shop-locality">${escapeHtml(SHOP.localityGu)}</div>
      <div class="inv-shop-contact">${escapeHtml(SHOP.address)}<br/>${escapeHtml(SHOP.phone)}</div>
    </div>
    <img class="inv-bis" src="${escapeHtml(bisLogo)}" alt="BIS Hallmark" />
  </div>`;
}

/** Short product label for the HUID list (sale-line name; not catalog remapping). */
function huidListProductLabel(item: InvoiceItem): string {
  const raw = item.name != null ? String(item.name).trim() : "";
  if (!raw) return "";
  // Keep the bracket note compact; full name remains in the items table.
  if (raw.length <= 40) return raw;
  return `${raw.slice(0, 39)}…`;
}

/** Option C: numbered sale-line HUIDs under Customer GSTIN (invoice-level list, not one product's ID). */
function renderLineHuidList(sale: InvoiceSnapshot): string {
  const lines = sale.items
    .map((it, idx) => {
      const huid = it.huid != null ? String(it.huid).trim() : "";
      if (!huid) return null;
      return { n: idx + 1, huid, productLabel: huidListProductLabel(it) };
    })
    .filter((x): x is { n: number; huid: string; productLabel: string } => x != null);
  if (lines.length === 0) return "";
  const body = lines
    .map((l) => {
      const label = l.productLabel ? ` (${escapeHtml(l.productLabel)})` : "";
      return `<div class="inv-huid-line">${l.n}: ${escapeHtml(l.huid)}${label}</div>`;
    })
    .join("");
  return `<div class="inv-huid-block" data-invoice-field="line-huids">
    <div class="inv-huid-label">HUID:</div>
    ${body}
  </div>`;
}

function renderExchangeNote(sale: InvoiceSnapshot, lang: Language): string {
  if (sale.documentType !== "exchange") return "";
  const L = getInvoiceLabels(lang);
  const parts: string[] = [L.exchangeInvoice];
  if (sale.originalSaleRef) parts.push(`${L.originalSale} ${sale.originalSaleRef}`);
  if (sale.exchangeOriginalValue != null) {
    parts.push(`${L.originalValueUsed} ${fmtPlain(sale.exchangeOriginalValue)}`);
  }
  if (sale.exchangeDifferenceDirection === "customer_due" && sale.remaining > 0) {
    parts.push(`${L.amountPayable} ${fmtPlain(sale.remaining)}`);
  }
  if (sale.exchangeDifferenceDirection === "adjustment" && (sale.exchangeAdjustmentAmount ?? 0) > 0) {
    parts.push(`${L.adjustmentNoRefund} ${fmtPlain(sale.exchangeAdjustmentAmount ?? 0)}`);
  }
  return `<div class="inv-exchange-note" data-invoice-field="${INVOICE_FIELD_ID.exchangeNote}">${escapeHtml(parts.join(" | "))}</div>`;
}

function renderMetaSection(fields: InvoiceFieldValues, L: ReturnType<typeof getInvoiceLabels>): string {
  return `<div class="inv-section-title">Invoice Information</div>
  ${renderPairInfoTable([
    {
      leftLabel: L.invoiceNo.replace(":", ""),
      leftValue: fields.invoiceNumber,
      leftFieldId: INVOICE_FIELD_ID.invoiceNumber,
      leftBold: true,
      rightLabel: "GSTIN",
      rightValue: fields.shopGstin,
      rightFieldId: INVOICE_FIELD_ID.shopGstin,
    },
    {
      leftLabel: L.invoiceDate.replace(":", ""),
      leftValue: fields.invoiceDate,
      leftFieldId: INVOICE_FIELD_ID.invoiceDate,
    },
  ])}`;
}

function renderCustomerSection(
  fields: InvoiceFieldValues,
  L: ReturnType<typeof getInvoiceLabels>,
  sale?: InvoiceSnapshot,
): string {
  const huidBlock = sale ? renderLineHuidList(sale) : "";
  return `<div class="inv-section-title">${escapeHtml(L.detailsOfReceiver.replace(":", ""))}</div>
  ${renderPairInfoTable([
    {
      leftLabel: L.name.replace(":", ""),
      leftValue: fields.customerName,
      leftFieldId: INVOICE_FIELD_ID.customerName,
      leftBold: true,
      rightLabel: "Customer ID",
      rightValue: fields.customerId,
      rightFieldId: INVOICE_FIELD_ID.customerId,
    },
    {
      leftLabel: (L.city ?? L.address).replace(":", ""),
      leftValue: fields.customerAddress,
      leftFieldId: INVOICE_FIELD_ID.customerAddress,
      leftTall: true,
      rightLabel: "Customer GSTIN",
      rightValue: fields.customerGstin,
      rightFieldId: INVOICE_FIELD_ID.customerGstin,
    },
    {
      leftLabel: L.mobile.replace(":", ""),
      leftValue: fields.customerMobile,
      leftFieldId: INVOICE_FIELD_ID.customerMobile,
    },
  ])}
  ${huidBlock}`;
}

function renderTaxTable(fields: InvoiceFieldValues): string {
  const taxRow = (name: string, rate: string, amount: string, fieldId: InvoiceFieldId) =>
    `<tr>
      <td class="tax-name">${escapeHtml(name)}</td>
      <td class="tax-rate">${escapeHtml(rate)}</td>
      <td class="tax-amt" data-invoice-field="${fieldId}">${escapeHtml(amount)}</td>
    </tr>`;
  return `<table class="inv-tax-table">
    <thead>
      <tr>
        <th>Tax</th>
        <th>Rate</th>
        <th>Amount</th>
      </tr>
    </thead>
    <tbody>
      ${taxRow("CGST", "1.50%", fields.cgst, INVOICE_FIELD_ID.cgst)}
      ${taxRow("SGST", "1.50%", fields.sgst, INVOICE_FIELD_ID.sgst)}
      ${taxRow("IGST", "3.00%", fields.igst, INVOICE_FIELD_ID.igst)}
      ${taxRow("TCS", fields.tcs === "-" ? "-" : "0.10%", fields.tcs, INVOICE_FIELD_ID.tcs)}
    </tbody>
  </table>`;
}

function renderSummaryLine(
  label: string,
  value: string,
  fieldId: InvoiceFieldId,
  opts?: { bold?: boolean; highlight?: boolean },
): string {
  const cls = ["inv-summary-line", opts?.bold ? "bold" : "", opts?.highlight ? "highlight" : ""]
    .filter(Boolean).join(" ");
  return `<div class="${cls}">
    <span class="inv-summary-label">${escapeHtml(label)}</span>
    <span class="inv-summary-value" data-invoice-field="${fieldId}">${escapeHtml(value)}</span>
  </div>`;
}

function renderTotalsSection(fields: InvoiceFieldValues, L: ReturnType<typeof getInvoiceLabels>): string {
  return `<div class="inv-summary-row">
    <div class="inv-amount-words">
      <div class="inv-section-title">${L.rupees.replace(":", "")}</div>
      <div class="inv-amount-words-body" data-invoice-field="${INVOICE_FIELD_ID.amountWords}">${escapeHtml(fields.amountWords)}</div>
    </div>
    <div class="inv-totals-panel">
      ${renderSummaryLine(L.netAmount.replace(":", ""), fields.netAmount, INVOICE_FIELD_ID.netAmount)}
      ${renderTaxTable(fields)}
      ${renderSummaryLine(L.totalAmount.replace(":", ""), fields.totalAmount, INVOICE_FIELD_ID.totalAmount, { bold: true, highlight: true })}
      ${renderSummaryLine(L.advancePaid.replace(":", ""), fields.amountPaid, INVOICE_FIELD_ID.amountPaid)}
      ${renderSummaryLine(L.balanceDue.replace(":", ""), fields.balanceDue, INVOICE_FIELD_ID.balanceDue, { bold: true })}
    </div>
  </div>`;
}

function renderPaymentSection(fields: InvoiceFieldValues, L: ReturnType<typeof getInvoiceLabels>): string {
  return `<div class="inv-payment-block">
    <div class="inv-section-title">${L.payment.replace(":", "")} Details</div>
    ${renderPairInfoTable([
      {
        leftLabel: "Payment Mode",
        leftValue: fields.paymentMode,
        leftFieldId: INVOICE_FIELD_ID.paymentMode,
        rightLabel: "Payment Ref. No.",
        rightValue: fields.paymentReference,
        rightFieldId: INVOICE_FIELD_ID.paymentReference,
      },
      {
        leftLabel: L.salesPerson.replace(":", ""),
        leftValue: fields.salesPerson,
        leftFieldId: INVOICE_FIELD_ID.salesPerson,
        rightLabel: "Payment Status",
        rightValue: fields.paymentStatus,
        rightFieldId: INVOICE_FIELD_ID.paymentStatus,
      },
    ])}
  </div>`;
}

function renderSignatures(L: ReturnType<typeof getInvoiceLabels>): string {
  return `<div class="inv-signatures">
    <div class="inv-sig-box">
      <div class="inv-sig-line">${escapeHtml(L.partySignatory.replace(":", ""))}</div>
    </div>
    <div class="inv-sig-box">
      <div class="inv-sig-line">${escapeHtml(L.authorisedSignatory.replace(":", ""))}</div>
    </div>
  </div>`;
}

function renderFooter(): string {
  return `<div class="inv-footer">
    <div>${escapeHtml(SHOP.footerThanks)}</div>
    <div class="inv-footer-tag">${escapeHtml(SHOP.footerTagline)}</div>
  </div>`;
}

const CARE_ICON_SYMBOL: Record<string, string> = {
  spray: "⌁",
  bed: "☾",
  water: "≋",
  polish: "✦",
  box: "▣",
  cloth: "▤",
};

function renderBackPage(mljLogo: string): string {
  const terms = INVOICE_BACK_TERMS.items.map(
    (text, i) => `<li><span class="inv-back-num">${i + 1}</span><span class="inv-back-gu">${escapeHtml(text)}</span></li>`,
  ).join("");
  const care = INVOICE_BACK_CARE.items.map(
    (item) => `<div class="inv-back-care-item">
      <div class="inv-back-care-icon" aria-hidden="true">${CARE_ICON_SYMBOL[item.icon] ?? "◆"}</div>
      <div class="inv-back-gu">${escapeHtml(item.text)}</div>
    </div>`,
  ).join("");
  const banks = INVOICE_BACK_BANKS.accounts.map(
    (bank) => `<div class="inv-back-bank-card">
      <div class="inv-back-bank-name">${escapeHtml(bank.name)}</div>
      <div class="inv-back-bank-details inv-back-gu">
        <div>શાખા (Branch) : ${escapeHtml(bank.branch)}</div>
        <div>ખાતા નંબર (Account Number) : ${escapeHtml(bank.accountNumber)}</div>
        <div>IFSC કોડ (IFSC Code) : ${escapeHtml(bank.ifsc)}</div>
      </div>
    </div>`,
  ).join("");

  return `<div class="invoice-page invoice-page-back">
    <div class="inv-back-doc">
      <div class="inv-back-header">
        <img class="inv-back-logo" src="${escapeHtml(mljLogo)}" alt="Mavji Laxman Jewellers" width="120" height="64" />
        <div class="inv-back-tagline">${escapeHtml(INVOICE_BACK_SHOP.tagline)}</div>
      </div>
      <div class="inv-back-body">
        <div class="inv-back-section inv-back-section-terms">
          <div class="inv-back-section-title inv-back-gu">${escapeHtml(INVOICE_BACK_TERMS.title)}</div>
          <div class="inv-back-section-body">
            <ol class="inv-back-terms-list">${terms}</ol>
          </div>
        </div>
        <div class="inv-back-section inv-back-section-care">
          <div class="inv-back-section-title inv-back-gu">${escapeHtml(INVOICE_BACK_CARE.title)}</div>
          <div class="inv-back-section-body">
            <div class="inv-back-care-grid">${care}</div>
            <div class="inv-back-care-footer inv-back-gu">${escapeHtml(INVOICE_BACK_CARE.footer)}</div>
          </div>
        </div>
        <div class="inv-back-section inv-back-section-banks">
          <div class="inv-back-section-title inv-back-gu">${escapeHtml(INVOICE_BACK_BANKS.title)}</div>
          <div class="inv-back-section-body">
            <div class="inv-back-banks">${banks}</div>
          </div>
        </div>
      </div>
      <div class="inv-back-footer">
        <div class="inv-back-visit">${escapeHtml(INVOICE_BACK_SHOP.visitAgain)}</div>
        <div class="inv-back-footer-tag">${escapeHtml(INVOICE_BACK_SHOP.footerTagline)}</div>
      </div>
    </div>
  </div>`;
}

function renderFrontPage(
  sale: InvoiceSnapshot,
  plan: FrontPagePlan<InvoiceItem>,
  lang: Language,
  mljLogo: string,
  bisLogo: string,
): string {
  const L = getInvoiceLabels(lang);
  const fields = buildInvoiceFieldValues(sale, lang);
  const continuedCls = plan.continued ? " invoice-page-continued" : "";

  const top = plan.showMeta || plan.showCustomer || plan.continued ? `<div class="inv-top">
    ${plan.showMeta ? renderHeader(mljLogo, bisLogo) : ""}
    ${plan.showMeta ? `<div class="inv-tax-title">${escapeHtml(L.taxInvoice.toUpperCase())}</div>` : ""}
    ${plan.continued ? `<div class="inv-continued-banner">${escapeHtml(sale.invoiceNo)} — Continued</div>` : ""}
    ${plan.showMeta ? renderMetaSection(fields, L) : ""}
    ${plan.showCustomer ? renderCustomerSection(fields, L, sale) : ""}
    ${plan.showMeta ? renderExchangeNote(sale, lang) : ""}
  </div>` : "";

  const table = renderItemsTable(plan, sale, lang);
  const bottom = plan.showTotals ? `
    <div class="inv-bottom">
      ${renderTotalsSection(fields, L)}
      ${renderPaymentSection(fields, L)}
      ${renderSignatures(L)}
    </div>` : "";
  const footer = plan.showTotals ? renderFooter() : "";

  return `<div class="invoice-page invoice-page-front${continuedCls}">
    <div class="inv-doc">
      ${top}
      <div class="inv-main">
        <div class="inv-body-fill">
          ${table}
          ${bottom}
        </div>
      </div>
      ${footer}
    </div>
  </div>`;
}

export function buildInvoiceHtml(sale: InvoiceSnapshot, lang: Language = "en"): string {
  const L = getInvoiceLabels(lang);
  // Transparent gold mark on both pages (no fabric plate background).
  const mljLogo = assetUrl(MLJ_LOGO_ASSET);
  const bisLogo = assetUrl(BIS_LOGO_ASSET);
  const frontPages = planFrontPages(sale.items).map((plan) =>
    renderFrontPage(sale, plan, lang, mljLogo, bisLogo),
  );

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Tax Invoice - ${escapeHtml(sale.invoiceNo)}</title>
  <style>${buildInvoiceStyles()}</style>
</head>
<body>
  ${frontPages.join("\n")}
  ${renderBackPage(mljLogo)}
  <div class="no-print" style="text-align:center;padding:16px;">
    <button onclick="window.print()" style="padding:10px 28px;background:#8a6a2f;color:#fff;border:none;border-radius:8px;font-size:14px;cursor:pointer;">${L.printInvoice}</button>
  </div>
</body>
</html>`;
}

const INVOICE_PREVIEW_HOST_ID = "mlj-invoice-preview-host";

/** In-page fullscreen invoice preview when popups are blocked. */
function openInvoicePreviewOverlay(html: string): void {
  document.getElementById(INVOICE_PREVIEW_HOST_ID)?.remove();

  const host = document.createElement("div");
  host.id = INVOICE_PREVIEW_HOST_ID;
  host.setAttribute("role", "dialog");
  host.setAttribute("aria-label", "Invoice preview");
  host.style.cssText =
    "position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,0.55);display:flex;flex-direction:column;";

  const bar = document.createElement("div");
  bar.style.cssText =
    "flex:0 0 auto;display:flex;gap:8px;justify-content:flex-end;align-items:center;padding:10px 12px;background:#1a1a1a;";

  const mkBtn = (label: string, primary: boolean) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.style.cssText = primary
      ? "padding:8px 16px;border:none;border-radius:8px;background:#8a6a2f;color:#fff;font-size:13px;cursor:pointer;"
      : "padding:8px 16px;border:1px solid #666;border-radius:8px;background:#2a2a2a;color:#eee;font-size:13px;cursor:pointer;";
    return b;
  };

  const closeBtn = mkBtn("Close", false);
  const printBtn = mkBtn("Print", true);
  const iframe = document.createElement("iframe");
  iframe.title = "Invoice preview";
  iframe.style.cssText = "flex:1 1 auto;width:100%;border:0;background:#fff;";
  iframe.srcdoc = html;

  const close = () => host.remove();
  closeBtn.onclick = close;
  printBtn.onclick = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      /* ignore */
    }
  };
  host.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });

  bar.append(printBtn, closeBtn);
  host.append(bar, iframe);
  document.body.appendChild(host);
  closeBtn.focus();
}

/**
 * Single source of truth for Print Invoice and WhatsApp sharing.
 * Same HTML document the Print Invoice button opens — no second template.
 */
export type InvoicePrintDocument = {
  html: string;
  /** Exact printable invoice bytes (text/html) used by Print Invoice. */
  blob: Blob;
  /** Share/download base name, e.g. Gold_MLJ-140 */
  fileBaseName: string;
  /** HTML file for native share (same content as Print). */
  htmlFileName: string;
  htmlFile: File;
};

/** Safe filename stem from the stored invoice display (Gold · MLJ-140 → Gold_MLJ-140). */
export function invoicePrintFileBaseName(sale: InvoiceSnapshot): string {
  const raw = String(sale.invoiceNo || sale.invoiceNumberRaw || "invoice").trim();
  const safe = raw.replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "") || "invoice";
  return safe;
}

/**
 * Build the printable invoice document shared by Print and WhatsApp.
 * Both features must call this (or {@link printGSTInvoice} which uses it).
 */
export function buildInvoicePrintDocument(
  sale: InvoiceSnapshot,
  lang: Language = "en",
): InvoicePrintDocument {
  const html = buildInvoiceHtml(sale, lang);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const fileBaseName = invoicePrintFileBaseName(sale);
  const htmlFileName = `${fileBaseName}.html`;
  const htmlFile = new File([blob], htmlFileName, { type: "text/html;charset=utf-8" });
  return { html, blob, fileBaseName, htmlFileName, htmlFile };
}

/**
 * Opens the GST invoice for preview/print.
 * Prefers a new tab (blob URL). If the browser blocks popups, falls back to an
 * in-page fullscreen preview so the invoice still opens.
 * Returns false only when HTML could not be produced.
 *
 * Uses {@link buildInvoicePrintDocument} — same document WhatsApp sharing uses.
 */
export function printGSTInvoice(sale: InvoiceSnapshot, lang: Language = "en"): boolean {
  let doc: InvoicePrintDocument;
  try {
    doc = buildInvoicePrintDocument(sale, lang);
  } catch {
    return false;
  }

  const url = URL.createObjectURL(doc.blob);
  let win: Window | null = null;
  try {
    win = window.open(url, "_blank");
  } catch {
    win = null;
  }

  if (win) {
    // Keep blob alive until the tab has loaded; then allow GC.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return true;
  }

  URL.revokeObjectURL(url);
  openInvoicePreviewOverlay(doc.html);
  return true;
}

/**
 * @deprecated Do not invent invoice numbers from database IDs.
 * Prefer {@link resolveSaleInvoiceNo} with the stored `invoice_number`.
 */
export function invoiceNoFromSaleId(_id: number): string {
  return "";
}

/** Stored `invoice_number` only — never invents `MLJ-{database id}`. */
export function resolveSaleInvoiceNo(sale: {
  id?: number;
  invoiceNumber?: string | null;
  invoice_number?: string | null;
}): string {
  return String(sale.invoiceNumber ?? sale.invoice_number ?? "").trim();
}

/** Printed invoice number stays MLJ-###; book is shown separately when present. */
export function resolveSaleInvoiceBook(sale: {
  invoiceBook?: string | null;
  invoice_book?: string | null;
}): "gold" | "silver" | null {
  const b = String(sale.invoiceBook ?? sale.invoice_book ?? "").trim().toLowerCase();
  if (b === "gold" || b === "silver") return b;
  return null;
}

export function formatSaleInvoiceWithBook(sale: {
  invoiceNumber?: string | null;
  invoice_number?: string | null;
  invoiceBook?: string | null;
  invoice_book?: string | null;
}): string {
  const num = resolveSaleInvoiceNo(sale);
  if (!num) return "";
  const book = resolveSaleInvoiceBook(sale);
  if (!book) return num;
  return `${book === "silver" ? "Silver" : "Gold"} · ${num}`;
}

/**
 * Custom Orders list/detail sale link: database id for navigation, plus stored invoice when known.
 */
export function formatCustomOrderSaleLinkLabel(
  saleId: number,
  invoiceNumber?: string | null,
): string {
  const id = Number(saleId);
  if (!Number.isFinite(id) || id <= 0) return "";
  const inv = String(invoiceNumber ?? "").trim();
  return inv ? `#${id} · ${inv}` : `#${id}`;
}

export function invoiceNoFromExchangeNumber(exchangeNumber: string): string {
  return exchangeNumber || "MLJ-EX-00000";
}

function barcodeFromProductId(productId?: number | null, barcode?: string | null): string | null {
  if (barcode?.trim()) return barcode.trim();
  if (productId != null && productId > 0) return `MLJ${String(productId).padStart(8, "0")}`;
  return null;
}

export function invoiceFromExchange(ex: any, lang: Language = "en"): InvoiceSnapshot {
  const L = getInvoiceLabels(lang);
  const items = (ex.replacementItems ?? []).map((it: any) => {
    const metalRate = parseFloat(String(it.metalRate)) || 0;
    const makingPct = it.makingChargeType === "percentage"
      ? parseFloat(String(it.makingChargeValue)) || null
      : null;
    return {
      name: productDisplayName({
        name: lineItemDisplayName(it, lang) || L.replacementItem,
        variantColor: it.variantColor ?? it.variant_color,
        itemTypeKey: it.itemTypeKey ?? it.item_type_key,
      }, lang) || L.replacementItem,
      purity: it.purity,
      metalType: it.metalType,
      pcs: parseInt(String(it.quantity)) || 1,
      grossWeight: it.weight ?? "0",
      netWeight: it.weight ?? "0",
      metalRate,
      metalValue: parseFloat(String(it.metalValue)) || 0,
      makingChargeAmount: parseFloat(String(it.makingChargeAmount)) || 0,
      makingChargePercent: makingPct,
      taxableValue: parseFloat(String(it.taxableValue)) || 0,
      gstAmount: parseFloat(String(it.gstAmount)) || 0,
      lineTotal: parseFloat(String(it.lineTotal)) || 0,
      hsnCode: JEWELLERY_HSN_CODE,
      barcode: barcodeFromProductId(it.productId, it.productBarcode ?? it.barcode),
      productId: it.productId ?? null,
      pricingMode: it.pricingMode ?? it.pricing_mode ?? null,
      designPrice: (() => {
        const raw = it.designPrice ?? it.design_price;
        if (raw == null || String(raw).trim() === "") return null;
        const amount = parseFloat(String(raw));
        return Number.isFinite(amount) ? amount : null;
      })(),
    };
  });
  const subtotal = items.reduce((a: number, it: InvoiceItem) => a + it.taxableValue, 0);
  const gst = items.reduce((a: number, it: InvoiceItem) => a + (it.gstAmount ?? 0), 0);
  const total = parseFloat(String(ex.replacementValue)) || subtotal + gst;
  const customerDue = parseFloat(String(ex.customerDueAmount)) || 0;
  const firstRate = items[0]?.metalRate ?? 0;
  const snapshot: InvoiceSnapshot = {
    invoiceNo: invoiceNoFromExchangeNumber(ex.exchangeNumber ?? `EX-${ex.id}`),
    date: ex.exchangeDate ?? new Date().toISOString().split("T")[0],
    customer: {
      name: ex.customerName ?? L.customerFallback,
      mobile: ex.customerMobile,
      address: ex.customerAddress ?? null,
      city: ex.customerCity ?? null,
      customerId: ex.customerId ?? null,
    },
    items,
    metalRate: firstRate,
    subtotal,
    gst,
    total,
    advancePaid: customerDue > 0 ? 0 : total,
    remaining: customerDue,
    paymentMethod: customerDue > 0 ? "cash" : "exchange",
    documentType: "exchange",
    originalSaleRef: ex.originalSaleId ? `${L.saleRefPrefix}${ex.originalSaleId}` : null,
    exchangeOriginalValue: parseFloat(String(ex.originalValueUsed)) || 0,
    exchangeDifferenceDirection: ex.differenceDirection ?? null,
    exchangeAdjustmentAmount: ex.differenceDirection === "adjustment"
      ? parseFloat(String(ex.differenceAmount)) || 0
      : 0,
  };
  snapshot.paymentStatus = derivePaymentStatus(snapshot);
  return snapshot;
}

export function invoiceFromSavedSale(s: any, customer?: any, lang: Language = "en"): InvoiceSnapshot {
  const L = getInvoiceLabels(lang);
  const items = (s.items ?? []).map((it: any) => {
    const storedHsn = it.hsnCode ?? it.hsn_code ?? null;
    return {
      name: lineItemDisplayName(it, lang),
      purity: it.purity,
      metalType: it.metalType,
      pcs: parseInt(String(it.pcs)) || 1,
      grossWeight: it.grossWeight ?? "0",
      netWeight: it.netWeight ?? "0",
      metalValue: parseFloat(String(it.metalValue)) || 0,
      makingChargeAmount: parseFloat(String(it.makingChargeAmount)) || 0,
      taxableValue: parseFloat(String(it.taxableValue)) || 0,
      gstAmount: parseFloat(String(it.gstAmount)) || 0,
      metalRate: (() => {
        const lineRate = parseFloat(String(it.metalRate ?? it.metal_rate ?? ""));
        if (Number.isFinite(lineRate) && lineRate > 0) return lineRate;
        return parseFloat(String(s.metal_rate ?? s.metalRate)) || 0;
      })(),
      // Only pass HSN / barcode when snapshotted on the sale line — never invent for legacy rows.
      hsnCode: storedHsn != null && String(storedHsn).trim() !== "" ? String(storedHsn).trim() : undefined,
      barcode: (() => {
        const stored = it.barcode != null ? String(it.barcode).trim() : "";
        return stored || null;
      })(),
      productId: it.productId ?? null,
      huid: it.huid ?? null,
      pricingMode: it.pricingMode ?? it.pricing_mode ?? null,
      designPrice: (() => {
        const raw = it.designPrice ?? it.design_price;
        if (raw == null || String(raw).trim() === "") return null;
        const amount = parseFloat(String(raw));
        return Number.isFinite(amount) ? amount : null;
      })(),
    };
  });
  const subtotal = items.reduce((a: number, it: InvoiceItem) => a + it.taxableValue, 0);
  const gst = parseFloat(String(s.gst_amount ?? s.gstAmount)) || items.reduce((a: number, it: InvoiceItem) => a + (it.gstAmount ?? 0), 0);
  const total = parseFloat(String(s.totalAmount)) || subtotal + gst;
  const advancePaid = parseFloat(String(s.advancePaid)) || 0;
  // Prefer API-enriched fields (already snapshot-aware) then optional customer arg.
  const invoiceNumberRaw = resolveSaleInvoiceNo(s);
  const invoiceBook = resolveSaleInvoiceBook(s);
  const snapshot: InvoiceSnapshot = {
    // Show stored number (with book when known). Never invent MLJ-{id}; use em dash when unset.
    invoiceNo: formatSaleInvoiceWithBook(s) || invoiceNumberRaw || "—",
    invoiceNumberRaw: invoiceNumberRaw || null,
    invoiceBook,
    date: s.saleDate ?? new Date().toISOString().split("T")[0],
    customer: {
      name: s.customerName ?? customer?.name ?? L.customerFallback,
      mobile: s.customerMobile ?? customer?.mobile,
      address: s.customerAddress ?? customer?.address ?? null,
      city: s.customerCity ?? customer?.city ?? null,
      // Prefer sale snapshot so reprints stay accurate if customer GSTIN changes later.
      gstin: s.customerGstin ?? s.customer_gstin ?? customer?.gstin ?? null,
      customerId: s.customerId ?? customer?.id ?? null,
    },
    items,
    metalRate: items.find((it: InvoiceItem) => (it.metalRate ?? 0) > 0)?.metalRate
      ?? (parseFloat(String(s.metal_rate ?? s.metalRate)) || 0),
    subtotal,
    gst,
    total,
    advancePaid,
    remaining: Math.max(0, total - advancePaid),
    paymentMethod: s.payment_method ?? s.paymentMethod ?? "cash",
    salesPerson: s.soldByName ?? null,
  };
  snapshot.paymentStatus = derivePaymentStatus(snapshot);
  return snapshot;
}
