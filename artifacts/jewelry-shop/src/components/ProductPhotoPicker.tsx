import { useRef, useState, type ChangeEvent } from "react";
import { Camera, ImagePlus } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { PRODUCT_IMAGE_ACCEPT_ATTR, productImageRejectReason } from "@/lib/productImageAccept";

type Draft = { file: File; previewUrl: string; source: "camera" | "gallery" };

/**
 * Gallery keeps the existing file picker. Camera uses capture="environment"
 * so a supported phone opens the rear camera. Confirm or retake happens
 * before the parent stores the file.
 */
export function ProductPhotoPicker({
  disabled = false,
  confirmGallery = false,
  onAccept,
}: {
  disabled?: boolean;
  /** When true, a gallery pick is previewed before it is accepted. */
  confirmGallery?: boolean;
  onAccept: (file: File) => void;
}) {
  const { t } = useLang();
  const { toast } = useToast();
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const clearDraft = () => {
    setDraft((current) => {
      if (current) URL.revokeObjectURL(current.previewUrl);
      return null;
    });
  };

  const stage = (file: File, source: "camera" | "gallery") => {
    const reject = productImageRejectReason(file);
    if (reject) {
      toast({ title: reject, variant: "destructive" });
      return;
    }
    if (source === "gallery" && !confirmGallery) {
      onAccept(file);
      return;
    }
    setDraft((current) => {
      if (current) URL.revokeObjectURL(current.previewUrl);
      return { file, previewUrl: URL.createObjectURL(file), source };
    });
  };

  const onPick = (source: "camera" | "gallery") => (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    stage(file, source);
  };

  const confirm = () => {
    if (!draft) return;
    const file = draft.file;
    clearDraft();
    onAccept(file);
  };

  const retake = () => {
    const source = draft?.source ?? "camera";
    clearDraft();
    if (source === "gallery") galleryRef.current?.click();
    else cameraRef.current?.click();
  };

  return (
    <div className="flex flex-col gap-2">
      {draft ? (
        <div className="bg-card border border-border rounded-2xl p-3 flex flex-col gap-3" data-testid="product-photo-preview">
          <img src={draft.previewUrl} alt="" className="w-full max-h-64 object-contain rounded-xl bg-black/10" />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={retake}
              disabled={disabled}
              className="h-11 rounded-xl border border-border bg-secondary text-sm font-semibold text-foreground disabled:opacity-50"
            >
              {draft.source === "camera" ? t("retakePhoto") : t("chooseAgain")}
            </button>
            <button
              type="button"
              onClick={confirm}
              disabled={disabled}
              data-testid="product-photo-confirm"
              className="h-11 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50"
            >
              {t("useThisPhoto")}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => galleryRef.current?.click()}
            disabled={disabled}
            data-testid="product-photo-gallery"
            className="h-24 border-2 border-dashed border-border rounded-xl flex flex-col items-center justify-center gap-2 text-muted-foreground hover:border-primary/50 hover:text-primary transition-all active:scale-95 disabled:opacity-50"
          >
            <ImagePlus size={22} />
            <span className="text-xs font-medium px-1 text-center">{t("chooseFromGallery")}</span>
          </button>
          <button
            type="button"
            onClick={() => cameraRef.current?.click()}
            disabled={disabled}
            data-testid="product-photo-camera"
            className="h-24 border-2 border-dashed border-border rounded-xl flex flex-col items-center justify-center gap-2 text-muted-foreground hover:border-primary/50 hover:text-primary transition-all active:scale-95 disabled:opacity-50"
          >
            <Camera size={22} />
            <span className="text-xs font-medium px-1 text-center">{t("takePhoto")}</span>
          </button>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">{t("cameraFallbackHint")}</p>
      <input
        ref={galleryRef}
        type="file"
        accept={PRODUCT_IMAGE_ACCEPT_ATTR}
        className="hidden"
        data-testid="product-photo-gallery-input"
        onChange={onPick("gallery")}
        disabled={disabled}
      />
      <input
        ref={cameraRef}
        type="file"
        accept={PRODUCT_IMAGE_ACCEPT_ATTR}
        capture="environment"
        className="hidden"
        data-testid="product-photo-camera-input"
        onChange={onPick("camera")}
        disabled={disabled}
      />
    </div>
  );
}
