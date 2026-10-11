import { useState, useRef, useEffect } from "react";
import { useListCustomers } from "@workspace/api-client-react";
import { VoiceAwareInput } from "@/components/VoiceAwareField";

interface Customer {
  id: number;
  name: string;
  mobile: string;
  address?: string | null;
  notes?: string | null;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSelect?: (customer: Customer) => void;
  placeholder?: string;
  dataTestId?: string;
}

export function CustomerAutocomplete({ value, onChange, onSelect, placeholder = "Customer name", dataTestId }: Props) {
  const [open, setOpen] = useState(false);
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setDebouncedQuery(value), 280);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [value]);

  const { data: customers } = useListCustomers(
    { search: debouncedQuery || undefined },
    { query: { enabled: debouncedQuery.trim().length >= 2, queryKey: ["listCustomers", debouncedQuery] } }
  );

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const showDropdown = open && debouncedQuery.trim().length >= 2 && (customers?.length ?? 0) > 0;

  return (
    <div ref={containerRef} className="relative">
      <VoiceAwareInput
        data-testid={dataTestId}
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
        autoComplete="off"
        className="w-full h-14 bg-card border border-border rounded-xl px-4 text-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
      />
      {showDropdown && (
        <div className="absolute left-0 right-0 top-full mt-1 bg-card border border-border rounded-xl shadow-2xl z-50 overflow-hidden max-h-56 overflow-y-auto">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide px-3 pt-2 pb-1">Existing customers</p>
          {customers?.map((c: any) => (
            <button
              key={c.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { onSelect?.(c); setOpen(false); }}
              className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-secondary active:bg-secondary/70 border-t border-border/50 first:border-t-0 transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                <span className="text-primary font-bold text-xs">{c.name[0]}</span>
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-foreground text-sm leading-tight">{c.name}</p>
                <p className="text-xs text-muted-foreground">{c.mobile}{c.address ? ` · ${c.address}` : ""}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
