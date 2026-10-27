import { useMemo, useState, useRef, useEffect, useCallback } from "react";
import {
  listItemTypes,
  getItemDisplayName,
  getJewelleryItemType,
  type JewelleryItemType,
} from "@workspace/jewellery-items";
import type { Language } from "@/lib/i18n";
import { useLang } from "@/contexts/LangContext";
import { VoiceAwareInput } from "@/components/VoiceAwareField";
import { ItemTypeIcon } from "@/components/itemTypeIcons";

export type ItemTypePickerVariant = "default" | "purchase-material" | "purchase-finished";

type Props = {
  metal?: "gold" | "silver";
  value: string | null;
  customName: string;
  onTypeChange: (key: string | null, master?: JewelleryItemType) => void;
  onCustomNameChange: (name: string) => void;
  variant?: ItemTypePickerVariant;
};

export function ItemTypePicker({
  metal,
  value,
  customName,
  onTypeChange,
  onCustomNameChange,
  variant = "default",
}: Props) {
  const { t, lang } = useLang();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = value ? getJewelleryItemType(value) : undefined;
  const trimmedQuery = query.trim();

  const options = useMemo(() => {
    if (!open) return [];
    return listItemTypes({ metal, query: trimmedQuery || undefined });
  }, [metal, trimmedQuery, open]);

  const showUseCustom =
    open &&
    trimmedQuery.length > 0 &&
    !options.some((o) => {
      const label = getItemDisplayName({ itemTypeKey: o.key }, lang as Language).toLowerCase();
      return (
        label === trimmedQuery.toLowerCase() ||
        o.en.toLowerCase() === trimmedQuery.toLowerCase() ||
        o.key === trimmedQuery.toLowerCase()
      );
    });

  const optionCount = options.length + (showUseCustom ? 1 : 0);

  const closeDropdown = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
  }, []);

  const selectMaster = (key: string, master: JewelleryItemType) => {
    onTypeChange(key, master);
    closeDropdown();
  };

  const selectCustomFromQuery = () => {
    onTypeChange(null);
    onCustomNameChange(trimmedQuery);
    closeDropdown();
  };

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        closeDropdown();
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [open, closeDropdown]);

  useEffect(() => {
    if (activeIndex >= optionCount) {
      setActiveIndex(Math.max(0, optionCount - 1));
    }
  }, [optionCount, activeIndex]);

  const inputValue = open
    ? query
    : selected
      ? getItemDisplayName({ itemTypeKey: value }, lang as Language)
      : variant === "purchase-material" && customName.trim()
        ? customName
        : "";

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(e.target.value);
    setOpen(true);
    setActiveIndex(0);
    if (value) onTypeChange(null);
  };

  const handleFocus = () => {
    setOpen(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeDropdown();
      return;
    }
    if (e.key === "Enter" && open) {
      e.preventDefault();
      if (showUseCustom && activeIndex === 0) {
        selectCustomFromQuery();
      } else {
        const idx = showUseCustom ? activeIndex - 1 : activeIndex;
        const item = options[idx];
        if (item) selectMaster(item.key, item);
      }
      return;
    }
    if (e.key === "ArrowDown" && open) {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, optionCount - 1));
    }
    if (e.key === "ArrowUp" && open) {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    }
  };

  const showCustomNameField =
    variant === "purchase-material" || (variant === "default" && !value);

  const customLabel = variant === "default" ? t("productName") : t("customItemName");

  return (
    <div className="space-y-3" ref={containerRef}>
      <div className="relative">
        <label className="text-sm font-medium text-muted-foreground">{t("itemType")}</label>
        <div className="relative mt-1">
          {selected && !open && (
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
              <ItemTypeIcon itemKey={selected.key} size={16} />
            </span>
          )}
          <VoiceAwareInput
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-autocomplete="list"
            autoComplete="off"
            value={inputValue}
            onChange={handleInputChange}
            onFocus={handleFocus}
            onKeyDown={handleKeyDown}
            placeholder={t("searchItemType")}
            className={`w-full rounded-xl border border-border bg-background py-2 text-sm ${selected && !open ? "pl-9 pr-3" : "px-3"}`}
          />
        </div>
        {open && optionCount > 0 && (
          <div
            className="absolute z-50 mt-1 w-full max-h-48 overflow-y-auto rounded-xl border border-border bg-card shadow-lg divide-y divide-border"
            role="listbox"
          >
            {showUseCustom && (
              <button
                type="button"
                role="option"
                aria-selected={activeIndex === 0}
                className={`w-full text-left px-3 py-2.5 text-sm hover:bg-primary/5 ${activeIndex === 0 ? "bg-primary/10 text-primary font-medium" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={selectCustomFromQuery}
              >
                {t("useCustomItem")}: <span className="font-semibold">{trimmedQuery}</span>
              </button>
            )}
            {options.map((item, idx) => {
              const optIdx = showUseCustom ? idx + 1 : idx;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={activeIndex === optIdx}
                  className={`flex w-full items-center gap-2 text-left px-3 py-2 text-sm hover:bg-primary/5 ${value === item.key ? "text-primary" : ""} ${activeIndex === optIdx ? "bg-primary/10 font-medium" : ""}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => selectMaster(item.key, item)}
                >
                  <ItemTypeIcon itemKey={item.key} className="text-muted-foreground" />
                  <span className="min-w-0">{getItemDisplayName({ itemTypeKey: item.key }, lang as Language)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {showCustomNameField && (
        <div>
          <label className="text-sm font-medium text-muted-foreground">{customLabel}</label>
          {variant === "purchase-material" && value && (
            <p className="text-xs text-muted-foreground mt-0.5">{t("customItemNameHint")}</p>
          )}
          <VoiceAwareInput
            type="text"
            value={customName}
            onChange={(e) => {
              onCustomNameChange(e.target.value);
              if (variant === "default" && e.target.value.trim()) onTypeChange(null);
            }}
            placeholder={t("customItemPlaceholder")}
            className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
          />
        </div>
      )}
    </div>
  );
}
