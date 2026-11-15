/** Application UI languages (matches jewelry-shop LangContext). */
export type AppLanguage = "en" | "gu" | "hi";

export type JewelleryMetal = "gold" | "silver" | "both";

export type JewelleryCategory =
  | "necklace"
  | "earring"
  | "ring"
  | "bangle"
  | "anklet"
  | "nose"
  | "arm"
  | "waist"
  | "chain"
  | "pendant"
  | "other";

export interface JewelleryItemType {
  /** Stable internal key — stored on products.item_type_key */
  key: string;
  en: string;
  gu: string;
  /** Hindi — omitted when no reliable translation */
  hi?: string;
  category: JewelleryCategory;
  metals: JewelleryMetal[];
  /** Extra searchable terms (English/Gujarati/Hindi variants) */
  aliases?: string[];
}

/** Saurashtra / Gujarati jewellery terminology master list (initial, not restrictive). */
export const JEWELLERY_ITEM_TYPES: readonly JewelleryItemType[] = [
  // Gold
  { key: "haar", en: "Necklace", gu: "હાર", hi: "हार", category: "necklace", metals: ["gold"], aliases: ["haar", "har", "necklace"] },
  { key: "rani_haar", en: "Rani Haar", gu: "રાણી હાર", hi: "रानी हार", category: "necklace", metals: ["gold"], aliases: ["rani haar", "queen necklace"] },
  { key: "chandan_haar", en: "Chandan Haar", gu: "ચંદન હાર", category: "necklace", metals: ["gold"], aliases: ["chandan haar"] },
  { key: "choker", en: "Choker", gu: "ચોકર", hi: "चोकर", category: "necklace", metals: ["both"], aliases: ["choker", "choker necklace"] },
  { key: "mangalsutra", en: "Mangalsutra", gu: "મંગળસૂત્ર", hi: "मंगलसूत्र", category: "necklace", metals: ["gold"], aliases: ["mangalsutra", "mangal sutra"] },
  { key: "long_haar", en: "Long Haar", gu: "લાંબો હાર", hi: "लंबा हार", category: "necklace", metals: ["gold"], aliases: ["long haar", "long necklace", "lamba haar"] },
  { key: "short_haar", en: "Short Haar", gu: "નાનો હાર", hi: "छोटा हार", category: "necklace", metals: ["gold"], aliases: ["short haar", "short necklace"] },
  { key: "pendant_chain", en: "Pendant Chain", gu: "પેન્ડન્ટ ચેઇન", hi: "पेंडेंट चेन", category: "chain", metals: ["both"], aliases: ["pendant chain", "locket chain"] },
  { key: "hasli", en: "Hasli", gu: "હંસળી", hi: "हंसली", category: "necklace", metals: ["both"], aliases: ["hasli", "hansli", "hansali"] },
  { key: "haram", en: "Haram", gu: "હારમ", hi: "हारम", category: "necklace", metals: ["gold"], aliases: ["haram", "haaram"] },
  { key: "mala", en: "Mala", gu: "માળા", hi: "माला", category: "necklace", metals: ["both"], aliases: ["mala", "beads necklace", "motimala"] },
  { key: "pocha", en: "Pocha", gu: "પોચા", category: "necklace", metals: ["gold"], aliases: ["pocha"] },
  { key: "chain", en: "Chain", gu: "ચેઇન", hi: "चेन", category: "chain", metals: ["both"], aliases: ["chain", "sankli"] },
  { key: "vinti", en: "Finger Ring", gu: "વીંટી", hi: "अंगूठी", category: "ring", metals: ["both"], aliases: ["vinti", "ring", "finger ring", "anguthi"] },
  { key: "couple_ring", en: "Couple Ring", gu: "કપલ રિંગ", hi: "कपल रिंग", category: "ring", metals: ["both"], aliases: ["couple ring", "pair ring"] },
  { key: "engagement_ring", en: "Engagement Ring", gu: "એન્ગેજમેન્ટ રિંગ", hi: "सगाई की अंगूठी", category: "ring", metals: ["both"], aliases: ["engagement ring", "engagement"] },
  { key: "wedding_ring", en: "Wedding Ring", gu: "લગ્નની વીંટી", hi: "विवाह की अंगूठी", category: "ring", metals: ["both"], aliases: ["wedding ring", "wedding band"] },
  { key: "signet_ring", en: "Signet Ring", gu: "સિગ્નેટ રિંગ", hi: "मुहर की अंगूठी", category: "ring", metals: ["both"], aliases: ["signet ring", "seal ring"] },
  { key: "cocktail_ring", en: "Cocktail Ring", gu: "કોકટેલ રિંગ", hi: "कॉकटेल रिंग", category: "ring", metals: ["both"], aliases: ["cocktail ring"] },
  { key: "adjustable_ring", en: "Adjustable Ring", gu: "એડજસ્ટેબલ રિંગ", hi: "एडजस्टेबल रिंग", category: "ring", metals: ["both"], aliases: ["adjustable ring", "free size ring"] },
  { key: "navratna_ring", en: "Navratna Ring", gu: "નવરત્ન રિંગ", hi: "नवरत्न रिंग", category: "ring", metals: ["gold"], aliases: ["navratna ring", "navratna", "nine stone ring"] },
  { key: "bali", en: "Bali", gu: "બાલી", hi: "बाली", category: "earring", metals: ["both"], aliases: ["bali", "hoops", "hoop earrings"] },
  { key: "jhumka", en: "Earring", gu: "ઝુમકા", hi: "झुमका", category: "earring", metals: ["both"], aliases: ["jhumka", "jhumki", "earring", "earrings", "ઝુમકા", "झुमका", "jhumka earring"] },
  { key: "kan_ni_buti", en: "Stud Earring", gu: "કાનની બુટી", hi: "कान की बूटी", category: "earring", metals: ["both"], aliases: ["kan ni buti", "stud", "stud earring", "ear stud", "ear tops", "tops", "કાનની"] },
  { key: "tops", en: "Ear Tops", gu: "કાનના ટોપ્સ", hi: "कान के टॉप्स", category: "earring", metals: ["both"], aliases: ["tops", "ear tops", "kan na tops"] },
  { key: "chandbali", en: "Chandbali", gu: "ચાંદબાલી", hi: "चांदबाली", category: "earring", metals: ["both"], aliases: ["chandbali", "chand bali"] },
  { key: "dholki_jhumka", en: "Dholki Jhumka", gu: "ઢોલકી ઝુમકા", hi: "ढोलकी झुमका", category: "earring", metals: ["both"], aliases: ["dholki jhumka", "dholki"] },
  { key: "kundan_earring", en: "Kundan Earring", gu: "કુંદન ઝુમકા", hi: "कुंदन झुमका", category: "earring", metals: ["gold"], aliases: ["kundan earring", "kundan"] },
  { key: "ear_cuff", en: "Ear Cuff", gu: "ઈયર કફ", hi: "ईयर कफ", category: "earring", metals: ["both"], aliases: ["ear cuff", "cuff"] },
  { key: "ear_chain", en: "Ear Chain", gu: "કાનની સાંકળ", hi: "कान की चेन", category: "earring", metals: ["both"], aliases: ["ear chain", "kan ni sankal"] },
  { key: "karnphool", en: "Karnphool", gu: "કર્ણફૂલ", hi: "कर्णफूल", category: "earring", metals: ["gold"], aliases: ["karnphool", "karn phool", "karnphul"] },
  { key: "dangling_earring", en: "Dangling Earring", gu: "લટકતા ઝુમકા", hi: "लटकते झुमके", category: "earring", metals: ["both"], aliases: ["dangling earring", "dangling", "latkata jhumka"] },
  { key: "drop_earring", en: "Drop Earring", gu: "ડ્રોપ ઝુમકા", hi: "ड्रॉप झुमका", category: "earring", metals: ["both"], aliases: ["drop earring", "drop"] },
  { key: "hoop_earring", en: "Hoop Earring", gu: "હૂપ ઝુમકા", hi: "हूप झुमका", category: "earring", metals: ["both"], aliases: ["hoop earring", "hoop", "hoops"] },
  { key: "nath", en: "Nose Ring", gu: "નથ", hi: "नथ", category: "nose", metals: ["gold"], aliases: ["nath", "nath"] },
  { key: "nathni", en: "Nathni", gu: "નથણી", hi: "नथनी", category: "nose", metals: ["gold"], aliases: ["nathni"] },
  { key: "nose_pin", en: "Nose Pin", gu: "નાકનો પિન", hi: "नाक का पिन", category: "nose", metals: ["both"], aliases: ["nose pin", "nosepin"] },
  { key: "nose_stud", en: "Nose Stud", gu: "નાકની બુટી", hi: "नाक की स्टड", category: "nose", metals: ["both"], aliases: ["nose stud", "nath stud"] },
  { key: "nathori", en: "Nathori", gu: "નથોરી", hi: "नथोरी", category: "nose", metals: ["gold"], aliases: ["nathori", "nath ori"] },
  { key: "bor", en: "Bor", gu: "બોર", category: "other", metals: ["gold"], aliases: ["bor"] },
  { key: "borla", en: "Borla", gu: "બોરલા", hi: "बोरला", category: "other", metals: ["gold"], aliases: ["borla"] },
  { key: "damani", en: "Damani", gu: "દામણી", category: "other", metals: ["gold"], aliases: ["damani", "damini"] },
  { key: "mathapatti", en: "Mathapatti", gu: "મથાપટ્ટી", hi: "मथापट्टी", category: "other", metals: ["gold"], aliases: ["mathapatti", "matha patti"] },
  { key: "maang_tikka", en: "Maang Tikka", gu: "માંગ ટીકા", hi: "मांग टीका", category: "other", metals: ["gold"], aliases: ["maang tikka", "mang tikka", "tikka"] },
  { key: "sheeshphool", en: "Sheeshphool", gu: "શીંશફૂલ", hi: "शीशफूल", category: "other", metals: ["gold"], aliases: ["sheeshphool", "sheesh phool"] },
  { key: "rakhdi", en: "Rakhdi", gu: "રાખડી", hi: "राखड़ी", category: "other", metals: ["gold"], aliases: ["rakhdi", "rakhadi"] },
  { key: "shinka", en: "Shinka", gu: "શીંકા", category: "other", metals: ["gold"], aliases: ["shinka"] },
  { key: "bajuband", en: "Bajuband", gu: "બાજુબંધ", hi: "बाजूबंद", category: "arm", metals: ["gold"], aliases: ["bajuband", "armlet"] },
  { key: "kada", en: "Kada", gu: "કડા", hi: "कड़ा", category: "bangle", metals: ["gold"], aliases: ["kada", "kara", "bangle", "bracelet"] },
  { key: "patla", en: "Patla", gu: "પાટલા", category: "bangle", metals: ["gold"], aliases: ["patla"] },
  { key: "chudiyo", en: "Bangles", gu: "ચુડીઓ", hi: "चूड़ी", category: "bangle", metals: ["gold"], aliases: ["chudiya", "chudiyo", "chudi", "bangles", "bangle", "chudi set"] },
  { key: "bracelet", en: "Bracelet", gu: "બ્રેસલેટ", hi: "ब्रेसलेट", category: "bangle", metals: ["both"], aliases: ["bracelet", "chain bracelet"] },
  { key: "kada_bracelet", en: "Kada Bracelet", gu: "કડા બ્રેસલેટ", hi: "कड़ा ब्रेसलेट", category: "bangle", metals: ["both"], aliases: ["kada bracelet", "bracelet kada"] },
  { key: "hand_kada", en: "Hand Kada", gu: "હાથ કડા", hi: "हाथ कड़ा", category: "bangle", metals: ["both"], aliases: ["hand kada", "hath kada"] },
  { key: "hathphool", en: "Hathphool", gu: "હાથફૂલ", hi: "हाथफूल", category: "other", metals: ["gold"], aliases: ["hathphool", "hath phool", "hathful", "hand harness"] },
  { key: "hand_chain", en: "Hand Chain", gu: "હાથની સાંકળ", hi: "हाथ की चेन", category: "other", metals: ["both"], aliases: ["hand chain", "hath ni sankal"] },
  { key: "kandoro_gold", en: "Kandoro", gu: "કંદોરો", category: "other", metals: ["gold"], aliases: ["kandoro"] },
  // Silver
  { key: "payal", en: "Payal", gu: "પાયલ", hi: "पायल", category: "anklet", metals: ["silver"], aliases: ["payal", "anklet", "paayal", "payal silver"] },
  { key: "jhanjar", en: "Jhanjar", gu: "ઝાંઝર", hi: "झाँझर", category: "anklet", metals: ["silver"], aliases: ["jhanjar", "jhalar", "zanzar", "jhanjhar"] },
  { key: "anklet_kada", en: "Anklet Kada", gu: "પગ કડા", hi: "पैर का कड़ा", category: "anklet", metals: ["silver"], aliases: ["anklet kada", "payal kada", "paga kada"] },
  { key: "kadla", en: "Kadla", gu: "કડલા", category: "bangle", metals: ["silver"], aliases: ["kadla"] },
  { key: "bichhiya", en: "Toe Ring", gu: "બિછિયા", hi: "बिछुआ", category: "ring", metals: ["silver"], aliases: ["bichhiya", "toe ring", "bichiya", "bichhia"] },
  { key: "chudlo", en: "Chudlo", gu: "ચુડલો", category: "bangle", metals: ["silver"], aliases: ["chudlo"] },
  { key: "kandoro_silver", en: "Kandoro", gu: "કંદોરો", category: "other", metals: ["silver"], aliases: ["kandoro silver"] },
  { key: "hansdi", en: "Hansdi", gu: "હાંસડી", category: "necklace", metals: ["silver"], aliases: ["hansdi"] },
  { key: "vedhlo", en: "Vedhlo", gu: "વેધલો", category: "other", metals: ["silver"], aliases: ["vedhlo"] },
  { key: "pendant", en: "Pendant", gu: "પેન્ડન્ટ", hi: "पेंडेंट", category: "pendant", metals: ["both"], aliases: ["pendant", "locket"] },
  { key: "locket", en: "Locket", gu: "લોકેટ", hi: "लॉकेट", category: "pendant", metals: ["both"], aliases: ["locket", "photo locket"] },
  { key: "taviz", en: "Taviz", gu: "તાવીજ", hi: "तावीज", category: "pendant", metals: ["both"], aliases: ["taviz", "taweez", "amulet", "tawiz"] },
  { key: "religious_pendant", en: "Religious Pendant", gu: "ધાર્મિક પેન્ડન્ટ", hi: "धार्मिक पेंडेंट", category: "pendant", metals: ["both"], aliases: ["religious pendant", "dharmik pendant"] },
  { key: "om_pendant", en: "Om Pendant", gu: "ઓમ પેન્ડન્ટ", hi: "ॐ पेंडेंट", category: "pendant", metals: ["both"], aliases: ["om pendant", "aum pendant"] },
  { key: "shiv_pendant", en: "Shiv Pendant", gu: "શિવ પેન્ડન્ટ", hi: "शिव पेंडेंट", category: "pendant", metals: ["both"], aliases: ["shiv pendant", "shiva pendant"] },
  { key: "ganesh_pendant", en: "Ganesh Pendant", gu: "ગણેશ પેન્ડન્ટ", hi: "गणेश पेंडेंट", category: "pendant", metals: ["both"], aliases: ["ganesh pendant", "ganesha pendant"] },
  { key: "custom_pendant", en: "Custom Pendant", gu: "કસ્ટમ પેન્ડન્ટ", hi: "कस्टम पेंडेंट", category: "pendant", metals: ["both"], aliases: ["custom pendant"] },
  { key: "silver_chain", en: "Silver Chain", gu: "ચાંદીની ચેઇન", hi: "चांदी की चेन", category: "chain", metals: ["silver"], aliases: ["silver chain", "chandi chain"] },
  { key: "silver_bracelet", en: "Silver Bracelet", gu: "ચાંદીનું બ્રેસલેટ", hi: "चांदी का ब्रेसलेट", category: "bangle", metals: ["silver"], aliases: ["silver bracelet"] },
  { key: "silver_kada", en: "Silver Kada", gu: "ચાંદીનો કડા", hi: "चांदी का कड़ा", category: "bangle", metals: ["silver"], aliases: ["silver kada", "chandi kada"] },
  { key: "silver_pendant", en: "Silver Pendant", gu: "ચાંદીનું પેન્ડન્ટ", hi: "चांदी का पेंडेंट", category: "pendant", metals: ["silver"], aliases: ["silver pendant", "chandi pendant"] },
  { key: "kamarbandh", en: "Kamarbandh", gu: "કમરબંધ", hi: "कमरबंद", category: "waist", metals: ["both"], aliases: ["kamarbandh", "waist chain", "kamar band", "waist belt"] },
  { key: "needle_thread_earring", en: "Needle and Thread Earrings", gu: "સોય દોરાની બુટ્ટી", hi: "सुई धागे की बूटी", category: "earring", metals: ["both"], aliases: ["needle and thread", "sui dhaga", "sui dhaga earring"] },
  { key: "sarnami_pendant", en: "Sarnami Pendant", gu: "સરનામી પેન્ડન્ટ", hi: "सरनामी पेंडेंट", category: "pendant", metals: ["both"], aliases: ["sarnami", "sarnami pendant"] },
  { key: "rudraksha_mala", en: "Rudraksha Mala", gu: "રૂદ્રાક્ષ માળા", hi: "रुद्राक्ष माला", category: "necklace", metals: ["both"], aliases: ["rudraksha mala", "rudraksh mala"] },
  { key: "rudraksha_bracelet", en: "Rudraksha Bracelet", gu: "રૂદ્રાક્ષ બ્રેસલેટ", hi: "रुद्राक्ष ब्रेसलेट", category: "bangle", metals: ["both"], aliases: ["rudraksha bracelet", "rudraksh bracelet"] },
  { key: "rudraksha_pendant", en: "Rudraksha Pendant", gu: "રૂદ્રાક્ષ પેન્ડન્ટ", hi: "रुद्राक्ष पेंडेंट", category: "pendant", metals: ["both"], aliases: ["rudraksha pendant", "rudraksh pendant"] },
  { key: "ad_earring", en: "A.D. Earring", gu: "અમેરિકન ડાયમંડ બુટ્ટી", hi: "अमेरिकन डायमंड बूटी", category: "earring", metals: ["both"], aliases: ["a.d. earring", "ad earring", "american diamond", "american diamond earring"] },
  { key: "hexagon_pendant", en: "Hexagon Pendant", gu: "લટકણ પેન્ડન્ટ", hi: "षट्कोण पेंडेंट", category: "pendant", metals: ["both"], aliases: ["hexagon pendant", "latkan pendant"] },
  { key: "hexagon_earring", en: "Hexagon Earring", gu: "લટકણ બુટ્ટી", hi: "षट्कोण बूटी", category: "earring", metals: ["both"], aliases: ["hexagon earring", "latkan butti"] },
  { key: "rudraksha_om_pendant", en: "Rudraksha Om Pendant", gu: "રૂદ્રાક્ષ ઓમ પેન્ડન્ટ", hi: "रुद्राक्ष ॐ पेंडेंट", category: "pendant", metals: ["both"], aliases: ["rudraksha om", "rudraksh om pendant"] },
  { key: "chevron_gold_bali", en: "Chevron Gold Bali", gu: "ગોલ્ડ બાલી", hi: "शेवरॉन गोल्ड बाली", category: "earring", metals: ["both"], aliases: ["chevron bali", "gold bali", "chevron gold bali"] },
  { key: "floral_jhumka", en: "Floral Jhumka Earring", gu: "ફ્લોરલ ઝુમખા બુટ્ટી", hi: "फ्लोरल झुमका", category: "earring", metals: ["both"], aliases: ["floral jhumka", "floral jhumka earring"] },
  { key: "circular_ad_stud", en: "Circular A.D. Stud", gu: "સર્ક્યુલર એ.ડી. ટોપ્સ", hi: "सर्कुलर ए.डी. टॉप्स", category: "earring", metals: ["both"], aliases: ["circular ad stud", "circular a.d. stud", "circular ad tops"] },
  { key: "hollow_heart_italy_stud", en: "Hollow Heart Italy Stud", gu: "હોલો હાર્ટ ઇટલી ટોપ્સ", hi: "होलो हार्ट इटली टॉप्स", category: "earring", metals: ["both"], aliases: ["hollow heart", "italy stud", "hollow heart italy"] },
  { key: "javla_madediya", en: "Javla Madediya", gu: "જવલા મડેડિયા", hi: "जवला मडेडिया", category: "earring", metals: ["both"], aliases: ["javla", "madediya", "javla madediya"] },
  { key: "pendant_set", en: "Pendant Set", gu: "પેન્ડન્ટ સેટ", hi: "पेंडेंट सेट", category: "pendant", metals: ["both"], aliases: ["pendant set", "locket set"] },
  { key: "necklace_set", en: "Necklace Set", gu: "હાર સેટ", hi: "हार सेट", category: "necklace", metals: ["both"], aliases: ["necklace set", "haar set"] },
  { key: "earring_set", en: "Earring Set", gu: "ઝુમકા સેટ", hi: "झुमका सेट", category: "earring", metals: ["both"], aliases: ["earring set", "jhumka set"] },
  { key: "bridal_set", en: "Bridal Set", gu: "લગ્ન સેટ", hi: "ब्राइडल सेट", category: "necklace", metals: ["both"], aliases: ["bridal set", "wedding set", "bridal jewellery"] },
  { key: "kundan_set", en: "Kundan Set", gu: "કુંદન સેટ", hi: "कुंदन सेट", category: "necklace", metals: ["gold"], aliases: ["kundan jewellery", "kundan set"] },
  { key: "polki_jewellery", en: "Polki Jewellery", gu: "પોલ્કી દાગીના", hi: "पोल्की आभूषण", category: "other", metals: ["gold"], aliases: ["polki", "polki jewellery"] },
  { key: "temple_jewellery", en: "Temple Jewellery", gu: "ટેમ્પલ જ્વેલરી", hi: "टेम्पल ज्वेलरी", category: "other", metals: ["gold"], aliases: ["temple jewellery", "temple jewelry"] },
  { key: "meenakari_jewellery", en: "Meenakari Jewellery", gu: "મીનાકારી", hi: "मीनाकारी आभूषण", category: "other", metals: ["gold"], aliases: ["meenakari", "meenakari jewellery", "enamel"] },
  { key: "jadau_jewellery", en: "Jadau Jewellery", gu: "જડાઉ દાગીના", hi: "जड़ाऊ आभूषण", category: "other", metals: ["gold"], aliases: ["jadau", "jadaau", "jadau jewellery"] },
  { key: "antique_jewellery", en: "Antique Jewellery", gu: "એન્ટિક દાગીના", hi: "एंटीक आभूषण", category: "other", metals: ["both"], aliases: ["antique", "antique jewellery"] },
  { key: "navratna_set", en: "Navratna Set", gu: "નવરત્ન સેટ", hi: "नवरत्न सेट", category: "necklace", metals: ["gold"], aliases: ["navratna jewellery", "navratna set"] },
  { key: "beaded_bracelet", en: "Beaded Bracelet", gu: "મણકાનું બ્રેસલેટ", hi: "मनके का ब्रेसलेट", category: "bangle", metals: ["both"], aliases: ["beaded bracelet", "bead bracelet"] },
  { key: "brooch", en: "Brooch", gu: "બ્રોચ", hi: "ब्रोच", category: "other", metals: ["both"], aliases: ["brooch", "broach"] },
  { key: "cufflinks", en: "Cufflinks", gu: "કફલિંક", hi: "कफलिंक", category: "other", metals: ["both"], aliases: ["cufflinks", "cuff links"] },
  { key: "tie_pin", en: "Tie Pin", gu: "ટાઈ પિન", hi: "टाई पिन", category: "other", metals: ["both"], aliases: ["tie pin", "tiepin", "lapel pin"] },
  { key: "other_jewellery", en: "Other Jewellery", gu: "અન્ય દાગીના", hi: "अन्य आभूषण", category: "other", metals: ["both"], aliases: ["other jewellery", "other jewelry", "misc"] },
] as const;

