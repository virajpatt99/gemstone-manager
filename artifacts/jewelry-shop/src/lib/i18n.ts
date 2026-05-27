export type Language = "en" | "gu" | "hi";

export const LANGUAGES: { code: Language; label: string; native: string }[] = [
  { code: "en", label: "English", native: "English" },
  { code: "gu", label: "Gujarati", native: "ગુજરાતી" },
  { code: "hi", label: "Hindi", native: "हिन्दी" },
];

type Translations = {
  // Nav
  home: string; products: string; sales: string; customers: string; bills: string; workers: string; profile: string; purchases: string;
  // Common actions
  search: string; upload: string; back: string; save: string; cancel: string; delete: string; download: string; print: string; share: string;
  loading: string; noResults: string; viewAll: string; add: string; edit: string; close: string; logout: string; seeAll: string; due: string;
  uploading: string; saving: string; deleting: string; view: string; date: string;
  // Bills
  historicalBills: string; searchBillsPlaceholder: string; allYears: string; uploadBill: string; uploadExcel: string;
  salesBills: string; purchaseBills: string; billTypeLabel: string; salesTab: string; purchaseTab: string;
  billNumber: string; orderId: string; recordId: string; customerName: string; mobile: string; city: string;
  billDate: string; year: string; item: string; quantity: string; weight: string; gst: string; amount: string; notes: string;
  billDetails: string; noBillsYet: string; noBillsFound: string; uploadFirstBill: string;
  // Bill folder upload
  uploadFolder: string; folderUploadDesc: string; selectFiles: string; filesSelected: string; uploadAllFiles: string;
  uploadingFiles: string; allFilesUploaded: string; sharedDetails: string; fileOf: string;
  // Import
  importExcel: string; importDesc: string; importSuccess: string; importing: string; selectFile: string;
  // Customer auto-suggest
  searchCustomer: string; selectCustomer: string; orTypeManually: string; existingCustomerFound: string; usingExistingCustomer: string;
  // Auth
  mobileNumber: string; enterMobile: string; continueBtn: string; enterPin: string; wrongCredentials: string; changeNumber: string;
  // Dashboard
  dashboard: string; totalSales: string; totalProducts: string; totalCustomers: string; pendingAmount: string;
  pendingPayments: string; recentSales: string; lowStock: string; noPendingPayments: string; noRecentSales: string;
  addProduct: string; newSale: string; viewProducts: string; goodDay: string; welcome: string; tapToAddSale: string; left: string;
  // Customers
  addCustomer: string; noCustomersYet: string; addFirstCustomer: string; searchByNameOrMobile: string;
  genderLabel: string; genderMale: string; genderFemale: string;
  // Customer detail
  purchaseHistory: string; noPurchasesYet: string; allActivity: string; billsTab: string; purchasesTab: string;
  noBillsForCustomer: string;
  // Profile
  myProfile: string; fullName: string; pin: string; changePin: string; currentPin: string; newPin: string;
  confirmPin: string; cannotBeChanged: string; pinUpdated: string; nameTooShort: string;
  profilePhoto: string; changePhoto: string; uploadingPhoto: string;
  // Roles
  roleOwner: string; roleWorker: string; roleCustomer: string; roleManager: string;
  // Team / Workers
  team: string; addTeamMember: string; addMember: string; adding: string;
  fullNamePlaceholder: string; mobilePlaceholder: string; pinPlaceholder: string;
  // Sales
  noSalesYet: string; tapToRecord: string; allSales: string; pending: string; partial: string; paid: string; completed: string;
  // Products
  noProductsYet: string; addFirstProduct: string; searchProducts: string;
  // Language
  language: string;
  // Products form
  category: string; productName: string; weightG: string; photos: string; tapToAddPhoto: string; saveProduct: string;
  inStock: string; purity: string; deleteProduct: string; cannotBeUndone: string;
  // Sales form
  customer: string; product: string; selectProduct: string; saleDate: string; totalAmount: string;
  advancePaid: string; remainingDue: string; recordSale: string; noCustomersFound: string; noProductsFound: string;
  // Sale detail
  saleDetails: string; paymentHistory: string; recordPayment: string; noPaymentsYet: string; savePayment: string;
  // Customer form
  cityAddress: string; customerAlreadyExists: string; tapToAddMobile: string; editContact: string; saveContact: string;
  // Bills upload page
  uploadBills: string; selectFolder: string; selectPdfs: string; clearAll: string; viewAllBills: string;
  importFromExcelInstead: string; viewImportedBills: string;
  // Bills detail
  billNotFound: string; noPdfAttached: string; attachPdf: string; shareBill: string; copyText: string;
  // My Purchases
  myPurchases: string; balanceDue: string; fullyPaid: string;
  // Billing / customer picker
  newCustomer: string; addNewCustomer: string; customerNamePlaceholder: string;
  addAndSelectCustomer: string; searchCustomerPlaceholder: string;
  listening: string; tapMicSpeak: string; recordingSale: string; voiceNotSupported: string;
  selectCustomerProduct: string; searchCustomerTitle: string;
};

