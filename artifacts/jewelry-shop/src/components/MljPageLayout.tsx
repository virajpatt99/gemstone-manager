import * as React from "react";
import { cn } from "@/lib/utils";
import { MOBILE_NAV_MIN_PADDING_CLASS } from "@/lib/layoutConstants";
import { Loader2 } from "lucide-react";

type MljPageShellProps = {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
  /** Default true — bottom nav spacing on mobile. */
  mobileNavPadding?: boolean;
};

/** Standard MLJ page chrome: charcoal canvas, gold-accent header, responsive gutters. */
export function MljPageShell({
  title,
  subtitle,
  actions,
  children,
  className,
  contentClassName,
  mobileNavPadding = true,
}: MljPageShellProps) {
  return (
    <div
      className={cn(
        "min-h-screen bg-transparent",
        mobileNavPadding && MOBILE_NAV_MIN_PADDING_CLASS,
        "pb-28 md:pb-10",
        className,
      )}
    >
      <div className={cn("px-5 pt-12 pb-4 md:px-8 md:max-w-6xl md:mx-auto lg:max-w-7xl", contentClassName)}>
        <header className="flex items-start justify-between gap-4 mb-5 border-b border-border/80 pb-4 mlj-subtle-divider">
          <div className="min-w-0">
            <h1 className="text-2xl md:text-3xl font-bold text-foreground mlj-display tracking-wide truncate">
              {title}
            </h1>
            {subtitle ? <p className="text-sm text-muted-foreground mt-1">{subtitle}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </header>
        {children}
      </div>
    </div>
  );
}

export function MljPrimaryIconButton({
  children,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        "w-11 h-11 bg-primary rounded-xl flex items-center justify-center active:scale-90 transition-all shadow-md border border-primary-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function MljLoadingState({ label }: { label?: string }) {
  return (
    <div className="mlj-card flex flex-col items-center justify-center gap-3 py-16 px-6 text-center">
      <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden />
      <p className="text-sm text-muted-foreground">{label ?? "Loading…"}</p>
    </div>
  );
}

export function MljErrorState({
  message,
  onRetry,
  retryLabel = "Retry",
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div className="mlj-card flex flex-col items-center justify-center gap-3 py-12 px-6 text-center border-destructive/30">
      <p className="text-sm text-destructive-foreground/90">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-2 py-1"
        >
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}

export function MljEmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mlj-card flex flex-col items-center justify-center gap-2 py-14 px-6 text-center">
      <p className="text-base font-semibold text-foreground">{title}</p>
      {description ? <p className="text-sm text-muted-foreground max-w-sm">{description}</p> : null}
    </div>
  );
}

export function MljFilterBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mlj-card p-3 md:p-4 mb-4 flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center", className)}>
      {children}
    </div>
  );
}

export function MljListCard({
  children,
  className,
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "mlj-card w-full text-left p-3.5 md:p-4 transition-all",
        onClick && "active:scale-[0.99] hover:border-primary/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      {children}
    </Comp>
  );
}
