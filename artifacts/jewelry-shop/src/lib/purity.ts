import {
  defaultPurityForMetal as sharedDefaultPurityForMetal,
  formatMetalPurityLabel,
  formatPurityValue,
  validateMetalPurity,
} from "@workspace/jewellery-items";

export { validateMetalPurity, formatPurityValue } from "@workspace/jewellery-items";

import type { Language } from "./i18n";
import { getInvoiceLabels } from "./invoice-i18n";

/** Compact label: "Gold • 22K" or "Silver • 925" (never "22K Silver"). */
export function formatPurityLabel(
  metalType: string | null | undefined,
  purity: string | null | undefined,
  lang?: Language,
): string {
  const value = formatPurityValue(metalType, purity);
  if (lang) {
    const isSilver = String(metalType ?? "").toLowerCase() === "silver";
    const L = getInvoiceLabels(lang);
    const metalLabel = isSilver ? L.metalSilver : L.metalGold;
    return value ? `${metalLabel} • ${value}` : metalLabel;
  }
  return formatMetalPurityLabel(metalType, purity);
}

export function defaultPurityForMetal(
  metalType: "gold" | "silver",
  productPurity?: string | null,
): string {
  const fromProduct = String(productPurity ?? "").trim();
  if (fromProduct) return fromProduct;
  return sharedDefaultPurityForMetal(metalType);
}