const en: Translations = {
  home: "Home", products: "Products", sales: "Sales", customers: "Customers",
  bills: "Bills", workers: "Workers", profile: "Profile", purchases: "Purchases",
  search: "Search", upload: "Upload", back: "Back", save: "Save", cancel: "Cancel",
  delete: "Delete", download: "Download", print: "Print", share: "Share",
  loading: "Loading…", noResults: "No results", viewAll: "View All", add: "Add", edit: "Edit", close: "Close",
  logout: "Logout", seeAll: "See all", due: "due", left: "left",
  uploading: "Uploading…", saving: "Saving…", deleting: "Deleting…", view: "View", date: "Date",
  profilePhoto: "Profile Photo", changePhoto: "Change Photo", uploadingPhoto: "Uploading…",
  roleOwner: "Owner", roleWorker: "Worker", roleCustomer: "Customer", roleManager: "Manager",
  team: "Team", addTeamMember: "Add Team Member", addMember: "Add Member", adding: "Adding…",
  fullNamePlaceholder: "Full name", mobilePlaceholder: "Mobile number", pinPlaceholder: "4-digit PIN",
  historicalBills: "Historical Bills", searchBillsPlaceholder: "Search by name, mobile, bill no…",
  allYears: "All Years", uploadBill: "Upload Bill", uploadExcel: "Import Excel",
  salesBills: "Sales Bills", purchaseBills: "Purchase Bills", billTypeLabel: "Bill Type",
  salesTab: "Sales", purchaseTab: "Purchase",
  billNumber: "Bill Number", orderId: "Order ID", recordId: "Record ID",
  customerName: "Customer Name", mobile: "Mobile", city: "City",
  billDate: "Bill Date", year: "Year", item: "Item", quantity: "Qty", weight: "Weight",
  gst: "GST", amount: "Amount", notes: "Notes",
  billDetails: "Bill Details", noBillsYet: "No bills yet", noBillsFound: "No bills found",
  uploadFirstBill: "Upload First Bill",
  uploadFolder: "Upload Folder", folderUploadDesc: "Select multiple JPG/PNG/PDF files at once",
  selectFiles: "Select Files", filesSelected: "files selected", uploadAllFiles: "Upload All Files",
  uploadingFiles: "Uploading files…", allFilesUploaded: "All files uploaded",
  sharedDetails: "Shared Bill Details", fileOf: "of",
  importExcel: "Import Excel", importDesc: "Upload Excel file with sales records",
  importSuccess: "Import successful", importing: "Importing…", selectFile: "Select Excel File",
  searchCustomer: "Search existing customer…", selectCustomer: "Select customer",
  orTypeManually: "or type manually below", existingCustomerFound: "Existing customer found",
  usingExistingCustomer: "Using existing customer record",
  mobileNumber: "Mobile Number", enterMobile: "Enter mobile number", continueBtn: "Continue",
  enterPin: "Enter your 4-digit PIN", wrongCredentials: "Wrong mobile or PIN. Try again.", changeNumber: "Change number",
  dashboard: "Dashboard", totalSales: "Total Sales", totalProducts: "Products",
  totalCustomers: "Customers", pendingAmount: "Pending",
  pendingPayments: "Pending Payments", recentSales: "Recent Sales", lowStock: "Low Stock",
  noPendingPayments: "No pending payments", noRecentSales: "No sales yet",
  addProduct: "Add Product", newSale: "New Sale", viewProducts: "View Products",
  goodDay: "Good day,", welcome: "Welcome", tapToAddSale: "Tap + to record a sale",
  addCustomer: "Add Customer", noCustomersYet: "No customers yet", addFirstCustomer: "Add your first customer",
  searchByNameOrMobile: "Search by name or mobile…",
  genderLabel: "Gender", genderMale: "Male (He)", genderFemale: "Female (She)",
  purchaseHistory: "Purchase History", noPurchasesYet: "No purchases yet",
  allActivity: "All Activity", billsTab: "Bills", purchasesTab: "Purchases",
  noBillsForCustomer: "No bills found for this customer",
  myProfile: "My Profile", fullName: "Full Name", pin: "PIN", changePin: "Change PIN",
  currentPin: "Current PIN", newPin: "New PIN", confirmPin: "Confirm New PIN",
  cannotBeChanged: "Cannot be changed", pinUpdated: "PIN changed!", nameTooShort: "Name must be at least 2 characters",
  noSalesYet: "No sales yet", tapToRecord: "Tap + to record a sale",
  allSales: "All", pending: "Pending", partial: "Partial", paid: "Paid", completed: "Paid",
  noProductsYet: "No products yet", addFirstProduct: "Tap + to add your first piece", searchProducts: "Search products…",
  language: "Language",
  category: "Category", productName: "Product Name", weightG: "Weight (g)", photos: "Photos",
  tapToAddPhoto: "Tap to add photo", saveProduct: "Save Product",
  inStock: "In Stock", purity: "Purity", deleteProduct: "Delete Product?", cannotBeUndone: "This cannot be undone.",
  customer: "Customer", product: "Product", selectProduct: "Select product", saleDate: "Sale Date",
  totalAmount: "Total Amount", advancePaid: "Advance Paid", remainingDue: "Remaining Due",
  recordSale: "Record Sale", noCustomersFound: "No customers found", noProductsFound: "No products found",
  saleDetails: "Sale Details", paymentHistory: "Payment History", recordPayment: "Record Payment",
  noPaymentsYet: "No payments recorded yet", savePayment: "Save Payment",
  cityAddress: "City / Address", customerAlreadyExists: "Customer already exists",
  tapToAddMobile: "Tap to add mobile number", editContact: "Edit Contact", saveContact: "Save Contact",
  uploadBills: "Upload Bills", selectFolder: "Select Folder", selectPdfs: "Select PDFs",
  clearAll: "Clear all", viewAllBills: "View All Bills", importFromExcelInstead: "Import from Excel instead",
  viewImportedBills: "View Imported Bills",
  billNotFound: "Bill not found", noPdfAttached: "No PDF attached", attachPdf: "Attach PDF",
  shareBill: "Share Bill", copyText: "Copy Text",
  myPurchases: "My Purchases", balanceDue: "Balance Due", fullyPaid: "Fully Paid",
  newCustomer: "New Customer", addNewCustomer: "Add New Customer",
  customerNamePlaceholder: "Customer name *", addAndSelectCustomer: "Add & Select Customer",
  searchCustomerPlaceholder: "Search customer…", listening: "Listening…",
  tapMicSpeak: "Tap mic to say name", recordingSale: "Recording Sale…",
  voiceNotSupported: "Voice input not supported on this browser",
  selectCustomerProduct: "Please select a product and customer, and ensure price is calculated",
  searchCustomerTitle: "Select Customer",
};