const ITEM_BY_KEY = new Map<string, JewelleryItemType>(
  JEWELLERY_ITEM_TYPES.map((item) => [item.key, item]),
);

export function getJewelleryItemType(key: string | null | undefined): JewelleryItemType | undefined {
  if (!key) return undefined;
  return ITEM_BY_KEY.get(key);
}

/** Compact selector icon. Unknown and legacy keys use the gem fallback. */
export type ItemTypeIconKey = "gem" | "link" | "circle" | "hexagon" | "sparkles" | "diamond" | "crown" | "sun" | "package";

const ITEM_TYPE_ICON_BY_KEY: Record<string, ItemTypeIconKey> = {
  bridal_set: "sparkles",
  necklace_set: "sparkles",
  earring_set: "sparkles",
  kundan_set: "sparkles",
  navratna_set: "sparkles",
  polki_jewellery: "diamond",
  jadau_jewellery: "diamond",
  temple_jewellery: "crown",
  antique_jewellery: "crown",
  maang_tikka: "crown",
  mathapatti: "crown",
  rudraksha_mala: "sun",
  rudraksha_bracelet: "sun",
  rudraksha_pendant: "sun",
  rudraksha_om_pendant: "sun",
  om_pendant: "sun",
  religious_pendant: "sun",
  other_jewellery: "package",
  brooch: "package",
  cufflinks: "package",
  tie_pin: "package",
};

