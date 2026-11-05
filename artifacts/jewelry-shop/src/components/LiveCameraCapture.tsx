import { useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";
import { useLang } from "@/contexts/LangContext";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Called with a JPEG File from the live capture. */
  onCaptured: (file: File) => void;
};

type CamStatus = "starting" | "live" | "preview" | "denied" | "unavailable" | "unsupported";

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => {
    try {
      t.stop();
    } catch {
      /* ignore */
    }
  });
}

/**
 * Live getUserMedia camera capture (rear camera preferred).
 * Does not fall back to the gallery file picker.
 */
export function LiveCameraCapture({ open, onClose, onCaptured }: Props) {
  const { t } = useLang();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<CamStatus>("starting");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);

  const release = () => {
    stopStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStatus("starting");
    setPreviewUrl(null);
    setBlob(null);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setStatus("unsupported");
      return;
    }

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1600 },
            height: { ideal: 1200 },
          },
          audio: false,
        });
        if (cancelled) {
          stopStream(stream);
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) throw new Error("missing video");
        video.srcObject = stream;
        video.setAttribute("playsinline", "true");
        await video.play();
        if (!cancelled) setStatus("live");
      } catch (err: unknown) {
        if (cancelled) return;
        const name = (err as { name?: string })?.name ?? "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setStatus("denied");
        } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
          setStatus("unavailable");
        } else if (name === "NotSupportedError" || name === "TypeError") {
          setStatus("unsupported");
        } else {
          setStatus("unavailable");
        }
      }
    })();

    return () => {
      cancelled = true;
      release();
    };
  }, [open]);

  const handleClose = () => {
    release();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setBlob(null);
    onClose();
  };

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || status !== "live") return;
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    canvas.toBlob(
      (b) => {
        if (!b) return;
        release();
        const url = URL.createObjectURL(b);
        setBlob(b);
        setPreviewUrl(url);
        setStatus("preview");
      },
      "image/jpeg",
      0.92,
    );
  };

  const handleRetake = async () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setBlob(null);
    setStatus("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1600 },
          height: { ideal: 1200 },
        },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) throw new Error("missing video");
      video.srcObject = stream;
      video.setAttribute("playsinline", "true");
      await video.play();
      setStatus("live");
    } catch {
      setStatus("unavailable");
    }
  };

  const handleAccept = () => {
    if (!blob) return;
    const file = new File([blob], `camera-${Date.now()}.jpg`, { type: "image/jpeg" });
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setBlob(null);
    release();
    onCaptured(file);
    onClose();
  };

  if (!open) return null;

  const errorMessage =
    status === "denied"
      ? t("cameraPermissionDenied")
      : status === "unavailable"
        ? t("cameraUnavailable")
        : status === "unsupported"
          ? t("cameraUnsupported")
          : null;

  return (
    <div
      className="fixed inset-0 z-[120] bg-black flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={t("takePhoto")}
      data-testid="live-camera-capture"
    >
      <div className="flex items-center justify-between px-4 pt-10 pb-3 shrink-0">
        <div className="flex items-center gap-2 text-white">
          <Camera size={18} className="text-primary" />
          <span className="font-semibold">{t("takePhoto")}</span>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center"
          aria-label={t("cancel")}
          data-testid="live-camera-close"
        >
          <X size={18} className="text-white" />
        </button>
      </div>

      <div className="flex-1 relative min-h-0 bg-black flex items-center justify-center overflow-hidden">
        <video
          ref={videoRef}
          className={`absolute inset-0 w-full h-full object-cover ${status === "live" ? "" : "hidden"}`}
          playsInline
          muted
          autoPlay
          data-testid="live-camera-video"
        />
        {previewUrl && status === "preview" && (
          <img
            src={previewUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-contain bg-black"
            data-testid="live-camera-preview"
          />
        )}
        {(status === "starting" || errorMessage) && (
          <div className="relative z-10 px-6 text-center max-w-sm">
            {status === "starting" && !errorMessage && (
              <p className="text-white/80 text-sm">{t("cameraStarting")}</p>
            )}
            {errorMessage && (
              <p className="text-amber-300 text-sm" data-testid="live-camera-error">
                {errorMessage}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 px-4 pb-8 pt-4 flex gap-3 justify-center safe-area-bottom">
        {status === "live" && (
          <button
            type="button"
            onClick={handleCapture}
            className="h-12 px-6 rounded-xl bg-primary text-primary-foreground font-semibold active:scale-95"
            data-testid="live-camera-shutter"
          >
            {t("capturePhoto")}
          </button>
        )}
        {status === "preview" && (
          <>
            <button
              type="button"
              onClick={() => void handleRetake()}
              className="h-12 px-5 rounded-xl bg-white/15 text-white font-semibold active:scale-95"
              data-testid="live-camera-retake"
            >
              {t("retakePhoto")}
            </button>
            <button
              type="button"
              onClick={handleAccept}
              className="h-12 px-5 rounded-xl bg-primary text-primary-foreground font-semibold active:scale-95"
              data-testid="live-camera-accept"
            >
              {t("useThisPhoto")}
            </button>
          </>
        )}
        {errorMessage && (
          <button
            type="button"
            onClick={handleClose}
            className="h-12 px-5 rounded-xl bg-white/15 text-white font-semibold"
          >
            {t("cancel")}
          </button>
        )}
      </div>
    </div>
  );
}
