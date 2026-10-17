/** Design reference only — not used as a render background. */
export const INVOICE_FRONT_REFERENCE = "invoices/invoice-front.jpg";
export const INVOICE_BACK_REFERENCE = "invoices/invoice-back.jpg";

/** Max item rows per front/continuation page before paginating. */
export const ROWS_PER_PAGE = 10;

export type FrontPagePlan<T = unknown> = {
  items: T[];
  showMeta: boolean;
  showCustomer: boolean;
  showTotals: boolean;
  continued: boolean;
  startSerial: number;
};

export type PaymentStatusInput = {
  total: number;
  advancePaid: number;
  remaining: number;
};

/** Semantic overlay field ids — one id per printed label on the invoice. */
export const INVOICE_FIELD_ID = {
  invoiceNumber: "invoice-number",
  invoiceDate: "invoice-date",
  invoiceState: "invoice-state",
  shopGstin: "shop-gstin",
  customerName: "customer-name",
  customerAddress: "customer-address",
  customerMobile: "customer-mobile",
  customerGstin: "customer-gstin",
  customerState: "customer-state",
  customerId: "customer-id",
  orderId: "order-id",
  amountWords: "amount-in-words",
  paymentMode: "payment-mode",
  paymentReference: "payment-reference",
  salesPerson: "sales-person",
  paymentStatus: "payment-status",
  netAmount: "net-amount",
  cgst: "cgst",
  sgst: "sgst",
  igst: "igst",
  tcs: "tcs",
  totalAmount: "total-amount",
  amountPaid: "amount-paid",
  balanceDue: "balance-due",
  exchangeNote: "exchange-note",
} as const;

export type InvoiceFieldId = typeof INVOICE_FIELD_ID[keyof typeof INVOICE_FIELD_ID];

/** Semantic table cell ids — one id per column header. */
export const TABLE_CELL_ID = {
  sno: "item-sno",
  barcode: "item-barcode",
  description: "item-description",
  hsn: "item-hsn",
  pcs: "item-pcs",
  grossWeight: "item-gross-weight",
  netWeight: "item-net-weight",
  rate: "item-rate",
  making: "item-making",
  amount: "item-amount",
  taxable: "item-taxable",
} as const;

export type TableCellId = typeof TABLE_CELL_ID[keyof typeof TABLE_CELL_ID];

/** Fixed table column widths — must not change with content length. */
export const TABLE_COL_WIDTHS: Record<TableCellId, string> = {
  [TABLE_CELL_ID.sno]: "4%",
  [TABLE_CELL_ID.barcode]: "11%",
  [TABLE_CELL_ID.description]: "22%",
  [TABLE_CELL_ID.hsn]: "7%",
  [TABLE_CELL_ID.pcs]: "5%",
  [TABLE_CELL_ID.grossWeight]: "7%",
  [TABLE_CELL_ID.netWeight]: "7%",
  [TABLE_CELL_ID.rate]: "8%",
  [TABLE_CELL_ID.making]: "9%",
  [TABLE_CELL_ID.amount]: "9%",
  [TABLE_CELL_ID.taxable]: "11%",
};

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Truncate long single-line fields without changing layout width. */
export function truncateText(value: string, maxLen: number): string {
  const t = value.trim();
  if (t.length <= maxLen) return t;
  return `${t.slice(0, Math.max(0, maxLen - 1))}…`;
}

export function derivePaymentStatus(snapshot: PaymentStatusInput): string {
  const total = snapshot.total;
  const paid = snapshot.advancePaid;
  const remaining = Math.max(0, snapshot.remaining);
  if (total <= 0) return "";
  if (remaining <= 0.009 && paid >= total - 0.009) return "Paid";
  if (paid > 0 && remaining > 0.009) return "Partial";
  if (paid <= 0.009 && remaining >= total - 0.009) return "Pending";
  return paid > 0 ? "Partial" : "Pending";
}

