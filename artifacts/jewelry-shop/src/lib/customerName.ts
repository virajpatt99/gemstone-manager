export function getCustomerDisplayName(
  name: string,
  gender: string | null | undefined,
  lang: string
): string {
  if (lang !== "gu") return name;
  if (gender === "male") return `${name}ભાઈ`;
  if (gender === "female") return `${name}બેન`;
  return name;
}
