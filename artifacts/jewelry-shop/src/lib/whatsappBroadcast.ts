/** WhatsApp broadcast helpers — opens wa.me with a prepared message; does not API-send. */

export const SHOP_BRAND = "Mavjibhai Laxmanbhai Jewellers";
export const BROADCAST_SIGNATURES = {
  en: "– Mavjibhai Laxmanbhai Jewellers (Meghpur Vada)",
  gu: "– માવજીભાઈ લક્ષ્મણભાઈ જવેલર્સ (મેઘપુર વાડા)",
  hi: "– मावजीभाई लक्ष्मणभाई ज्वेलर्स (मेघपुर वाले)",
} as const;
export const BROADCAST_SIGNATURE = BROADCAST_SIGNATURES.en;

/** Normalize Indian mobile to 10 digits, or null if invalid. */
export function normalizeIndianMobile(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  let digits = String(raw).replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length !== 10) return null;
  // Indian mobiles: first digit 6–9
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return digits;
}

export function buildMessage(
  template: string,
  name: string,
  link: string,
): string {
  const firstName = String(name ?? "").trim().split(/\s+/)[0] || "Customer";
  return template
    .replace(/\{name\}/g, firstName)
    .replace(/\{link\}/g, link?.trim() || "[paste your invite link]");
}

/** Build wa.me URL for a prepared message. Caller must still tap Send in WhatsApp. */
export function buildWaMeUrl(mobile10: string, message: string): string {
  return `https://wa.me/91${mobile10}?text=${encodeURIComponent(message)}`;
}

export type BroadcastRecipient = {
  id: number;
  name: string;
  mobile?: string | null;
  city?: string | null;
  address?: string | null;
  gender?: string | null;
};

export type RecipientValidation = {
  ready: BroadcastRecipient[];
  invalidMobile: BroadcastRecipient[];
  missingMobile: BroadcastRecipient[];
  duplicatesDropped: number;
};

/**
 * Deduplicate by customer id, then by normalized mobile (keep first).
 * Classifies missing vs invalid mobiles for UI error handling.
 */
export function validateBroadcastRecipients(
  selected: BroadcastRecipient[],
): RecipientValidation {
  const byId = new Map<number, BroadcastRecipient>();
  for (const c of selected) {
    if (c?.id == null) continue;
    if (!byId.has(c.id)) byId.set(c.id, c);
  }

  const ready: BroadcastRecipient[] = [];
  const invalidMobile: BroadcastRecipient[] = [];
  const missingMobile: BroadcastRecipient[] = [];
  const seenMobiles = new Set<string>();
  let duplicatesDropped = selected.length - byId.size;

  for (const c of byId.values()) {
    const raw = c.mobile?.trim();
    if (!raw) {
      missingMobile.push(c);
      continue;
    }
    const normalized = normalizeIndianMobile(raw);
    if (!normalized) {
      invalidMobile.push(c);
      continue;
    }
    if (seenMobiles.has(normalized)) {
      duplicatesDropped += 1;
      continue;
    }
    seenMobiles.add(normalized);
    ready.push({ ...c, mobile: normalized });
  }

  return { ready, invalidMobile, missingMobile, duplicatesDropped };
}

export function generateVCard(customers: BroadcastRecipient[]): string {
  const lines: string[] = [];
  for (const c of customers) {
    const mobile = normalizeIndianMobile(c.mobile);
    if (!mobile) continue;
    lines.push("BEGIN:VCARD");
    lines.push("VERSION:3.0");
    lines.push(`FN:${c.name}`);
    lines.push(`TEL;TYPE=CELL:+91${mobile}`);
    const city = (c.city ?? "").trim();
    const address = (c.address ?? "").trim();
    // Prefer city (invoice field) for ADR locality; do not invent address from city.
    if (city || address) {
      lines.push(`ADR;TYPE=HOME:;;${address};;;${city};`);
    }
    lines.push(`ORG:${SHOP_BRAND} Customer`);
    lines.push("END:VCARD");
  }
  return lines.join("\r\n");
}

export type BroadcastSendPlanError =
  | "empty_selection"
  | "no_valid_recipients"
  | "empty_message"
  | "missing_invite_link";

export type BroadcastSendPlan = {
  ok: true;
  urls: { customerId: number; name: string; url: string }[];
  skippedInvalid: number;
  skippedMissing: number;
  duplicatesDropped: number;
} | {
  ok: false;
  error: BroadcastSendPlanError;
  detail?: string;
};

export function planBroadcastSend(opts: {
  selected: BroadcastRecipient[];
  messageTemplate: string;
  inviteLink?: string;
  requireInviteLink?: boolean;
}): BroadcastSendPlan {
  if (!opts.selected.length) {
    return { ok: false, error: "empty_selection" };
  }
  const template = (opts.messageTemplate ?? "").trim();
  if (!template) {
    return { ok: false, error: "empty_message" };
  }
  if (opts.requireInviteLink && !(opts.inviteLink ?? "").trim()) {
    return { ok: false, error: "missing_invite_link" };
  }

  const v = validateBroadcastRecipients(opts.selected);
  if (!v.ready.length) {
    return {
      ok: false,
      error: "no_valid_recipients",
      detail: `${v.invalidMobile.length} invalid, ${v.missingMobile.length} missing`,
    };
  }

  const link = opts.inviteLink ?? "";
  return {
    ok: true,
    urls: v.ready.map((c) => ({
      customerId: c.id,
      name: c.name,
      url: buildWaMeUrl(c.mobile!, buildMessage(template, c.name, link)),
    })),
    skippedInvalid: v.invalidMobile.length,
    skippedMissing: v.missingMobile.length,
    duplicatesDropped: v.duplicatesDropped,
  };
}
