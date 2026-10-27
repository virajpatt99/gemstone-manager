/** Minimal stand-in for @workspace/jewellery-items used only by plain-node unit tests. */
export function getItemDisplayName(input, _language) {
  const override = input?.transactionName?.trim();
  const stored = input?.name?.trim();
  if (override && override !== stored) return override;
  return stored || "Item";
}

function trackingMode(product) {
  const raw = String(product?.tracking_mode ?? product?.trackingMode ?? "labeled").trim();
  if (raw === "quantity" || raw === "design" || raw === "variant") return raw;
  return "labeled";
}

export function isDesignParent(product) {
  return trackingMode(product) === "design";
}

export function isColourVariant(product) {
  return trackingMode(product) === "variant";
}

export function isVariantActive(product) {
  if (!product || !isColourVariant(product)) return true;
  const raw = product.deactivated_at ?? product.deactivatedAt;
  return raw == null || String(raw).trim() === "";
}

export function appendVariantColor(name, product) {
  const color = String(product?.variant_color ?? product?.variantColor ?? "").trim();
  if (!color) return name;
  if (String(name).toLowerCase().includes(color.toLowerCase())) return name;
  return `${name} · ${color}`;
}
