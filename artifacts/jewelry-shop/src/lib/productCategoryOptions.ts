import {
  Circle,
  CircleDot,
  Diamond,
  Gem,
  Hexagon,
  Layers,
  Link,
  Link2,
  Package,
  Sparkles,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { PRODUCT_CATEGORY_KEYS } from "@workspace/jewellery-items";

/** Practical shop categories. The id is the stored products.category key. */
export const PRODUCT_CATEGORY_OPTIONS: { id: (typeof PRODUCT_CATEGORY_KEYS)[number]; Icon: LucideIcon }[] = [
  { id: "lucky", Icon: Sparkles },
  { id: "bracelet", Icon: Link2 },
  { id: "mala", Icon: Sun },
  { id: "pendants", Icon: Hexagon },
  { id: "tops", Icon: Gem },
  { id: "earrings", Icon: Gem },
  { id: "necklaces", Icon: Layers },
  { id: "chains", Icon: Link },
  { id: "mangalsutra", Icon: Link2 },
  { id: "rings", Icon: Circle },
  { id: "bali", Icon: CircleDot },
  { id: "jhumka", Icon: Hexagon },
  { id: "kada", Icon: CircleDot },
  { id: "bangles", Icon: Circle },
  { id: "payal", Icon: Link2 },
  { id: "toe_ring", Icon: Circle },
  { id: "rudraksha", Icon: Sun },
  { id: "anklet", Icon: Link },
  { id: "brooch", Icon: Diamond },
  { id: "other_jewellery", Icon: Package },
];

export function productCategoryIcon(category: string): LucideIcon {
  return PRODUCT_CATEGORY_OPTIONS.find((option) => option.id === category)?.Icon ?? Package;
}
