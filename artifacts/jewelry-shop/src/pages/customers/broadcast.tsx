import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft, MessageCircle, Download, Copy, Check, Users, Send,
  Phone, Eye, Link, Info, ChevronDown, ChevronUp
} from "lucide-react";
import { useListCustomers } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { FLOAT_ABOVE_BOTTOM_NAV_CLASS } from "@/lib/layoutConstants";

type Lang = "en" | "gu" | "hi";

const LANG_LABELS: Record<Lang, string> = { en: "English", gu: "ગુજરાતી", hi: "हिन्दी" };

const TEMPLATES: Record<string, Record<Lang, { label: string; text: string }>> = {
  festive: {
    en: {
      label: "🪔 Festive Greeting",
      text: "Namaste {name} ji! 🙏 Wishing you and your family a very Happy Diwali! May this festival of lights bring joy, prosperity and blessings to your home. ✨🪔\n\n– Mavji Laxman Jewellers",
    },
    gu: {
      label: "🪔 તહેવારની શુભેચ્છા",
      text: "જય શ્રી કૃષ્ણ {name}! 🙏 આપને અને આપના સમગ્ર પરિવારને દીપાવળીની હાર્દિક શુભકામનાઓ! આ પ્રકાશના પર્વ પર આપ પર સુખ, સમૃદ્ધિ અને ઈશ્વરના આશીર્વાદ વરસે. ✨🪔\n\n– માવજી લક્ષ્મણ જ્વેલર્સ",
    },
    hi: {
      label: "🪔 त्योहार की शुभकामना",
      text: "नमस्ते {name} जी! 🙏 आपको और आपके पूरे परिवार को दीपावली की हार्दिक शुभकामनाएँ! यह प्रकाश का पर्व आपके घर में सुख, समृद्धि और ईश्वर के आशीर्वाद लेकर आए। ✨🪔\n\n– मावजी लक्ष्मण ज्वेलर्स",
    },
  },
  payment: {
    en: {
      label: "💳 Payment Reminder",
      text: "Hello {name} ji, this is a gentle reminder regarding your pending payment at Mavji Laxman Jewellers. Please contact us at your convenience. Thank you! 🙏\n\n– Mavji Laxman Jewellers",
    },
    gu: {
      label: "💳 ચૂકવણી રીમાઇન્ડર",
      text: "જય શ્રી કૃષ્ણ {name}! 🙏 આ સંદેશ માવજી લક્ષ્મણ જ્વેલર્સ ખાતે આપની બાકી ચૂકવણી અંગે નમ્ર સ્મૃતિ અપાવવા માટે છે. કૃપા કરી આપની સગવડ મુજબ અમારો સંપર્ક કરો. આભાર! 🙏\n\n– માવજી લક્ષ્મણ જ્વેલર્સ",
    },
    hi: {
      label: "💳 भुगतान याद दिलाना",
      text: "नमस्ते {name} जी, यह संदेश मावजी लक्ष्मण ज्वेलर्स की ओर से आपके बकाया भुगतान की विनम्र याद दिलाने के लिए है। कृपया अपनी सुविधा अनुसार हमसे संपर्क करें। धन्यवाद! 🙏\n\n– मावजी लक्ष्मण ज्वेलर्स",
    },
  },
  collection: {
    en: {
      label: "💍 New Collection",
      text: "Hello {name} ji! ✨ We have an exciting new jewellery collection at Mavji Laxman Jewellers. Come visit us and explore the latest designs! 💍\n\n– Mavji Laxman Jewellers",
    },
    gu: {
      label: "💍 નવો સંગ્રહ",
      text: "જય શ્રી કૃષ્ણ {name}! ✨ માવજી લક્ષ્મણ જ્વેલર્સ ખાતે સુંદર નવા ઘરેણાંનો સંગ્રહ આવ્યો છે. પધારો અને નવીનતમ ડિઝાઇન નિહાળો! 💍\n\n– માવજી લક્ષ્મણ જ્વેલર્સ",
    },
    hi: {
      label: "💍 नया संग्रह",
      text: "नमस्ते {name} जी! ✨ मावजी लक्ष्मण ज्वेलर्स में नया और सुंदर आभूषण संग्रह आ गया है। पधारिए और नवीनतम डिज़ाइन देखिए! 💍\n\n– मावजी लक्ष्मण ज्वेलर्स",
    },
  },
  invite: {
    en: {
      label: "📲 Group Invite",
      text: "Hello {name} ji! 🙏 We have created a WhatsApp Community for Mavji Laxman Jewellers where we share jewellery photos, new arrivals and special offers. Please join us:\n\n{link}\n\n– Mavji Laxman Jewellers",
    },
    gu: {
      label: "📲 ગ્રુપ ઈન્વિટ",
      text: "જય શ્રી કૃષ્ણ {name}! 🙏 અમે માવજી લક્ષ્મણ જ્વેલર્સ માટે WhatsApp Community બનાવી છે. અહીં અમે ઘરેણાંના ફોટા, નવો સંગ્રહ અને ખાસ ઓફર્સ શેર કરીશું. કૃપા કરી અમારી સાથે જોડાઓ:\n\n{link}\n\n– માવજી લક્ષ્મણ જ્વેલર્સ",
    },
    hi: {
      label: "📲 ग्रुप इन्वाइट",
      text: "नमस्ते {name} जी! 🙏 हमने मावजी लक्ष्मण ज्वेलर्स की WhatsApp Community बनाई है जहाँ हम आभूषणों के फ़ोटो, नया संग्रह और ख़ास ऑफ़र शेयर करते हैं। कृपया हमसे जुड़ें:\n\n{link}\n\n– मावजी लक्ष्मण ज्वेलर्स",
    },
  },
  custom: {
    en: { label: "✏️ Custom", text: "" },
    gu: { label: "✏️ કસ્ટમ", text: "" },
    hi: { label: "✏️ कस्टम", text: "" },
  },
};

