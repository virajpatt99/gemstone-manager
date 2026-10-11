import {
  formatMaterialLotBusinessRef,
  formatMovementBusinessRef,
  formatProductBusinessRef,
  formatPurchaseBusinessRef,
} from "@workspace/jewellery-items";

const EXPORT_HEADERS: Record<string, string> = {
  sr_no: "Sr. No.",
  product_code: "Product Code / Barcode",
  material_lot_code: "Material Lot",
  movement_ref: "Movement Ref.",
  system_id: "System ID",
  name: "Name",
  item_type_key: "Item Type Key",
  category: "Category",
  metal_type: "Metal",
  purity: "Purity",
  barcode: "Barcode",
  display_code: "Display Code",
  purchase_number: "Purchase No.",
  lot_code: "Lot Code",
  quantity: "Qty (pcs)",
  weight_per_piece: "Weight / pc (g)",
  total_weight: "Total Weight (g)",
  status: "Status",
  origin_type: "Origin",
  created_at: "Created At",
  material_name: "Material Name",
  purchase_reference: "Purchase Bill",
  purchase_date: "Purchase Date",
  seller_source: "Supplier",
  original_weight: "Original Weight (g)",
  remaining_weight: "Remaining Weight (g)",
  lot_origin: "Lot Origin",
  refinement_number: "Refinement No.",
  movement_type: "Movement Type",
  reference: "Reference",
  quantity_delta: "Qty Change (pcs)",
  quantity_before: "Qty Before (pcs)",
  quantity_after: "Qty After (pcs)",
  movement_weight_grams: "Est. Weight Change (g)",
  user_name: "User",
  reason: "Reason",
  product_name: "Product Name",
  weight_delta: "Weight Change (g)",
  weight_before: "Weight Before (g)",
  weight_after: "Weight After (g)",
  pcs_delta: "Pcs Change",
  purchase_id: "Purchase System ID",
  intake_type: "Intake Type",
  item_description: "Description",
  bill_number: "Bill Number",
};

function headerFor(key: string): string {
  return EXPORT_HEADERS[key] ?? key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function enrichRow(row: Record<string, unknown>, exportType: string): Record<string, unknown> {
  const out = { ...row };
  const id = Number(row.id ?? row.purchase_id ?? 0);

  if (row.barcode != null || row.product_name != null || row.name != null) {
    const ref = formatProductBusinessRef({
      id: Number(row.id ?? 0),
      barcode: row.barcode as string | null,
      displayCode: row.display_code as string | null,
      itemTypeKey: row.item_type_key as string | null,
      category: row.category as string | null,
      metalType: row.metal_type as string | null,
    });
    out.product_code = ref.primary;
  }

  if (row.material_name != null || row.purchase_reference != null || row.lot_code != null) {
    const lotRef = formatMaterialLotBusinessRef({
      id: Number(row.id ?? 0),
      lotCode: row.lot_code as string | null,
      materialName: row.material_name as string | null,
      purchaseReference: (row.purchase_number ?? row.purchase_reference ?? row.bill_number) as string | null,
    });
    out.material_lot_code = lotRef.primary;
  }

  if (row.movement_type != null || row.reference != null) {
    out.movement_ref = formatMovementBusinessRef({
      id: Number(row.id ?? 0),
      reference: row.reference as string | null,
      movementType: row.movement_type as string | null,
    });
  }

  if (exportType === "purchases" && (row.purchase_reference != null || row.purchase_number != null)) {
    out.purchase_reference = formatPurchaseBusinessRef({
      id: Number(row.purchase_id ?? id),
      purchaseNumber: row.purchase_number as string | null,
      billNumber: row.purchase_reference as string | null,
    });
  }

  if (row.id != null) out.system_id = row.id;
  return out;
}

/** Adds Sr. No., business refs, human headers; keeps system IDs in dedicated columns. */
export function formatInventoryExportRows(
  exportType: string,
  rows: Record<string, unknown>[],
): Record<string, unknown>[] {
  const enriched = rows.map((row) => enrichRow(row, exportType));
  const columnOrder: string[] = ["sr_no"];
  const sample = enriched[0] ?? {};
  const preferredFirst = [
    "sr_no",
    "product_code",
    "display_code",
    "material_lot_code",
    "lot_code",
    "movement_ref",
    "purchase_reference",
    "purchase_number",
    "bill_number",
    "name",
    "product_name",
    "material_name",
    "barcode",
    "created_at",
    "purchase_date",
    "movement_type",
  ];
  for (const key of preferredFirst) {
    if (key === "sr_no" || key in sample) columnOrder.push(key);
  }
  for (const key of Object.keys(sample)) {
    if (!columnOrder.includes(key) && key !== "id") columnOrder.push(key);
  }
  if ("id" in sample || enriched.some((r) => r.id != null)) columnOrder.push("system_id");

  return enriched.map((row, index) => {
    const flat: Record<string, unknown> = {};
    flat[headerFor("sr_no")] = index + 1;
    for (const key of columnOrder) {
      if (key === "sr_no") continue;
      const srcKey = key === "system_id" ? "system_id" : key;
      const val = srcKey === "system_id" ? (row.system_id ?? row.id) : row[srcKey];
      if (val === undefined) continue;
      flat[headerFor(key)] = val;
    }
    return flat;
  });
}
