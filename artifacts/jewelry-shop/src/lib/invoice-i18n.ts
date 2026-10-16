import type { Language } from "./i18n";

export type InvoiceLabels = {
  taxInvoice: string;
  originalForRecipient: string;
  invoiceNo: string;
  invoiceDate: string;
  state: string;
  detailsOfReceiver: string;
  name: string;
  address: string;
  /** Invoice receiver location label (replaces address on printed invoices). */
  city: string;
  mobile: string;
  productDescription: string;
  hsnCode: string;
  pcs: string;
  grWt: string;
  netWt: string;
  rate: string;
  amount: string;
  labour: string;
  taxableValue: string;
  bankName: string;
  branch: string;
  acNo: string;
  rtgsNeft: string;
  rupees: string;
  payment: string;
  salesPerson: string;
  self: string;
  netAmount: string;
  igst: string;
  cgst: string;
  sgst: string;
  totalAmount: string;
  advancePaid: string;
  balanceDue: string;
  partySignatory: string;
  authorisedSignatory: string;
  forShop: string;
  printInvoice: string;
  documentType: string;
  exchangeInvoice: string;
  originalSale: string;
  originalValueUsed: string;
  amountPayable: string;
  adjustmentNoRefund: string;
  only: string;
  sNo: string;
  metalGold: string;
  metalSilver: string;
  replacementItem: string;
  customerFallback: string;
  saleRefPrefix: string;
};

export type PurchasePrintLabels = {
  purchaseBillTitle: string;
  billNo: string;
  date: string;
  sellerDetails: string;
  itemDetails: string;
  priceBreakdown: string;
  metalRate: string;
  metalValue: string;
  makingChargeDeduction: string;
  netPayable: string;
  paymentMethod: string;
  sellerSignature: string;
  shopSignature: string;
  computerGenerated: string;
  printBill: string;
  grossLabel: string;
  netLabel: string;
};

const en: InvoiceLabels = {
  taxInvoice: "Tax Invoice",
  originalForRecipient: "ORIGINAL FOR<br>RECIPIENT",
  invoiceNo: "Invoice No :",
  invoiceDate: "Invoice Date :",
  state: "State :",
  detailsOfReceiver: "Details of Receiver (Billed to) :",
  name: "Name :",
  address: "Address :",
  city: "City :",
  mobile: "Mobile :",
  productDescription: "Item Description",
  hsnCode: "HSN Code",
  pcs: "Pcs",
  grWt: "Gr Wt.",
  netWt: "Net Wt.",
  rate: "Rate",
  amount: "Amount",
  labour: "Labour",
  taxableValue: "Taxable Value",
  bankName: "Bank Name :",
  branch: "Branch :",
  acNo: "A/C No :",
  rtgsNeft: "RTGS / NEFT :",
  rupees: "RUPEES :",
  payment: "Payment :",
  salesPerson: "Sales Person :",
  self: "SELF",
  netAmount: "Net Amount :",
  igst: "IGST : 3.00% :",
  cgst: "CGST : 1.50% :",
  sgst: "SGST : 1.50% :",
  totalAmount: "Total Amount :",
  advancePaid: "Advance Paid :",
  balanceDue: "Balance Due :",
  partySignatory: "PARTY SIGNATORY",
  authorisedSignatory: "AUTHORISED SIGNATORY",
  forShop: "For :",
  printInvoice: "Print Invoice",
  documentType: "Document Type :",
  exchangeInvoice: "Exchange Replacement Invoice",
  originalSale: "Original Sale :",
  originalValueUsed: "Original Value Used :",
  amountPayable: "Amount Payable :",
  adjustmentNoRefund: "Adjustment (no refund) :",
  only: "Only",
  sNo: "S.No.",
  metalGold: "Gold",
  metalSilver: "Silver",
  replacementItem: "Replacement item",
  customerFallback: "Customer",
  saleRefPrefix: "Sale #",
};