export function planFrontPages<T>(items: T[]): FrontPagePlan<T>[] {
  if (items.length === 0) {
    return [{
      items: [] as T[],
      showMeta: true,
      showCustomer: true,
      showTotals: true,
      continued: false,
      startSerial: 1,
    }];
  }
  if (items.length <= ROWS_PER_PAGE) {
    return [{
      items,
      showMeta: true,
      showCustomer: true,
      showTotals: true,
      continued: false,
      startSerial: 1,
    }];
  }

  const pages: FrontPagePlan<T>[] = [];
  for (let i = 0; i < items.length; i += ROWS_PER_PAGE) {
    const slice = items.slice(i, i + ROWS_PER_PAGE);
    const isLast = i + ROWS_PER_PAGE >= items.length;
    pages.push({
      items: slice,
      showMeta: i === 0,
      showCustomer: i === 0,
      showTotals: isLast,
      continued: i > 0,
      startSerial: i + 1,
    });
  }
  return pages;
}

/** Inset from physical A4 edge so borders are not clipped by printer non-printable area. */
export const INVOICE_PRINT_SAFE_INSET = "5mm";
export const INVOICE_PAGE_WIDTH = "210mm";
export const INVOICE_PAGE_HEIGHT = "297mm";

/** Header logo sizes — screen preview (mm) vs print (mm). */
export const INVOICE_MLJ_LOGO_SCREEN_SIZE = "22mm";
export const INVOICE_BIS_LOGO_SCREEN_SIZE = "20mm";
export const INVOICE_MLJ_LOGO_PRINT_SIZE = "30mm";
export const INVOICE_BIS_LOGO_PRINT_SIZE = "26mm";
export const INVOICE_HEADER_COL_MLJ_SCREEN = "24mm";
export const INVOICE_HEADER_COL_BIS_SCREEN = "22mm";
export const INVOICE_HEADER_COL_MLJ_PRINT = "32mm";
export const INVOICE_HEADER_COL_BIS_PRINT = "28mm";

export function buildInvoiceStyles(): string {
  return `${buildFrontInvoiceStyles()}${buildBackPageStyles()}`;
}