const TEMPLATE_KEYS = ["festive", "payment", "collection", "invite", "custom"];

function buildMessage(template: string, name: string, gender: string | undefined, lang: Lang, link: string) {
  const firstName = name.trim().split(/\s+/)[0];
  return template.replace(/\{name\}/g, firstName).replace(/\{link\}/g, link || "[paste your invite link]");
}

function generateVCard(customers: any[]) {
  const lines: string[] = [];
  for (const c of customers) {
    if (!c.mobile) continue;
    lines.push("BEGIN:VCARD");
    lines.push("VERSION:3.0");
    lines.push(`FN:${c.name}`);
    lines.push(`TEL;TYPE=CELL:+91${c.mobile.replace(/\D/g, "")}`);
    if (c.address) lines.push(`ADR;TYPE=HOME:;;${c.address};;;;`);
    lines.push("ORG:Mavji Laxman Jewellers Customer");
    lines.push("END:VCARD");
  }
  return lines.join("\r\n");
}

export default function BroadcastPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<"whatsapp" | "group" | "export">("whatsapp");
  const [lang, setLang] = useState<Lang>("en");
  const [templateKey, setTemplateKey] = useState("festive");
  const [customText, setCustomText] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [copied, setCopied] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [search, setSearch] = useState("");

  const { data: allCustomers = [] } = useListCustomers({});
  const customers = (allCustomers as any[]).filter(
    (c) => !search || c.name.toLowerCase().includes(search.toLowerCase()) || (c.mobile ?? "").includes(search)
  );
  const withMobile = (allCustomers as any[]).filter((c) => c.mobile);
  const withoutMobile = (allCustomers as any[]).filter((c) => !c.mobile);

  const currentTemplate = templateKey === "custom" ? { label: "✏️ Custom", text: customText } : TEMPLATES[templateKey][lang];
  const messageTemplate = currentTemplate.text;

  const allSelected = customers.filter((c: any) => c.mobile).length > 0 &&
    customers.filter((c: any) => c.mobile).every((c: any) => selected.has(c.id));

  const toggleCustomer = (id: number) => {
    setSelected((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(customers.filter((c: any) => c.mobile).map((c: any) => c.id)));
    }
  };

  const openWhatsApp = (customer: any) => {
    const msg = buildMessage(messageTemplate, customer.name, customer.gender, lang, inviteLink);
    window.open(`https://wa.me/91${customer.mobile.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`, "_blank");
  };

  const selectedWithMobile = (allCustomers as any[]).filter((c: any) => selected.has(c.id) && c.mobile);

  const previewCustomer = withMobile[0];
  const previewMessage = previewCustomer ? buildMessage(messageTemplate, previewCustomer.name, previewCustomer.gender, lang, inviteLink) : "";

  const downloadVCard = () => {
    const vcf = generateVCard(withMobile);
    const blob = new Blob([vcf], { type: "text/vcard;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mavji-laxman-jewellers-customers.vcf";
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: `${withMobile.length} contacts downloaded`, description: "Open the .vcf file on your phone to import all contacts" });
  };

  const copyNumbers = () => {
    const text = withMobile.map((c: any) => `${c.name}: ${c.mobile}`).join("\n");
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      toast({ title: "Copied!", description: `${withMobile.length} contact numbers copied to clipboard` });
      setTimeout(() => setCopied(false), 2500);
    });
  };

  return (
    <div className="min-h-screen bg-background pb-32">
      <div className="sticky top-0 z-40 bg-card/95 backdrop-blur-sm border-b border-border">
        <div className="px-4 pt-4 pb-3">
          <div className="flex items-center gap-3 mb-3">
            <button onClick={() => navigate("/customers")} className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-secondary border border-border active:scale-95 transition-all">
              <ArrowLeft size={18} className="text-foreground" />
              <span className="text-sm font-medium">Back</span>
            </button>
            <div>
              <h1 className="text-xl font-bold text-foreground">Broadcast</h1>
              <p className="text-xs text-muted-foreground">{withMobile.length} contacts ready</p>
            </div>
            
          </div>

          <div className="flex bg-secondary rounded-xl p-1 gap-1">
            <button onClick={() => setActiveTab("whatsapp")} className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-lg text-xs font-semibold transition-all ${activeTab === "whatsapp" ? "bg-[#25D366] text-white shadow" : "text-muted-foreground"}`}>
              <MessageCircle size={13} /> Messages
            </button>
            <button onClick={() => setActiveTab("group")} className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-lg text-xs font-semibold transition-all ${activeTab === "group" ? "bg-[#25D366] text-white shadow" : "text-muted-foreground"}`}>
              <Link size={13} /> Group Invite
            </button>
            <button onClick={() => setActiveTab("export")} className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-lg text-xs font-semibold transition-all ${activeTab === "export" ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground"}`}>
              <Download size={13} /> Export
            </button>
          </div>
        </div>
      </div>

      <div className="px-4 pt-4 flex flex-col gap-4">

        {(activeTab === "whatsapp" || activeTab === "group") && (
          <>
            <div className="flex gap-2">
              {(Object.keys(LANG_LABELS) as Lang[]).map((l) => (
                <button
                  key={l}
                  onClick={() => setLang(l)}
                  className={`flex-1 py-2 rounded-xl text-sm font-semibold border transition-all active:scale-95 ${lang === l ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground"}`}
                >
                  {LANG_LABELS[l]}
                </button>
              ))}
            </div>

            {activeTab === "whatsapp" && (
              <div className="bg-card border border-border rounded-2xl p-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Message Template</p>
                <div className="flex flex-wrap gap-2 mb-3">
                  {TEMPLATE_KEYS.filter(k => k !== "invite").map((key) => (
                    <button
                      key={key}
                      onClick={() => setTemplateKey(key)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all active:scale-95 ${templateKey === key ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}
                    >
                      {TEMPLATES[key][lang].label}
                    </button>
                  ))}
                </div>

                {templateKey === "custom" ? (
                  <textarea
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value)}
                    placeholder={`Type your message in ${LANG_LABELS[lang]}...\nUse {name} — it will be replaced with each customer's real name automatically`}
                    rows={5}
                    className="w-full bg-background border border-border rounded-xl px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary resize-none"
                  />
                ) : (
                  <div className="bg-[#25D366]/8 border border-[#25D366]/20 rounded-xl p-3">
                    <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed">{TEMPLATES[templateKey][lang].text}</p>
                  </div>
                )}

                {previewCustomer && messageTemplate && (
                  <div className="mt-3">
                    <button
                      onClick={() => setShowPreview(!showPreview)}
                      className="flex items-center gap-1.5 text-xs text-primary font-semibold"
                    >
                      <Eye size={13} />
                      {showPreview ? "Hide preview" : `Preview for ${previewCustomer.name.split(" ")[0]}`}
                      {showPreview ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </button>
                    <AnimatePresence>
                      {showPreview && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden"
                        >
                          <div className="mt-2 bg-[#dcf8c6] rounded-xl rounded-tr-sm p-3 ml-4">
                            <p className="text-[#1a1a1a] text-xs whitespace-pre-wrap leading-relaxed">{previewMessage}</p>
                            <p className="text-[10px] text-[#667781] mt-1 text-right">Preview only ✓✓</p>
                          </div>
                          <p className="text-[10px] text-muted-foreground mt-1.5 text-center">This is exactly what {previewCustomer.name.split(" ")[0]} will receive — name auto-filled ✓</p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}
              </div>
            )}

            {activeTab === "group" && (
              <div className="bg-card border border-border rounded-2xl p-4 flex flex-col gap-3">
                <div>
                  <p className="text-sm font-bold text-foreground mb-1">WhatsApp Group / Community Invite</p>
                  <p className="text-xs text-muted-foreground mb-3">Paste your WhatsApp group link below. The app will open WhatsApp for each customer with the invite link already in the message — you just tap Send.</p>
                  <input
                    value={inviteLink}
                    onChange={(e) => setInviteLink(e.target.value)}
                    placeholder="https://chat.whatsapp.com/..."
                    className="w-full h-12 bg-background border border-border rounded-xl px-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-[#25D366]"
                  />
                </div>

                <div className="bg-[#25D366]/8 border border-[#25D366]/20 rounded-xl p-3">
                  <p className="text-xs font-semibold text-[#25D366] mb-2 flex items-center gap-1.5"><Info size={13} /> How to get your group invite link</p>
                  <ol className="text-xs text-muted-foreground space-y-1.5">
                    <li className="flex gap-2"><span className="text-[#25D366] font-bold shrink-0">1.</span>Open WhatsApp → create your Group or Community</li>
                    <li className="flex gap-2"><span className="text-[#25D366] font-bold shrink-0">2.</span>Tap the group name → "Invite via link"</li>
                    <li className="flex gap-2"><span className="text-[#25D366] font-bold shrink-0">3.</span>Tap "Copy link" and paste it above</li>
                    <li className="flex gap-2"><span className="text-[#25D366] font-bold shrink-0">4.</span>Select all customers below → tap "Send Invite to All"</li>
                  </ol>
                </div>

                {inviteLink && previewCustomer && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground mb-1.5">Message preview ({LANG_LABELS[lang]}):</p>
                    <div className="bg-[#dcf8c6] rounded-xl rounded-tr-sm p-3 ml-4">
                      <p className="text-[#1a1a1a] text-xs whitespace-pre-wrap leading-relaxed">
                        {buildMessage(TEMPLATES.invite[lang].text, previewCustomer.name, previewCustomer.gender, lang, inviteLink)}
                      </p>
                      <p className="text-[10px] text-[#667781] mt-1 text-right">Preview ✓✓</p>
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-1 text-center">Name auto-filled for each customer ✓</p>
                  </div>
                )}
              </div>
            )}

            <div className="bg-card border border-border rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <button
                    onClick={toggleAll}
                    className={`w-6 h-6 rounded-md border-2 flex items-center justify-center transition-all ${allSelected ? "bg-[#25D366] border-[#25D366]" : "border-border bg-background"}`}
                  >
                    {allSelected && <Check size={13} className="text-white" />}
                  </button>
                  <span className="text-sm font-semibold text-foreground">
                    {selected.size > 0 ? `${selected.size} selected` : "Select all"}
                  </span>
                </div>
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter..."
                  className="h-8 bg-background border border-border rounded-lg px-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary w-28"
                />
              </div>

              <div className="max-h-64 overflow-y-auto divide-y divide-border/50">
                {customers.length === 0 ? (
                  <div className="p-8 text-center">
                    <Users size={28} className="text-muted-foreground mx-auto mb-2" />
                    <p className="text-sm text-muted-foreground">No customers found</p>
                  </div>
                ) : (
                  customers.map((c: any) => (
                    <div key={c.id} className="flex items-center gap-3 px-4 py-3">
                      <button
                        onClick={() => c.mobile && toggleCustomer(c.id)}
                        className={`w-6 h-6 rounded-md border-2 flex items-center justify-center transition-all shrink-0 ${!c.mobile ? "opacity-25 cursor-not-allowed border-border" : selected.has(c.id) ? "bg-[#25D366] border-[#25D366]" : "border-border bg-background"}`}
                      >
                        {selected.has(c.id) && <Check size={13} className="text-white" />}
                      </button>
                      <div className="w-9 h-9 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                        <span className="text-primary font-bold text-sm">{c.name[0]}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-foreground leading-tight truncate">{c.name}</p>
                        {c.mobile ? (
                          <p className="text-xs text-muted-foreground">{c.mobile}</p>
                        ) : (
                          <p className="text-xs text-amber-400">No number — add from profile</p>
                        )}
                      </div>
                      {c.mobile && (
                        <button
                          onClick={() => openWhatsApp(c)}
                          disabled={!messageTemplate && activeTab === "whatsapp"}
                          className="flex items-center gap-1 bg-[#25D366]/15 text-[#25D366] border border-[#25D366]/30 px-2.5 py-1.5 rounded-lg text-xs font-semibold active:scale-95 transition-all disabled:opacity-30 shrink-0"
                        >
                          <Send size={11} /> Send
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}

        {activeTab === "export" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={downloadVCard}
                className="bg-card border border-border rounded-2xl p-4 flex flex-col items-center gap-2 active:scale-95 transition-all hover:border-primary/40 text-center"
              >
                <div className="w-12 h-12 rounded-full bg-primary/15 flex items-center justify-center">
                  <Download size={22} className="text-primary" />
                </div>
                <p className="font-bold text-foreground text-sm">Download vCard</p>
                <p className="text-xs text-muted-foreground leading-tight">{withMobile.length} contacts · Import to phone contacts</p>
              </button>

              <button
                onClick={copyNumbers}
                className="bg-card border border-border rounded-2xl p-4 flex flex-col items-center gap-2 active:scale-95 transition-all hover:border-primary/40 text-center"
              >
                <div className="w-12 h-12 rounded-full bg-emerald-500/15 flex items-center justify-center">
                  {copied ? <Check size={22} className="text-emerald-400" /> : <Copy size={22} className="text-emerald-400" />}
                </div>
                <p className="font-bold text-foreground text-sm">Copy Numbers</p>
                <p className="text-xs text-muted-foreground leading-tight">All names & numbers to clipboard</p>
              </button>
            </div>

            <div className="bg-[#25D366]/8 border border-[#25D366]/20 rounded-2xl p-4">
              <p className="text-sm font-bold text-[#25D366] mb-2 flex items-center gap-2"><Info size={15} /> How to add everyone to WhatsApp Group</p>
              <ol className="text-xs text-muted-foreground space-y-2">
                <li className="flex gap-2"><span className="text-[#25D366] font-bold shrink-0">1.</span>Tap <strong className="text-foreground">Download vCard</strong> — a .vcf file downloads</li>
                <li className="flex gap-2"><span className="text-[#25D366] font-bold shrink-0">2.</span>Open the file on your phone — all {withMobile.length} customers import to your phone's contacts in one tap</li>
                <li className="flex gap-2"><span className="text-[#25D366] font-bold shrink-0">3.</span>Go to WhatsApp → create your Group or Community</li>
                <li className="flex gap-2"><span className="text-[#25D366] font-bold shrink-0">4.</span>Add participants — search by name and they all appear</li>
                <li className="flex gap-2"><span className="text-[#25D366] font-bold shrink-0">5.</span>Or use the <strong className="text-foreground">Group Invite</strong> tab to send the invite link to all customers via WhatsApp with one tap</li>
              </ol>
            </div>

            {withoutMobile.length > 0 && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4">
                <p className="text-amber-400 font-semibold text-sm mb-1">{withoutMobile.length} customers missing numbers</p>
                <p className="text-xs text-muted-foreground mb-2">Go to their profile and add the mobile number to include them.</p>
                <div className="flex flex-col gap-1">
                  {withoutMobile.map((c: any) => (
                    <p key={c.id} className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <Phone size={10} className="text-amber-400 shrink-0" />{c.name}
                    </p>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-card border border-border rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-border">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{withMobile.length} contacts with numbers</p>
              </div>
              <div className="divide-y divide-border/50 max-h-80 overflow-y-auto">
                {withMobile.map((c: any) => (
                  <div key={c.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                      <span className="text-primary font-bold text-xs">{c.name[0]}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">{c.name}</p>
                      {c.address && <p className="text-xs text-muted-foreground truncate">{c.address}</p>}
                    </div>
                    <p className="text-sm font-medium text-foreground shrink-0">{c.mobile}</p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      <AnimatePresence>
        {selected.size > 0 && (activeTab === "whatsapp" || activeTab === "group") && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            className={`fixed left-4 right-4 z-[60] ${FLOAT_ABOVE_BOTTOM_NAV_CLASS}`}
          >
            <div className="bg-[#25D366] rounded-2xl px-4 py-3.5 shadow-2xl flex items-center justify-between gap-3">
              <div>
                <p className="text-white font-bold">{selectedWithMobile.length} customers selected</p>
                <p className="text-white/70 text-xs">Name auto-fills for each one ✓</p>
              </div>
              <button
                onClick={() => {
                  const effectiveTemplate = activeTab === "group" ? TEMPLATES.invite[lang].text : messageTemplate;
                  if (!effectiveTemplate) { toast({ title: "Please select a message template first", variant: "destructive" }); return; }
                  if (activeTab === "group" && !inviteLink) { toast({ title: "Please paste your WhatsApp group link first", variant: "destructive" }); return; }
                  selectedWithMobile.forEach((c, i) => {
                    setTimeout(() => {
                      const msg = buildMessage(effectiveTemplate, c.name, c.gender, lang, inviteLink);
                      window.open(`https://wa.me/91${c.mobile.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`, "_blank");
                    }, i * 700);
                  });
                }}
                className="flex items-center gap-2 bg-white text-[#25D366] px-4 py-2.5 rounded-xl font-bold text-sm active:scale-95 transition-all"
              >
                <MessageCircle size={16} />
                Send to All
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