const gu: InvoiceLabels = {
  taxInvoice: "કર ઇન્વોઇસ",
  originalForRecipient: "મૂળ<br>પ્રાપ્તકર્તા માટે",
  invoiceNo: "ઇન્વોઇસ નં. :",
  invoiceDate: "ઇન્વોઇસ તારીખ :",
  state: "રાજ્ય :",
  detailsOfReceiver: "પ્રાપ્તકર્તાની વિગત (બિલ કરેલ) :",
  name: "નામ :",
  address: "સરનામું :",
  city: "શહેર :",
  mobile: "મોબાઈલ :",
  productDescription: "વસ્તુ વર્ણન",
  hsnCode: "HSN કોડ",
  pcs: "નંગ",
  grWt: "કુલ વજન",
  netWt: "શુદ્ધ વજન",
  rate: "દર",
  amount: "રકમ",
  labour: "મજૂરી",
  taxableValue: "કરપાત્ર મૂલ્ય",
  bankName: "બેંક નામ :",
  branch: "શાખા :",
  acNo: "ખાતા નં. :",
  rtgsNeft: "RTGS / NEFT :",
  rupees: "રૂપિયા :",
  payment: "ચુકવણી :",
  salesPerson: "વેચનાર :",
  self: "સ્વ",
  netAmount: "ચોખ્ખી રકમ :",
  igst: "IGST : 3.00% :",
  cgst: "CGST : 1.50% :",
  sgst: "SGST : 1.50% :",
  totalAmount: "કુલ રકમ :",
  advancePaid: "અગ્રિમ ચૂકવ્યું :",
  balanceDue: "બાકી રકમ :",
  partySignatory: "પક્ષના હસ્તાક્ષર",
  authorisedSignatory: "અધિકૃત હસ્તાક્ષર",
  forShop: "તરફથી :",
  printInvoice: "ઇન્વોઇસ પ્રિન્ટ",
  documentType: "દસ્તાવેજ પ્રકાર :",
  exchangeInvoice: "એક્સચેન્જ રિપ્લેસમેન્ટ ઇન્વોઇસ",
  originalSale: "મૂળ વેચાણ :",
  originalValueUsed: "વપરાયેલ મૂળ મૂલ્ય :",
  amountPayable: "ચૂકવવાની રકમ :",
  adjustmentNoRefund: "સમાયોજન (રિફંડ નહીં) :",
  only: "માત્ર",
  sNo: "ક્રમ",
  metalGold: "સોનું",
  metalSilver: "ચાંદી",
  replacementItem: "બદલી વસ્તુ",
  customerFallback: "ગ્રાહક",
  saleRefPrefix: "વેચાણ #",
};

const hi: InvoiceLabels = {
  taxInvoice: "कर इनवॉइस",
  originalForRecipient: "मूल<br>प्राप्तकर्ता हेतु",
  invoiceNo: "इनवॉइस नं. :",
  invoiceDate: "इनवॉइस तारीख :",
  state: "राज्य :",
  detailsOfReceiver: "प्राप्तकर्ता का विवरण (बिल किया गया) :",
  name: "नाम :",
  address: "पता :",
  city: "शहर :",
  mobile: "मोबाइल :",
  productDescription: "वस्तु विवरण",
  hsnCode: "HSN कोड",
  pcs: "नग",
  grWt: "कुल वजन",
  netWt: "शुद्ध वजन",
  rate: "दर",
  amount: "राशि",
  labour: "मजदूरी",
  taxableValue: "कर योग्य मूल्य",
  bankName: "बैंक नाम :",
  branch: "शाखा :",
  acNo: "खाता नं. :",
  rtgsNeft: "RTGS / NEFT :",
  rupees: "रुपये :",
  payment: "भुगतान :",
  salesPerson: "विक्रय कर्मचारी :",
  self: "स्व",
  netAmount: "शुद्ध राशि :",
  igst: "IGST : 3.00% :",
  cgst: "CGST : 1.50% :",
  sgst: "SGST : 1.50% :",
  totalAmount: "कुल राशि :",
  advancePaid: "अग्रिम भुगतान :",
  balanceDue: "शेष राशि :",
  partySignatory: "पक्ष के हस्ताक्षर",
  authorisedSignatory: "अधिकृत हस्ताक्षर",
  forShop: "की ओर से :",
  printInvoice: "इनवॉइस प्रिंट",
  documentType: "दस्तावेज़ प्रकार :",
  exchangeInvoice: "एक्सचेंज प्रतिस्थापन इनवॉइस",
  originalSale: "मूल बिक्री :",
  originalValueUsed: "प्रयुक्त मूल मूल्य :",
  amountPayable: "देय राशि :",
  adjustmentNoRefund: "समायोजन (कोई रिफंड नहीं) :",
  only: "मात्र",
  sNo: "क्र.",
  metalGold: "सोना",
  metalSilver: "चाँदी",
  replacementItem: "प्रतिस्थापन वस्तु",
  customerFallback: "ग्राहक",
  saleRefPrefix: "बिक्री #",
};

