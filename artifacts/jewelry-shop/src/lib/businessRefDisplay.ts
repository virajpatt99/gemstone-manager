import {
  formatMaterialLotBusinessRef,
  formatProductBusinessRef,
  formatPurchaseBusinessRef,
  getJewelleryItemType,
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

export function purchaseStaffReference(purchase: {
  id: number;
  purchase_number?: string | null;
  purchaseNumber?: string | null;
  bill_number?: string | null;
  billNumber?: string | null;
}) {
  return formatPurchaseBusinessRef({
    id: purchase.id,
    purchaseNumber: purchase.purchase_number ?? purchase.purchaseNumber,
    billNumber: purchase.bill_number ?? purchase.billNumber,
  });
}

/** Primary purchase label + optional legacy bill line when both differ. */
export function purchaseListLabels(purchase: {
  id: number;
  purchase_number?: string | null;
  purchaseNumber?: string | null;
  bill_number?: string | null;
  billNumber?: string | null;
}): { primary: string; legacyBill: string | null } {
  const purchaseNumber = String(purchase.purchase_number ?? purchase.purchaseNumber ?? "").trim();
  const bill = String(purchase.bill_number ?? purchase.billNumber ?? "").trim();
  const primary = purchaseStaffReference(purchase);
  const legacyBill =
    purchaseNumber && bill && purchaseNumber !== bill ? bill : purchaseNumber ? null : bill || null;
  return { primary, legacyBill };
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
  const purchaseRef =
    lot.purchase_number ??
    lot.purchaseNumber ??
    null;
  const billFallback =
    lot.bill_number ?? lot.billNumber ?? null;
  return formatMaterialLotBusinessRef({
    id: lot.id,
    lotCode: lot.lot_code ?? lot.lotCode,
    materialName: lot.material_name ?? lot.materialName,
    purchaseReference: purchaseRef ?? billFallback,
  });
}
