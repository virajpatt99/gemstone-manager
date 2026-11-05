import { cn } from "@/lib/utils";
import logoUrl from "/mlj-logo-transparent.png";

type MljAmbientBackgroundProps = {
  variant?: "app" | "login";
  className?: string;
};

/** Login backdrop — unchanged from prior luxury pass (not part of showroom reference rollout). */
function MljLoginAmbient({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "mlj-ambient-bg mlj-ambient-bg--login pointer-events-none fixed inset-0 z-0 overflow-hidden [contain:paint]",
        className,
      )}
    >
      <div className="mlj-ambient-login-base absolute inset-0" />
      <div className="mlj-ambient-login-gold absolute inset-0" />
      <img
        src="/mlj-showroom-ornament.svg"
        alt=""
        className="absolute left-1/2 top-[32%] w-[min(140vw,920px)] max-w-none -translate-x-1/2 -translate-y-1/2 object-contain opacity-[0.48] mix-blend-screen select-none"
      />
      <div className="mlj-ambient-login-spotlight absolute inset-0" />
      <div className="absolute left-1/2 top-[38%] h-[min(52vw,340px)] w-[min(52vw,340px)] -translate-x-1/2 -translate-y-1/2 rounded-full mlj-logo-halo" />
      <img
        src={logoUrl}
        alt=""
        className="absolute left-1/2 top-[38%] h-[min(28vw,200px)] w-[min(56vw,420px)] -translate-x-1/2 -translate-y-1/2 object-contain opacity-[0.16] select-none mlj-logo-watermark"
      />
      <div className="mlj-ambient-login-vignette absolute inset-0" />
    </div>
  );
}

/** Post-login showroom: large blurred gold motifs, bokeh, espresso base (matches luxury reference). */
function MljAppAmbient({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      data-variant="app"
      className={cn(
        "mlj-ambient-bg mlj-ambient-bg--app pointer-events-none fixed inset-0 z-0 overflow-hidden",
        className,
      )}
    >
      <div className="mlj-ambient-app-base absolute inset-0" />
      <div className="mlj-ambient-app-espresso absolute inset-0" />
      <img
        src={logoUrl}
        alt=""
        className="mlj-ambient-app-logo-monolith absolute select-none object-contain"
      />
      <img
        src="/mlj-jewellery-motif.svg"
        alt=""
        className="mlj-ambient-app-motif absolute select-none object-contain"
      />
      <img
        src="/mlj-showroom-ornament.svg"
        alt=""
        className="mlj-ambient-app-ornament absolute select-none object-cover"
      />
      <div className="mlj-ambient-app-bokeh absolute inset-0" />
      <div className="mlj-ambient-app-gold-wash absolute inset-0" />
      <div className="mlj-ambient-app-spotlight absolute inset-0" />
      <div className="mlj-ambient-app-reflections absolute inset-0" />
      <div className="mlj-ambient-app-vignette absolute inset-0" />
      <div className="mlj-ambient-app-readability absolute inset-0" />
    </div>
  );
}

export function MljAmbientBackground({ variant = "app", className }: MljAmbientBackgroundProps) {
  if (variant === "login") {
    return <MljLoginAmbient className={className} />;
  }
  return <MljAppAmbient className={className} />;
}
