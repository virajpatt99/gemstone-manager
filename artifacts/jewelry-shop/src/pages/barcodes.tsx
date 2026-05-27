import { useState, useRef } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, Barcode as BarcodeIcon, Printer, Search, Package } from "lucide-react";
import { useListProducts, getListProductsQueryKey } from "@workspace/api-client-react";
import Barcode from "react-barcode";

const CATEGORY_LABELS: Record<string, string> = {
  chains: "Chain", earrings: "Earring", pendants: "Pendant", rings: "Ring", bangles: "Bangle", necklaces: "Necklace",
};

export default function BarcodesPage() {
  const [, navigate] = useLocation();
  const [search, setSearch] = useState("");
  const printRef = useRef<HTMLDivElement>(null);

  const { data: allProducts = [], isLoading } = useListProducts(
    {},
    { query: { queryKey: getListProductsQueryKey({}) } }
  );

  const products = (allProducts as any[]).filter((p) =>
    !search ||
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    (p.barcode ?? "").toLowerCase().includes(search.toLowerCase()) ||
    String(p.id).includes(search)
  );

  const handlePrintAll = () => {
    const printContents = document.getElementById("print-area")?.innerHTML;
    if (!printContents) return;
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(`
      <html><head><title>Barcodes - Mavji Laxman Jewellers</title>
      <style>
        body { font-family: sans-serif; margin: 0; }
        .tag { display: inline-block; border: 1px solid #ccc; border-radius: 8px; padding: 10px 12px; margin: 6px; text-align: center; page-break-inside: avoid; }
        .tag-name { font-size: 11px; font-weight: bold; max-width: 140px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
        .tag-info { font-size: 9px; color: #666; margin-top: 2px; }
        svg { display: block; }
        @media print { body { margin: 10mm; } }
      </style>
      </head><body>${printContents}</body></html>
    `);
    win.document.close();
    win.focus();
    win.print();
    win.close();
  };

  const handlePrintOne = (product: any) => {
    const barcode = product.barcode || `MLJ${String(product.id).padStart(8, "0")}`;
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(`
      <html><head><title>Tag - ${product.name}</title>
      <style>
        body { font-family: sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #fff; }
        .tag { border: 2px solid #000; border-radius: 8px; padding: 14px 18px; text-align: center; width: 180px; }
        .shop { font-size: 9px; font-weight: bold; letter-spacing: 0.5px; text-transform: uppercase; margin-bottom: 6px; }
        .name { font-size: 13px; font-weight: bold; margin-bottom: 2px; }
        .info { font-size: 10px; color: #555; margin-bottom: 6px; }
        svg { display: block; margin: 0 auto; }
        .code { font-size: 9px; color: #888; margin-top: 4px; letter-spacing: 1px; }
        @media print { body { min-height: unset; } }
      </style>
      </head><body>
      <div class="tag">
        <div class="shop">Mavji Laxman Jewellers</div>
        <div class="name">${product.name}</div>
        <div class="info">${CATEGORY_LABELS[product.category] || product.category} · ${product.purity} · ${product.weight}g</div>
        <svg xmlns="http://www.w3.org/2000/svg" width="160" height="60" id="bc"></svg>
        <div class="code">${barcode}</div>
      </div>
      <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"></script>
      <script>
        JsBarcode("#bc", "${barcode}", { format: "CODE128", width: 1.5, height: 45, displayValue: false });
        window.onload = function() { window.print(); };
      </script>
      </body></html>
    `);
    win.document.close();
  };

  return (
    <div className="min-h-screen bg-background pb-28">
      <div className="sticky top-0 z-40 bg-card/95 backdrop-blur-sm border-b border-border px-4 pt-4 pb-3">
        <div className="flex items-center gap-3 mb-3">
          <button onClick={() => navigate("/")} className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-secondary border border-border active:scale-95 transition-all">
            <ArrowLeft size={18} className="text-foreground" />
            <span className="text-sm font-medium">Back</span>
          </button>
          <div className="flex-1">
            <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
              <BarcodeIcon size={20} className="text-primary" /> Barcodes
            </h1>
          </div>
          <button onClick={handlePrintAll} className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold active:scale-95 transition-all">
            <Printer size={15} /> Print All
          </button>
          
        </div>
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, barcode, or product ID..."
            className="w-full h-10 bg-background border border-border rounded-xl pl-9 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
        </div>
      </div>

      <div className="px-4 pt-4">
        {isLoading ? (
          <div className="flex flex-col gap-3">{[0,1,2,3].map(i => <div key={i} className="h-24 rounded-2xl bg-card animate-pulse" />)}</div>
        ) : products.length === 0 ? (
          <div className="bg-card border border-border rounded-2xl p-10 text-center">
            <Package size={32} className="text-muted-foreground mx-auto mb-3" />
            <p className="text-foreground font-semibold">No products found</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {products.map((product: any, i: number) => {
              const barcode = product.barcode || `MLJ${String(product.id).padStart(8, "0")}`;
              return (
                <motion.div key={product.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}
                  className="bg-card border border-border rounded-2xl p-4">
                  <div className="flex items-start gap-3 mb-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-foreground truncate">{product.name}</p>
                      <p className="text-xs text-muted-foreground">{CATEGORY_LABELS[product.category] || product.category} · {product.purity} · {product.weight}g</p>
                      <p className="text-xs text-primary font-mono mt-0.5">{barcode}</p>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full mt-1 inline-block ${product.status === "sold" ? "bg-rose-500/15 text-rose-400" : "bg-emerald-500/15 text-emerald-400"}`}>
                        {product.status === "sold" ? "Sold" : "In Stock"} · Qty {product.quantity}
                      </span>
                    </div>
                    <button onClick={() => handlePrintOne(product)}
                      className="flex items-center gap-1.5 px-3 py-2 bg-secondary border border-border rounded-xl text-xs font-semibold text-foreground active:scale-95 transition-all shrink-0">
                      <Printer size={13} /> Print Tag
                    </button>
                  </div>
                  <div className="flex justify-center overflow-hidden rounded-xl bg-white py-2">
                    <Barcode value={barcode} width={1.2} height={45} fontSize={10} displayValue={true} />
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      <div id="print-area" style={{ display: "none" }}>
        {(allProducts as any[]).map((product: any) => {
          const barcode = product.barcode || `MLJ${String(product.id).padStart(8, "0")}`;
          return (
            <div key={product.id} className="tag" style={{ display: "inline-block", border: "1px solid #ccc", borderRadius: 8, padding: "8px 10px", margin: 6, textAlign: "center" }}>
              <div style={{ fontSize: 9, fontWeight: "bold", textTransform: "uppercase", marginBottom: 4 }}>Mavji Laxman Jewellers</div>
              <div style={{ fontSize: 11, fontWeight: "bold" }}>{product.name}</div>
              <div style={{ fontSize: 9, color: "#666", marginBottom: 4 }}>{product.purity} · {product.weight}g</div>
              <div style={{ fontSize: 9, fontFamily: "monospace", letterSpacing: 1 }}>{barcode}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
