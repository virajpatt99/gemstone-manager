import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { huidPieceQuantityError } from "../artifacts/api-server/src/lib/huid.ts";
import {
  isAvailableHuidPiece,
  isNonHuidProduct,
  isSoldHuidPiece,
} from "../artifacts/jewelry-shop/src/lib/huidInventory.ts";

const pieceA = { id: 1, huid: "HUID-1", quantity: 1, status: "in_stock" };
const pieceB = { id: 2, huid: "HUID-2", quantity: 1, status: "in_stock" };
const sold = { id: 3, huid: "HUID-3", quantity: 0, status: "sold" };
const bulk = { id: 4, huid: "", quantity: 4, status: "in_stock" };
const bulkEmpty = { id: 5, huid: null, quantity: 0, status: "sold" };

assert.equal(isAvailableHuidPiece(pieceA), true);
assert.equal(isSoldHuidPiece(pieceA), false);
assert.equal(isAvailableHuidPiece(pieceB), true);
assert.equal(isSoldHuidPiece(sold), true);
assert.equal(isAvailableHuidPiece(sold), false);
assert.equal(isNonHuidProduct(bulk), true);
assert.equal(isSoldHuidPiece(bulkEmpty), true);
assert.equal(isNonHuidProduct(bulkEmpty), true);
assert.equal(isSoldHuidPiece({ id: 6, huid: "", quantity: 0, status: "in_stock" }), true);

assert.equal(huidPieceQuantityError("HUID-1", 1), null);
assert.ok(huidPieceQuantityError("HUID-1", 2));
assert.equal(huidPieceQuantityError(null, 8), null);

const sales = readFileSync(new URL("../artifacts/api-server/src/routes/sales.ts", import.meta.url), "utf8");
assert.match(sales, /HUID piece/);
assert.match(sales, /assertActiveHuidAvailable/);
assert.match(sales, /releaseProductHuidIfUnowned/);
// Void may clear products.huid only when unowned; never blanks sale_items history.
assert.doesNotMatch(sales, /saleItemsTable[\s\S]{0,120}huid:\s*null/);

const createForm = readFileSync(new URL("../artifacts/jewelry-shop/src/pages/products/new.tsx", import.meta.url), "utf8");
assert.match(createForm, /data-testid="product-create-quantity"/);
assert.match(createForm, /data-testid="product-create-huid"/);

const editForm = readFileSync(new URL("../artifacts/jewelry-shop/src/pages/products/detail.tsx", import.meta.url), "utf8");
assert.match(editForm, /data-testid="product-edit-quantity"/);
assert.match(editForm, /data-testid="product-huid-input"/);
assert.match(editForm, /editForm\.huid\.trim\(\) \? "1"/);

const productsPage = readFileSync(new URL("../artifacts/jewelry-shop/src/pages/products/index.tsx", import.meta.url), "utf8");
assert.match(productsPage, /isSoldHuidPiece/);
assert.match(productsPage, /product-stock-view-\$\{view\}/);
assert.match(productsPage, /productSoldOutView/);

const barcodes = readFileSync(new URL("../artifacts/jewelry-shop/src/pages/barcodes.tsx", import.meta.url), "utf8");
assert.match(barcodes, /barcode-list-\$\{id\}/);
assert.match(barcodes, /barcodeHuidList/);
assert.match(barcodes, /barcodeNonHuidList/);
assert.match(barcodes, /barcodeSoldOutList/);
assert.match(barcodes, /data-testid="barcode-preview-dialog"/);
assert.equal([...barcodes.matchAll(/<LabelTagPreview/g)].length, 1);
assert.match(barcodes, /handlePrintOneTag\(previewProduct\)/);
assert.match(barcodes, /handleExportJoshLabel\(previewProduct\)/);

const productsApi = readFileSync(new URL("../artifacts/api-server/src/routes/products.ts", import.meta.url), "utf8");
assert.match(productsApi, /assertHuidAvailable/);
assert.match(productsApi, /HUID piece added as one item/);

console.log("huid inventory checks passed");
