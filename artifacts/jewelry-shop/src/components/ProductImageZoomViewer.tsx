import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

type Props = {
  src: string;
  alt: string;
  open: boolean;
  onClose: () => void;
};

/**
 * Fullscreen jewellery image viewer: pinch-to-zoom (focal point), pan when zoomed,
 * wheel zoom on desktop, reset, and close. Does not change product-card layout.
 */
export function ProductImageZoomViewer({ src, alt, open, onClose }: Props) {
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStart = useRef<{ dist: number; scale: number; midX: number; midY: number; tx: number; ty: number } | null>(null);
  const panStart = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const reset = useCallback(() => {
    setScale(1);
    setTx(0);
    setTy(0);
  }, []);

  useEffect(() => {
    if (!open) reset();
  }, [open, reset, src]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const pts = [...pointers.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStart.current = {
        dist: Math.max(1, dist),
        scale,
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2,
        tx,
        ty,
      };
      panStart.current = null;
    } else if (pointers.current.size === 1 && scale > 1) {
      panStart.current = { x: e.clientX, y: e.clientY, tx, ty };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinchStart.current) {
      const pts = [...pointers.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const next = Math.min(5, Math.max(1, pinchStart.current.scale * (dist / pinchStart.current.dist)));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      // Zoom toward pinch midpoint relative to prior mid
      const dx = midX - pinchStart.current.midX;
      const dy = midY - pinchStart.current.midY;
      setScale(next);
      setTx(pinchStart.current.tx + dx);
      setTy(pinchStart.current.ty + dy);
      e.preventDefault();
    } else if (pointers.current.size === 1 && panStart.current && scale > 1) {
      setTx(panStart.current.tx + (e.clientX - panStart.current.x));
      setTy(panStart.current.ty + (e.clientY - panStart.current.y));
      e.preventDefault();
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchStart.current = null;
    if (pointers.current.size === 0) panStart.current = null;
    if (scale < 1.05) reset();
  };

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.12 : 0.12;
    setScale((s) => {
      const next = Math.min(5, Math.max(1, s + delta));
      if (next <= 1) {
        setTx(0);
        setTy(0);
      }
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/95 flex flex-col"
      data-testid="product-image-zoom-viewer"
      onClick={(e) => {
        if (e.target === e.currentTarget && scale <= 1) onClose();
      }}
    >
      <div className="flex items-center justify-between px-4 pt-10 pb-2 gap-2">
        <button
          type="button"
          className="h-10 px-3 rounded-xl bg-white/10 text-white text-sm font-semibold"
          onClick={reset}
          disabled={scale <= 1}
        >
          Reset
        </button>
        <button
          type="button"
          aria-label="Close"
          className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white"
          onClick={onClose}
          data-testid="product-image-zoom-close"
        >
          <X size={20} />
        </button>
      </div>
      <div
        ref={containerRef}
        className="flex-1 touch-none overflow-hidden flex items-center justify-center"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          className="max-w-full max-h-full object-contain select-none"
          style={{
            transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
            transformOrigin: "center center",
            transition: pointers.current.size ? "none" : "transform 0.05s linear",
          }}
        />
      </div>
      <p className="text-center text-white/60 text-xs pb-8 px-4">
        Pinch or scroll to zoom · Drag to pan · Reset to fit
      </p>
    </div>
  );
}