const ITEM_TYPE_ICON_BY_CATEGORY: Record<JewelleryCategory, ItemTypeIconKey> = {
  earring: "gem",
  nose: "gem",
  necklace: "link",
  chain: "link",
  waist: "link",
  ring: "circle",
  bangle: "circle",
  anklet: "circle",
  arm: "circle",
  pendant: "hexagon",
  other: "package",
};

export function itemTypeIconKey(key: string | null | undefined): ItemTypeIconKey {
  if (key && ITEM_TYPE_ICON_BY_KEY[key]) return ITEM_TYPE_ICON_BY_KEY[key];
  const category = getJewelleryItemType(key)?.category;
  if (category) return ITEM_TYPE_ICON_BY_CATEGORY[category];
  return "gem";
}

/**
 * Stored `products.category` keys. The original six stay valid for existing rows.
 * Practical shop groups use their own keys and stay separate from item type keys.
 */
export const PRODUCT_CATEGORY_KEYS = [
  "lucky",
  "bracelet",
  "mala",
  "pendants",
  "tops",
  "earrings",
  "necklaces",
  "chains",
  "mangalsutra",
  "rings",
  "bali",
  "jhumka",
  "kada",
  "bangles",
  "payal",
  "toe_ring",
  "rudraksha",
  "anklet",
  "brooch",
  "other_jewellery",
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORY_KEYS)[number];

