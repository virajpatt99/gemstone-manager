import { useRef } from "react";
import { Printer } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { JOSH_STICKER_PRINT_CONFIG, joshStickerPrintStyles } from "@/lib/joshStickerPrintConfig";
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
  tagLabel: (current: number, total: number) => string;
};

export function JoshJewellerySticker({
  product,
  lang,
  forPrint,
}: {
  product: StickerProduct;
  lang: AppLanguage;
  forPrint?: boolean;
}) {
  const cfg = JOSH_STICKER_PRINT_CONFIG;
  const code = productBarcodeValue(product);
  const name = stickerProductName(product, lang);
  const purity = stickerMetalPurityLine(product, lang);
  const weight = formatStickerWeight(product.weight);

  return (
    <div
      className="josh-jewellery-sticker flex flex-row items-stretch text-black bg-white overflow-hidden box-border"
      style={{
        width: `${cfg.tagWidthMm}mm`,
        height: `${cfg.tagHeightMm}mm`,
        padding: `${cfg.tagPaddingMm}mm`,
        border: forPrint ? "none" : "1px dashed #ccc",
        gap: "0.3mm",
      }}
    >
      <div
        className="flex min-w-0 flex-1 flex-col justify-between leading-none"
        style={{ gap: "0.1mm" }}
      >
        <div
          className="font-bold tracking-wide"
          style={{ fontSize: forPrint ? `${cfg.fontBrandMm}mm` : "7px" }}
        >
          {cfg.brandLabel}
        </div>
        <div
          className="font-semibold"
          style={{
            fontSize: forPrint ? `${cfg.fontNameMm}mm` : "6px",
            lineHeight: 1.1,
            overflowWrap: "anywhere",
            wordBreak: "break-word",
            hyphens: "auto",
          }}
        >
          {name}
        </div>
        <div
          className="text-neutral-800"
          style={{ fontSize: forPrint ? `${cfg.fontMetaMm}mm` : "5.5px" }}
        >
          {purity}
        </div>
        <div
          className="text-neutral-800"
          style={{ fontSize: forPrint ? `${cfg.fontMetaMm}mm` : "5.5px" }}
        >
          {weight}
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-center self-center">
        <ProductQrCode
          value={code}
          sizeMm={cfg.qrSizeMm}
          errorCorrectionLevel={cfg.qrErrorCorrectionLevel}
        />
      </div>
    </div>
  );
}

function JoshTagPage({
  product,
  lang,
  forPrint,
}: {
  product: StickerProduct;
  lang: AppLanguage;
  forPrint?: boolean;
}) {
  return (
    <div className="josh-tag-page bg-white box-border">
      <JoshJewellerySticker product={product} lang={lang} forPrint={forPrint} />
    </div>
  );
}

export default function JoshStickerPrintPreview({
  open,
  onClose,
  products,
  lang,
  title,
  printLabel,
  cancelLabel,
  tagLabel,
}: Props) {
  const printRootRef = useRef<HTMLDivElement>(null);
  const cfg = JOSH_STICKER_PRINT_CONFIG;

  const handlePrint = () => {
    const printHtml = printRootRef.current?.innerHTML;
    if (!printHtml) return;
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(`<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${title}</title>
<style>${joshStickerPrintStyles(cfg)}</style></head><body>${printHtml}</body></html>`);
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
          {products.length} JOSH tag{products.length !== 1 ? "s" : ""} · SEZNIK JOSH (LD0801)
        </p>
        <p className="text-xs text-muted-foreground mb-3">
          Printable area {cfg.tagWidthMm}×{cfg.tagHeightMm} mm landscape · one tag per label · QR{" "}
          {cfg.qrSizeMm}×{cfg.qrSizeMm} mm
        </p>

        <div className="flex flex-col items-center gap-4 pb-2">
          {products.map((product, idx) => (
            <div key={product.id} className="w-full flex flex-col items-center">
              <p className="text-xs text-muted-foreground mb-2">{tagLabel(idx + 1, products.length)}</p>
              <div
                className="border border-border shadow-md bg-muted/30 p-3 rounded-lg overflow-auto max-w-full"
                style={{ maxHeight: "min(40vh, 280px)" }}
              >
                <div
                  style={{
                    transform: "scale(3.5)",
                    transformOrigin: "top center",
                    margin: "0 auto",
                  }}
                >
                  <JoshTagPage product={product} lang={lang} />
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
          {products.map((product) => (
            <JoshTagPage key={`print-josh-${product.id}`} product={product} lang={lang} forPrint />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