const gu: Translations = {
  home: "હોમ", products: "ઉત્પાદન", sales: "વેચાણ", customers: "ગ્રાહક", bills: "બિલ",
  workers: "કર્મચારી", profile: "પ્રોફાઇલ", purchases: "ખરીદી",
  search: "શોધો", upload: "અપલોડ", back: "પાછળ", save: "સાચવો", cancel: "રદ કરો",
  delete: "કાઢી નાખો", download: "ડાઉનલોડ", print: "પ્રિન્ટ", share: "શેર",
  loading: "લોડ…", noResults: "કોઈ પરિણામ નથી", viewAll: "બધા જુઓ", add: "ઉમેરો", edit: "સંપાદિત", close: "બંધ",
  logout: "લૉગ આઉટ", seeAll: "બધા જુઓ", due: "બાકી", left: "બાકી",
  uploading: "અપલોડ…", saving: "સાચવી રહ્યા…", deleting: "કાઢી રહ્યા…", view: "જુઓ", date: "તારીખ",
  profilePhoto: "પ્રોફાઇલ ફોટો", changePhoto: "ફોટો બદલો", uploadingPhoto: "અપલોડ…",
  roleOwner: "માલિક", roleWorker: "કર્મચારી", roleCustomer: "ગ્રાહક", roleManager: "મેનેજર",
  team: "ટીમ", addTeamMember: "સભ્ય ઉમેરો", addMember: "સભ્ય ઉમેરો", adding: "ઉમેરી રહ્યા…",
  fullNamePlaceholder: "પૂરું નામ", mobilePlaceholder: "મોબાઈલ નં.", pinPlaceholder: "4-અંક PIN",
  historicalBills: "જૂના બિલ", searchBillsPlaceholder: "નામ, મોબાઈલ, બિલ નં. શોધો…",
  allYears: "બધા વર્ષ", uploadBill: "બિલ અપલોડ", uploadExcel: "Excel આયાત",
  salesBills: "વેચાણ બિલ", purchaseBills: "ખરીદી બિલ", billTypeLabel: "બિલ પ્રકાર",
  salesTab: "વેચાણ", purchaseTab: "ખરીદી",
  billNumber: "બિલ નં.", orderId: "ઓર્ડર ID", recordId: "રેકોર્ડ ID",
  customerName: "ગ્રાહકનું નામ", mobile: "મોબાઈલ", city: "શહેર",
  billDate: "બિલ તારીખ", year: "વર્ષ", item: "વસ્તુ", quantity: "જથ્થો", weight: "વજન",
  gst: "GST", amount: "રકમ", notes: "નોંધ",
  billDetails: "બિલ વિગત", noBillsYet: "હજૂ કોઈ બિલ નથી", noBillsFound: "કોઈ બિલ મળ્યું નથી",
  uploadFirstBill: "પ્રથમ બિલ અપલોડ કરો",
  uploadFolder: "ફોલ્ડર અપલોડ", folderUploadDesc: "એકસાથે ઘણી JPG/PNG/PDF ફાઈલ પસંદ કરો",
  selectFiles: "ફાઈલ પસંદ કરો", filesSelected: "ફાઈલ પસંદ", uploadAllFiles: "બધી ફાઈલ અપલોડ કરો",
  uploadingFiles: "ફાઈલ અપલોડ થઈ રહી છે…", allFilesUploaded: "બધી ફાઈલ અપલોડ",
  sharedDetails: "સહિયારી બિલ વિગત", fileOf: "નો",
  importExcel: "Excel આયાત", importDesc: "વેચાણ રેકોર્ડ સાથે Excel ફાઈલ અપલોડ",
  importSuccess: "આયાત સફળ", importing: "આયાત…", selectFile: "Excel ફાઈલ પસંદ",
  searchCustomer: "હાલના ગ્રાહક શોધો…", selectCustomer: "ગ્રાહક પસંદ",
  orTypeManually: "અથવા નીચે ટાઇપ કરો", existingCustomerFound: "હાલનો ગ્રાહક મળ્યો",
  usingExistingCustomer: "હાલના ગ્રાહક રેકોર્ડનો ઉપયોગ",
  mobileNumber: "મોબાઈલ નં.", enterMobile: "મોબાઈલ નં. દાખલ કરો", continueBtn: "આગળ",
  enterPin: "4-અંકનો PIN દાખલ કરો", wrongCredentials: "ખોટો મોબાઈલ અથવા PIN.", changeNumber: "નં. બદલો",
  dashboard: "ડૅશબોર્ડ", totalSales: "કુલ વેચાણ", totalProducts: "ઉત્પાદન",
  totalCustomers: "ગ્રાહક", pendingAmount: "બાકી",
  pendingPayments: "બાકી ચૂકવણી", recentSales: "તાજેતરના વેચાણ", lowStock: "ઓછો સ્ટૉક",
  noPendingPayments: "કોઈ બાકી ચૂકવણી નથી", noRecentSales: "હજૂ કોઈ વેચાણ નથી",
  addProduct: "ઉત્પાદન ઉમેરો", newSale: "નવું વેચાણ", viewProducts: "ઉત્પાદન જુઓ",
  goodDay: "નમસ્તે,", welcome: "સ્વાગત", tapToAddSale: "+ દબાવો",
  addCustomer: "ગ્રાહક ઉમેરો", noCustomersYet: "હજૂ કોઈ ગ્રાહક નથી", addFirstCustomer: "પ્રથમ ગ્રાહક ઉમેરો",
  genderLabel: "જાતિ", genderMale: "ભાઈ (પુરુષ)", genderFemale: "બેન (સ્ત્રી)",
  searchByNameOrMobile: "નામ અથવા મોબાઈલ શોધો…",
  purchaseHistory: "ખરીદ ઇતિહાસ", noPurchasesYet: "હજૂ કોઈ ખરીદી નથી",
  allActivity: "બધી પ્રવૃત્તિ", billsTab: "બિલ", purchasesTab: "ખરીદી",
  noBillsForCustomer: "આ ગ્રાહક માટે કોઈ બિલ મળ્યું નથી",
  myProfile: "મારી પ્રોફાઇલ", fullName: "પૂરું નામ", pin: "PIN", changePin: "PIN બદલો",
  currentPin: "હાલનો PIN", newPin: "નવો PIN", confirmPin: "નવો PIN ફરી",
  cannotBeChanged: "બદલી શકાય નહીં", pinUpdated: "PIN બદલ્યો!", nameTooShort: "નામ ઓછામાં ઓછા 2 અક્ષર",
  noSalesYet: "હજૂ કોઈ વેચાણ નથી", tapToRecord: "+ દબાવો",
  allSales: "બધા", pending: "બાકી", partial: "અંશત:", paid: "ચૂકવ્યું", completed: "ચૂકવ્યું",
  noProductsYet: "હજૂ કોઈ ઉત્પાદન નથી", addFirstProduct: "+ દબાવો", searchProducts: "ઉત્પાદન શોધો…",
  language: "ભાષા",
  category: "શ્રેણી", productName: "ઉત્પાદનનું નામ", weightG: "વજન (ગ્રા.)", photos: "ફોટા",
  tapToAddPhoto: "ફોટો ઉમેરો", saveProduct: "ઉત્પાદન સાચવો",
  inStock: "સ્ટૉકમાં", purity: "શુદ્ધતા", deleteProduct: "ઉત્પાદન કાઢો?", cannotBeUndone: "આ ઉલટ ન શકાય.",
  customer: "ગ્રાહક", product: "ઉત્પાદન", selectProduct: "ઉત્પાદન પસંદ", saleDate: "વેચાણ તારીખ",
  totalAmount: "કુલ રકમ", advancePaid: "અગ્રિમ ચૂકવ્યું", remainingDue: "બાકી રકમ",
  recordSale: "વેચાણ નોંધો", noCustomersFound: "કોઈ ગ્રાહક ન મળ્યો", noProductsFound: "કોઈ ઉત્પાદન ન મળ્યું",
  saleDetails: "વેચાણ વિગત", paymentHistory: "ચૂકવણી ઇતિહાસ", recordPayment: "ચૂકવણી નોંધો",
  noPaymentsYet: "હજૂ કોઈ ચૂકવણી નથી", savePayment: "ચૂકવણી સાચવો",
  cityAddress: "શહેર / સરનામું", customerAlreadyExists: "ગ્રાહક પહેલાથી છે",
  tapToAddMobile: "મોબાઈલ નં. ઉમેરો", editContact: "સંપર્ક સંપાદિત", saveContact: "સંપર્ક સાચવો",
  uploadBills: "બિલ અપલોડ", selectFolder: "ફોલ્ડર પસંદ", selectPdfs: "PDF પસંદ",
  clearAll: "ક્લિયર", viewAllBills: "બધા બિલ જુઓ", importFromExcelInstead: "Excel માંથી આયાત",
  viewImportedBills: "આયાત બિલ જુઓ",
  billNotFound: "બિલ ન મળ્યું", noPdfAttached: "PDF નથી", attachPdf: "PDF જોડો",
  shareBill: "બિલ શેર", copyText: "ટેક્સ્ટ કૉપિ",
  myPurchases: "મારી ખરીદી", balanceDue: "બાકી", fullyPaid: "સંપૂર્ણ ચૂકવ્યું",
  newCustomer: "નવો ગ્રાહક", addNewCustomer: "નવો ગ્રાહક ઉમેરો",
  customerNamePlaceholder: "ગ્રાહકનું નામ *", addAndSelectCustomer: "ઉમેરો & પસંદ કરો",
  searchCustomerPlaceholder: "ગ્રાહક શોધો…", listening: "સાંભળી રહ્યો…",
  tapMicSpeak: "નામ બોલવા માટે માઇક દબાવો", recordingSale: "વેચાણ નોંધી રહ્યા…",
  voiceNotSupported: "આ ડિવાઇસ પર વૉઇસ ઇનપુટ ઉપલબ્ધ નથી",
  selectCustomerProduct: "ઉત્પાદન અને ગ્રાહક પસંદ કરો અને ભાવ ગણો",
  searchCustomerTitle: "ગ્રાહક પસંદ કરો",
};