export function isProductCategory(value: unknown): value is ProductCategory {
  return typeof value === "string" && (PRODUCT_CATEGORY_KEYS as readonly string[]).includes(value);
}

/** Map master item category to product category for new finished products. */
export function itemTypeToProductCategory(itemTypeKey: string | null | undefined): ProductCategory {
  const master = getJewelleryItemType(itemTypeKey);
  if (!master) return "rings";
  switch (master.category) {
    case "earring":
      return "earrings";
    case "ring":
    case "nose":
      return "rings";
    case "necklace":
      return "necklaces";
    case "chain":
    case "waist":
      return "chains";
    case "pendant":
      return "pendants";
    case "bangle":
    case "arm":
    case "anklet":
      return "bangles";
    default:
      return "pendants";
  }
}

export function isItemTypeApplicableToMetal(
  itemTypeKey: string | null | undefined,
  metal: "gold" | "silver",
): boolean {
  const master = getJewelleryItemType(itemTypeKey);
  if (!master) return false;
  return master.metals.includes("both") || master.metals.includes(metal);
}

export interface ItemDisplayInput {
  /** Master item type key from products.item_type_key */
  itemTypeKey?: string | null;
  /** Product / master stored name (custom or legacy) */
  name?: string | null;
  /** Transaction-specific override (sale_items.description, etc.) */
  transactionName?: string | null;
}

