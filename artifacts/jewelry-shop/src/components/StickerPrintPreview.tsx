import { useMemo, useRef } from "react";
import { Printer } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { STICKER_PRINT_CONFIG, paginateStickers, stickersPerPage } from "@/lib/stickerPrintConfig";
import {
  productBarcodeValue,
  stickerMetalPurityLine,
  stickerProductName,
  formatStickerWeight,
  type StickerProduct,
} from "@/lib/stickerProduct";
import { ProductQrCode } from "@/components/ProductQrCode";
import type { AppLanguage } from "@workspace/jewellery-items";

type Props = {
  open: boolean;
  onClose: () => void;
  products: StickerProduct[];
  lang: AppLanguage;
  title: string;
  printLabel: string;
  cancelLabel: string;
  pageLabel: (current: number, total: number) => string;
};

export function JewellerySticker({
  product,
  lang,
  forPrint,
}: {
  product: StickerProduct;
  lang: AppLanguage;
  forPrint?: boolean;
}) {
  const cfg = STICKER_PRINT_CONFIG;
  const code = productBarcodeValue(product);
  const name = stickerProductName(product, lang);
  const purity = stickerMetalPurityLine(product, lang);
  const weight = formatStickerWeight(product.weight);

  return (
    <div
      className="jewellery-sticker flex flex-row items-stretch text-black bg-white overflow-hidden box-border"
      style={{
        width: `${cfg.stickerWidthMm}mm`,
        height: `${cfg.stickerHeightMm}mm`,
        padding: `${cfg.stickerPaddingMm}mm`,
        border: forPrint ? "none" : "1px dashed #ccc",
        gap: "0.5mm",
      }}
    >
      <div
        className="flex min-w-0 flex-1 flex-col justify-between leading-none"
        style={{ gap: "0.15mm" }}
      >
        <div
          className="font-bold tracking-wide"
          style={{ fontSize: forPrint ? `${cfg.fontBrandMm}mm` : "8px" }}
        >
          {cfg.brandLabel}
        </div>
        <div
          className="font-semibold"
          style={{
            fontSize: forPrint ? `${cfg.fontNameMm}mm` : "7px",
            lineHeight: 1.15,
            overflowWrap: "anywhere",
            wordBreak: "break-word",
            hyphens: "auto",
          }}
        >
          {name}
        </div>
        <div
          className="text-neutral-800"
          style={{ fontSize: forPrint ? `${cfg.fontMetaMm}mm` : "6.5px" }}
        >
          {purity}
        </div>
        <div
          className="text-neutral-800"
          style={{ fontSize: forPrint ? `${cfg.fontMetaMm}mm` : "6.5px" }}
        >
          {weight}
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-center self-center">
        <ProductQrCode value={code} sizeMm={cfg.qrSizeMm} />
      </div>
    </div>
  );
}

function StickerSheet({
  pageProducts,
  lang,
  cols,
  forPrint,
}: {
  pageProducts: StickerProduct[];
  lang: AppLanguage;
  cols: number;
  forPrint?: boolean;
}) {
  const cfg = STICKER_PRINT_CONFIG;

  return (
    <div
      className="sticker-sheet bg-white box-border"
      style={{
        width: `${cfg.pageWidthMm}mm`,
        height: `${cfg.pageHeightMm}mm`,
        padding: `${cfg.pageMarginMm}mm`,
        boxSizing: "border-box",
      }}
    >
      <div
        className="grid"
        style={{
          gridTemplateColumns: `repeat(${cols}, ${cfg.stickerWidthMm}mm)`,
          gap: `${cfg.gapMm}mm`,
          width: "fit-content",
        }}
      >
        {pageProducts.map((p) => (
          <JewellerySticker key={p.id} product={p} lang={lang} forPrint={forPrint} />
        ))}
      </div>
    </div>
  );
}

export default function StickerPrintPreview({
  open,
  onClose,
  products,
  lang,
  title,
  printLabel,
  cancelLabel,
  pageLabel,
}: Props) {
  const printRootRef = useRef<HTMLDivElement>(null);
  const layout = useMemo(() => stickersPerPage(), []);
  const pages = useMemo(
    () => paginateStickers(products, layout.perPage),
    [products, layout.perPage],
  );
  const cfg = STICKER_PRINT_CONFIG;

  const handlePrint = () => {
    const printHtml = printRootRef.current?.innerHTML;
    if (!printHtml) return;
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(`<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${title}</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; padding: 0; background: #fff; }
  .jewellery-sticker {
    overflow: hidden;
    page-break-inside: avoid;
    break-inside: avoid;
    display: flex;
    flex-direction: row;
    align-items: stretch;
  }
  .sticker-sheet {
    width: ${cfg.pageWidthMm}mm;
    height: ${cfg.pageHeightMm}mm;
    page-break-after: always;
    break-after: page;
  }
  .sticker-sheet:last-child { page-break-after: auto; break-after: auto; }
  svg { display: block; shape-rendering: crispEdges; }
</style></head><body>${printHtml}</body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => {
      win.print();
      win.close();
    }, 300);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-[95vw] w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
          <DialogTitle className="text-base sm:text-lg pr-8">{title}</DialogTitle>
        </DialogHeader>

        <p className="text-xs text-muted-foreground mb-1">
          {products.length} sticker{products.length !== 1 ? "s" : ""} · {pages.length} page
          {pages.length !== 1 ? "s" : ""}
        </p>
        <p className="text-xs text-muted-foreground mb-3">
          Horizontal tag {cfg.stickerWidthMm}×{cfg.stickerHeightMm} mm · QR {cfg.qrSizeMm}×
          {cfg.qrSizeMm} mm · grid {layout.cols}×{layout.rows} ({layout.perPage}/page)
        </p>

        <div className="flex flex-col items-center gap-6 pb-2">
          {pages.map((pageProducts, pageIdx) => (
            <div key={pageIdx} className="w-full flex flex-col items-center">
              <p className="text-xs text-muted-foreground mb-2">{pageLabel(pageIdx + 1, pages.length)}</p>
              <div
                className="border border-border shadow-md bg-muted/30 p-2 rounded-lg overflow-auto max-w-full"
                style={{ maxHeight: "min(55vh, 520px)" }}
              >
                <div
                  style={{
                    transform: "scale(0.55)",
                    transformOrigin: "top center",
                    width: `${cfg.pageWidthMm}mm`,
                    margin: "0 auto",
                  }}
                >
                  <div className="border-2 border-neutral-400">
                    <StickerSheet
                      pageProducts={pageProducts}
                      lang={lang}
                      cols={layout.cols}
                    />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end pt-2 border-t border-border">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-4 rounded-xl border border-border bg-secondary text-sm font-semibold"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="h-11 px-4 rounded-xl bg-primary text-primary-foreground text-sm font-semibold flex items-center justify-center gap-2"
          >
            <Printer size={16} /> {printLabel}
          </button>
        </div>

        <div ref={printRootRef} aria-hidden className="sr-only">
          {pages.map((pageProducts, pageIdx) => (
            <StickerSheet
              key={`print-${pageIdx}`}
              pageProducts={pageProducts}
              lang={lang}
              cols={layout.cols}
              forPrint
            />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
