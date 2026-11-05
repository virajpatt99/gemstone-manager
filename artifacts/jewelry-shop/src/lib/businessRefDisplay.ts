import {
  formatBookAwareReference,
  formatMaterialLotBusinessRef,
  formatProductBusinessRef,
  formatPurchaseBusinessRef,
  formatSaleBusinessRef,
  getJewelleryItemType,
  normalizeInvoiceBook,
} from "@workspace/jewellery-items";

export function productStaffReference(product: {
  id: number;
  barcode?: string | null;
  display_code?: string | null;
  displayCode?: string | null;
  item_type_key?: string | null;
  itemTypeKey?: string | null;
  category?: string | null;
  metal_type?: string | null;
  metalType?: string | null;
}) {
  const itemTypeKey = product.item_type_key ?? product.itemTypeKey ?? null;
  const master = getJewelleryItemType(itemTypeKey);
  return formatProductBusinessRef({
    id: product.id,
    barcode: product.barcode,
    displayCode: product.display_code ?? product.displayCode,
    itemTypeKey,
    category: product.category ?? null,
    jewelleryCategory: master?.category ?? null,
    metalType: product.metal_type ?? product.metalType ?? null,
  });
}

export function saleStaffReference(sale: {
  id: number;
  invoice_number?: string | null;
  invoiceNumber?: string | null;
  invoice_book?: string | null;
  invoiceBook?: string | null;
}) {
  const number = String(sale.invoice_number ?? sale.invoiceNumber ?? "").trim();
  const book = normalizeInvoiceBook(sale.invoice_book ?? sale.invoiceBook);
  if (number && book) return formatBookAwareReference(book, number);
  return formatSaleBusinessRef({
    id: sale.id,
    invoiceNumber: sale.invoice_number ?? sale.invoiceNumber,
  });
}

/** Sale invoice display with Gold/Silver book when present. */
export function saleInvoiceListLabel(sale: {
  invoiceNumber?: string | null;
  invoice_number?: string | null;
  invoiceBook?: string | null;
  invoice_book?: string | null;
}): string {
  const number = String(sale.invoiceNumber ?? sale.invoice_number ?? "").trim();
  const book = normalizeInvoiceBook(sale.invoiceBook ?? sale.invoice_book);
  if (!number) return "—";
  return book ? formatBookAwareReference(book, number) : number;
}

/** Internal purchase number with Gold/Silver book when present — never uses supplier bill. */
export function purchaseNumberListLabel(purchase: {
  purchaseNumber?: string | null;
  purchase_number?: string | null;
  purchaseBook?: string | null;
  purchase_book?: string | null;
}): string {
  const number = String(purchase.purchaseNumber ?? purchase.purchase_number ?? "").trim();
  const book = normalizeInvoiceBook(purchase.purchaseBook ?? purchase.purchase_book);
  if (!number) return "—";
  return book ? formatBookAwareReference(book, number) : number;
}

export function purchaseStaffReference(purchase: {
  id: number;
  purchase_number?: string | null;
  purchaseNumber?: string | null;
  purchase_book?: string | null;
  purchaseBook?: string | null;
  bill_number?: string | null;
  billNumber?: string | null;
}) {
  const purchaseNumber = String(purchase.purchase_number ?? purchase.purchaseNumber ?? "").trim();
  const book = normalizeInvoiceBook(purchase.purchase_book ?? purchase.purchaseBook);
  if (purchaseNumber && book) {
    return formatBookAwareReference(book, purchaseNumber);
  }
  return formatPurchaseBusinessRef({
    id: purchase.id,
    purchaseNumber: purchase.purchase_number ?? purchase.purchaseNumber,
    billNumber: purchase.bill_number ?? purchase.billNumber,
  });
}

/**
 * Internal purchase number vs optional supplier bill — never mix the two.
 * `primary` remains the staff-facing purchase ref (purchase_number preferred).
 */
export function purchaseListLabels(purchase: {
  id: number;
  purchase_number?: string | null;
  purchaseNumber?: string | null;
  purchase_book?: string | null;
  purchaseBook?: string | null;
  bill_number?: string | null;
  billNumber?: string | null;
}): {
  primary: string;
  legacyBill: string | null;
  purchaseNumber: string | null;
  supplierBill: string | null;
} {
  const purchaseNumber =
    String(purchase.purchase_number ?? purchase.purchaseNumber ?? "").trim() || null;
  const supplierBill =
    String(purchase.bill_number ?? purchase.billNumber ?? "").trim() || null;
  const primaryRaw = purchaseStaffReference(purchase);
  const primary = primaryRaw || "—";
  const legacyBill =
    purchaseNumber && supplierBill && purchaseNumber !== supplierBill
      ? supplierBill
      : purchaseNumber
        ? null
        : supplierBill;
  return { primary, legacyBill, purchaseNumber, supplierBill };
}

export function materialLotStaffReference(lot: {
  id: number;
  lot_code?: string | null;
  lotCode?: string | null;
  material_name?: string | null;
  materialName?: string | null;
  bill_number?: string | null;
  billNumber?: string | null;
  purchase_number?: string | null;
  purchaseNumber?: string | null;
}) {
  const purchaseRef = lot.purchase_number ?? lot.purchaseNumber ?? null;
  const billFallback = lot.bill_number ?? lot.billNumber ?? null;
  return formatMaterialLotBusinessRef({
    id: lot.id,
    lotCode: lot.lot_code ?? lot.lotCode,
    materialName: lot.material_name ?? lot.materialName,
    purchaseReference: purchaseRef ?? billFallback,
  });
}