function buildFrontInvoiceStyles(): string {
  return `
  * { margin:0; padding:0; box-sizing:border-box; }
  @page { size: A4 portrait; margin: 0; }
  html, body {
    margin: 0;
    padding: 0;
    background: #fff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .invoice-page {
    width: ${INVOICE_PAGE_WIDTH};
    height: ${INVOICE_PAGE_HEIGHT};
    padding: ${INVOICE_PRINT_SAFE_INSET};
    page-break-after: always;
    break-after: page;
    page-break-inside: avoid;
    break-inside: avoid;
    background: #fff;
    overflow: hidden;
  }
  .invoice-page-back {
    page-break-before: always;
    break-before: page;
    page-break-after: auto;
    break-after: auto;
  }
  .inv-doc {
    width: 100%;
    height: 100%;
    border: 2px solid #b8922e;
    display: flex;
    flex-direction: column;
    font-family: Arial, Helvetica, sans-serif;
    color: #111;
    font-size: 10px;
    line-height: 1.25;
  }
  .inv-top { flex: 0 0 auto; }
  .inv-main {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }
  .inv-body-fill {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }

  /* Header */
  .inv-header {
    background: linear-gradient(180deg, #1a1a1a 0%, #2d2d2d 40%, #1a1a1a 100%);
    color: #d4af37;
    padding: 2mm 3mm;
    display: grid;
    grid-template-columns: ${INVOICE_HEADER_COL_MLJ_SCREEN} 1fr ${INVOICE_HEADER_COL_BIS_SCREEN};
    gap: 2mm;
    align-items: center;
    border-bottom: 2px solid #b8922e;
  }
  .inv-mlj-logo {
    width: ${INVOICE_MLJ_LOGO_SCREEN_SIZE};
    height: ${INVOICE_MLJ_LOGO_SCREEN_SIZE};
    max-width: ${INVOICE_MLJ_LOGO_SCREEN_SIZE};
    max-height: ${INVOICE_MLJ_LOGO_SCREEN_SIZE};
    object-fit: contain;
    object-position: center;
    border-radius: 4px;
    justify-self: start;
    display: block;
  }
  .inv-shop-name {
    text-align: center;
    font-size: 26px;
    font-weight: 700;
    font-family: Georgia, "Times New Roman", Times, serif;
    letter-spacing: 0.5px;
    line-height: 1.15;
    text-transform: uppercase;
    color: #ffe9a8;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    text-shadow:
      0 0 1px rgba(255, 255, 255, 0.55),
      0 1px 2px rgba(0, 0, 0, 0.45),
      1px -1px 0 rgba(255, 255, 255, 0.35);
  }
  .inv-shop-sub { font-size: 16px; letter-spacing: 3px; margin-top: 2px; color: #ffe9a8; font-weight: 600; }
  .inv-shop-locality {
    text-align: center;
    font-size: 13px;
    font-weight: 600;
    color: #fff3c4;
    margin-top: 3px;
    line-height: 1.35;
    font-family: "Nirmala UI", "Shruti", "Noto Sans Gujarati", Arial, sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .inv-shop-contact {
    text-align: center;
    font-size: 11px;
    color: #f0e0b0;
    margin-top: 4px;
    line-height: 1.35;
  }
  .inv-huid-block {
    margin-top: 2mm;
    padding: 2mm 3mm;
    border: 1px solid #c9b07a;
    background: #fffdf6;
    font-size: 10px;
    line-height: 1.35;
  }
  .inv-huid-label { font-weight: 700; margin-bottom: 1mm; }
  .inv-huid-line { font-family: Consolas, "Courier New", monospace; }
  .inv-bis {
    width: ${INVOICE_BIS_LOGO_SCREEN_SIZE};
    height: ${INVOICE_BIS_LOGO_SCREEN_SIZE};
    max-width: ${INVOICE_BIS_LOGO_SCREEN_SIZE};
    max-height: ${INVOICE_BIS_LOGO_SCREEN_SIZE};
    object-fit: contain;
    object-position: center;
    justify-self: end;
    image-rendering: -webkit-optimize-contrast;
  }
  .inv-categories {
    background: #111;
    color: #d4af37;
    text-align: center;
    font-size: 9px;
    letter-spacing: 1px;
    padding: 4px 6px;
    border-bottom: 1px solid #b8922e;
  }
  .inv-tax-title {
    background: linear-gradient(180deg, #e8d5a3 0%, #d4bc7a 100%);
    text-align: center;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 2px;
    padding: 5px;
    border-bottom: 1px solid #b8922e;
    color: #111;
  }

  /* Meta + customer grids */
  .inv-section-title {
    background: linear-gradient(180deg, #e8d5a3 0%, #d4bc7a 100%);
    font-weight: 700;
    font-size: 10px;
    padding: 4px 8px;
    border-bottom: 1px solid #b8922e;
    color: #111;
  }
  .inv-info-table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    border-bottom: 1px solid #ccc;
  }
  .inv-info-table td {
    border: 1px solid #ccc;
    padding: 4px 6px;
    vertical-align: middle;
    font-size: 10px;
    line-height: 1.25;
    overflow: hidden;
    word-break: break-word;
  }
  .inv-info-table td.lbl {
    width: 22%;
    font-weight: 600;
    font-size: 9px;
    background: #faf6ee;
    color: #2b2118;
  }
  .inv-info-table td.val {
    width: 28%;
    min-width: 0;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .inv-info-table td.val.tall {
    min-height: 38px;
    white-space: normal;
    vertical-align: top;
    line-height: 1.3;
    word-wrap: break-word;
    overflow-wrap: break-word;
  }
  .inv-info-table td.val.bold { font-weight: 700; }

  .inv-exchange-note {
    padding: 4px 8px;
    font-size: 9px;
    border-bottom: 1px solid #ccc;
    background: #faf6ee;
  }

  /* Items table — fixed layout, grows to fill remaining page height */
  .inv-table-wrap {
    flex: 1 1 auto;
    min-height: 0;
    border-bottom: 1px solid #b8922e;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .invoice-page-continued .inv-table-wrap { flex: 1 1 auto; }
  .inv-items {
    width: 100%;
    height: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    font-size: 9px;
  }
  .inv-items tbody { height: 100%; }
  .inv-items thead th {
    background: #2b2118;
    color: #f5e6c8;
    font-weight: 600;
    padding: 4px 2px;
    border: 1px solid #1a140e;
    text-align: center;
    vertical-align: middle;
    font-size: 8px;
    line-height: 1.15;
  }
  .inv-items tbody td {
    border: 1px solid #ccc;
    padding: 3px 2px;
    vertical-align: middle;
    text-align: center;
    overflow: hidden;
    word-break: break-word;
  }
  .inv-items tbody td.desc {
    text-align: left;
    white-space: normal;
    overflow-wrap: anywhere;
    word-break: break-word;
    line-height: 1.25;
    max-height: none;
    vertical-align: top;
  }
  .inv-items tbody td.num { text-align: right; }
  .inv-items tr.inv-total-row td {
    background: linear-gradient(180deg, #e8d5a3 0%, #d4bc7a 100%);
    font-weight: 700;
    border-color: #b8922e;
  }
  .inv-items tr.inv-total-row td.desc { text-align: center; font-weight: 700; }
  .inv-items tr.inv-row-spacer td {
    height: 100%;
    border-left: 1px solid #ccc;
    border-right: 1px solid #ccc;
    border-top: none;
    border-bottom: none;
    padding: 0;
    background: #fff;
  }
  .inv-items tr.inv-row-spacer td:first-child { border-left: none; }
  .inv-items tr.inv-row-spacer td:last-child { border-right: none; }
  .inv-continued-banner {
    text-align: center;
    font-weight: 700;
    font-size: 11px;
    color: #5c4a1f;
    padding: 6px;
    background: #faf6ee;
    border-bottom: 1px solid #b8922e;
  }

  /* Footer: amount words + totals + payment + signatures */
  .inv-bottom {
    flex: 0 0 auto;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .inv-summary-row {
    flex: 0 0 auto;
    display: grid;
    grid-template-columns: 1fr 1fr;
    border-bottom: 1px solid #ccc;
  }
  .inv-amount-words {
    border-right: 1px solid #ccc;
    display: flex;
    flex-direction: column;
    min-height: 64px;
  }
  .inv-amount-words .inv-section-title { border-bottom: 1px solid #ccc; }
  .inv-amount-words-body {
    padding: 6px 8px;
    font-size: 9.5px;
    line-height: 1.3;
    flex: 1;
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 4;
    -webkit-box-orient: vertical;
  }
  .inv-totals-panel {
    display: flex;
    flex-direction: column;
    border-left: 1px solid #ccc;
  }
  .inv-summary-line {
    display: grid;
    grid-template-columns: 1fr 100px;
    border-bottom: 1px solid #ccc;
    min-height: 22px;
    align-items: center;
  }
  .inv-summary-line.highlight {
    background: linear-gradient(180deg, #e8d5a3 0%, #d4bc7a 100%);
  }
  .inv-summary-label {
    padding: 3px 8px;
    font-size: 9px;
    font-weight: 600;
    border-right: 1px solid #ccc;
  }
  .inv-summary-value {
    padding: 3px 8px;
    font-size: 10px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .inv-summary-line.bold .inv-summary-value,
  .inv-summary-line.bold .inv-summary-label { font-weight: 700; }
  .inv-tax-table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    border-bottom: 1px solid #ccc;
    font-size: 9px;
  }
  .inv-tax-table th,
  .inv-tax-table td {
    border: 1px solid #ccc;
    padding: 3px 6px;
    text-align: center;
    vertical-align: middle;
  }
  .inv-tax-table thead th {
    background: linear-gradient(180deg, #e8d5a3 0%, #d4bc7a 100%);
    font-weight: 700;
    font-size: 8.5px;
    color: #2b2118;
  }
  .inv-tax-table td.tax-name {
    text-align: left;
    font-weight: 600;
    width: 34%;
    background: #faf6ee;
  }
  .inv-tax-table td.tax-rate {
    width: 28%;
    font-variant-numeric: tabular-nums;
  }
  .inv-tax-table td.tax-amt {
    width: 38%;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .inv-payment-block { flex: 0 0 auto; display: flex; flex-direction: column; }

  .inv-signatures {
    flex: 1 1 auto;
    display: grid;
    grid-template-columns: 1fr 1fr;
    min-height: 88px;
    border-bottom: 1px solid #b8922e;
  }
  .inv-sig-box {
    padding: 6px 8px;
    min-height: 88px;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    border-right: 1px solid #ccc;
  }
  .inv-sig-box:last-child { border-right: none; }
  .inv-sig-line {
    border-top: 1px solid #333;
    margin-top: auto;
    padding-top: 4px;
    font-size: 8.5px;
    text-align: center;
    font-weight: 600;
  }
  .inv-footer {
    flex: 0 0 auto;
    margin-top: auto;
    background: linear-gradient(180deg, #1a1a1a 0%, #2d2d2d 100%);
    color: #d4af37;
    text-align: center;
    padding: 10px 8px;
    font-size: 9px;
    letter-spacing: 0.5px;
  }
  .inv-footer .inv-footer-tag { font-size: 8px; margin-top: 2px; letter-spacing: 1px; }

  @media screen {
    body { background: #ddd; padding: 12px 0; }
    .invoice-page { margin: 0 auto 12px; box-shadow: 0 2px 10px rgba(0,0,0,.15); }
  }
  @media print {
    html, body { margin: 0; padding: 0; }
    .no-print { display: none !important; }
    .invoice-page {
      margin: 0;
      padding: ${INVOICE_PRINT_SAFE_INSET};
      width: ${INVOICE_PAGE_WIDTH};
      height: ${INVOICE_PAGE_HEIGHT};
      box-shadow: none;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .inv-header {
      grid-template-columns: ${INVOICE_HEADER_COL_MLJ_PRINT} 1fr ${INVOICE_HEADER_COL_BIS_PRINT};
      gap: 2mm;
      padding: 2mm 3mm;
    }
    .inv-mlj-logo {
      width: ${INVOICE_MLJ_LOGO_PRINT_SIZE};
      height: ${INVOICE_MLJ_LOGO_PRINT_SIZE};
      max-width: ${INVOICE_MLJ_LOGO_PRINT_SIZE};
      max-height: ${INVOICE_MLJ_LOGO_PRINT_SIZE};
    }
    .inv-bis {
      width: ${INVOICE_BIS_LOGO_PRINT_SIZE};
      height: ${INVOICE_BIS_LOGO_PRINT_SIZE};
      max-width: ${INVOICE_BIS_LOGO_PRINT_SIZE};
      max-height: ${INVOICE_BIS_LOGO_PRINT_SIZE};
    }
    .inv-doc { border-width: 2px; }
  }`;
}