const hi: Translations = {
  home: "होम", products: "उत्पाद", sales: "बिक्री", customers: "ग्राहक", bills: "बिल",
  workers: "कर्मचारी", profile: "प्रोफ़ाइल", purchases: "खरीदारी",
  search: "खोजें", upload: "अपलोड", back: "वापस", save: "सहेजें", cancel: "रद्द करें",
  delete: "हटाएं", download: "डाउनलोड", print: "प्रिंट", share: "साझा करें",
  loading: "लोड…", noResults: "कोई परिणाम नहीं", viewAll: "सभी देखें", add: "जोड़ें", edit: "संपादित", close: "बंद",
  logout: "लॉग आउट", seeAll: "सभी देखें", due: "बकाया", left: "बचा",
  uploading: "अपलोड…", saving: "सहेज रहे हैं…", deleting: "हटा रहे हैं…", view: "देखें", date: "तारीख",
  profilePhoto: "प्रोफ़ाइल फ़ोटो", changePhoto: "फ़ोटो बदलें", uploadingPhoto: "अपलोड…",
  roleOwner: "मालिक", roleWorker: "कर्मचारी", roleCustomer: "ग्राहक", roleManager: "मैनेजर",
  team: "टीम", addTeamMember: "सदस्य जोड़ें", addMember: "सदस्य जोड़ें", adding: "जोड़ रहे हैं…",
  fullNamePlaceholder: "पूरा नाम", mobilePlaceholder: "मोबाइल नं.", pinPlaceholder: "4-अंकीय PIN",
  historicalBills: "पुराने बिल", searchBillsPlaceholder: "नाम, मोबाइल, बिल नं. खोजें…",
  allYears: "सभी साल", uploadBill: "बिल अपलोड", uploadExcel: "Excel आयात",
  salesBills: "बिक्री बिल", purchaseBills: "खरीदारी बिल", billTypeLabel: "बिल प्रकार",
  salesTab: "बिक्री", purchaseTab: "खरीदारी",
  billNumber: "बिल नं.", orderId: "ऑर्डर ID", recordId: "रिकॉर्ड ID",
  customerName: "ग्राहक का नाम", mobile: "मोबाइल", city: "शहर",
  billDate: "बिल तारीख", year: "साल", item: "वस्तु", quantity: "मात्रा", weight: "वजन",
  gst: "GST", amount: "राशि", notes: "नोट",
  billDetails: "बिल विवरण", noBillsYet: "अभी कोई बिल नहीं", noBillsFound: "कोई बिल नहीं मिला",
  uploadFirstBill: "पहला बिल अपलोड करें",
  uploadFolder: "फ़ोल्डर अपलोड", folderUploadDesc: "एक साथ कई JPG/PNG/PDF फ़ाइलें चुनें",
  selectFiles: "फ़ाइलें चुनें", filesSelected: "फ़ाइलें चुनी", uploadAllFiles: "सभी फ़ाइलें अपलोड",
  uploadingFiles: "फ़ाइलें अपलोड हो रही हैं…", allFilesUploaded: "सभी फ़ाइलें अपलोड",
  sharedDetails: "साझा बिल विवरण", fileOf: "का",
  importExcel: "Excel आयात", importDesc: "बिक्री रिकॉर्ड के साथ Excel फ़ाइल अपलोड",
  importSuccess: "आयात सफल", importing: "आयात…", selectFile: "Excel फ़ाइल चुनें",
  searchCustomer: "मौजूदा ग्राहक खोजें…", selectCustomer: "ग्राहक चुनें",
  orTypeManually: "या नीचे टाइप करें", existingCustomerFound: "मौजूदा ग्राहक मिला",
  usingExistingCustomer: "मौजूदा ग्राहक रिकॉर्ड का उपयोग",
  mobileNumber: "मोबाइल नं.", enterMobile: "मोबाइल नं. दर्ज करें", continueBtn: "जारी रखें",
  enterPin: "4-अंकीय PIN दर्ज करें", wrongCredentials: "गलत मोबाइल या PIN.", changeNumber: "नं. बदलें",
  dashboard: "डैशबोर्ड", totalSales: "कुल बिक्री", totalProducts: "उत्पाद",
  totalCustomers: "ग्राहक", pendingAmount: "बकाया",
  pendingPayments: "बकाया भुगतान", recentSales: "हाल की बिक्री", lowStock: "कम स्टॉक",
  noPendingPayments: "कोई बकाया भुगतान नहीं", noRecentSales: "अभी कोई बिक्री नहीं",
  addProduct: "उत्पाद जोड़ें", newSale: "नई बिक्री", viewProducts: "उत्पाद देखें",
  goodDay: "नमस्ते,", welcome: "स्वागत", tapToAddSale: "+ दबाएं",
  addCustomer: "ग्राहक जोड़ें", noCustomersYet: "अभी कोई ग्राहक नहीं", addFirstCustomer: "पहला ग्राहक जोड़ें",
  genderLabel: "लिंग", genderMale: "पुरुष (वो)", genderFemale: "महिला (वो)",
  searchByNameOrMobile: "नाम या मोबाइल से खोजें…",
  purchaseHistory: "खरीद इतिहास", noPurchasesYet: "अभी कोई खरीद नहीं",
  allActivity: "सभी गतिविधि", billsTab: "बिल", purchasesTab: "खरीदारी",
  noBillsForCustomer: "इस ग्राहक के लिए कोई बिल नहीं मिला",
  myProfile: "मेरी प्रोफ़ाइल", fullName: "पूरा नाम", pin: "PIN", changePin: "PIN बदलें",
  currentPin: "वर्तमान PIN", newPin: "नया PIN", confirmPin: "नया PIN पुनः",
  cannotBeChanged: "बदला नहीं जा सकता", pinUpdated: "PIN बदला!", nameTooShort: "नाम कम से कम 2 अक्षर",
  noSalesYet: "अभी कोई बिक्री नहीं", tapToRecord: "+ दबाएं",
  allSales: "सभी", pending: "बकाया", partial: "आंशिक", paid: "चुकाया", completed: "चुकाया",
  noProductsYet: "अभी कोई उत्पाद नहीं", addFirstProduct: "+ दबाएं", searchProducts: "उत्पाद खोजें…",
  language: "भाषा",
  category: "श्रेणी", productName: "उत्पाद का नाम", weightG: "वजन (ग्रा.)", photos: "फ़ोटो",
  tapToAddPhoto: "फ़ोटो जोड़ें", saveProduct: "उत्पाद सहेजें",
  inStock: "स्टॉक में", purity: "शुद्धता", deleteProduct: "उत्पाद हटाएं?", cannotBeUndone: "यह पूर्ववत नहीं।",
  customer: "ग्राहक", product: "उत्पाद", selectProduct: "उत्पाद चुनें", saleDate: "बिक्री तारीख",
  totalAmount: "कुल राशि", advancePaid: "अग्रिम चुकाया", remainingDue: "शेष राशि",
  recordSale: "बिक्री दर्ज करें", noCustomersFound: "कोई ग्राहक नहीं मिला", noProductsFound: "कोई उत्पाद नहीं मिला",
  saleDetails: "बिक्री विवरण", paymentHistory: "भुगतान इतिहास", recordPayment: "भुगतान दर्ज करें",
  noPaymentsYet: "अभी कोई भुगतान नहीं", savePayment: "भुगतान सहेजें",
  cityAddress: "शहर / पता", customerAlreadyExists: "ग्राहक पहले से मौजूद",
  tapToAddMobile: "मोबाइल नं. जोड़ें", editContact: "संपर्क संपादित", saveContact: "संपर्क सहेजें",
  uploadBills: "बिल अपलोड", selectFolder: "फ़ोल्डर चुनें", selectPdfs: "PDF चुनें",
  clearAll: "साफ़ करें", viewAllBills: "सभी बिल देखें", importFromExcelInstead: "Excel से आयात करें",
  viewImportedBills: "आयात बिल देखें",
  billNotFound: "बिल नहीं मिला", noPdfAttached: "PDF संलग्न नहीं", attachPdf: "PDF जोड़ें",
  shareBill: "बिल साझा करें", copyText: "टेक्स्ट कॉपी",
  myPurchases: "मेरी खरीदारी", balanceDue: "बकाया", fullyPaid: "पूरा चुकाया",
  newCustomer: "नया ग्राहक", addNewCustomer: "नया ग्राहक जोड़ें",
  customerNamePlaceholder: "ग्राहक का नाम *", addAndSelectCustomer: "जोड़ें और चुनें",
  searchCustomerPlaceholder: "ग्राहक खोजें…", listening: "सुन रहा हूं…",
  tapMicSpeak: "नाम बोलने के लिए माइक दबाएं", recordingSale: "बिक्री दर्ज हो रही है…",
  voiceNotSupported: "इस डिवाइस पर वॉइस इनपुट उपलब्ध नहीं",
  selectCustomerProduct: "उत्पाद और ग्राहक चुनें और कीमत की गणना करें",
  searchCustomerTitle: "ग्राहक चुनें",
};

export const translations: Record<Language, Translations> = { en, gu, hi };

export function t(lang: Language, key: keyof Translations): string {
  return translations[lang][key] ?? translations.en[key] ?? key;
}
