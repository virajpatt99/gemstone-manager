/**
 * Gold / Silver invoice books — independent counters, shared printed formats (MLJ-### / PUR-###).
 * Book is never inferred from the first line alone; mixed-metal bills are rejected until a
 * separate business rule is approved.
 */

export type InvoiceBook = "gold" | "silver";

export const INVOICE_BOOKS = ["gold", "silver"] as const;

/** Per-book sales counter namespaces. */
export const SALE_INVOICE_NAMESPACE_GOLD = "MLJ:GOLD";
export const SALE_INVOICE_NAMESPACE_SILVER = "MLJ:SILVER";

/** Per-book purchase counter namespaces. */
export const PURCHASE_NAMESPACE_GOLD = "PUR:GOLD";
export const PURCHASE_NAMESPACE_SILVER = "PUR:SILVER";

/**
 * Startup seed floors (last_value). Allocator increments then formats → next issue.
 * Owner-authoritative (after approved historical assigns + purchase 443 → PUR-043):
 * Gold sales 30 → MLJ-031; Silver sales 9 → MLJ-010;
 * Gold purchases 43 → PUR-044; Silver purchases 1 → PUR-002.
 */
export const SALE_GOLD_COUNTER_FLOOR = 30;
export const SALE_SILVER_COUNTER_FLOOR = 9;
export const PURCHASE_GOLD_COUNTER_FLOOR = 43;
export const PURCHASE_SILVER_COUNTER_FLOOR = 1;

export function normalizeInvoiceBook(raw: unknown): InvoiceBook | null {
  const s = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (s === "gold") return "gold";
  if (s === "silver") return "silver";
  return null;
}

export function normalizeLineMetal(raw: unknown): InvoiceBook | null {
  return normalizeInvoiceBook(raw);
}

/**
 * Prefer explicit line metal; otherwise product metal. Never invents "gold".
 * Returns the raw candidate for {@link classifyUniformMetal} / {@link resolveInvoiceBook}
 * (null/blank → unknown/empty classification, not a silent Gold book).
 */
export function lineMetalForClassification(
  lineMetal: unknown,
  productMetal?: unknown,
): unknown {
  if (lineMetal != null && String(lineMetal).trim() !== "") return lineMetal;
  if (productMetal != null && String(productMetal).trim() !== "") return productMetal;
  return null;
}

export function saleInvoiceCounterNamespace(book: InvoiceBook): string {
  return book === "silver" ? SALE_INVOICE_NAMESPACE_SILVER : SALE_INVOICE_NAMESPACE_GOLD;
}

export function purchaseCounterNamespace(book: InvoiceBook): string {
  return book === "silver" ? PURCHASE_NAMESPACE_SILVER : PURCHASE_NAMESPACE_GOLD;
}

export function saleInvoiceCounterFloor(book: InvoiceBook): number {
  return book === "silver" ? SALE_SILVER_COUNTER_FLOOR : SALE_GOLD_COUNTER_FLOOR;
}

export function purchaseCounterFloor(book: InvoiceBook): number {
  return book === "silver" ? PURCHASE_SILVER_COUNTER_FLOOR : PURCHASE_GOLD_COUNTER_FLOOR;
}

export type MetalClassification =
  | { ok: true; book: InvoiceBook }
  | { ok: false; reason: "empty" | "mixed" | "unknown"; metals: string[] };

/**
 * Classify metal from ALL line metals. Rejects mixed or empty sets.
 * Does not use "first line wins".
 */
export function classifyUniformMetal(
  lineMetals: ReadonlyArray<unknown>,
): MetalClassification {
  const normalized: InvoiceBook[] = [];
  const seenRaw: string[] = [];
  for (const raw of lineMetals) {
    const label = String(raw ?? "").trim().toLowerCase() || "(empty)";
    seenRaw.push(label);
    const metal = normalizeLineMetal(raw);
    if (!metal) {
      return { ok: false, reason: "unknown", metals: [...new Set(seenRaw)] };
    }
    normalized.push(metal);
  }
  if (normalized.length === 0) {
    return { ok: false, reason: "empty", metals: [] };
  }
  const unique = new Set(normalized);
  if (unique.size > 1) {
    return { ok: false, reason: "mixed", metals: [...unique] };
  }
  return { ok: true, book: normalized[0]! };
}

export type ResolveInvoiceBookResult =
  | { ok: true; book: InvoiceBook; source: "explicit" | "uniform_lines" }
  | { ok: false; code: string; message: string };

