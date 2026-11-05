import { useRef, useState } from "react";
import { Camera, ImagePlus, Loader2 } from "lucide-react";
import {
  ProductImageUploadError,
  uploadProductImage,
  type ProductImageUploadPhase,
} from "@/lib/productImageUpload";
import { PRODUCT_IMAGE_ACCEPT_ATTR, productImageRejectReason } from "@/lib/productImageAccept";
import { revokePreparedPreview } from "@/lib/prepareProductImageUpload";
import { useLang } from "@/contexts/LangContext";
import { LiveCameraCapture } from "@/components/LiveCameraCapture";

type Props = {
  productId: number;
  /** Existing gallery URLs to show (optional). */
  images?: Array<{ id?: number; url: string }>;
  disabled?: boolean;
  onAttached?: (image: { id: number; url: string }) => void;
  onError?: (message: string) => void;
};

/**
 * Camera (live getUserMedia) + Gallery (file picker) that upload to storage bound to productId,
 * attach via POST /products/:id/images, and show an immediate local preview.
 * Camera never opens the gallery picker.
 */
export function ProductPhotoCapture({
  productId,
  images = [],
  disabled,
  onAttached,
  onError,
}: Props) {
  const { t } = useLang();
  const galleryRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const [phase, setPhase] = useState<ProductImageUploadPhase | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [localImages, setLocalImages] = useState(images);
  const [cameraOpen, setCameraOpen] = useState(false);

  const uploading = phase != null;

  const handleFile = async (file: File | undefined) => {
    if (!file || busyRef.current || disabled || productId <= 0) return;
    const reject = productImageRejectReason(file);
    if (reject) {
      onError?.(reject);
      return;
    }
    busyRef.current = true;
    setPhase("preparing");
    let localPreview: string | null = URL.createObjectURL(file);
    setPreviewUrl(localPreview);
    try {
      const { url, prepared } = await uploadProductImage(file, setPhase, { productId });
      if (localPreview) {
        URL.revokeObjectURL(localPreview);
        localPreview = null;
      }
      setPreviewUrl(prepared.previewUrl);
      const res = await fetch(`/api/products/${productId}/images`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        revokePreparedPreview(prepared);
        throw new ProductImageUploadError(String(body.error ?? t("photoUploadFailedFormat")));
      }
      const image = await res.json();
      setLocalImages((prev) => [...prev, { id: image.id, url: image.url ?? url }]);
      onAttached?.(image);
    } catch (err) {
      if (localPreview) URL.revokeObjectURL(localPreview);
      setPreviewUrl(null);
      onError?.(err instanceof Error ? err.message : t("photoUploadFailedFormat"));
    } finally {
      busyRef.current = false;
      setPhase(null);
    }
  };

  const thumb = previewUrl || localImages[0]?.url || null;

  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center gap-3">
        <div className="w-14 h-14 rounded-xl bg-secondary border border-border overflow-hidden flex items-center justify-center shrink-0">
          {thumb ? (
            <img src={thumb} alt="" className="w-full h-full object-cover" />
          ) : (
            <Camera size={18} className="text-muted-foreground" />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => setCameraOpen(true)}
            className="h-9 px-3 rounded-xl border border-border bg-background text-xs font-semibold inline-flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
            data-testid="product-photo-camera"
          >
            {uploading ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
            {t("takePhoto")}
          </button>
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => galleryRef.current?.click()}
            className="h-9 px-3 rounded-xl border border-border bg-background text-xs font-semibold inline-flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
            data-testid="product-photo-gallery"
          >
            <ImagePlus size={14} />
            {t("chooseFromGallery")}
          </button>
        </div>
      </div>
      {localImages.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto">
          {localImages.map((img, i) => (
            <img
              key={img.id ?? `${img.url}-${i}`}
              src={img.url}
              alt=""
              className="w-10 h-10 rounded-lg object-cover border border-border shrink-0"
            />
          ))}
        </div>
      )}
      <input
        ref={galleryRef}
        type="file"
        accept={PRODUCT_IMAGE_ACCEPT_ATTR}
        className="hidden"
        data-testid="product-photo-gallery-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          void handleFile(f);
        }}
      />
      {/* No capture= file input — Camera uses LiveCameraCapture / getUserMedia only. */}
      <LiveCameraCapture
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCaptured={(file) => {
          void handleFile(file);
        }}
      />
    </div>
  );
}
