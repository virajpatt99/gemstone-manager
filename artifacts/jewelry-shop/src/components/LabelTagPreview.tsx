import { useMemo } from "react";
import type { AppLanguage } from "@workspace/jewellery-items";
import { ACTIVE_LABEL_DESIGN } from "@/lib/labelDesignConfig";
import { buildLabelTagContent, resolveLabelLayout } from "@/lib/labelDesignLayout";
import { stickerQrSvg } from "@/lib/stickerQrSvg";
import type { StickerProduct } from "@/lib/stickerProduct";

/** Default on-screen width — height follows the label's width:height ratio (15:10). */
export const LABEL_PREVIEW_DEFAULT_WIDTH_PX = 300;

export function labelPreviewHeightPx(
  displayWidthPx: number,
  widthMm = ACTIVE_LABEL_DESIGN.widthMm,
  heightMm = ACTIVE_LABEL_DESIGN.heightMm,
): number {
  return Math.round((displayWidthPx * heightMm) / widthMm);
}

type Props = {
  product: StickerProduct;
  lang: AppLanguage;
  /** Screen display width in CSS px; physical mm layout is scaled proportionally. */
  displayWidthPx?: number;
  className?: string;
  showSizeCaption?: boolean;
};

/**
 * Visual-only preview of the physical roll tag (exact 15:10 aspect ratio).
 * Uses the same layout + content rules as the lpapi-ble print job.
 */
export function LabelTagPreview({
  product,
  lang,
  displayWidthPx = LABEL_PREVIEW_DEFAULT_WIDTH_PX,
  className,
  showSizeCaption = true,
}: Props) {
  const design = ACTIVE_LABEL_DESIGN;
  const layout = useMemo(() => resolveLabelLayout(design), [design]);
  const content = useMemo(
    () => buildLabelTagContent(product, lang, design, layout),
    [product, lang, design, layout],
  );
  const qrSvg = useMemo(
    () => stickerQrSvg(content.qrValue, design.qr.sizeMm, design.qr.errorCorrectionLevel),
    [content.qrValue, design.qr.sizeMm, design.qr.errorCorrectionLevel],
  );

  const displayHeightPx = labelPreviewHeightPx(displayWidthPx, design.widthMm, design.heightMm);
  const mmToPx = displayWidthPx / design.widthMm;
  const px = (mm: number) => mm * mmToPx;

  const nameLines = content.name.split("\n");

  return (
    <div className={className ?? "inline-flex flex-col items-center gap-1.5"}>
      <div
        className="relative overflow-hidden bg-white text-black box-border border border-neutral-400 shadow-sm"
        style={{
          width: displayWidthPx,
          height: displayHeightPx,
          aspectRatio: `${design.widthMm} / ${design.heightMm}`,
        }}
        data-label-width-mm={design.widthMm}
        data-label-height-mm={design.heightMm}
        data-preview-width-px={displayWidthPx}
        data-preview-height-px={displayHeightPx}
      >
        <div
          className="relative h-full w-full"
          style={{ padding: px(design.marginMm) }}
        >
          <div
            className="absolute leading-none"
            style={{
              left: px(layout.branding.xMm),
              top: px(layout.branding.yMm),
              width: px(layout.branding.widthMm),
              fontSize: px(layout.branding.fontSizeMm),
              fontWeight: layout.branding.fontWeight === "bold" ? 700 : 400,
            }}
          >
            {content.brand}
          </div>
          <div
            className="absolute leading-tight"
            style={{
              left: px(layout.productName.xMm),
              top: px(layout.productName.yMm),
              width: px(layout.productName.widthMm),
              fontSize: px(layout.productName.fontSizeMm),
              fontWeight: 600,
              overflowWrap: "anywhere",
            }}
          >
            {nameLines.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </div>
          <div
            className="absolute leading-none text-neutral-800"
            style={{
              left: px(layout.purity.xMm),
              top: px(layout.purity.yMm),
              width: px(layout.purity.widthMm),
              fontSize: px(layout.purity.fontSizeMm),
            }}
          >
            {content.purity}
          </div>
          <div
            className="absolute leading-none text-neutral-800"
            style={{
              left: px(layout.weight.xMm),
              top: px(layout.weight.yMm),
              width: px(layout.weight.widthMm),
              fontSize: px(layout.weight.fontSizeMm),
            }}
          >
            {content.weight}
          </div>
          <div
            className="absolute [&_svg]:h-full [&_svg]:w-full"
            style={{
              left: px(layout.qr.xMm),
              top: px(layout.qr.yMm),
              width: px(layout.qr.widthMm),
              height: px(layout.qr.heightMm),
            }}
            dangerouslySetInnerHTML={{ __html: qrSvg }}
            aria-hidden
          />
        </div>
      </div>
      {showSizeCaption ? (
        <p className="text-[10px] text-muted-foreground">
          {design.widthMm}×{design.heightMm} mm
        </p>
      ) : null}
    </div>
  );
}