function buildBackPageStyles(): string {
  return `
  .inv-back-doc {
    width: 100%;
    height: 100%;
    border: 2px solid #b8922e;
    display: flex;
    flex-direction: column;
    font-family: Georgia, "Times New Roman", Times, serif;
    color: #2b2118;
    font-size: 11px;
    line-height: 1.55;
    background: linear-gradient(180deg, #faf6ee 0%, #f5efe3 100%);
  }
  .inv-back-gu {
    font-family: "Nirmala UI", "Shruti", "Noto Sans Gujarati", "Segoe UI", sans-serif;
    color: #1a120c;
  }
  .inv-back-header {
    text-align: center;
    padding: 10px 12px 8px;
    border-bottom: 1px solid #b8922e;
    background: linear-gradient(180deg, #faf6ee 0%, #f0e8d8 100%);
  }
  .inv-back-logo {
    width: 72px;
    height: 72px;
    object-fit: contain;
    margin: 0 auto 6px;
    display: block;
  }
  .inv-back-shop-name {
    font-size: 16px;
    font-weight: 700;
    color: #8a6a2f;
    letter-spacing: 0.5px;
    line-height: 1.15;
    text-transform: uppercase;
  }
  .inv-back-shop-sub {
    font-size: 10px;
    letter-spacing: 3px;
    color: #8a6a2f;
    margin-top: 2px;
  }
  .inv-back-tagline {
    font-size: 8px;
    letter-spacing: 1px;
    color: #5c4a1f;
    margin-top: 5px;
    padding-top: 4px;
    border-top: 1px solid #d4bc7a;
  }
  .inv-back-body {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: 7px 10px 6px;
    gap: 6px;
    overflow: hidden;
  }
  .inv-back-section {
    border: 1px solid #b8922e;
    border-radius: 3px;
    background: #fff;
    overflow: hidden;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .inv-back-section-title {
    background: linear-gradient(180deg, #e8d5a3 0%, #d4bc7a 100%);
    font-weight: 700;
    font-size: 12px;
    padding: 5px 8px;
    border-bottom: 1px solid #b8922e;
    color: #2b2118;
    text-align: center;
  }
  .inv-back-section-body {
    padding: 6px 8px;
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;
  }
  .inv-back-section-terms { flex: 1.15 1 auto; }
  .inv-back-section-care { flex: 0.95 1 auto; }
  .inv-back-section-banks { flex: 0.75 0 auto; }
  .inv-back-terms-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .inv-back-terms-list li {
    display: grid;
    grid-template-columns: 20px 1fr;
    gap: 6px;
    margin-bottom: 4px;
    align-items: start;
    font-size: 10px;
    line-height: 1.42;
  }
  .inv-back-terms-list li:last-child { margin-bottom: 0; }
  .inv-back-num {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #2b2118;
    color: #f5e6c8;
    font-size: 9px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .inv-back-care-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 5px 8px;
    height: 100%;
  }
  .inv-back-care-item {
    display: grid;
    grid-template-columns: 28px 1fr;
    gap: 6px;
    align-items: start;
    font-size: 10px;
    line-height: 1.42;
  }
  .inv-back-care-icon {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: linear-gradient(180deg, #e8d5a3 0%, #c9a84c 100%);
    border: 1px solid #8a6a2f;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    line-height: 1;
    flex-shrink: 0;
  }
  .inv-back-care-footer {
    text-align: center;
    font-size: 9.5px;
    font-weight: 600;
    color: #5c4a1f;
    margin-top: 4px;
    padding-top: 4px;
    border-top: 1px dashed #d4bc7a;
    line-height: 1.4;
  }
  .inv-back-banks {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .inv-back-bank-card {
    border: 1px solid #d4bc7a;
    border-radius: 3px;
    overflow: hidden;
    background: #faf6ee;
  }
  .inv-back-bank-name {
    background: linear-gradient(180deg, #e8d5a3 0%, #d4bc7a 100%);
    font-weight: 700;
    font-size: 10.5px;
    padding: 5px 7px;
    text-align: center;
    border-bottom: 1px solid #b8922e;
  }
  .inv-back-bank-details { padding: 6px 7px; font-size: 10px; line-height: 1.42; }
  .inv-back-bank-details div { margin-bottom: 2px; }
  .inv-back-bank-details div:last-child { margin-bottom: 0; }
  .inv-back-footer {
    flex: 0 0 auto;
    text-align: center;
    padding: 8px 10px 10px;
    border-top: 1px solid #b8922e;
    background: linear-gradient(180deg, #f0e8d8 0%, #faf6ee 100%);
  }
  .inv-back-visit {
    font-family: "Segoe Script", "Brush Script MT", cursive;
    font-size: 30px;
    color: #5c4a1f;
    margin-bottom: 5px;
    letter-spacing: 0.5px;
  }
  .inv-back-footer-tag {
    font-size: 10px;
    letter-spacing: 1px;
    color: #5c4a1f;
  }
  @media print {
    .inv-back-doc { border-width: 2px; page-break-inside: avoid; break-inside: avoid; }
    .inv-back-terms-list li { font-size: 9.5px; line-height: 1.38; margin-bottom: 3px; }
    .inv-back-care-item { font-size: 9.5px; line-height: 1.38; }
    .inv-back-bank-details { font-size: 9.5px; line-height: 1.38; }
  }`;
}
