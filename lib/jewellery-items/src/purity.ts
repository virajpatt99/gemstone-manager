export type ProductMetal = "gold" | "silver";

/** Gold karat options shown in product forms. */
export const GOLD_KARAT_PURITIES = ["24K", "22K", "20K", "18K", "14K", "9K"] as const;

/** Gold fineness options (without K suffix). */
export const GOLD_FINENESS_PURITIES = ["999", "995", "916", "750", "585", "375"] as const;

/** Silver fineness options. */
export const SILVER_FINENESS_PURITIES = ["999", "925", "900", "835", "800"] as const;

const SILVER_ONLY_FINENESS = new Set([925, 900, 835, 800]);
const GOLD_FINENESS = new Set([999, 995, 916, 750, 585, 375]);

export function getPurityOptionsForMetal(metal: ProductMetal): readonly string[] {
  return metal === "silver"
    ? SILVER_FINENESS_PURITIES
    : [...GOLD_KARAT_PURITIES, ...GOLD_FINENESS_PURITIES];
}

export function defaultPurityForMetal(metal: ProductMetal): string {
  return metal === "silver" ? "925" : "22K";
}

export function isKaratPurity(purity: string): boolean {
  return /\d\s*K/i.test(purity.trim());
}

export function extractFinenessDigits(purity: string): number | null {
  const digits = purity.replace(/[^0-9]/g, "");
  if (digits.length < 3) return null;
  return parseInt(digits.slice(0, 4), 10);
}

export interface MetalPurityValidation {
  valid: boolean;
  normalized?: string;
  error?: string;
}

/** Validate and normalize purity for a given metal. Does not mutate existing DB rows. */
export function validateMetalPurity(metal: ProductMetal, rawPurity: string): MetalPurityValidation {
  const purity = String(rawPurity ?? "").trim();
  if (!purity) {
    return { valid: false, error: "Purity is required" };
  }

  if (metal === "silver") {
    if (isKaratPurity(purity)) {
      return {
        valid: false,
        error: "Silver purity cannot use gold karat (e.g. 22K). Use fineness such as 925.",
      };
    }

    const fineness = extractFinenessDigits(purity);
    if (fineness != null && fineness >= 800 && fineness <= 999) {
      if (GOLD_KARAT_PURITIES.some((k) => purity.toUpperCase().includes(k))) {
        return {
          valid: false,
          error: "Silver purity cannot use gold karat (e.g. 22K). Use fineness such as 925.",
        };
      }
      return { valid: true, normalized: String(fineness) };
    }

    return {
      valid: false,
      error: "Silver purity must be fineness (e.g. 925, 999).",
    };
  }

  // Gold
  if (isKaratPurity(purity)) {
    const karat = purity.toUpperCase().replace(/\s+/g, "");
    if (/^\d{1,2}K$/.test(karat)) {
      return { valid: true, normalized: karat };
    }
    return {
      valid: false,
      error: "Invalid gold karat. Use values such as 24K, 22K, 18K.",
    };
  }

  const fineness = extractFinenessDigits(purity);
  if (fineness != null) {
    if (SILVER_ONLY_FINENESS.has(fineness)) {
      return {
        valid: false,
        error: "This fineness is for silver. Use gold karat (e.g. 22K) or gold fineness (916, 750).",
      };
    }
    if (GOLD_FINENESS.has(fineness) || fineness === 999 || fineness === 995) {
      return { valid: true, normalized: String(fineness) };
    }
  }

  return {
    valid: false,
    error: "Invalid gold purity. Use karat (22K) or fineness (916, 750).",
  };
}

/** Display purity value only (no metal prefix). */
export function formatPurityValue(
  metal: ProductMetal | string | null | undefined,
  purity: string | null | undefined,
): string {
  const raw = String(purity ?? "").trim();
  if (!raw) return "";

  const isSilver = String(metal ?? "").toLowerCase() === "silver";
  if (isSilver) {
    const fineness = extractFinenessDigits(raw);
    if (fineness != null) return String(fineness);
    return raw.replace(/^silver\s*/i, "").trim() || raw;
  }

  if (isKaratPurity(raw)) return raw.toUpperCase().replace(/\s+/g, "");
  const fineness = extractFinenessDigits(raw);
  if (fineness != null) return String(fineness);
  return raw;
}

/** Compact label: "Gold • 22K" or "Silver • 925". */
export function formatMetalPurityLabel(
  metal: ProductMetal | string | null | undefined,
  purity: string | null | undefined,
): string {
  const isSilver = String(metal ?? "").toLowerCase() === "silver";
  const metalLabel = isSilver ? "Silver" : "Gold";
  const value = formatPurityValue(metal, purity);
  return value ? `${metalLabel} • ${value}` : metalLabel;
}