/**
 * Central display rule:
 * - Transaction override wins (exact text preserved)
 * - Master type: EN -> "English (Gujarati)", GU -> Gujarati, HI -> Hindi (fallback en)
 * - Custom / legacy name without type key: return name as-is
 */
export function getItemDisplayName(
  input: ItemDisplayInput,
  language: AppLanguage,
): string {
  const override = input.transactionName?.trim();
  const storedName = input.name?.trim();
  /** Real transaction override — not legacy description copied from product name. */
  if (override && override !== storedName) return override;

  const master = getJewelleryItemType(input.itemTypeKey);
  if (master) {
    if (language === "gu") return master.gu;
    if (language === "hi") return master.hi ?? master.en;
    return `${master.en} (${master.gu})`;
  }

  return storedName || "Item";
}

/** All searchable text for an item type (for product search). */
export function getItemTypeSearchTerms(item: JewelleryItemType): string[] {
  const terms = [item.key, item.en, item.gu, item.hi ?? "", ...(item.aliases ?? [])];
  return terms.map((t) => t.trim().toLowerCase()).filter(Boolean);
}

function scoreSearchTerm(term: string, q: string): number {
  const t = term.toLowerCase();
  if (!t || !q) return 0;
  if (t === q) return 100;
  if (t.startsWith(q)) return 85;
  if (t.split(/\s+/).some((word) => word.startsWith(q))) return 75;
  if (t.includes(q)) return 60;
  if (q.length >= 3 && q.includes(t)) return 40;
  return 0;
}

