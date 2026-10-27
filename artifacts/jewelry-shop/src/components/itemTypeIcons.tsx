import {
  Circle,
  Crown,
  Diamond,
  Gem,
  Hexagon,
  Link2,
  Package,
  Sparkles,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { itemTypeIconKey, type ItemTypeIconKey } from "@workspace/jewellery-items";

const ICONS: Record<ItemTypeIconKey, LucideIcon> = {
  gem: Gem,
  link: Link2,
  circle: Circle,
  hexagon: Hexagon,
  sparkles: Sparkles,
  diamond: Diamond,
  crown: Crown,
  sun: Sun,
  package: Package,
};

export function ItemTypeIcon({
  itemKey,
  className = "text-primary",
  size = 14,
}: {
  itemKey: string | null | undefined;
  className?: string;
  size?: number;
}) {
  const Icon = ICONS[itemTypeIconKey(itemKey)] ?? Gem;
  return <Icon className={`shrink-0 ${className}`} size={size} aria-hidden="true" />;
}
