/** Mirror GET /products orderBy(desc(createdAt), desc(id)). */

export type ProductRecencyLike = {
  id?: number | string | null;
  createdAt?: string | Date | null;
  created_at?: string | Date | null;
};

export function productCreatedAtMs(product: ProductRecencyLike): number {
  const raw = product.createdAt ?? product.created_at ?? null;
  if (raw == null || raw === "") return 0;
  const t = raw instanceof Date ? raw.getTime() : new Date(raw).getTime();
  return Number.isFinite(t) ? t : 0;
}

export function compareProductsNewestFirst(a: ProductRecencyLike, b: ProductRecencyLike): number {
  const byTime = productCreatedAtMs(b) - productCreatedAtMs(a);
  if (byTime !== 0) return byTime;
  return Number(b.id ?? 0) - Number(a.id ?? 0);
}

export function sortProductsNewestFirst<T extends ProductRecencyLike>(products: T[]): T[] {
  return [...products].sort(compareProductsNewestFirst);
}