function scoreItemType(item: JewelleryItemType, q: string): number {
  const terms = getItemTypeSearchTerms(item);
  return Math.max(0, ...terms.map((term) => scoreSearchTerm(term, q)));
}

/** Match query against master list; returns matching keys sorted by relevance. */
export function searchItemTypeKeys(query: string, metal?: "gold" | "silver"): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored: { key: string; score: number }[] = [];
  for (const item of JEWELLERY_ITEM_TYPES) {
    if (metal) {
      const applicable = item.metals.includes("both") || item.metals.includes(metal);
      if (!applicable) continue;
    }
    const score = scoreItemType(item, q);
    if (score > 0) scored.push({ key: item.key, score });
  }
  scored.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  return scored.map((entry) => entry.key);
}

/** Filter item types for UI picker. */
export function listItemTypes(options?: { metal?: "gold" | "silver"; query?: string }): JewelleryItemType[] {
  let list = [...JEWELLERY_ITEM_TYPES];
  if (options?.metal) {
    list = list.filter(
      (item) => item.metals.includes("both") || item.metals.includes(options.metal!),
    );
  }
  if (options?.query?.trim()) {
    const keys = searchItemTypeKeys(options.query, options.metal);
    const byKey = new Map(list.map((item) => [item.key, item]));
    return keys.map((key) => byKey.get(key)).filter((item): item is JewelleryItemType => Boolean(item));
  }
  return list;
}

