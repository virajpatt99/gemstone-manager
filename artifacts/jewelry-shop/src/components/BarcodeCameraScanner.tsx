import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Camera, ScanBarcode, ZapOff } from "lucide-react";
import type { IScannerControls } from "@zxing/browser";
import {
  isCameraApiAvailable,
  isSecureCameraContext,
  resolveCameraScanEngine,
} from "@/lib/scannedProductCode";

interface BarcodeCameraScannerProps {
  onScan: (code: string) => void;
  onClose: () => void;
}

const NATIVE_FORMATS = [
  "code_128", "code_39", "code_93", "codabar",
  "ean_13", "ean_8", "upc_a", "upc_e", "itf",
  "qr_code", "data_matrix", "aztec", "pdf417",
];

const SCAN_COOLDOWN_MS = 2500;
/** Consecutive native detect() errors before switching to ZXing. */
const NATIVE_ERROR_FALLBACK_THRESHOLD = 20;
/** Active native scan with no decode before switching to ZXing (ms). */
const NATIVE_IDLE_FALLBACK_MS = 20000;

type ScannerStatus = "requesting" | "active" | "unsupported" | "insecure" | "denied" | "error";

export function BarcodeCameraScanner({ onScan, onClose }: BarcodeCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<any>(null);
  const zxingControlsRef = useRef<IScannerControls | null>(null);
  const rafRef = useRef<number>(0);
  const cooldownRef = useRef(false);
  const onScanRef = useRef(onScan);
  const fallbackStartedRef = useRef(false);

  const [status, setStatus] = useState<ScannerStatus>("requesting");
  const [lastCode, setLastCode] = useState<string | null>(null);
  const [torch, setTorch] = useState(false);
  const [engineLabel, setEngineLabel] = useState<string>("");

  onScanRef.current = onScan;

  const emitScan = (raw: string) => {
    const code = raw.trim();
    if (!code || cooldownRef.current) return;
    cooldownRef.current = true;
    setLastCode(code);
    onScanRef.current(code);
    setTimeout(() => { cooldownRef.current = false; }, SCAN_COOLDOWN_MS);
  };

  const stopNativeLoop = () => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    detectorRef.current = null;
  };

  const stopZxing = () => {
    zxingControlsRef.current?.stop();
    zxingControlsRef.current = null;
  };

  const stopCamera = () => {
    stopNativeLoop();
    stopZxing();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  useEffect(() => {
    if (!isCameraApiAvailable()) {
      setStatus("unsupported");
      return;
    }

    if (!isSecureCameraContext()) {
      setStatus("insecure");
      return;
    }

    let cancelled = false;

    const startZxing = async (video: HTMLVideoElement) => {
      if (cancelled || fallbackStartedRef.current) return;
      fallbackStartedRef.current = true;
      stopNativeLoop();

      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
        import("@zxing/browser"),
        import("@zxing/library"),
      ]);
      if (cancelled) return;

      stopZxing();
      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.QR_CODE,
        BarcodeFormat.CODE_128,
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
      ]);
      hints.set(DecodeHintType.TRY_HARDER, true);

      const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanSuccess: SCAN_COOLDOWN_MS });
      const controls = await reader.decodeFromVideoElement(
        video,
        (result) => {
          if (cancelled) return;
          if (result) {
            const code = result.getText()?.trim();
            if (code) emitScan(code);
          }
        },
      );
      if (cancelled) {
        controls.stop();
        return;
      }
      zxingControlsRef.current = controls;
      setEngineLabel("zxing");
    };

    const startNative = async (video: HTMLVideoElement) => {
      const supportedFormats = (await (window as any).BarcodeDetector.getSupportedFormats?.().catch(() => [])) ?? [];
      const formats = NATIVE_FORMATS.filter((f) => supportedFormats.includes(f));
      if (!formats.includes("qr_code")) {
        await startZxing(video);
        return;
      }

      detectorRef.current = new (window as any).BarcodeDetector({ formats });
      setEngineLabel("native");

      let consecutiveErrors = 0;
      let decoded = false;
      const startedAt = Date.now();

      const scanNative = async () => {
        if (cancelled || fallbackStartedRef.current) return;

        if (video.readyState >= 2 && !cooldownRef.current && detectorRef.current) {
          try {
            const barcodes = await detectorRef.current.detect(video);
            consecutiveErrors = 0;
            if (barcodes.length > 0) {
              const code = barcodes[0].rawValue?.trim();
              if (code) {
                decoded = true;
                emitScan(code);
              }
            }
          } catch {
            consecutiveErrors += 1;
            if (consecutiveErrors >= NATIVE_ERROR_FALLBACK_THRESHOLD) {
              await startZxing(video);
              return;
            }
          }
        }

        if (!decoded && !fallbackStartedRef.current && Date.now() - startedAt >= NATIVE_IDLE_FALLBACK_MS) {
          await startZxing(video);
          return;
        }

        rafRef.current = requestAnimationFrame(scanNative);
      };

      rafRef.current = requestAnimationFrame(scanNative);
    };

    (async () => {
      try {
        const engine = await resolveCameraScanEngine();
        if (cancelled) return;

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) throw new Error("Video element missing");
        video.srcObject = stream;
        video.setAttribute("playsinline", "true");
        await video.play();

        if (engine === "barcode_detector") {
          await startNative(video);
        } else {
          setEngineLabel("zxing");
          await startZxing(video);
        }

        if (!cancelled) setStatus("active");
      } catch (err: unknown) {
        if (!cancelled) {
          const name = (err as { name?: string })?.name;
          setStatus(name === "NotAllowedError" || name === "PermissionDeniedError" ? "denied" : "error");
        }
      }
    })();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, []);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as any] });
      setTorch((v) => !v);
    } catch {
      // torch not supported on this device/browser
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black z-[100] flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between px-5 pt-12 pb-3 z-10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <ScanBarcode size={20} className="text-primary shrink-0" />
          <span className="font-bold text-white text-lg truncate">Scan QR / Barcode</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {status === "active" && (
            <button
              type="button"
              onClick={toggleTorch}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${torch ? "bg-yellow-400 text-black" : "bg-white/20 text-white"}`}
              title="Toggle flashlight"
            >
              ⚡
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center"
            aria-label="Close scanner"
          >
            <X size={20} className="text-white" />
          </button>
        </div>
      </div>

      <div className="flex-1 relative overflow-hidden min-h-0">
        <video
          ref={videoRef}
          className={`w-full h-full object-cover ${status !== "active" ? "hidden" : ""}`}
          playsInline
          muted
          autoPlay
        />

        {status === "active" && (
          <>
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ background: "radial-gradient(ellipse 72% 45% at 50% 45%, transparent 55%, rgba(0,0,0,0.72) 100%)" }}
            />
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-6">
              <div className="relative w-full max-w-xs aspect-[4/3]">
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
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6">
            <div className="w-14 h-14 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <p className="text-white font-semibold text-center">Requesting camera access…</p>
          </div>
        )}

        {status === "unsupported" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 px-8 text-center">
            <div className="w-20 h-20 bg-amber-400/20 rounded-full flex items-center justify-center">
              <ZapOff size={36} className="text-amber-400" />
            </div>
            <div>
              <p className="text-white font-bold text-xl mb-2">Camera not available</p>
              <p className="text-gray-300 text-sm leading-relaxed">
                This browser cannot access the device camera. Update your browser or use a USB/Bluetooth scanner in the barcode field.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-8 py-3 bg-primary rounded-2xl font-bold text-primary-foreground text-base active:scale-95 transition-all"
            >
              Close
            </button>
          </div>
        )}

        {status === "insecure" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 px-8 text-center">
            <div className="w-20 h-20 bg-amber-400/20 rounded-full flex items-center justify-center">
              <ZapOff size={36} className="text-amber-400" />
            </div>
            <div>
              <p className="text-white font-bold text-xl mb-2">HTTPS required for camera</p>
              <p className="text-gray-300 text-sm leading-relaxed">
                Camera scanning requires HTTPS or localhost. Your current LAN HTTP address cannot access the camera.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-8 py-3 bg-primary rounded-2xl font-bold text-primary-foreground text-base active:scale-95 transition-all"
            >
              Close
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
                {status === "denied" ? "Camera permission denied" : "Camera unavailable"}
              </p>
              <p className="text-gray-300 text-sm leading-relaxed">
                {status === "denied"
                  ? "Allow camera access in your browser settings (tap the lock icon in the address bar), then open the scanner again."
                  : "Could not start the camera. Check that no other app is using it and try again."}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-8 py-3 bg-primary rounded-2xl font-bold text-primary-foreground active:scale-95 transition-all"
            >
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
              className="absolute bottom-28 left-5 right-5 bg-emerald-600/95 backdrop-blur-sm rounded-2xl px-5 py-4 flex items-center gap-3 shadow-2xl max-w-full"
            >
              <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center shrink-0">
                <ScanBarcode size={20} className="text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white font-bold text-sm">Code detected</p>
                <p className="text-emerald-100 text-xs font-mono mt-0.5 truncate">{lastCode}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="px-5 py-4 pb-28 text-center shrink-0">
        <p className="text-gray-400 text-sm">
          Point at an approved product QR (MLJ…) or CODE128 barcode
          {engineLabel ? ` · ${engineLabel === "native" ? "fast scan" : "compatible scan"}` : ""}
        </p>
      </div>
    </motion.div>
  );
}