/**
 * Resolve invoice/purchase book.
 * - Prefer explicit book when provided; must match uniform line metals.
 * - If explicit omitted, derive only when every line shares one metal.
 * - Never derives from the first line alone when metals differ.
 */
export function resolveInvoiceBook(input: {
  explicitBook?: unknown;
  lineMetals: ReadonlyArray<unknown>;
}): ResolveInvoiceBookResult {
  const classified = classifyUniformMetal(input.lineMetals);
  if (!classified.ok) {
    if (classified.reason === "mixed") {
      return {
        ok: false,
        code: "MIXED_METAL_INVOICE_BOOK",
        message:
          "Gold and Silver items cannot share one invoice. Record separate Gold and Silver bills.",
      };
    }
    if (classified.reason === "empty") {
      return {
        ok: false,
        code: "INVOICE_BOOK_REQUIRED",
        message: "At least one line item with a metal type is required",
      };
    }
    return {
      ok: false,
      code: "INVOICE_BOOK_UNKNOWN_METAL",
      message:
        "Each line item must have an explicit Gold or Silver metal (missing or invalid metal is not allowed)",
    };
  }

  const explicitRaw = input.explicitBook;
  const explicitProvided =
    explicitRaw != null && String(explicitRaw).trim() !== "";
  if (!explicitProvided) {
    return { ok: true, book: classified.book, source: "uniform_lines" };
  }

  const explicit = normalizeInvoiceBook(explicitRaw);
  if (!explicit) {
    return {
      ok: false,
      code: "INVOICE_BOOK_INVALID",
      message: "Invoice book must be gold or silver",
    };
  }
  if (explicit !== classified.book) {
    return {
      ok: false,
      code: "INVOICE_BOOK_METAL_MISMATCH",
      message: `Selected ${explicit} book does not match line metal (${classified.book})`,
    };
  }
  return { ok: true, book: explicit, source: "explicit" };
}

export function formatInvoiceBookLabel(book: InvoiceBook | null | undefined): string {
  if (book === "silver") return "Silver";
  if (book === "gold") return "Gold";
  return "";
}

/** UI / list label: distinguishes identical MLJ-### / PUR-### across books. */
export function formatBookAwareReference(
  book: InvoiceBook | string | null | undefined,
  number: string | null | undefined,
): string {
  const num = String(number ?? "").trim();
  if (!num) return "—";
  const b = normalizeInvoiceBook(book);
  const label = formatInvoiceBookLabel(b);
  return label ? `${label} · ${num}` : num;
}

/** Never-decrease seed helper (mirrors startup ON CONFLICT GREATEST). */
export function startupBookCounterSeed(input: {
  floor: number;
  maxExistingSequence?: number;
  existingLastValue?: number;
}): number {
  const floor = Math.max(0, Math.floor(Number(input.floor) || 0));
  const maxSeq = Math.max(0, Math.floor(Number(input.maxExistingSequence) || 0));
  const current = Math.max(0, Math.floor(Number(input.existingLastValue) || 0));
  return Math.max(current, floor, maxSeq);
}

/**
 * Seed including legacy NULL-book numbered rows so new book allocations never reuse
 * an existing display number that lacks a book (without remapping those rows).
 * Cross-book same display strings remain allowed (Gold MLJ-031 vs Silver MLJ-031).
 */
export function startupBookCounterSeedWithLegacy(input: {
  floor: number;
  maxBookSequence?: number;
  maxLegacyNullBookSequence?: number;
  existingLastValue?: number;
}): number {
  return startupBookCounterSeed({
    floor: input.floor,
    maxExistingSequence: Math.max(
      Math.max(0, Math.floor(Number(input.maxBookSequence) || 0)),
      Math.max(0, Math.floor(Number(input.maxLegacyNullBookSequence) || 0)),
    ),
    existingLastValue: input.existingLastValue,
  });
}

/**
 * Whether an already-stored display number blocks allocation for `targetBook`.
 * - Same book → block (composite unique).
 * - NULL / blank book (legacy) → block (must not collide with unbooked historical numbers).
 * - Other book → allow (independent books may share MLJ-### / PUR-### text).
 */
export function allocatedNumberBlockedByExistingBooks(
  targetBook: InvoiceBook,
  existingBooks: ReadonlyArray<string | null | undefined>,
): boolean {
  for (const raw of existingBooks) {
    const normalized = normalizeInvoiceBook(raw);
    if (normalized == null) return true; // legacy NULL / invalid treated as reserved
    if (normalized === targetBook) return true;
  }
  return false;
}

export function nextSequenceAfterSeed(lastValue: number): number {
  return Math.max(0, Math.floor(Number(lastValue) || 0)) + 1;
}