const labels: Record<Language, InvoiceLabels> = { en, gu, hi };

const purchasePrintEn: PurchasePrintLabels = {
  purchaseBillTitle: "PURCHASE BILL",
  billNo: "Bill No.",
  date: "Date",
  sellerDetails: "Seller Details",
  itemDetails: "Item Details",
  priceBreakdown: "Price Breakdown",
  metalRate: "Rate",
  metalValue: "Metal Value",
  makingChargeDeduction: "Making Charge Deduction",
  netPayable: "NET PAYABLE",
  paymentMethod: "Payment Method",
  sellerSignature: "Seller's Signature",
  shopSignature: "Shop Signature",
  computerGenerated: "This is a computer-generated purchase receipt.",
  printBill: "Print Bill",
  grossLabel: "Gross",
  netLabel: "Net",
};

const purchasePrintGu: PurchasePrintLabels = {
  purchaseBillTitle: "ખરીદી બિલ",
  billNo: "બિલ નં.",
  date: "તારીખ",
  sellerDetails: "વિક્રેતા વિગત",
  itemDetails: "વસ્તુ વિગત",
  priceBreakdown: "કિંમત વિભાગ",
  metalRate: "દર",
  metalValue: "ધાતુ મૂલ્ય",
  makingChargeDeduction: "મેકિંગ ચાર્જ કપાત",
  netPayable: "ચોખ્ખી ચૂકવણી",
  paymentMethod: "ચુકવણી પદ્ધતિ",
  sellerSignature: "વિક્રેતાના હસ્તાક્ષર",
  shopSignature: "દુકાનના હસ્તાક્ષર",
  computerGenerated: "આ કમ્પ્યુટર દ્વારા બનાવેલી ખરીદી રસીદ છે.",
  printBill: "બિલ પ્રિન્ટ",
  grossLabel: "કુલ",
  netLabel: "શુદ્ધ",
};

const purchasePrintHi: PurchasePrintLabels = {
  purchaseBillTitle: "खरीद बिल",
  billNo: "बिल नं.",
  date: "तारीख",
  sellerDetails: "विक्रेता विवरण",
  itemDetails: "वस्तु विवरण",
  priceBreakdown: "मूल्य विवरण",
  metalRate: "दर",
  metalValue: "धातु मूल्य",
  makingChargeDeduction: "मेकिंग चार्ज कटौती",
  netPayable: "शुद्ध देय",
  paymentMethod: "भुगतान विधि",
  sellerSignature: "विक्रेता के हस्ताक्षर",
  shopSignature: "दुकान के हस्ताक्षर",
  computerGenerated: "यह कंप्यूटर द्वारा बनाई गई खरीद रसीद है।",
  printBill: "बिल प्रिंट",
  grossLabel: "कुल",
  netLabel: "शुद्ध",
};

const purchasePrintLabels: Record<Language, PurchasePrintLabels> = {
  en: purchasePrintEn,
  gu: purchasePrintGu,
  hi: purchasePrintHi,
};

export function getInvoiceLabels(lang: Language): InvoiceLabels {
  return labels[lang] ?? en;
}

export function getPurchasePrintLabels(lang: Language): PurchasePrintLabels {
  return purchasePrintLabels[lang] ?? purchasePrintEn;
}

export function getPaymentMethodLabel(lang: Language, method: string): string {
  const map: Record<Language, Record<string, string>> = {
    en: {
      cash: "Cash", upi: "UPI", bank_transfer: "Bank Transfer", card: "Card",
      mixed: "Mixed Payment", exchange: "Exchange",
    },
    gu: {
      cash: "રોકડ", upi: "UPI", bank_transfer: "બેંક ટ્રાન્સફર", card: "કાર્ડ",
      mixed: "મિશ્ર ચુકવણી", exchange: "એક્સચેન્જ",
    },
    hi: {
      cash: "नकद", upi: "UPI", bank_transfer: "बैंक ट्रांसफर", card: "कार्ड",
      mixed: "मिश्रित भुगतान", exchange: "एक्सचेंज",
    },
  };
  return map[lang]?.[method] ?? map.en[method] ?? method;
}
