/**
 * Offline unit tests for WhatsApp broadcast helpers (wa.me prepared-message flow).
 * Does not open WhatsApp or contact real customers.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const helpersPath = path.join(
  __dirname,
  "../artifacts/jewelry-shop/src/lib/whatsappBroadcast.ts",
);

// Load via tsx when available; fall back to dynamic import of .ts through node --import tsx
async function loadHelpers() {
  try {
    return await import(pathToFileURL(helpersPath).href);
  } catch {
    const require = createRequire(import.meta.url);
    // Resolve via tsx register if caller used `npm exec tsx`
    return await import(helpersPath);
  }
}

const {
  normalizeIndianMobile,
  buildMessage,
  buildWaMeUrl,
  validateBroadcastRecipients,
  planBroadcastSend,
  generateVCard,
  SHOP_BRAND,
  BROADCAST_SIGNATURE,
  BROADCAST_SIGNATURES,
} = await loadHelpers();

let passed = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL ${name}:`, err.message);
    process.exitCode = 1;
  }
}

check("normalize_valid_10", () => {
  assert.equal(normalizeIndianMobile("9876543210"), "9876543210");
  assert.equal(normalizeIndianMobile("+91 98765-43210"), "9876543210");
  assert.equal(normalizeIndianMobile("09876543210"), "9876543210");
  assert.equal(normalizeIndianMobile("919876543210"), "9876543210");
});

check("normalize_rejects_invalid", () => {
  assert.equal(normalizeIndianMobile("12345"), null);
  assert.equal(normalizeIndianMobile("0123456789"), null); // after strip leading 0 → invalid first digit
  assert.equal(normalizeIndianMobile("5876543210"), null); // not 6-9
  assert.equal(normalizeIndianMobile(""), null);
  assert.equal(normalizeIndianMobile(null), null);
});

check("build_message_name_and_link", () => {
  const msg = buildMessage("Hi {name} — join {link}", "Meru Patel", "https://chat.whatsapp.com/abc");
  assert.equal(msg, "Hi Meru — join https://chat.whatsapp.com/abc");
  assert.ok(buildMessage("x {link}", "A", "").includes("[paste your invite link]"));
});

check("build_wa_me_url", () => {
  const url = buildWaMeUrl("9876543210", "Hello");
  assert.ok(url.startsWith("https://wa.me/919876543210?text="));
  assert.ok(url.includes(encodeURIComponent("Hello")));
});

check("validate_dedupe_and_classify", () => {
  const v = validateBroadcastRecipients([
    { id: 1, name: "A", mobile: "9876543210" },
    { id: 1, name: "A dup id", mobile: "9876543210" },
    { id: 2, name: "B", mobile: "9876543210" }, // same mobile → duplicate
    { id: 3, name: "C", mobile: "123" },
    { id: 4, name: "D", mobile: null },
    { id: 5, name: "E", mobile: "9123456789" },
  ]);
  assert.equal(v.ready.length, 2);
  assert.equal(v.ready[0].mobile, "9876543210");
  assert.equal(v.ready[1].mobile, "9123456789");
  assert.equal(v.invalidMobile.length, 1);
  assert.equal(v.missingMobile.length, 1);
  assert.ok(v.duplicatesDropped >= 2);
});

check("plan_empty_selection", () => {
  const p = planBroadcastSend({ selected: [], messageTemplate: "Hi {name}" });
  assert.equal(p.ok, false);
  assert.equal(p.error, "empty_selection");
});

check("plan_empty_message", () => {
  const p = planBroadcastSend({
    selected: [{ id: 1, name: "A", mobile: "9876543210" }],
    messageTemplate: "  ",
  });
  assert.equal(p.ok, false);
  assert.equal(p.error, "empty_message");
});

check("plan_missing_invite_link", () => {
  const p = planBroadcastSend({
    selected: [{ id: 1, name: "A", mobile: "9876543210" }],
    messageTemplate: "Join {link}",
    requireInviteLink: true,
    inviteLink: "",
  });
  assert.equal(p.ok, false);
  assert.equal(p.error, "missing_invite_link");
});

check("plan_no_valid_recipients", () => {
  const p = planBroadcastSend({
    selected: [{ id: 1, name: "A", mobile: "123" }],
    messageTemplate: "Hi {name}",
  });
  assert.equal(p.ok, false);
  assert.equal(p.error, "no_valid_recipients");
});

check("plan_success_synthetic", () => {
  const p = planBroadcastSend({
    selected: [
      { id: 10, name: "Synthetic One", mobile: "9876543210" },
      { id: 11, name: "Synthetic Two", mobile: "9123456780" },
    ],
    messageTemplate: `Hello {name} from ${SHOP_BRAND}`,
  });
  assert.equal(p.ok, true);
  assert.equal(p.urls.length, 2);
  assert.ok(p.urls[0].url.includes("wa.me/91"));
  assert.ok(decodeURIComponent(p.urls[0].url).includes("Synthetic"));
  assert.ok(decodeURIComponent(p.urls[0].url).includes(SHOP_BRAND));
});

check("vcard_uses_city_not_address_fallback", () => {
  const vcf = generateVCard([
    { id: 1, name: "Meru", mobile: "9876543210", city: "Ahmedabad", address: "Street 1" },
    { id: 2, name: "Bad", mobile: "000" },
  ]);
  assert.ok(vcf.includes("FN:Meru"));
  assert.ok(vcf.includes("+919876543210"));
  assert.ok(vcf.includes("Ahmedabad"));
  assert.ok(vcf.includes(SHOP_BRAND));
  assert.ok(!vcf.includes("FN:Bad"));
});

check("brand_constant", () => {
  assert.equal(SHOP_BRAND, "Mavjibhai Laxmanbhai Jewellers");
  assert.equal(BROADCAST_SIGNATURE, BROADCAST_SIGNATURES.en);
  assert.equal(BROADCAST_SIGNATURES.en, "– Mavjibhai Laxmanbhai Jewellers (Meghpur Vada)");
  assert.equal(BROADCAST_SIGNATURES.gu, "– માવજીભાઈ લક્ષ્મણભાઈ જવેલર્સ (મેઘપુર વાડા)");
  assert.equal(BROADCAST_SIGNATURES.hi, "– मावजीभाई लक्ष्मणभाई ज्वेलर्स (मेघपुर वाले)");
  assert.ok(BROADCAST_SIGNATURES.en.includes("Mavjibhai Laxmanbhai Jewellers"));
  assert.ok(BROADCAST_SIGNATURES.en.includes("Meghpur Vada"));
  assert.ok(BROADCAST_SIGNATURES.gu.includes("માવજીભાઈ લક્ષ્મણભાઈ જવેલર્સ"));
  assert.ok(BROADCAST_SIGNATURES.gu.includes("મેઘપુર વાડા"));
  assert.ok(BROADCAST_SIGNATURES.hi.includes("मावजीभाई लक्ष्मणभाई ज्वेलर्स"));
  assert.ok(BROADCAST_SIGNATURES.hi.includes("मेघपुर वाले"));
  assert.ok(!BROADCAST_SIGNATURES.hi.includes("मेघपुर वाडा"));
});

const broadcastPage = readFileSync(
  path.join(__dirname, "../artifacts/jewelry-shop/src/pages/customers/broadcast.tsx"),
  "utf8",
);
check("preset_signatures_and_compact_open_bar", () => {
  assert.equal(broadcastPage.split("${BROADCAST_SIGNATURES.en}").length - 1, 4);
  assert.equal(broadcastPage.split("${BROADCAST_SIGNATURES.gu}").length - 1, 4);
  assert.equal(broadcastPage.split("${BROADCAST_SIGNATURES.hi}").length - 1, 4);
  assert.ok(!broadcastPage.includes("मेघपुर वाडा"));
  assert.ok(broadcastPage.includes("જય શ્રી કૃષ્ણ {name}"));
  assert.ok(broadcastPage.includes("नमस्ते {name} जी"));
  assert.ok(broadcastPage.includes("{name}"));
  assert.ok(broadcastPage.includes("Open chats"));
  assert.ok(broadcastPage.includes("Opens chats only — you tap Send"));
  assert.ok(broadcastPage.includes("Messages"));
  assert.ok(broadcastPage.includes("Group Invite"));
  assert.ok(broadcastPage.includes("Export"));
  assert.ok(broadcastPage.includes("py-2 shadow-lg"));
  assert.ok(!broadcastPage.includes("py-3.5"));
  assert.ok(!broadcastPage.includes("float-above-bottom-nav"));
});

const customersIndex = readFileSync(
  path.join(__dirname, "../artifacts/jewelry-shop/src/pages/customers/index.tsx"),
  "utf8",
);
const navConfig = readFileSync(
  path.join(__dirname, "../artifacts/jewelry-shop/src/lib/navConfig.ts"),
  "utf8",
);
check("customers_page_no_broadcast_entry", () => {
  assert.ok(!customersIndex.includes("/customers/broadcast"));
  assert.ok(!customersIndex.includes("whatsappBroadcast"));
  assert.ok(customersIndex.includes("syncCustomersFromBills"));
  assert.ok(customersIndex.includes("button-add-customer"));
  assert.ok(customersIndex.includes("VoiceAwareInput"));
});
check("more_menu_keeps_broadcast", () => {
  assert.ok(navConfig.includes('id: "whatsapp-broadcast"'));
  assert.ok(navConfig.includes('href: "/customers/broadcast"'));
});

if (!process.exitCode) {
  console.log(`All whatsapp broadcast checks passed (${passed})`);
}
