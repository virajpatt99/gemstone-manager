import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Camera, ScanBarcode, ZapOff, Flashlight } from "lucide-react";

interface BarcodeCameraScannerProps {
  onScan: (code: string) => void;
  onClose: () => void;
}

const FORMATS = [
  "code_128", "code_39", "code_93", "codabar",
  "ean_13", "ean_8", "upc_a", "upc_e", "itf",
  "qr_code", "data_matrix", "aztec", "pdf417",
];

export function BarcodeCameraScanner({ onScan, onClose }: BarcodeCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<any>(null);
  const rafRef = useRef<number>(0);
  const cooldownRef = useRef(false);

  const [status, setStatus] = useState<"requesting" | "active" | "unsupported" | "denied" | "error">("requesting");
  const [lastCode, setLastCode] = useState<string | null>(null);
  const [torch, setTorch] = useState(false);

  const supported = typeof window !== "undefined" && "BarcodeDetector" in window;

  useEffect(() => {
    if (!supported) {
      setStatus("unsupported");
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const supported_formats = (await (window as any).BarcodeDetector.getSupportedFormats?.().catch(() => FORMATS)) ?? FORMATS;
        const formats = FORMATS.filter((f) => supported_formats.includes(f));
        detectorRef.current = new (window as any).BarcodeDetector({ formats: formats.length ? formats : FORMATS });
        if (!cancelled) setStatus("active");

        const scan = async () => {
          if (cancelled) return;
          if (videoRef.current && videoRef.current.readyState >= 2 && !cooldownRef.current) {
            try {
              const barcodes = await detectorRef.current.detect(videoRef.current);
              if (barcodes.length > 0) {
                const code = barcodes[0].rawValue?.trim();
                if (code) {
                  cooldownRef.current = true;
                  setLastCode(code);
                  onScan(code);
                  setTimeout(() => { cooldownRef.current = false; }, 2500);
                }
              }
            } catch { }
          }
          rafRef.current = requestAnimationFrame(scan);
        };
        rafRef.current = requestAnimationFrame(scan);
      } catch (err: any) {
        if (!cancelled) {
          const name = (err as any)?.name;
          setStatus(name === "NotAllowedError" || name === "PermissionDeniedError" ? "denied" : "error");
        }
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as any] });
      setTorch((v) => !v);
    } catch { }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black z-[100] flex flex-col"
    >
      <div className="flex items-center justify-between px-5 pt-12 pb-3 z-10">
        <div className="flex items-center gap-2">
          <ScanBarcode size={20} className="text-primary" />
          <span className="font-bold text-white text-lg">Scan Barcode</span>
        </div>
        <div className="flex items-center gap-2">
          {status === "active" && (
            <button
              onClick={toggleTorch}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${torch ? "bg-yellow-400 text-black" : "bg-white/20 text-white"}`}
              title="Toggle flashlight"
            >
              ⚡
            </button>
          )}
          <button onClick={onClose} className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
            <X size={20} className="text-white" />
          </button>
        </div>
      </div>

      <div className="flex-1 relative overflow-hidden">
        <video
          ref={videoRef}
          className={`w-full h-full object-cover ${status !== "active" ? "hidden" : ""}`}
          playsInline
          muted
        />

        {status === "active" && (
          <>
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ background: "radial-gradient(ellipse 72% 45% at 50% 50%, transparent 55%, rgba(0,0,0,0.72) 100%)" }}
            />
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="relative w-72 h-52">
                <span className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-primary rounded-tl-xl" />
                <span className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-primary rounded-tr-xl" />
                <span className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-primary rounded-bl-xl" />
                <span className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-primary rounded-br-xl" />
                <motion.div
                  className="absolute left-3 right-3 h-0.5 bg-primary/80 rounded-full shadow-lg shadow-primary/40"
                  animate={{ top: ["8%", "88%", "8%"] }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                />
              </div>
            </div>
          </>
        )}

        {status === "requesting" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
            <div className="w-14 h-14 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <p className="text-white font-semibold">Requesting camera access…</p>
          </div>
        )}

        {status === "unsupported" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 px-8 text-center">
            <div className="w-20 h-20 bg-amber-400/20 rounded-full flex items-center justify-center">
              <ZapOff size={36} className="text-amber-400" />
            </div>
            <div>
              <p className="text-white font-bold text-xl mb-2">Camera scan not supported</p>
              <p className="text-gray-300 text-sm leading-relaxed">
                Use <strong className="text-white">Chrome</strong> or <strong className="text-white">Edge</strong> browser for live camera scanning.
              </p>
              <p className="text-gray-400 text-sm mt-3 leading-relaxed">
                USB, Bluetooth, and WiFi barcode scanners work on all browsers — just plug in and scan into the barcode field.
              </p>
            </div>
            <button onClick={onClose} className="px-8 py-3 bg-primary rounded-2xl font-bold text-primary-foreground text-base active:scale-95 transition-all">
              Got it
            </button>
          </div>
        )}

        {(status === "denied" || status === "error") && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 px-8 text-center">
            <div className="w-20 h-20 bg-rose-500/20 rounded-full flex items-center justify-center">
              <Camera size={36} className="text-rose-400" />
            </div>
            <div>
              <p className="text-white font-bold text-xl mb-2">
                {status === "denied" ? "Camera access denied" : "Camera unavailable"}
              </p>
              <p className="text-gray-300 text-sm leading-relaxed">
                {status === "denied"
                  ? "Tap the lock icon in your browser's address bar and allow camera access, then try again."
                  : "Could not access the camera. Please check your device and browser settings."}
              </p>
            </div>
            <button onClick={onClose} className="px-8 py-3 bg-primary rounded-2xl font-bold text-primary-foreground active:scale-95 transition-all">
              Close
            </button>
          </div>
        )}

        <AnimatePresence>
          {lastCode && (
            <motion.div
              key={lastCode}
              initial={{ opacity: 0, y: 20, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10 }}
              className="absolute bottom-24 left-5 right-5 bg-emerald-600/95 backdrop-blur-sm rounded-2xl px-5 py-4 flex items-center gap-3 shadow-2xl"
            >
              <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center shrink-0">
                <ScanBarcode size={20} className="text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white font-bold text-sm">Barcode detected!</p>
                <p className="text-emerald-100 text-xs font-mono mt-0.5 truncate">{lastCode}</p>
              </div>
              <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="px-5 py-4 pb-8 text-center">
        <p className="text-gray-400 text-sm">Point at a barcode · CODE128, EAN, QR, and more</p>
      </div>
    </motion.div>
  );
}
