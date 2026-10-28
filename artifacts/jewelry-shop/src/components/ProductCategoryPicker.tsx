import { categoryLabel } from "@/lib/categoryLabels";
import { PRODUCT_CATEGORY_OPTIONS } from "@/lib/productCategoryOptions";
import type { Language } from "@/lib/i18n";

/** Compact stored-category control. Selection uses the category key, not the translated label. */
export function ProductCategoryPicker({
  value,
  onChange,
  lang,
}: {
  value: string;
  onChange: (id: string) => void;
  lang: Language;
}) {
  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
      {PRODUCT_CATEGORY_OPTIONS.map(({ id, Icon }) => (
        <button
          key={id}
          type="button"
          data-testid={`product-category-${id}`}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={`flex min-h-[3rem] min-w-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border px-1.5 py-2 text-xs font-medium transition-all sm:flex-row sm:gap-1.5 sm:px-2 ${value === id ? "bg-primary/20 border-primary text-primary" : "bg-card border-border text-muted-foreground"}`}
        >
          <Icon size={14} className="shrink-0" aria-hidden="true" />
          <span className="w-full min-w-0 break-words text-center leading-tight sm:text-left">
            {categoryLabel(id, lang)}
          </span>
        </button>
      ))}
    </div>
  );
}
