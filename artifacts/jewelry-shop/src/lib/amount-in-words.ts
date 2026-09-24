import type { Language } from "./i18n";

type WordSet = {
  ones: string[];
  tens: string[];
  hundred: string;
  crore: string;
  lakh: string;
  thousand: string;
  zero: string;
  rupees: string;
  paise: string;
  and: string;
  only: string;
};

const EN: WordSet = {
  ones: ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"],
  tens: ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"],
  hundred: "Hundred",
  crore: "Crore",
  lakh: "Lakh",
  thousand: "Thousand",
  zero: "Zero",
  rupees: "Rupees",
  paise: "Paise",
  and: "and",
  only: "Only",
};

const GU: WordSet = {
  ones: ["", "\u0A8F\u0A95", "\u0AAC\u0AC7", "\u0AA4\u0CCD\u0AB0\u0AA3", "\u0A9A\u0ABE\u0AB0", "\u0AAA\u0ABE\u0A82\u0A9A", "\u0A9B", "\u0AB8\u0ABE\u0AA4", "\u0A86\u0AA0", "\u0AA8\u0AB5", "\u0AA6\u0AB8",
    "\u0A85\u0A97\u0ABF\u0AAF\u0ABE\u0AB0", "\u0AAC\u0ABE\u0AB0", "\u0AA4\u0AC7\u0AB0", "\u0A9A\u0ACC\u0AA6", "\u0AAA\u0A82\u0AA6\u0AB0", "\u0AB8\u0ACB\u0AB3", "\u0AB8\u0AA4\u0CCD\u0AA4\u0AB0", "\u0A85\u0A9C\u0ABE\u0AB0", "\u0A93\u0A97\u0AA3\u0AC0\u0AB8"],
  tens: ["", "", "\u0AB5\u0AC0\u0AB8", "\u0AA4\u0CCD\u0AB0\u0AC0\u0AB8", "\u0A9A\u0ABE\u0AB2\u0AC0\u0AB8", "\u0AAA\u0A9A\u0ABE\u0AB8", "\u0AB8\u0ABE\u0AA0", "\u0AB8\u0ABF\u0AA4\u0CCD\u0AA4\u0AC7\u0AB0", "\u0A8F\u0A82\u0AB8\u0AC0", "\u0AA8\u0AC7\u0AB5\u0AC1\u0A82"],
  hundred: "\u0AB8\u0ACB",
  crore: "\u0A95\u0AB0\u0ACB\u0AA1",
  lakh: "\u0AB2\u0ABE\u0A96",
  thousand: "\u0AB9\u0AA1\u0ABE\u0AB0",
  zero: "\u0AB6\u0AC2\u0AB0\u0ACD\u0AAF",
  rupees: "\u0AB0\u0AC2\u0AAA\u0ABF\u0AAF\u0ABE",
  paise: "\u0AAA\u0AC8\u0AB8\u0ABE",
  and: "\u0A85\u0AA8\u0AC7",
  only: "\u0AAE\u0ABE\u0AA4\u0ACD\u0AB0",
};

const HI: WordSet = {
  ones: ["", "\u090F\u0915", "\u0926\u094B", "\u0924\u0940\u0928", "\u091A\u093E\u0930", "\u092A\u093E\u0902\u0915", "\u091B\u0939", "\u0938\u093E\u0924", "\u0906\u0920", "\u0928\u094C", "\u0926\u0938",
    "\u0917\u094D\u092F\u093E\u0930\u0939", "\u092C\u093E\u0930\u0939", "\u0924\u0947\u0930\u0939", "\u091A\u094C\u0926\u0939", "\u092A\u0902\u0926\u094D\u0930\u0939", "\u0938\u094B\u0932\u0939", "\u0938\u0924\u094D\u0930\u0939", "\u0905\u0920\u093E\u0930\u0939", "\u0909\u0928\u094D\u0928\u0940\u0938"],
  tens: ["", "", "\u092C\u0940\u0938", "\u0924\u0940\u0938", "\u091A\u093E\u0932\u0940\u0938", "\u092A\u091A\u093E\u0938", "\u0938\u093E\u0920", "\u0938\u0924\u094D\u0924\u0930", "\u0905\u0938\u094D\u0938\u0940", "\u0928\u092C\u094D\u092C\u0947"],
  hundred: "\u0938\u094C",
  crore: "\u0915\u0930\u094B\u0921\u093C",
  lakh: "\u0932\u093E\u0916",
  thousand: "\u0939\u091C\u093E\u0930",
  zero: "\u0936\u0942\u0928\u094D\u092F",
  rupees: "\u0930\u0941\u092A\u092F\u0947",
  paise: "\u092A\u0948\u0938\u0947",
  and: "\u0914\u0930",
  only: "\u092E\u093E\u0924\u094D\u0930",
};

function twoDigits(n: number, ws: WordSet): string {
  if (n < 20) return ws.ones[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return ws.tens[t] + (o ? " " + ws.ones[o] : "");
}

function threeDigits(n: number, ws: WordSet): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const head = h ? ws.ones[h] + " " + ws.hundred : "";
  const tail = r ? twoDigits(r, ws) : "";
  if (head && tail) return head + " " + tail;
  return head || tail;
}

function numberToWords(num: number, ws: WordSet): string {
  if (num === 0) return ws.zero;
  let w = "";
  let n = num;
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) w += threeDigits(crore, ws) + " " + ws.crore + " ";
  if (lakh) w += threeDigits(lakh, ws) + " " + ws.lakh + " ";
  if (thousand) w += threeDigits(thousand, ws) + " " + ws.thousand + " ";
  if (n) w += threeDigits(n, ws);
  return w.trim();
}

const SETS: Record<Language, WordSet> = { en: EN, gu: GU, hi: HI };

/** Numeric portion only (for invoice row that already has localized RUPEES / ONLY labels). */
export function amountWordsCore(amount: number, lang: Language = "en"): string {
  const ws = SETS[lang] ?? EN;
  const rupees = Math.floor(amount);
  const paise = Math.round((amount - rupees) * 100);
  const rupeeWords = numberToWords(rupees, ws);
  if (paise > 0) {
    const paiseWords = numberToWords(paise, ws);
    return `${rupeeWords} ${ws.and} ${paiseWords} ${ws.paise}`;
  }
  return rupeeWords;
}

/** Full sentence for standalone use. */
export function amountToWordsINR(amount: number, lang: Language = "en"): string {
  const ws = SETS[lang] ?? EN;
  return `${ws.rupees} ${amountWordsCore(amount, lang)} ${ws.only}`;
}
