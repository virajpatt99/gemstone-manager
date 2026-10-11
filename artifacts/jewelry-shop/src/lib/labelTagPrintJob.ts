import type { LPAPI } from "lpapi-ble";
import type { LPA_Result } from "lpapi-ble";
import {
  prepareLabelTagContent,
  resolveLabelLayout,
  validateLabelLayout,
  type LabelTagContent,
  type ResolvedLabelLayout,
} from "@/lib/labelDesignLayout";
import { ACTIVE_LABEL_DESIGN } from "@/lib/labelDesignConfig";
import type { StickerProduct } from "@/lib/stickerProduct";
import type { AppLanguage } from "@workspace/jewellery-items";
import { devLog, devWarn, logConnectionStage } from "@/lib/labelPrinterDiagnostics";

export type LabelPrintCommitResult =
  | { ok: true }
  | { ok: false; code: LPA_Result | "job_start_failed" | "draw_failed" | "validation_failed" };

function drawTextField(
  api: LPAPI,
  field: ResolvedLabelLayout["branding"],
  text: string,
): boolean {
  return (
    api.drawText({
      text,
      x: field.xMm,
      y: field.yMm,
      width: field.widthMm,
      fontHeight: field.fontSizeMm,
      autoReturn: field.autoWrap ? 1 : 0,
    }) ?? false
  );
}

/** Draw one physical label into the current lpapi-ble job (dimensions in mm). */
export function drawLabelTagJob(
  api: LPAPI,
  content: LabelTagContent,
  layout: ResolvedLabelLayout = resolveLabelLayout(ACTIVE_LABEL_DESIGN),
): boolean {
  const validation = validateLabelLayout(layout);
  if (!validation.ok) return false;

  logConnectionStage("print_job_started", {
    widthMm: layout.widthMm,
    heightMm: layout.heightMm,
    orientation: layout.orientation,
  });

  const job = api.startJob({
    width: layout.widthMm,
    height: layout.heightMm,
    orientation: layout.orientation,
  });
  if (!job) {
    devWarn("startJob returned undefined — printer may not be connected");
    return false;
  }

  if (!drawTextField(api, layout.branding, content.brand)) return false;
  if (!drawTextField(api, layout.productName, content.name)) return false;
  if (!drawTextField(api, layout.purity, content.purity)) return false;
  if (!drawTextField(api, layout.weight, content.weight)) return false;

  if (
    !api.drawQRCode({
      text: content.qrValue,
      x: layout.qr.xMm,
      y: layout.qr.yMm,
      width: layout.qr.widthMm,
      height: layout.qr.heightMm,
      eccLevel: 0,
    })
  ) {
    return false;
  }

  return true;
}

export async function commitLabelTagJob(api: LPAPI): Promise<LabelPrintCommitResult> {
  const result = await api.commitJob();
  if (result.statusCode === 0) {
    logConnectionStage("print_job_committed");
    devLog("commitJob success");
    return { ok: true };
  }
  logConnectionStage("print_job_failed", { statusCode: result.statusCode });
  devWarn("commitJob failed", { statusCode: result.statusCode });
  return { ok: false, code: result.statusCode as LPA_Result };
}

export async function printLabelTagForProduct(
  api: LPAPI,
  product: StickerProduct,
  lang: AppLanguage,
): Promise<LabelPrintCommitResult> {
  const prepared = prepareLabelTagContent(product, lang, ACTIVE_LABEL_DESIGN);
  if (!prepared.ok) {
    return { ok: false, code: "validation_failed" };
  }

  if (!drawLabelTagJob(api, prepared.content, prepared.layout)) {
    return { ok: false, code: "draw_failed" };
  }
  return commitLabelTagJob(api);
}
