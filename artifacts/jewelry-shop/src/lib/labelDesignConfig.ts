/** Physical label orientation passed to lpapi-ble startJob (degrees). */
export type LabelOrientation = 0 | 90 | 180 | 270;

export type QrErrorCorrectionLevel = "L" | "M" | "Q" | "H";

export type LabelDesignConfig = {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  orientation: LabelOrientation;
  marginMm: number;
  columnGapMm: number;
  lineGapMm: number;
  qr: {
    sizeMm: number;
    errorCorrectionLevel: QrErrorCorrectionLevel;
  };
  branding: {
    text: string;
    fontSizeMm: number;
    fontWeight: "normal" | "bold";
  };
  productName: {
    fontSizeMm: number;
    maxLines: number;
  };
  purity: {
    fontSizeMm: number;
  };
  weight: {
    fontSizeMm: number;
  };
};

/** Default active design — 15 × 10 mm landscape jewellery tag. */
export const LABEL_DESIGN_JEWELLERY_SMALL: LabelDesignConfig = {
  id: "jewellery-small",
  name: "Jewellery Tag Small",
  widthMm: 15,
  heightMm: 10,
  orientation: 0,
  marginMm: 0.35,
  columnGapMm: 0.3,
  lineGapMm: 0.08,
  qr: {
    sizeMm: 7,
    errorCorrectionLevel: "L",
  },
  branding: {
    text: "MLJ",
    fontSizeMm: 1.7,
    fontWeight: "bold",
  },
  productName: {
    fontSizeMm: 1.35,
    maxLines: 2,
  },
  purity: {
    fontSizeMm: 1.15,
  },
  weight: {
    fontSizeMm: 1.15,
  },
};

/** Registry for future label sizes (20×10, 25×10, 30×15, …). */
export const LABEL_DESIGN_REGISTRY: Record<string, LabelDesignConfig> = {
  [LABEL_DESIGN_JEWELLERY_SMALL.id]: LABEL_DESIGN_JEWELLERY_SMALL,
};

/** Active design consumed by preview + direct print job. */
export const ACTIVE_LABEL_DESIGN: LabelDesignConfig = LABEL_DESIGN_JEWELLERY_SMALL;
