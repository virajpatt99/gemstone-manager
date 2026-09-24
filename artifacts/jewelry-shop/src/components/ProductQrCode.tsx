import { useMemo } from "react";
import { STICKER_PRINT_CONFIG } from "@/lib/stickerPrintConfig";
import { stickerQrSvg } from "@/lib/stickerQrSvg";

type Props = {
  value: string;
  /** QR square size in mm — defaults to sticker print config */
  sizeMm?: number;
  className?: string;
};

/** Compact product QR — shared by sticker print preview and barcodes page. */
export function ProductQrCode({
  value,
  sizeMm = STICKER_PRINT_CONFIG.qrSizeMm,
  className,
}: Props) {
  const svg = useMemo(
    () => stickerQrSvg(value, sizeMm, STICKER_PRINT_CONFIG.qrErrorCorrectionLevel),
    [value, sizeMm],
  );
  return (
    <div
      className={className ?? "shrink-0 leading-none inline-flex items-center justify-center"}
      style={{ width: `${sizeMm}mm`, height: `${sizeMm}mm` }}
      dangerouslySetInnerHTML={{ __html: svg }}
      aria-hidden
    />
  );
}
