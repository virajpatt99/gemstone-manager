/** Shared layout offsets for bottom navigation and fixed footers. */
export const BOTTOM_NAV_HEIGHT_REM = "4.25rem";

export const SAFE_AREA_BOTTOM = "env(safe-area-inset-bottom, 0px)";

/** Total height from viewport bottom occupied by the fixed bottom nav. */
export const BOTTOM_NAV_TOTAL_OFFSET = `calc(${BOTTOM_NAV_HEIGHT_REM} + ${SAFE_AREA_BOTTOM})`;

/**
 * Optional extra bottom padding on SidebarInset — NOT applied globally because
 * most pages already use pb-28. Use only on pages without their own padding.
 */
export const MOBILE_NAV_CONTENT_CLASS = "max-md:pb-[var(--bottom-nav-total-height)]";

/** CSS utility classes (see index.css @layer utilities). */
export const FIXED_ABOVE_BOTTOM_NAV_CLASS = "fixed-above-bottom-nav";
export const STICKY_ABOVE_BOTTOM_NAV_CLASS = "sticky-above-bottom-nav";
export const FLOAT_ABOVE_BOTTOM_NAV_CLASS = "float-above-bottom-nav";
export const PAGE_PADDING_WITH_FIXED_FOOTER_CLASS = "page-padding-fixed-footer";
export const MOBILE_NAV_MIN_PADDING_CLASS = "mobile-nav-page-padding";
export const MODAL_FOOTER_ABOVE_NAV_CLASS = "modal-footer-above-nav";
