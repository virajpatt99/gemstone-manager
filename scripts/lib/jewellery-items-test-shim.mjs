/** Minimal stand-in for @workspace/jewellery-items used only by plain-node unit tests. */
export function getItemDisplayName(input, _language) {
  const override = input?.transactionName?.trim();
  const stored = input?.name?.trim();
  if (override && override !== stored) return override;
  return stored || "Item";
}