export {
  canonicalSaleInvoiceNo,
  formatMaterialLotBusinessRef,
  formatMovementBusinessRef,
  formatProductBusinessRef,
  formatPurchaseBusinessRef,
  formatSaleBusinessRef,
  legacySaleMovementRef,
  parseSaleIdFromInvoiceRef,
  productBarcodeOrNull,
} from "./businessReferences";

export {
  CATEGORY_DISPLAY_SUFFIX,
  EXISTING_MOVEMENT_PREFIXES,
  ITEM_TYPE_DISPLAY_PREFIX,
  PROPOSED_REFERENCE_MAX_LENGTH,
  formatMaterialLotDisplayCode,
  formatProductDisplayCode,
  formatPurchaseDisplayNumber,
  formatSaleInvoiceNumber,
  formatSequenceNumber,
  isTimestampPurchaseBillNumber,
  itemTypesUsingCategoryPrefix,
  metalPrefixLetter,
  resolveProductDisplayPrefix,
  sharedExplicitPrefixGroups,
  type ProductDisplayPrefix,
} from "./businessReferenceNumbering";

export {
  analyzeBackfillDryRun,
  buildCounterNamespaceSeeds,
  isMaterialLotEligibleForLotCodeBackfill,
  isProductEligibleForDisplayCodeBackfill,
  isPurchaseEligibleForPurchaseNumberBackfill,
  partitionPurchasesForPurchaseNumberBackfill,
  parseStoredMaterialLotCode,
  parseStoredProductDisplayCode,
  parseStoredPurchaseNumber,
  partitionProductsForDisplayCodeBackfill,
  proposeMaterialLotMappings,
  proposeProductMappings,
  proposePurchaseMappings,
  type BackfillDryRunResult,
  type ExistingAssignedRefs,
  type MaterialLotMapping,
  type ProductBackfillSkipReason,
  type ProductMapping,
  type PurchaseBackfillSkipReason,
  type PurchaseMapping,
} from "./businessReferenceBackfill";

