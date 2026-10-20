/**
 * Historical bill file_url guard. No database and no production calls.
 * Run: npm exec --prefix scripts tsx -- scripts/test-historical-bill-file-url-patch.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assessHistoricalBillFileUrlPatch, consumeBillScanUploadGrant, issueBillScanUploadGrant } from "../artifacts/api-server/src/lib/historicalBillFileUrl.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const billsRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/bills.ts"), "utf8");
const auth = readFileSync(path.join(root, "artifacts/api-server/src/middlewares/auth.ts"), "utf8");
const billDetail = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/bills/detail.tsx"), "utf8");

let failed = 0;
function check(name, ok, extra = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${extra ? ` ${extra}` : ""}`);
  if (!ok) failed++;
}

const stored = "bills/2026/1710000000000_aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.pdf";
check("first_attach_allowed", assessHistoricalBillFileUrlPatch(null, stored).action === "set");
check("same_link_allowed", assessHistoricalBillFileUrlPatch(stored, stored).action === "set");
check(
  "overwrite_blocked",
  assessHistoricalBillFileUrlPatch(stored, "bills/2026/other.pdf").status === 409,
);
check("clear_existing_blocked", assessHistoricalBillFileUrlPatch(stored, null).status === 409);
check("external_url_blocked", assessHistoricalBillFileUrlPatch(null, "https://evil.example/scan.pdf").status === 400);
check("other_bucket_blocked", assessHistoricalBillFileUrlPatch(null, "/api/storage/products/x.png").status === 400);
check("traversal_blocked", assessHistoricalBillFileUrlPatch(null, "bills/2026/../../etc/passwd").status === 400);
check("local_upload_allowed", assessHistoricalBillFileUrlPatch(null, "/api/uploads/bills/abc.pdf").action === "set");
check("omit_when_absent", assessHistoricalBillFileUrlPatch(stored, undefined).action === "omit");

const grant = issueBillScanUploadGrant(11, stored, 1_000, "token-a");
const valid = consumeBillScanUploadGrant([grant], { token: "token-a", billId: 11, fileUrl: stored, now: 1_000 });
check("valid_attachment", valid.ok === true && valid.grants[0].used === true);
const wrong = consumeBillScanUploadGrant([grant], { token: "token-a", billId: 22, fileUrl: stored, now: 1_000 });
check("wrong_target_rejected", wrong.ok === false && wrong.status === 409 && wrong.grants[0].used === false);
const expired = consumeBillScanUploadGrant([grant], { token: "token-a", billId: 11, fileUrl: stored, now: grant.expiresAt });
check("expired_token_rejected", expired.ok === false && expired.status === 400 && expired.grants[0].used === false);
const reused = consumeBillScanUploadGrant(valid.grants, { token: "token-a", billId: 11, fileUrl: stored, now: 1_000 });
check("reused_token_rejected", reused.ok === false && reused.status === 409);
const duplicate = consumeBillScanUploadGrant(valid.grants, { token: "token-a", billId: 11, fileUrl: stored, now: 1_000 });
check("duplicate_submission_rejected", duplicate.ok === false && duplicate.status === 409);

const patchAt = billsRoute.indexOf('router.patch("/bills/:id"');
const patchHead = billsRoute.slice(patchAt, patchAt + 180);
check("patch_requires_owner_or_manager", patchHead.includes('requireRole("owner", "manager")'));
check("patch_uses_file_guard", billsRoute.includes("assessHistoricalBillFileUrlPatch(existing.fileUrl, fileUrl)"));
check("patch_does_not_assign_raw_file_url", !billsRoute.includes("updateData.fileUrl = fileUrl"));
check("auth_rejects_missing_session", auth.includes('res.status(401)') && auth.includes("Not authenticated"));
check("patch_redeems_bound_token", billsRoute.includes("consumeBillScanUploadGrant"));
check("upload_issues_bill_bound_token", billsRoute.includes("issueBillScanUploadGrant(targetBillId, storagePath)"));
check("upload_without_bill_does_not_grant", !billsRoute.includes("rememberBillUpload"));
check("detail_sends_bill_id_and_token", billDetail.includes('fd.append("billId", String(id))') && billDetail.includes("uploadToken"));
check("worker_role_is_not_in_patch_guard", !patchHead.includes('"worker"') && !patchHead.includes('"customer"'));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll historical bill file URL checks passed");