export {
  BACKFILL_APPLY_ADVISORY_LOCK_KEY,
  buildBackfillPlan,
  collectExistingAssignedRefs,
  counterSeedRows,
  findExistingRefCollisions,
  getBackfillAbortReasons,
  normalizeNullableText,
  sliceBackfillApplyUpdates,
  validateBackfillPlanForApply,
  type BackfillApplySlice,
  type BackfillApplyValidation,
  type BackfillInputRows,
} from "./businessReferenceBackfillApply";

export {
  MATERIAL_LOT_ORPHAN_COUNTER_NAMESPACE,
  PURCHASE_COUNTER_NAMESPACE,
  SALE_INVOICE_COUNTER_NAMESPACE,
  allocateMaterialLotCode,
  allocateProductDisplayCode,
  allocatePurchaseNumber,
  allocateSaleInvoiceNumber,
  createInMemoryBusinessRefCounterAdapter,
  materialLotCounterNamespace,
  type AllocateProductDisplayCodeInput,
  type BusinessRefCounterAdapter,
} from "./businessReferenceAllocator";

export {
  INVOICE_BOOKS,
  PURCHASE_GOLD_COUNTER_FLOOR,
  PURCHASE_NAMESPACE_GOLD,
  PURCHASE_NAMESPACE_SILVER,
  PURCHASE_SILVER_COUNTER_FLOOR,
  SALE_GOLD_COUNTER_FLOOR,
  SALE_INVOICE_NAMESPACE_GOLD,
  SALE_INVOICE_NAMESPACE_SILVER,
  SALE_SILVER_COUNTER_FLOOR,
  allocatedNumberBlockedByExistingBooks,
  classifyUniformMetal,
  formatBookAwareReference,
  formatInvoiceBookLabel,
  lineMetalForClassification,
  nextSequenceAfterSeed,
  normalizeInvoiceBook,
  normalizeLineMetal,
  purchaseCounterFloor,
  purchaseCounterNamespace,
  resolveInvoiceBook,
  saleInvoiceCounterFloor,
  saleInvoiceCounterNamespace,
  startupBookCounterSeed,
  startupBookCounterSeedWithLegacy,
  type InvoiceBook,
  type MetalClassification,
  type ResolveInvoiceBookResult,
} from "./invoiceBook";

export {
  LATER_INVOICE_MESSAGE,
  decideVoidedInvoiceDelete,
  parsePurchaseInvoiceSequence,
  parseSaleInvoiceSequence,
  purchaseBookCounterNamespace,
  resolveSalesBookForSequenceCheck,
  salesBookCounterNamespace,
  type VoidedDeleteSequenceDecision,
} from "./voidedInvoiceSequence";

export {
  GOLD_KARAT_PURITIES,
  GOLD_FINENESS_PURITIES,
  SILVER_FINENESS_PURITIES,
  getPurityOptionsForMetal,
  defaultPurityForMetal,
  validateMetalPurity,
  formatPurityValue,
  formatMetalPurityLabel,
  isKaratPurity,
  extractFinenessDigits,
  type ProductMetal,
  type MetalPurityValidation,
} from "./purity";

export {
  NON_INVENTORY_ORIGIN_TYPES,
  productOriginType,
  isInventoryCatalogProduct,
  isBillOnlyProduct,
  productMatchesLowStockAlert,
} from "./inventoryCatalog";

export {
  TRACKING_LABELED,
  TRACKING_QUANTITY,
  TRACKING_DESIGN,
  TRACKING_VARIANT,
  productTrackingMode,
  variantColorOf,
  parentProductIdOf,
  isDesignParent,
  isColourVariant,
  isQuantityTracked,
  isVariantActive,
  colourKey,
  variantAddTargetError,
  duplicateColourError,
  renameVariantColour,
  deactivateVariant,
  requiresIndividualLabel,
  productQuantityOf,
  combinedVariantQuantity,
  saleDescription,
  openingStockColour,
  movementProductLabel,
  appendVariantColor,
  parseVariantDrafts,
  planColourVariants,
  applySaleStock,
  restoreSaleStock,
  findProductByCode,
  resolveBarcodeForSale,
  catalogGroups,
  catalogInventorySummary,
  catalogCountFor,
  PRICING_METAL_PLUS_MAKING,
  PRICING_FIXED_DESIGN_PRICE,
  productPricingMode,
  isFixedDesignPrice,
  productDesignPrice,
  resolveDesignPricing,
  emptyCatalogPieceCount,
  isSellableCatalogProduct,
  isSoldCatalogPiece,
  type CatalogPieceCount,
  type CatalogInventorySummary,
  type ProductTrackingMode,
  type ProductPricingMode,
  type VariantDraft,
  type PlannedVariant,
  type StockLine,
  type StockProduct,
  type MovementIdentity,
} from "./productVariants";
