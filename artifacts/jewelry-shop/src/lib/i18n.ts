export type Language = "en" | "gu" | "hi";

export const LANGUAGES: { code: Language; label: string; native: string }[] = [
  { code: "en", label: "English", native: "English" },
  { code: "gu", label: "Gujarati", native: "ગુજરાતી" },
  { code: "hi", label: "Hindi", native: "हिन्दी" },
];

export type Translations = {
  // Nav
  home: string; products: string; sales: string; customers: string; bills: string; workers: string; profile: string; purchases: string;
  // Common actions
  search: string; upload: string; back: string; save: string; cancel: string; delete: string; download: string; print: string; share: string;
  loading: string; noResults: string; viewAll: string; add: string; edit: string; close: string; logout: string; seeAll: string; due: string;
  uploading: string; saving: string; deleting: string; view: string; date: string;
  // Bills
  historicalBills: string; searchBillsPlaceholder: string; allYears: string; uploadBill: string; uploadExcel: string;
  salesBills: string; purchaseBills: string; billTypeLabel: string; salesTab: string; purchaseTab: string;
  billNumber: string; orderId: string; recordId: string; scanFile: string; scanFileMissing: string; scanDocument: string; scanDocumentUploaded: string; scanDocumentMissing: string; customerName: string; mobile: string; city: string;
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
  addProduct: string; newSale: string; createBill: string; viewProducts: string; goodDay: string; welcome: string; tapToAddSale: string; left: string;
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
  category: string; categoryNotListed: string; productName: string; weightG: string; photos: string; tapToAddPhoto: string; saveProduct: string;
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
  voiceSelectFieldFirst: string; speechLanguageLabel: string; stopListening: string;
  selectCustomerProduct: string; searchCustomerTitle: string;
  // Nav extras
  exchanges: string; reports: string; navMore: string;
  // Item naming
  itemType: string; searchItemType: string; customItemName: string; customItemPlaceholder: string;
  useCustomItem: string; customItemNameHint: string;
  itemNameOverride: string; itemNameOverrideHint: string;
  huidField: string; huidFieldPlaceholder: string; huidFieldHint: string;
  cityField: string;
  customOrderLinkExistingSale: string; customOrderLinkSaleHint: string;
  customOrderSaleIdPlaceholder: string; customOrderLinkSaleButton: string;
  customOrderLinkSaleSuccess: string; customOrderLinkSaleFailed: string;
  // Exchanges
  noExchangesYet: string; replacement: string; confirmed: string; draft: string;
  newExchange: string; exchangeDetails: string;
  // Reports
  reportsTitle: string; exportReport: string; auditLog: string; allMetals: string;
  goldMetal: string; silverMetal: string; daily: string; monthly: string; yearly: string;
  billsCount: string; totalWeight: string; loadFailed: string;
  // Attendance
  attendance: string; markAttendance: string; present: string; absent: string;
  recorded: string; notRecorded: string; archivedStaff: string; customerGstin: string;
  // Barcodes
  barcodes: string; scanBarcode: string;
  // Not found
  pageNotFound: string; goHome: string;
  // Purchases
  newPurchase: string; supplier: string; supplierNamePh: string; itemsSection: string;
  paymentSection: string; savePurchase: string; recordPurchase: string; searchSupplierPh: string;
  searchProductRestock: string; newProductLine: string; newProduct: string; attachPurchaseBill: string;
  documentAttached: string; billNoAuto: string; purchaseDetails: string; viewDocument: string;
  /** Optional supplier invoice / bill reference (not our internal PUR-###). */
  supplierBillNumber: string;
  supplierBillOptionalPh: string;
  /** Our sequential purchase number (PUR-009…). */
  purchaseNumberInternal: string;
  purchaseNumberAssignedOnSave: string;
  notProvided: string;
  amountPaidLabel: string; fixedCharge: string; percentCharge: string; lineTotal: string;
  purchaseRate: string; grossWt: string; netWt: string; grossWtPerPiece: string; netWtPerPiece: string;
  pcs: string; pcSingular: string; weightTotalLabel: string; gold: string; silver: string;
  subtotalLabel: string; gstPercent: string; totalLabel: string; supplierRequired: string;
  purchaseAdjustment: string; purchaseAdjustmentHint: string; purchaseGstZero: string;
  purchaseGstOptional: string; barcodeAutoHint: string; attachBillOptional: string;
  addOneItem: string; weightRateRequired: string; purchaseRecorded: string; savePurchaseFailed: string;
  searchFailed: string; documentUploaded: string; uploadFailed: string; address: string; cheque: string;
  intakeTypeLabel: string; intakeMaterial: string; intakeMelt: string; intakeFinished: string; intakeRestock: string;
  notSellableStockHint: string; sellableStockHint: string; addMaterialLine: string; addRestockLine: string;
  intakeLabel: string; materialStock: string; materialStockLot: string; notRetailProduct: string;
  materialLotStatus: string; statusAvailable: string; statusConsumed: string; statusCancelled: string;
  statusProcessed: string; sourcePurchase: string; viewMaterialStock: string; legacyIntakeFinished: string;
  refineRework: string; refineReworkTitle: string; refineReworkConfirm: string; sourceMaterial: string;
  refineRecorded: string; refineFailed: string; selectSourceMaterial: string; searchMaterialLots: string;
  noMaterialLotsAvailable: string; originalNetWeight: string; remainingNetWeight: string;
  inputWeight: string; outputWeight: string; wastageWeight: string; outputPurity: string;
  refineSummary: string; purchaseReference: string; statusPartiallyConsumed: string;
  lotOriginPurchase: string; lotOriginRefined: string; resultingMaterialLot: string;
  parentMaterialLot: string; totalMaterialConsumption: string; weightPerPiece: string;
  exceedsAvailableMaterial: string; productsFromLot: string;
  processingHistory: string; processedByLabel: string; lotNotAvailable: string;
  createFinishedProduct: string; createFinishedProductTitle: string; createFinishedProductConfirm: string;
  createFinishedProductSuccess: string; createFinishedProductFailed: string; selectSourceForProduct: string;
  noEligibleMaterialSources: string; availableMaterial: string; finishedProductSection: string;
  intakeFinishedExceptional: string; exceptionalIntakeHint: string;
  // Exchanges form
  load: string; saleId: string; originalSaleStep: string; itemToExchange: string; eligibilityStep: string;
  replacementItemsStep: string; summaryStep: string; applyItem: string; searchProductPh: string;
  ownerException: string; confirmEligibility: string; evenExchange: string; customerPays: string;
  adjustmentLabel: string; saveDraft: string; confirmExchange: string; selectSaleItem: string;
  windowExpired: string; applyReplacement: string; draftSaved: string; confirmFailed: string;
  printReplacementInvoice: string; returned: string; amountToCollect: string; exchangeDateLabel: string;
  originalValueUsed: string; replacementValue: string; confirming: string; replacementItemApplied: string;
  removeUnapplied: string; enterProductSearch: string; noProductsMatch: string; couldNotLoadSale: string;
  validSaleId: string; alreadyExchanged: string; daysRemaining: string; outsideWindow: string;
  originalSaleDate: string; addItem: string; reasonOptional: string; appliedToExchange: string; draftEditApply: string;
  // Attendance
  today: string; noAttendanceRecords: string; noWorkersToday: string; done: string; working: string;
  clockIn: string; clockOut: string; workedHours: string;
  // Barcodes
  printAll: string; searchBarcodePh: string; sold: string; printTag: string; qtyLabel: string;
  selectAll: string; clearSelection: string; printSelected: string; printNow: string; stickerPageOf: string;
  connectPrinter: string; disconnectPrinter: string; printerConnected: string; connectingPrinter: string;
  printerStatusLabel: string; printerNotConnected: string; printerNoDeviceFound: string;
  printerUnsupported: string; printerCancelled: string; printerPermissionDenied: string;
  printerConnectFailed: string; printerPrintFailed: string; printerPrintPending: string;
  tagPrinted: string; tagsPrinted: string;
  tagPrintSection: string; sheetPrintSection: string; tagPreviewHint: string;
  exportJoshSvg: string;
  exportJoshPdf: string;
  exportWePrintCsv: string;
  // Reports wizard
  revenue: string; percentOfTotal: string; exportExcel: string; stepCategory: string; stepPeriod: string;
  stepDates: string; stepSummary: string; customRange: string; month: string; fromDate: string; toDate: string;
  endDateAfterStart: string; previewSummary: string; salesExportReady: string; downloadExcel: string;
  preparing: string; startOver: string; ownerOnly: string; hide: string; show: string; noAuditLogs: string;
  unknown: string; couldNotLoadReport: string; todayLabel: string; thisMonth: string; thisYear: string;
  diamond: string; platinum: string; other: string; exportFailed: string; excelDownloaded: string;
  reportTabSales: string; reportTabInventory: string;
  invReportProductStock: string; invReportMaterialStock: string; invReportStockMovements: string;
  invReportMaterialMovements: string; invReportPurchases: string; invReportPayables: string;
  invReportRefinements: string; invReportFinishedTrace: string; invReportExchanges: string;
  invSummaryProducts: string; invSummaryPieces: string; invSummaryFinishedWeight: string; invSummaryMaterial: string;
  invSummaryPendingPurchases: string; invSummaryRecentMovements: string;
  invStockMovementsGramHint: string;
  invCol_sr_no: string; invCol_system_id: string; invCol_product_code: string; invCol_material_lot_code: string;
  invCol_movement_ref: string; invCol_id: string; invCol_name: string; invCol_barcode: string;
  invCol_created_at: string; invCol_movement_type: string; invCol_reference: string; invCol_product_name: string;
  invCol_material_name: string; invCol_purchase_reference: string; invCol_quantity: string; invCol_total_weight: string;
  invCol_metal_type: string; invCol_purity: string; invCol_status: string; invCol_category: string;
  invCol_item_type_key: string; invCol_user_name: string; invCol_reason: string; invCol_purchase_id: string;
  invCol_purchase_date: string; invCol_seller_source: string; invCol_remaining_weight: string;
  invCol_original_weight: string; invCol_weight_delta: string; invCol_pcs_delta: string;
  invCol_quantity_delta: string; invCol_quantity_before: string; invCol_quantity_after: string;
  invCol_weight_per_piece: string; invCol_movement_weight_grams: string;
  invCol_display_code: string; invCol_purchase_number: string; invCol_lot_code: string;
  productBarcodeLabel: string; systemIdFootnote: string; materialLotRefLabel: string; movementRefLabel: string;
  invMovementTypeFilter: string; invApplyFilters: string; invRows: string;
  invReconciliationTitle: string; invReconciliationHint: string;
  invReconciliationProducts: string; invReconciliationMaterial: string;
  yes: string; no: string;
  openingStockTitle: string; openingStockAction: string; stockAdjustmentTitle: string; stockAdjustmentAction: string;
  openingQuantity: string; currentQuantity: string;
  effectiveDate: string; systemQuantity: string; physicalCount: string; difference: string;
  reason: string;
  openingStockSuccess: string; openingStockFailed: string; stockAdjustSuccess: string; stockAdjustFailed: string;
  openingQtyRequired: string; openingReasonRequired: string; physicalCountRequired: string; adjustReasonRequired: string;
  adjustNoChange: string; confirmOpeningStock: string; confirmStockAdjustment: string;
  openingStockConfirmHint: string; openingStockNotEligibleMaterial: string; productMasterQtyZeroHint: string;
  productAvailableView: string; productSoldOutView: string; huidPieceQuantity: string;
  catalogProductCount: string; catalogProductCountOne: string; catalogPieceCount: string; catalogPieceCountOne: string; catalogCountLegend: string;
  barcodeHuidList: string; barcodeNonHuidList: string; barcodeSoldOutList: string; barcodeViewPreview: string;
  barcodeSelectedCount: string;
  trackingMode: string; trackingLabeled: string; trackingQuantity: string; trackingDesign: string;
  variantColour: string; variantWeightOptional: string; addColour: string; removeColour: string;
  trackingDesignHint: string; trackingQuantityHint: string;
  designCombinedQty: string; addColourTitle: string; colourQty: string; colourAdded: string; colourAddFailed: string;
  saveColour: string; colourSaved: string; colourSaveFailed: string;
  deactivateColour: string; reactivateColour: string; colourDeactivated: string; colourReactivated: string;
  variantInactiveBadge: string; variantInactiveSale: string; adjustVariantStock: string; designNotSoldHint: string;
  materialOpeningTitle: string; materialOpeningAction: string; materialOpeningHint: string; materialOpeningSuccess: string;
  materialOpeningFailed: string; materialAdjustmentTitle: string; materialAdjustmentAction: string;
  materialAdjustSuccess: string; materialAdjustFailed: string; openingWeightGrams: string; physicalWeightGrams: string;
  systemWeight: string; physicalWeightRequired: string; materialName: string; materialNameRequired: string; openingWeightRequired: string;
  confirmMaterialOpening: string; confirmMaterialAdjustment: string; lotOriginOpening: string;
  // Sales extras
  saleRecorded: string; itemsLabel: string; printGstInvoice: string; hidePreview: string; showPreview: string;
  viewSaleDetails: string; backToSales: string; outOfStock: string; insufficientStock: string;
  saleAddProductTitle: string; saleAddStockTitle: string; saleAddProductStockQty: string;
  saleAddProductStockHint: string; saleAddProductCreateAndAdd: string; saleAddStockForBill: string;
  saleAddProductFromBill: string; saleAddStockBtn: string; saleStockManagerRequired: string;
  saleProductAddedToBill: string; saleAddProductQtyRequired: string;
  saleAddToBillTitle: string; saleAddToBillSubmit: string; saleAddToBillHint: string;
  saleAddToBillShort: string; saleCreateInventoryProductShort: string;
  saleCustomisedProductTitle: string; saleCustomisedProductSubmit: string; saleCustomisedProductHint: string;
  saleCustomisedProductFulfilHint: string;
  saleCustomisedProductShort: string; saleCustomisedProductAdded: string;
  customOrderSelectCustomerFirst: string; customProductPhoto: string; customProductPhotoSaved: string;
  customProductPhotoAttachFailed: string;
  customOrders: string; customOrderNew: string; customOrderStatusRequested: string;
  customOrderStatusInProgress: string; customOrderStatusReady: string; customOrderStatusBillDraft: string;
  customOrderStatusFulfilled: string;
  customOrderStatusCancelled: string; customOrderAgreedPrice: string;
  customOrderCancelledImmutableHint: string; customOrderCreateFromDetails: string;
  exportAllCustomOrders: string; exportSpecificDay: string; exportMonthlyReport: string; exportYearlyReport: string;
  customOrderFulfilSale: string; customOrderFulfillingBanner: string;
  customOrderStatusFulfilmentReview: string; customOrderStatusReadyForRebill: string;
  customOrderVoidedFulfilmentHint: string; customOrderApproveRebill: string;
  customOrderCreateReplacementSale: string; customOrderOriginalVoidedSale: string;
  customOrderReplacementSale: string; customOrderReplacementVoidedSale: string;
  saleAvailableProducts: string; saleSearchProductsPh: string; saleSearchByNamePh: string;
  saleSearchByNameHint: string; salePcsAvailable: string;
  adjustReasonPlaceholder: string; adjustReasonFieldRequired: string; adjustReasonFieldTooShort: string;
  productLoadFailed: string; retryLoad: string; cancelEdit: string;
  metalRateLabel: string; applyToAllItems: string; fixedLabel: string; percentLabel: string; selectStaff: string;
  worker: string; changeLabel: string; paymentDetails: string; paymentMethodLabel: string; saleNotes: string;
  outLabel: string; paymentRecorded: string; paymentFailed: string; allowPopupsPrint: string;
  voidSale: string; voidSaleTitle: string; voidSaleConfirm: string; voidSaleReason: string;
  voidSaleReasonPh: string; voidSaleSuccess: string; voidSaleFailed: string; voided: string;
  voidedAt: string; voidedBy: string; voidReason: string; invoiceNoLabel: string;
  // Categories
  catChains: string; catEarrings: string; catPendants: string; catRings: string; catBangles: string; catNecklaces: string;
  catLucky: string; catBracelet: string; catMala: string; catTops: string; catMangalsutra: string; catBali: string;
  catJhumka: string; catKada: string; catPayal: string; catToeRing: string; catRudraksha: string; catAnklet: string;
  catBrooch: string; catOtherJewellery: string;
  // Common validation
  failed: string; loadBtn: string; rateLabel: string; supplierLabel: string; itemsLabel2: string; paidLabel: string;
  payments: string; addPayment: string; optionalNotes: string; viewAttachedDoc: string; even: string;
  lineItemNameOverride: string;
  eligibilityCheckbox: string;
  originalValueEditable: string;
  exchangeConfirmedMsg: string;
  metalValueLabel: string;
  makingChargeAmtLabel: string;
  taxableValueLabel: string;
  makingChargePctLabel: string;
  // Login splash
  welcomeTitle: string;
  // Workers extended
  noStaffYet: string; tapToAddStaff: string; profileTab: string; idProofsTab: string;
  statusLabel: string; roleLabel: string; profileSaved: string; failedSaveChanges: string;
  documentRemoved: string; failedRemoveDocument: string; staffFieldsRequired: string;
  managerAdded: string; workerAdded: string; failedAddStaff: string;
  staffRemoved: string; failedRemoveStaff: string; joiningDateLabel: string;
  internalNotesPh: string; cancelPinReset: string; resetLoginPin: string;
  newPinPh6: string; pinUpdateOnSave: string; uploadIdDocument: string;
  chooseFileUpload: string; docUploadHint: string; noDocumentsYet: string;
  saveChanges: string; removeStaffMember: string; removeStaffConfirm: string;
  removeStaffWarning: string; removing: string;
  docAadhaar: string; docPan: string; docDrivingLicence: string; docPassport: string; docOther: string;
  emailOptionalPh: string; addressOptionalPh: string; loginPinPh6: string;
  fullNameRequiredPh: string; mobileRequiredPh: string; activeStatus: string;
  inactiveStatus: string; inactiveBadge: string; roleShortMgr: string; roleShortWorker: string; emailLabel: string;
  // Dashboard extended
  todaysAttendance: string; updateClockIn: string; updateClockOut: string;
  enterPinConfirm: string; currentTimeCannotChange: string;
  staffAttendance: string; barcodeManagement: string; staffAttendanceDesc: string;
  barcodeManagementDesc: string; welcomeBack: string; managerBadge: string;
  myAttendance: string; staffToday: string; notIn: string;
  // Products extended
  photoUploaded: string; photoUploadFailedFormat: string; photoOptimizing: string; fillRequiredFields: string;
  qtyZeroOrGreater: string; netWeightRequired: string; productAdded: string;
  productAddedBarcode: string; failedAddProduct: string; editPurities: string;
  doneEditingPurities: string; autoBarcodePh: string; barcodeAssigned: string;
  failedAssignBarcode: string; productUpdated: string; failedUpdateProduct: string;
  productDeleted: string; failedDeleteProduct: string; editProduct: string; editingProduct: string;
  stockQuantityReadOnlyHelp: string;
  productQuantityInvalid: string;
  makingChargeLabel: string; salesHistory: string; saleRef: string;
  productIdLabel: string; assignBarcode: string; searchByNameBarcode: string; outShort: string;
  purityMismatchWarning: string; correctMetalPurity: string;
  sectionItem: string; sectionMetal: string; sectionPurity: string; sectionWeight: string;
  sectionPricing: string; sectionInventory: string;
  goldPurityHint: string; silverPurityHint: string; metalLabel: string;
  // Customers extended
  enterPin4: string; customerLoginCreated: string; failedCreateLogin: string;
  nameRequired: string; contactUpdated: string; customerLogin: string;
  linkedLoginAccount: string; createLogin: string; creatingLogin: string;
  pin4Placeholder: string; nameMobileRequired: string; customerAdded: string;
  failedAddCustomer: string; syncCustomersFromBills: string; whatsappBroadcast: string;
  // Bills extended
  billDeleted: string; failedDeleteBill: string; couldNotLoadPreview: string;
  pdfAttachedSuccess: string; failedAttachPdf: string; failedShareLink: string;
  billCopied: string; failedCopy: string; noPdfFiles: string; onlyPdfSupported: string;
  relinkFailed: string; relinkConfirmTitle: string; relinkConfirmBody: string; relinkConfirmAction: string; smartMatchingTitle: string; matchingByLabel: string;
  sellerNameRequired: string; netPayableRequired: string; purchaseBillSaved: string;
  failedSavePurchaseBill: string; idProofUploaded: string; idProofUploadFailed: string;
  fullNameSellerPh: string; streetAreaPh: string; cityPh: string; ratePerGramPh: string;
  autoCalculatedPh: string; totalPayablePh: string; purchaseRemarksPh: string;
  recordPurchaseBill: string; sellerDetails: string; itemDetails: string;
  // Sales form extended
  validNetWeightRequired: string; noCustomersFor: string; tapUploadPhoto: string;
  chooseFromGallery: string; takePhoto: string; useThisPhoto: string; retakePhoto: string; chooseAgain: string; cameraFallbackHint: string;
  capturePhoto: string; cameraStarting: string; cameraPermissionDenied: string; cameraUnavailable: string; cameraUnsupported: string;
  customOrderScreenshot: string; customOrderDesignReference: string; customOrderNoPhoto: string;
  customOrderHandoverPhotoKept: string; customOrderPhotoNeedsProduct: string;
  grossWtField: string; netWtField: string; makingChargeField: string;
  pricingModeLabel: string; pricingMetalPlusMaking: string; pricingFixedDesign: string;
  designPriceLabel: string; designPriceHint: string; designPriceLine: string; pricingSharedHint: string;
  designMetalMakingHint: string; restoreMetalMaking: string; legacyFixedDesignNotice: string;
  multiPieceToggle: string; multiPieceHint: string; multiPieceHuidRequired: string; duplicateHuidInForm: string;
  multiPieceCreated: string; pieceLabel: string; addPiece: string; removePiece: string;
  setAsPrimaryPhoto: string; primaryPhotoBadge: string; removePhoto: string; photoRemoved: string;
  primaryPhotoUpdated: string; scannedProductPhoto: string;
  selectWorkerTitle: string; scanBarcodePh: string; searchProductNamePh: string;
  searchProductIdPh: string;   newSaleTitle: string; addItemsBelow: string;
  // Sales form extra
  findProduct: string; searchModeBarcode: string; searchModeName: string; searchModeId: string;
  cameraScan: string; scannerReadyLabel: string; usbBtScanner: string; scanReadyPh: string;
  addAnotherProduct: string; billedBy: string; billedByRequired: string;
  billPhoto: string; billPhotoOptional: string; photoSavedToBills: string;
  paidFullAmount: string; advancePaidLabel: string; remainingLabel: string;
  gstBreakdown: string; itemTotalInclGst: string; metalCalc: string;
  stoneWastage: string; notCharged: string; makingLabel: string;
  pleaseFillIn: string; noProductForBarcode: string; scanCodeInvalid: string; failedRecordSale: string;
  itemsCountSuffix: string; browseAddCustomer: string; addNewCustomerShort: string;
  availShort: string; gstPercentLabel: string; metalRateExample: string;
  cardPayment: string; mixedPayment: string; bankPayment: string;
};

const en: Translations = {
  home: "Home", products: "Products", sales: "Sales", customers: "Customers",
  bills: "Bills", workers: "Staff", profile: "Profile", purchases: "Purchases",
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
  scanFile: "Scan file", scanFileMissing: "Excel filename is not stored on this bill yet",
  scanDocument: "Scan document", scanDocumentUploaded: "Uploaded", scanDocumentMissing: "Not uploaded",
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
  addProduct: "Add Product", newSale: "New Sale", createBill: "Create a Bill", viewProducts: "View Products",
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
  category: "Category", categoryNotListed: "Choose a category from the list before saving.", productName: "Product Name", weightG: "Weight (g)", photos: "Photos",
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
  tapMicSpeak: "Tap mic to speak", recordingSale: "Recording Sale…",
  voiceNotSupported: "Voice input not supported on this browser",
  voiceSelectFieldFirst: "Tap a text field first, then use the microphone.",
  speechLanguageLabel: "Speech language",
  stopListening: "Stop listening",
  selectCustomerProduct: "Please select a product and customer, and ensure price is calculated",
  searchCustomerTitle: "Select Customer",
  exchanges: "Exchange", reports: "Reports", navMore: "More",
  itemType: "Item Type", searchItemType: "Search item type…", customItemName: "Custom item name",
  customItemPlaceholder: "Enter item name manually…",
  useCustomItem: "Use custom item", customItemNameHint: "Optional note for this purchase line only — does not change the master item type.",
  itemNameOverride: "Invoice item name", itemNameOverrideHint: "Optional — overrides name on this bill only",
  huidField: "HUID", huidFieldPlaceholder: "Optional hallmark ID",
  huidFieldHint: "Optional — saved on this bill and the product for jewellery tags",
  cityField: "City",
  customOrderLinkExistingSale: "Link existing bill",
  customOrderLinkSaleHint: "Enter the exact sale/bill number. Do not guess from similar descriptions.",
  customOrderSaleIdPlaceholder: "Sale ID",
  customOrderLinkSaleButton: "Link bill to this order",
  customOrderLinkSaleSuccess: "Bill linked to custom order",
  customOrderLinkSaleFailed: "Could not link bill",
  noExchangesYet: "No exchanges yet", replacement: "Replacement", confirmed: "Confirmed", draft: "Draft",
  newExchange: "New Exchange", exchangeDetails: "Exchange Details",
  reportsTitle: "Reports", exportReport: "Export", auditLog: "Audit Log", allMetals: "All Metals",
  goldMetal: "Gold", silverMetal: "Silver", daily: "Daily", monthly: "Monthly", yearly: "Yearly",
  billsCount: "Bills", totalWeight: "Weight", loadFailed: "Could not load data",
  attendance: "Attendance", markAttendance: "Mark Attendance", present: "Present", absent: "Absent",
  recorded: "Recorded", notRecorded: "Not recorded", archivedStaff: "Archived staff", customerGstin: "Customer GSTIN",
  barcodes: "Barcodes", scanBarcode: "Scan barcode",
  pageNotFound: "Page not found", goHome: "Go Home",
  newPurchase: "New Purchase", supplier: "Seller / Source", supplierNamePh: "Seller / source name *",
  itemsSection: "Items", paymentSection: "Payment", savePurchase: "Save Purchase",
  recordPurchase: "Record Purchase", searchSupplierPh: "Search seller, purchase no., supplier bill…",
  searchProductRestock: "Search existing product to restock…", newProductLine: "New product line",
  newProduct: "New Product", attachPurchaseBill: "Attach bill/photo (optional)",
  attachBillOptional: "Supporting document only — not required for individual sellers.",
  purchaseAdjustment: "Purchase adjustment", purchaseAdjustmentHint: "Optional adjustment amount for this line (not a sales making charge).",
  purchaseGstZero: "No GST", purchaseGstOptional: "Purchase GST (%)",
  barcodeAutoHint: "Barcode will be generated automatically when saved.",
  documentAttached: "Document attached ✓", billNoAuto: "Supplier bill number (optional)", purchaseDetails: "Purchase Details",
  supplierBillNumber: "Supplier Bill Number",
  supplierBillOptionalPh: "Supplier bill number (optional)",
  purchaseNumberInternal: "Purchase No.",
  purchaseNumberAssignedOnSave: "Assigned automatically when saved (PUR-009, PUR-010, …).",
  notProvided: "Not provided",
  viewDocument: "View attached document", amountPaidLabel: "Amount paid", fixedCharge: "Fixed charge",
  percentCharge: "% charge", lineTotal: "Line total", purchaseRate: "Purchase rate/g *",
  grossWt: "Gross wt (g)", netWt: "Net wt (g)",
  grossWtPerPiece: "Gross Weight / Piece", netWtPerPiece: "Net Weight / Piece",
  pcs: "pcs", pcSingular: "pc", weightTotalLabel: "total", gold: "Gold", silver: "Silver",
  subtotalLabel: "Subtotal", gstPercent: "Purchase GST", totalLabel: "Total", supplierRequired: "Seller / source name is required",
  addOneItem: "Add at least one item", weightRateRequired: "Enter weight and purchase rate for all items",
  purchaseRecorded: "Purchase recorded", savePurchaseFailed: "Failed to save purchase",
  searchFailed: "Search failed", documentUploaded: "Document uploaded", uploadFailed: "Upload failed",
  address: "Address", cheque: "Cheque",
  intakeTypeLabel: "Intake type", intakeMaterial: "Material / Old Jewellery",
  intakeMelt: "Melt / Rework", intakeFinished: "Finished for Resale", intakeRestock: "Restock Existing Product",
  notSellableStockHint: "Enters Material Stock — not sellable product stock. No barcode.",
  sellableStockHint: "Exceptional: creates sellable product with auto-generated barcode.",
  addMaterialLine: "Add material line", addRestockLine: "Add from catalog",
  intakeLabel: "Intake", materialStock: "Material Stock", materialStockLot: "Material lot",
  notRetailProduct: "Not a retail product — material stock only", materialLotStatus: "Lot status",
  statusAvailable: "Available", statusConsumed: "Consumed", statusCancelled: "Cancelled",
  statusProcessed: "Processed",
  sourcePurchase: "Source purchase", viewMaterialStock: "Material stock",
  refineRework: "Refine / Rework", refineReworkTitle: "Refine / Rework Material",
  refineReworkConfirm: "Confirm Refine / Rework", sourceMaterial: "Source material",
  refineRecorded: "Refine / rework recorded", refineFailed: "Could not record refine / rework",
  selectSourceMaterial: "Select source material", searchMaterialLots: "Search purchase no., item, metal…",
  noMaterialLotsAvailable: "No available material lots", originalNetWeight: "Original net weight",
  remainingNetWeight: "Remaining", inputWeight: "Input weight (g)", outputWeight: "Output / recovered weight (g)",
  wastageWeight: "Wastage", outputPurity: "Output purity", refineSummary: "Refinement summary",
  statusPartiallyConsumed: "Partially used", lotOriginPurchase: "Purchase", lotOriginRefined: "Refined",
  resultingMaterialLot: "Resulting material lot", parentMaterialLot: "Parent material lot",
  totalMaterialConsumption: "Total material consumption", weightPerPiece: "Weight per piece",
  exceedsAvailableMaterial: "Exceeds available material", productsFromLot: "Finished products from this lot",
  purchaseReference: "Purchase reference", processingHistory: "Processing history",
  processedByLabel: "Processed by", lotNotAvailable: "This material lot is not available for processing",
  legacyIntakeFinished: "Legacy (product linked)",
  createFinishedProduct: "Create Finished Product", createFinishedProductTitle: "Create Finished Product",
  createFinishedProductConfirm: "Create Finished Product", createFinishedProductSuccess: "Finished product created",
  createFinishedProductFailed: "Could not create finished product",
  selectSourceForProduct: "Select source material", noEligibleMaterialSources: "No eligible material sources",
  availableMaterial: "Available material", finishedProductSection: "Finished product",
  intakeFinishedExceptional: "Exceptional: Buy Finished Jewellery",
  exceptionalIntakeHint: "Rare external finished-product purchase only. Normal workflow: Material Stock → Create Finished Product.",
  load: "Load", saleId: "Sale ID", originalSaleStep: "1. Original sale",
  itemToExchange: "2. Item to exchange", eligibilityStep: "3. Eligibility",
  replacementItemsStep: "4. Replacement items", summaryStep: "5. Summary",
  applyItem: "Apply", searchProductPh: "Search in-stock product by name or barcode",
  ownerException: "Owner exception — allow repeat exchange",
  confirmEligibility: "I confirm the returned item is unused / tried once only",
  evenExchange: "Even exchange", customerPays: "Customer pays", adjustmentLabel: "Adjustment (no refund)",
  saveDraft: "Save draft", confirmExchange: "Confirm exchange", selectSaleItem: "Select an original sale item",
  windowExpired: "Exchange window expired (7 days)", applyReplacement: "Apply at least one replacement item",
  draftSaved: "Exchange draft saved", confirmFailed: "Confirm failed",
  printReplacementInvoice: "Print replacement invoice", returned: "Returned", amountToCollect: "Amount to collect",
  exchangeDateLabel: "Exchange date", originalValueUsed: "Original value used",
  replacementValue: "Replacement value", confirming: "Confirming…",
  replacementItemApplied: "Replacement item applied", removeUnapplied: "Apply or remove unapplied replacement items",
  enterProductSearch: "Enter a product name or barcode", noProductsMatch: "No in-stock products matched your search",
  couldNotLoadSale: "Could not load sale", validSaleId: "Enter a valid sale ID",
  alreadyExchanged: "Already exchanged", daysRemaining: "day(s) remaining in 7-day window",
  outsideWindow: "Outside 7-day exchange window.", originalSaleDate: "Original sale date:",
  addItem: "Add item", reasonOptional: "Reason (optional)", appliedToExchange: "Applied to exchange",
  draftEditApply: "Draft — edit then Apply",
  today: "Today", noAttendanceRecords: "No attendance records", noWorkersToday: "No workers clocked in on this date",
  done: "Done", working: "Working", clockIn: "Clock In", clockOut: "Clock Out", workedHours: "worked",
  printAll: "Print All", searchBarcodePh: "Search by name, barcode, or product ID…",
  sold: "Sold", printTag: "Print Tag", qtyLabel: "Qty",
  selectAll: "Select All", clearSelection: "Clear Selection", printSelected: "Print Selected",
  printNow: "Print", stickerPageOf: "Page {current} of {total}",
  connectPrinter: "Connect Printer", disconnectPrinter: "Disconnect",
  printerConnected: "Connected", connectingPrinter: "Connecting…",
  printerStatusLabel: "Status", printerNotConnected: "Not connected",
  printerNoDeviceFound: "No compatible printer found.",
  printerUnsupported: "Printing is not available on this device.",
  printerCancelled: "Printer connection was cancelled.",
  printerPermissionDenied: "Printer permission was denied.",
  printerConnectFailed: "Unable to connect to the printer.",
  printerPrintFailed: "Printing failed. Please check the printer and try again.",
  printerPrintPending: "Printer connected. Physical tag printing via dtpweb is not enabled yet.",
  tagPrinted: "Tag printed", tagsPrinted: "{count} tags printed",
  tagPrintSection: "Print tag", sheetPrintSection: "A4 sheet stickers",
  tagPreviewHint: "Tag preview (actual size ratio)",
  exportJoshSvg: "Export SVG",
  exportJoshPdf: "Export PDF",
  exportWePrintCsv: "Export WePrint CSV",
  revenue: "Revenue", percentOfTotal: "% of total", exportExcel: "Export to Excel",
  stepCategory: "Select Category", stepPeriod: "Export Period", stepDates: "Select Month & Year",
  stepSummary: "Confirm & Download", customRange: "Custom Date Range", month: "Month",
  fromDate: "From Date", toDate: "To Date", endDateAfterStart: "End date must be after start date",
  previewSummary: "Preview Summary", salesExportReady: "Sales Export Ready",
  downloadExcel: "Download Excel File", preparing: "Preparing…", startOver: "← Start Over",
  ownerOnly: "Owner Only", hide: "Hide", show: "Show", noAuditLogs: "No audit logs yet",
  unknown: "Unknown", couldNotLoadReport: "Could not load report data…",
  todayLabel: "Today", thisMonth: "This Month", thisYear: "This Year",
  diamond: "Diamond", platinum: "Platinum", other: "Other",
  exportFailed: "Export failed", excelDownloaded: "Excel file downloaded",
  reportTabSales: "Sales Reports", reportTabInventory: "Inventory & Purchases",
  invReportProductStock: "Product Stock", invReportMaterialStock: "Material Stock",
  invReportStockMovements: "Stock Movements", invReportMaterialMovements: "Material Movements",
  invReportPurchases: "Purchases", invReportPayables: "Purchase Payables",
  invReportRefinements: "Refinements", invReportFinishedTrace: "Finished Product Trace",
  invReportExchanges: "Exchanges",
  invSummaryProducts: "Products in stock", invSummaryPieces: "Pieces in stock",
  invSummaryFinishedWeight: "Finished stock (g)", invSummaryMaterial: "Material available (g)",
  invSummaryPendingPurchases: "Pending purchase balance",
  invSummaryRecentMovements: "Recent stock movements (7d)",
  invStockMovementsGramHint: "Quantity columns are in pieces (pcs). Gram columns use the product's current weight per piece — not a historical snapshot.",
  invCol_sr_no: "Sr. No.", invCol_system_id: "System ID", invCol_product_code: "Product code / barcode",
  invCol_material_lot_code: "Material lot", invCol_movement_ref: "Movement ref.",
  invCol_id: "System ID", invCol_name: "Name", invCol_barcode: "Barcode", invCol_created_at: "Date & time",
  invCol_movement_type: "Movement type", invCol_reference: "Reference", invCol_product_name: "Product",
  invCol_material_name: "Material", invCol_purchase_reference: "Purchase bill", invCol_quantity: "Qty (pcs)",
  invCol_total_weight: "Total weight (g)", invCol_metal_type: "Metal", invCol_purity: "Purity", invCol_status: "Status",
  invCol_category: "Category", invCol_item_type_key: "Item type", invCol_user_name: "User", invCol_reason: "Reason",
  invCol_purchase_id: "Purchase ID", invCol_purchase_date: "Purchase date", invCol_seller_source: "Supplier",
  invCol_remaining_weight: "Remaining (g)", invCol_original_weight: "Original (g)", invCol_weight_delta: "Weight change (g)",
  invCol_pcs_delta: "Pcs change",
  invCol_quantity_delta: "Qty change (pcs)", invCol_quantity_before: "Qty before (pcs)", invCol_quantity_after: "Qty after (pcs)",
  invCol_weight_per_piece: "Weight/pc (g)", invCol_movement_weight_grams: "Est. weight change (g)",
  invCol_display_code: "Display code", invCol_purchase_number: "Purchase no.", invCol_lot_code: "Lot code",
  productBarcodeLabel: "Barcode / product code", systemIdFootnote: "Internal system ID (not shown on labels)",
  materialLotRefLabel: "Material lot", movementRefLabel: "Movement reference",
  invMovementTypeFilter: "Movement type", invApplyFilters: "Apply filters", invRows: "rows",
  invReconciliationTitle: "Reconciliation warnings", invReconciliationHint: "Operational quantity/weight should match ledger history. Discrepancies are shown for review only.",
  invReconciliationProducts: "Product quantity mismatches", invReconciliationMaterial: "Material weight mismatches",
  yes: "Yes", no: "No",
  openingStockTitle: "Opening Stock", openingStockAction: "Opening Stock", stockAdjustmentTitle: "Stock Adjustment", stockAdjustmentAction: "Adjust Stock",
  openingQuantity: "Opening quantity (pieces)", currentQuantity: "Current quantity",
  effectiveDate: "Effective date", systemQuantity: "System quantity", physicalCount: "Physical count", difference: "Difference",
  reason: "Reason",
  openingStockSuccess: "Opening stock recorded", openingStockFailed: "Could not record opening stock",
  stockAdjustSuccess: "Stock adjusted", stockAdjustFailed: "Could not adjust stock",
  openingQtyRequired: "Enter opening quantity", openingReasonRequired: "Reason required (min 3 characters)",
  physicalCountRequired: "Enter physical count", adjustReasonRequired: "Reason required (min 3 characters)",
  adjustNoChange: "Physical count matches system — no adjustment needed",
  confirmOpeningStock: "Confirm opening stock", confirmStockAdjustment: "Confirm adjustment",
  openingStockConfirmHint: "Adding {qty} pieces ({total}g total) as opening stock.",
  openingStockNotEligibleMaterial: "This product was created from material and cannot receive opening stock.",
  productMasterQtyZeroHint: "New products start at zero quantity. Add physical stock separately via Opening Stock (management).",
  productAvailableView: "Available", productSoldOutView: "Sold out",
  catalogProductCount: "products", catalogProductCountOne: "product", catalogPieceCount: "pieces", catalogPieceCountOne: "piece", catalogCountLegend: "Products · pieces",
  huidPieceQuantity: "A HUID piece is one item. Quantity must be 1.",
  barcodeHuidList: "HUID products", barcodeNonHuidList: "Non-HUID products", barcodeSoldOutList: "Sold out",
  barcodeViewPreview: "View barcode",
  barcodeSelectedCount: "{count} selected",
  trackingMode: "Inventory tracking",
  trackingLabeled: "Labeled piece",
  trackingQuantity: "Quantity tracked",
  trackingDesign: "Design with colours",
  variantColour: "Colour",
  variantWeightOptional: "Weight if different",
  addColour: "Add colour",
  removeColour: "Remove",
  trackingDesignHint: "Enter a quantity for each colour. The design itself is not sold.",
  trackingQuantityHint: "Enter how many pieces are in stock. No individual label is required.",
  designCombinedQty: "Combined from colours",
  addColourTitle: "Add a colour",
  colourQty: "Pieces",
  colourAdded: "Colour added",
  colourAddFailed: "Could not add this colour",
  saveColour: "Save colour",
  colourSaved: "Colour updated",
  colourSaveFailed: "Could not update this colour",
  deactivateColour: "Deactivate",
  reactivateColour: "Reactivate",
  colourDeactivated: "Colour deactivated",
  colourReactivated: "Colour reactivated",
  variantInactiveBadge: "Inactive",
  variantInactiveSale: "This colour is not available for new sales",
  adjustVariantStock: "Adjust stock",
  designNotSoldHint: "This design is not sold. Stock stays on each colour.",
  materialOpeningTitle: "Opening Material", materialOpeningAction: "Opening Material",
  materialOpeningHint: "Record material that existed before system tracking. No purchase is created.",
  materialOpeningSuccess: "Opening material recorded", materialOpeningFailed: "Could not record opening material",
  materialAdjustmentTitle: "Material Adjustment", materialAdjustmentAction: "Adjust Weight",
  materialAdjustSuccess: "Material adjusted", materialAdjustFailed: "Could not adjust material",
  openingWeightGrams: "Opening weight (grams)", physicalWeightGrams: "Physical weight (grams)",
  systemWeight: "System weight", physicalWeightRequired: "Enter physical weight",
  materialName: "Material name", materialNameRequired: "Material name required", openingWeightRequired: "Opening weight required",
  confirmMaterialOpening: "Confirm opening material", confirmMaterialAdjustment: "Confirm material adjustment",
  lotOriginOpening: "Opening",
  saleRecorded: "Sale Recorded!", itemsLabel: "Items", printGstInvoice: "Print GST Invoice",
  hidePreview: "Hide Preview", showPreview: "Show Invoice Preview",
  viewSaleDetails: "View Sale Details", backToSales: "Back to Sales",
  outOfStock: "Out of stock", insufficientStock: "Insufficient stock",
  saleAddProductTitle: "Add Product to Bill",
  saleAddStockTitle: "Add Stock for Bill",
  saleAddProductStockQty: "Physical quantity (pieces)",
  saleAddProductStockHint: "Recorded as opening stock when eligible, otherwise as a stock adjustment by a manager.",
  saleAddProductCreateAndAdd: "Create & Add to Bill",
  saleAddStockForBill: "Add Stock & Add to Bill",
  saleAddProductFromBill: "Add New Product",
  saleAddStockBtn: "Add Stock",
  saleStockManagerRequired: "Only owner or manager can add stock during billing. Ask a manager to continue.",
  saleProductAddedToBill: "Product added to bill",
  saleAddProductQtyRequired: "Enter a positive piece quantity",
  saleAddToBillTitle: "Customised product",
  saleAddToBillSubmit: "Add customised product",
  saleAddToBillHint: "Creates a custom order and bill line. Does not add shop inventory or appear on Products.",
  saleAddToBillShort: "Customised product",
  saleCreateInventoryProductShort: "Inventory",
  saleCustomisedProductTitle: "Customised product",
  saleCustomisedProductSubmit: "Add to bill",
  saleCustomisedProductHint: "Registers a custom order for this customer, then adds a bill-only line (no stock ledger).",
  saleCustomisedProductFulfilHint: "Adds a bill-only line for the custom order being fulfilled (no new order, no stock ledger).",
  saleCustomisedProductShort: "Customised",
  saleCustomisedProductAdded: "Custom order line added to bill",
  customOrderSelectCustomerFirst: "Select a customer before adding a customised product.",
  customProductPhoto: "Add product photo",
  customProductPhotoSaved: "Photo saved on product",
  customProductPhotoAttachFailed: "Photo uploaded but could not be linked to this product. Try again.",
  customOrders: "Custom orders",
  customOrderNew: "New custom order",
  customOrderStatusRequested: "Requested",
  customOrderStatusInProgress: "In progress",
  customOrderStatusReady: "Ready",
  customOrderStatusBillDraft: "Bill draft",
  customOrderStatusFulfilled: "Fulfilled",
  customOrderStatusCancelled: "Cancelled",
  customOrderAgreedPrice: "Agreed price",
  customOrderCancelledImmutableHint: "Cancelled orders cannot be edited. Create a new order with the same details if needed. The cancelled order stays for history.",
  customOrderCreateFromDetails: "Create new order from details",
  exportAllCustomOrders: "All custom orders",
  exportSpecificDay: "Specific day",
  exportMonthlyReport: "Monthly report",
  exportYearlyReport: "Yearly report",
  customOrderFulfilSale: "Create sale / bill",
  customOrderFulfillingBanner: "Fulfilling custom order — add line items and totals as usual. Customer is fixed for this order.",
  customOrderStatusFulfilmentReview: "Fulfilment review",
  customOrderStatusReadyForRebill: "Ready for rebill",
  customOrderVoidedFulfilmentHint: "The linked sale was voided. Original bill and order history are kept. A manager must approve before a replacement bill can be created.",
  customOrderApproveRebill: "Approve replacement bill",
  customOrderCreateReplacementSale: "Create replacement sale",
  customOrderOriginalVoidedSale: "Original voided sale",
  customOrderReplacementSale: "Replacement sale",
  customOrderReplacementVoidedSale: "Replacement voided sale",
  saleAvailableProducts: "Available Products",
  saleSearchProductsPh: "Search product / barcode / ID",
  saleSearchByNamePh: "Search product by name…",
  saleSearchByNameHint: "Search by product name to find an item.",
  salePcsAvailable: "pcs available",
  adjustReasonPlaceholder: "e.g. New stock received or physical count correction",
  adjustReasonFieldRequired: "Reason is required",
  adjustReasonFieldTooShort: "Reason must be at least 3 characters",
  productLoadFailed: "Could not load product",
  retryLoad: "Try again",
  cancelEdit: "Cancel",
  metalRateLabel: "Metal Rate (₹/g)", applyToAllItems: "applies to all items",
  fixedLabel: "₹ Fixed", percentLabel: "% Percent", selectStaff: "Select Staff Member",
  worker: "Worker", changeLabel: "Change", paymentDetails: "Payment Details",
  paymentMethodLabel: "Payment Method", saleNotes: "Notes", outLabel: "Out",
  paymentRecorded: "Payment recorded", paymentFailed: "Failed to record payment",
  allowPopupsPrint: "Allow popups to print, or use browser print from sale completion screen",
  voidSale: "Void Sale", voidSaleTitle: "Void this sale?",
  voidSaleConfirm: "This will mark the sale as VOIDED and restore sold stock. The original invoice and payment history will be preserved.",
  voidSaleReason: "Reason for void", voidSaleReasonPh: "Describe the billing mistake…",
  voidSaleSuccess: "Sale voided and stock restored", voidSaleFailed: "Could not void sale",
  voided: "Voided", voidedAt: "Voided at", voidedBy: "Voided by", voidReason: "Void reason",
  invoiceNoLabel: "Invoice no.",
  catChains: "Chain", catEarrings: "Earrings", catPendants: "Pendant", catRings: "Ring",
  catBangles: "Bangles", catNecklaces: "Necklace",
  catLucky: "Lucky", catBracelet: "Bracelet", catMala: "Mala", catTops: "Tops",
  catMangalsutra: "Mangalsutra", catBali: "Bali", catJhumka: "Jhumka", catKada: "Kada",
  catPayal: "Payal", catToeRing: "Toe Ring", catRudraksha: "Rudraksha", catAnklet: "Anklet",
  catBrooch: "Brooch", catOtherJewellery: "Other Jewellery",
  failed: "Failed", loadBtn: "Load", rateLabel: "Rate", supplierLabel: "Seller / Source",
  itemsLabel2: "Items", paidLabel: "Paid", payments: "Payments", addPayment: "Add",
  optionalNotes: "Notes (optional)", viewAttachedDoc: "View attached document", even: "Even",
  lineItemNameOverride: "Line item name override",
  eligibilityCheckbox: "I confirm the returned item is unused / tried once only and eligible for exchange.",
  originalValueEditable: "Original / exchange value (editable)",
  exchangeConfirmedMsg: "Exchange confirmed",
  metalValueLabel: "Metal value",
  makingChargeAmtLabel: "Making charge",
  taxableValueLabel: "Taxable value",
  makingChargePctLabel: "Making charge %",
  welcomeTitle: "Welcome",
  noStaffYet: "No staff yet", tapToAddStaff: "Tap + to add a worker or manager",
  profileTab: "Profile", idProofsTab: "ID Proofs",
  statusLabel: "Status", roleLabel: "Role", profileSaved: "Profile saved", failedSaveChanges: "Failed to save changes",
  documentRemoved: "Document removed", failedRemoveDocument: "Failed to remove document",
  staffFieldsRequired: "Name, mobile and PIN are required",
  managerAdded: "Manager added", workerAdded: "Worker added", failedAddStaff: "Failed to add staff member",
  staffRemoved: "Staff member removed", failedRemoveStaff: "Failed to remove staff member",
  joiningDateLabel: "Joining Date", internalNotesPh: "Internal notes (optional)",
  cancelPinReset: "Cancel PIN Reset", resetLoginPin: "Reset Login PIN",
  newPinPh6: "New PIN (4–6 digits)", pinUpdateOnSave: "PIN will update on Save",
  uploadIdDocument: "Upload ID Document", chooseFileUpload: "Choose File & Upload",
  docUploadHint: "Supports JPG, PNG, PDF · Max 20 MB",
  noDocumentsYet: "No documents uploaded yet", saveChanges: "Save Changes",
  removeStaffMember: "Remove Staff Member", removeStaffConfirm: "Remove Staff Member?",
  removeStaffWarning: "This permanently deletes their account and all documents. Consider setting status to Inactive instead.",
  removing: "Removing…",
  docAadhaar: "Aadhaar Card", docPan: "PAN Card", docDrivingLicence: "Driving Licence",
  docPassport: "Passport", docOther: "Other ID Proof",
  emailOptionalPh: "Email (optional)", addressOptionalPh: "Address (optional)",
  loginPinPh6: "Login PIN (4–6 digits) *",
  fullNameRequiredPh: "Full Name *", mobileRequiredPh: "Mobile Number *",
  activeStatus: "Active", inactiveStatus: "Inactive", inactiveBadge: "Inactive",
  roleShortMgr: "Mgr", roleShortWorker: "Worker", emailLabel: "Email",
  todaysAttendance: "Today's Attendance", updateClockIn: "Update In", updateClockOut: "Update Out",
  enterPinConfirm: "Enter your PIN to confirm", currentTimeCannotChange: "Current time — cannot be changed",
  staffAttendance: "Staff Attendance", barcodeManagement: "Barcode Management",
  staffAttendanceDesc: "View worker clock-in / clock-out records",
  barcodeManagementDesc: "Generate, print & reprint product barcode tags",
  welcomeBack: "Welcome back", managerBadge: "Manager",
  myAttendance: "My Attendance", staffToday: "Staff Today", notIn: "Not in",
  photoUploaded: "Photo uploaded", photoUploadFailedFormat: "Photo upload failed — check file size and format",
  photoOptimizing: "optimizing",
  fillRequiredFields: "Please fill all required fields",
  qtyZeroOrGreater: "Quantity must be zero or greater",
  netWeightRequired: "Net weight must be greater than zero",
  productAdded: "Product added", productAddedBarcode: "Barcode: {barcode}",
  failedAddProduct: "Failed to add product", editPurities: "Edit Purities",
  doneEditingPurities: "Done", autoBarcodePh: "Auto-generated if empty",
  barcodeAssigned: "Barcode assigned", failedAssignBarcode: "Failed to assign barcode",
  productUpdated: "Product updated", failedUpdateProduct: "Failed to update product",
  productDeleted: "Product deleted", failedDeleteProduct: "Failed to delete",
  editProduct: "Edit Product",
  editingProduct: "Editing {name}",
  stockQuantityReadOnlyHelp: "Stock quantity is changed through sales, purchases, exchanges, finished-product creation, or authorized inventory adjustments.",
  productQuantityInvalid: "Quantity must be a whole number (0 or greater).",
  makingChargeLabel: "Making Charge",
  salesHistory: "Sales History", saleRef: "Sale #{id}", productIdLabel: "Product ID",
  assignBarcode: "Assign Barcode", searchByNameBarcode: "Search by name, barcode, or display code…",
  outShort: "Out",
  purityMismatchWarning: "Please correct the metal type or purity before saving.",
  correctMetalPurity: "Metal type and purity do not match",
  sectionItem: "Item", sectionMetal: "Metal", sectionPurity: "Purity", sectionWeight: "Weight",
  sectionPricing: "Pricing", sectionInventory: "Inventory",
  goldPurityHint: "Select karat or fineness for gold.",
  silverPurityHint: "Select silver fineness, e.g. 925.",
  metalLabel: "Metal",
  enterPin4: "Enter a 4-digit PIN", customerLoginCreated: "Customer login created",
  failedCreateLogin: "Failed to create login", nameRequired: "Name is required",
  contactUpdated: "Contact updated", customerLogin: "Customer Login",
  linkedLoginAccount: "Linked login account (user #{id})",
  createLogin: "Create Login", creatingLogin: "Creating…",
  pin4Placeholder: "4-digit PIN", nameMobileRequired: "Name and mobile are required",
  customerAdded: "Customer added", failedAddCustomer: "Failed to add customer",
  syncCustomersFromBills: "Sync customers from bill records",
  whatsappBroadcast: "WhatsApp Broadcast",
  billDeleted: "Bill deleted", failedDeleteBill: "Failed to delete",
  couldNotLoadPreview: "Could not load file preview",
  pdfAttachedSuccess: "PDF attached successfully", failedAttachPdf: "Failed to attach PDF",
  failedShareLink: "Failed to generate share link", billCopied: "Bill details copied to clipboard",
  failedCopy: "Failed to copy", noPdfFiles: "No PDF files found",
  onlyPdfSupported: "Only PDF files are supported.",
  relinkFailed: "Re-link failed",
  relinkConfirmTitle: "Re-link scanned bills?",
  relinkConfirmBody: "This attaches unmatched scans only when the filename uniquely matches one open record. Existing linked scans are left unchanged.",
  relinkConfirmAction: "Confirm",
  smartMatchingTitle: "How smart matching works",
  matchingByLabel: "Matching is done by:",
  sellerNameRequired: "Seller name and mobile are required",
  netPayableRequired: "Net payable amount is required",
  purchaseBillSaved: "Purchase bill saved", failedSavePurchaseBill: "Failed to save purchase bill",
  idProofUploaded: "ID proof uploaded", idProofUploadFailed: "ID proof upload failed",
  fullNameSellerPh: "Full name of seller", streetAreaPh: "Street / area",
  cityPh: "City", ratePerGramPh: "Rate per gram",
  autoCalculatedPh: "Auto-calculated", totalPayablePh: "Total amount to pay",
  purchaseRemarksPh: "Any additional remarks about this purchase...",
  recordPurchaseBill: "Record Purchase Bill", sellerDetails: "Seller Details",
  itemDetails: "Item Details",
  validNetWeightRequired: "Enter a valid net weight greater than zero.",
  noCustomersFor: "No customers found for \"{query}\"",
  tapUploadPhoto: "Tap to take or upload photo",
  chooseFromGallery: "Gallery",
  takePhoto: "Camera",
  useThisPhoto: "Use photo",
  retakePhoto: "Retake",
  chooseAgain: "Choose again",
  cameraFallbackHint: "If the camera does not open, choose Gallery.",
  capturePhoto: "Capture photo",
  cameraStarting: "Starting camera…",
  cameraPermissionDenied: "Camera permission denied. Allow camera access in browser settings, or use Gallery.",
  cameraUnavailable: "No camera is available on this device. Use Gallery to pick a photo.",
  cameraUnsupported: "This browser cannot open a live camera. Use Gallery to pick a photo.",
  customOrderScreenshot: "Design Reference",
  customOrderDesignReference: "Design Reference",
  customOrderNoPhoto: "No photo attached to this order",
  customOrderHandoverPhotoKept: "Sale handover photo is kept separately and was not changed.",
  customOrderPhotoNeedsProduct: "Link this order to a product before adding a photo.",

  grossWtField: "Gross wt (g)", netWtField: "Net wt (g)", makingChargeField: "Making Charge",
  pricingModeLabel: "Pricing", pricingMetalPlusMaking: "Metal rate + making charge", pricingFixedDesign: "Fixed design price",
  designPriceLabel: "Design price", designPriceHint: "Selling price per piece, before GST. This is not a making charge.",
  designPriceLine: "Design price", pricingSharedHint: "Every colour uses this price.",
  designMetalMakingHint: "Colours are billed like normal jewellery: metal weight × today's rate, plus this making charge, then GST.",
  restoreMetalMaking: "Switch to metal rate + making charge",
  legacyFixedDesignNotice: "This design still has a saved fixed price from earlier. New sales use that fixed price until you switch it back.",
  multiPieceToggle: "Add multiple pieces with the same name",
  multiPieceHint: "Enter shared details once. Each piece keeps its own weight, HUID and barcode.",
  multiPieceHuidRequired: "Each piece needs its own HUID",
  duplicateHuidInForm: "The same HUID appears twice — each piece must be unique",
  multiPieceCreated: "Added {count} pieces",
  pieceLabel: "Piece {n}",
  addPiece: "Add another piece",
  removePiece: "Remove piece",
  setAsPrimaryPhoto: "Set as primary",
  primaryPhotoBadge: "Primary",
  removePhoto: "Remove photo",
  photoRemoved: "Photo removed",
  primaryPhotoUpdated: "Primary photo updated",
  scannedProductPhoto: "Scanned item",
  selectWorkerTitle: "Select Staff Member",
  scanBarcodePh: "Scan or type barcode…", searchProductNamePh: "Search product name…",
  searchProductIdPh: "Enter product ID…", newSaleTitle: "New Sale", addItemsBelow: "Add items below",
  findProduct: "Find Product", searchModeBarcode: "Barcode", searchModeName: "Name", searchModeId: "ID",
  cameraScan: "Camera Scan", scannerReadyLabel: "Scanner Ready", usbBtScanner: "USB/BT Scanner",
  scanReadyPh: "Ready — scan now…",
  addAnotherProduct: "Add Another Product / Item", billedBy: "Billed By", billedByRequired: "Select staff member…",
  billPhoto: "Bill Photo", billPhotoOptional: "(optional)", photoSavedToBills: "Photo saved to bills",
  paidFullAmount: "Paid Full Amount", advancePaidLabel: "Advance Paid (₹)", remainingLabel: "Remaining",
  gstBreakdown: "GST @ 3% (1.5% CGST + 1.5% SGST)", itemTotalInclGst: "Item Total (incl. GST)",
  metalCalc: "Metal", stoneWastage: "Stone/Wastage", notCharged: "not charged", makingLabel: "Making",
  pleaseFillIn: "Please fill in:", noProductForBarcode: "No product found for:", scanCodeInvalid: "Unrecognized product code — scan an approved MLJ QR tag",
  failedRecordSale: "Failed to record sale", itemsCountSuffix: "item(s)",
  browseAddCustomer: "Browse all / Add new customer", addNewCustomerShort: "Add new customer",
  availShort: "avail", gstPercentLabel: "GST (3%)", metalRateExample: "e.g. 6000",
  cardPayment: "Card", mixedPayment: "Mixed", bankPayment: "Bank",
};

const gu: Translations = {
  home: "હોમ", products: "ઉત્પાદન", sales: "વેચાણ", customers: "ગ્રાહક", bills: "બિલ",
  workers: "સ્ટાફ", profile: "પ્રોફાઇલ", purchases: "ખરીદી",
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
  scanFile: "સ્કેન ફાઇલ", scanFileMissing: "એક્સેલ ફાઇલનામ આ બિલ પર હજુ સંગ્રહાયું નથી",
  scanDocument: "સ્કેન દસ્તાવેજ", scanDocumentUploaded: "અપલોડ થયેલ", scanDocumentMissing: "અપલોડ નથી",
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
  addProduct: "ઉત્પાદન ઉમેરો", newSale: "નવું વેચાણ", createBill: "બિલ બનાવો", viewProducts: "ઉત્પાદન જુઓ",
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
  allSales: "બધા", pending: "બાકી", partial: "આંશિક ચુકવણી", paid: "ચૂકવ્યું", completed: "ચૂકવ્યું",
  noProductsYet: "હજૂ કોઈ ઉત્પાદન નથી", addFirstProduct: "+ દબાવો", searchProducts: "ઉત્પાદન શોધો…",
  language: "ભાષા",
  category: "શ્રેણી", categoryNotListed: "સાચવતા પહેલા યાદીમાંથી શ્રેણી પસંદ કરો.", productName: "ઉત્પાદનનું નામ", weightG: "વજન (ગ્રા.)", photos: "ફોટા",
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
  tapMicSpeak: "બોલવા માટે માઇક દબાવો", recordingSale: "વેચાણ નોંધી રહ્યા…",
  voiceNotSupported: "આ ડિવાઇસ પર વૉઇસ ઇનપુટ ઉપલબ્ધ નથી",
  voiceSelectFieldFirst: "પહેલા ટેક્સ્ટ ફીલ્ડ પસંદ કરો, પછી માઇક વાપરો.",
  speechLanguageLabel: "ભાષણ ભાષા",
  stopListening: "સાંભળવું બંધ કરો",
  selectCustomerProduct: "ઉત્પાદન અને ગ્રાહક પસંદ કરો અને ભાવ ગણો",
  searchCustomerTitle: "ગ્રાહક પસંદ કરો",
  exchanges: "એક્સચેન્જ", reports: "રિપોર્ટ", navMore: "વધુ",
  itemType: "વસ્તુ પ્રકાર", searchItemType: "વસ્તુ પ્રકાર શોધો…", customItemName: "કસ્ટમ વસ્તુ નામ",
  customItemPlaceholder: "નામ મેન્યુઅલી દાખલ કરો…",
  useCustomItem: "કસ્ટમ વસ્તુ વાપરો", customItemNameHint: "આ ખરીદી લાઇન માટે વૈકલ્પિક નોંધ — માસ્ટર વસ્તુ પ્રકાર બદલાતો નથી.",
  itemNameOverride: "બિલ વસ્તુ નામ", itemNameOverrideHint: "વૈકલ્પિક — ફક્ત આ બિલ માટે",
  huidField: "HUID", huidFieldPlaceholder: "વૈકલ્પિક હોલમાર્ક ID",
  huidFieldHint: "વૈકલ્પિક — આ બિલ અને પ્રોડક્ટ/ટેગ માટે સેવ થશે",
  cityField: "શહેર",
  customOrderLinkExistingSale: "મોજૂદ બિલ લિંક કરો",
  customOrderLinkSaleHint: "ચોક્કસ વેચાણ/બિલ નંબર લખો. સમાન વર્ણનથી અનુમાન ન કરો.",
  customOrderSaleIdPlaceholder: "વેચાણ ID",
  customOrderLinkSaleButton: "બિલ આ ઓર્ડર સાથે લિંક કરો",
  customOrderLinkSaleSuccess: "બિલ કસ્ટમ ઓર્ડર સાથે લિંક થયું",
  customOrderLinkSaleFailed: "બિલ લિંક થઈ શક્યું નહીં",
  noExchangesYet: "હજૂ કોઈ એક્સચેન્જ નથી", replacement: "બદલી", confirmed: "પુષ્ટિ", draft: "ડ્રાફ્ટ",
  newExchange: "નવું એક્સચેન્જ", exchangeDetails: "એક્સચેન્જ વિગત",
  reportsTitle: "રિપોર્ટ", exportReport: "નિકાસ", auditLog: "ઑડિટ લોગ", allMetals: "બધા ધાતુ",
  goldMetal: "સોનું", silverMetal: "ચાંદી", daily: "દૈનિક", monthly: "માસિક", yearly: "વાર્ષિક",
  billsCount: "બિલ", totalWeight: "વજન", loadFailed: "ડેટા લોડ ન થયો",
  attendance: "હાજરી", markAttendance: "હાજરી નોંધો", present: "હાજર", absent: "ગેરહાજર",
  recorded: "નોંધાયેલ", notRecorded: "નોંધાયેલ નથી", archivedStaff: "આર્કાઇવ સ્ટાફ", customerGstin: "ગ્રાહક GSTIN",
  barcodes: "બારકોડ", scanBarcode: "બારકોડ સ્કેન",
  pageNotFound: "પાનું મળ્યું નથી", goHome: "હોમ પર જાઓ",
  newPurchase: "નવી ખરીદી", supplier: "વિક્રેતા / સ્ત્રોત", supplierNamePh: "વિક્રેતા / સ્ત્રોત નામ *",
  itemsSection: "વસ્તુઓ", paymentSection: "ચુકવણી", savePurchase: "ખરીદી સાચવો",
  recordPurchase: "ખરીદી નોંધો", searchSupplierPh: "વિક્રેતા, ખરીદી નં., સપ્લાયર બિલ…",
  searchProductRestock: "રિસ્ટોક માટે ઉત્પાદન શોધો…", newProductLine: "નવી ઉત્પાદન લાઇન",
  newProduct: "નવું ઉત્પાદન", attachPurchaseBill: "બિલ/ફોટો જોડો (વૈકલ્પિક)",
  attachBillOptional: "આધાર દસ્તાવેજ માત્ર — વ્યક્તિગત વિક્રેતા માટે જરૂરી નથી.",
  purchaseAdjustment: "ખરીદી સમાયોજન", purchaseAdjustmentHint: "આ લાઇન માટે વૈકલ્પિક સમાયોજન રકમ (વેચાણનો મેકિંગ ચાર્જ નહીં).",
  purchaseGstZero: "GST નથી", purchaseGstOptional: "ખરીદી GST (%)",
  barcodeAutoHint: "સાચવતી વખતે બારકોડ આપમેળે બને છે.",
  documentAttached: "દસ્તાવેજ જોડાયો ✓", billNoAuto: "સપ્લાયર બિલ નં. (વૈકલ્પિક)", purchaseDetails: "ખરીદી વિગત",
  supplierBillNumber: "સપ્લાયર બિલ નંબર",
  supplierBillOptionalPh: "સપ્લાયર બિલ નં. (વૈકલ્પિક)",
  purchaseNumberInternal: "ખરીદી નં.",
  purchaseNumberAssignedOnSave: "સાચવતી વખતે આપમેળે આપવામાં આવે (PUR-009, PUR-010, …).",
  notProvided: "આપેલ નથી",
  viewDocument: "જોડાયેલ દસ્તાવેજ જુઓ", amountPaidLabel: "ચૂકવેલ રકમ", fixedCharge: "નિશ્ચિત ચાર્જ",
  percentCharge: "% ચાર્જ", lineTotal: "લાઇન કુલ", purchaseRate: "ખરીદી દર/ગ્રા *",
  grossWt: "કુલ વજન (ગ્રા)", netWt: "શુદ્ધ વજન (ગ્રા)",
  grossWtPerPiece: "કુલ વજન / નંગ", netWtPerPiece: "નેટ વજન / નંગ",
  pcs: "pcs", pcSingular: "pc", weightTotalLabel: "કુલ", gold: "સોનું", silver: "ચાંદી",
  subtotalLabel: "પેટા કુલ", gstPercent: "ખરીદી GST", totalLabel: "કુલ", supplierRequired: "વિક્રેતા / સ્ત્રોત નામ જરૂરી",
  addOneItem: "ઓછામાં ઓછી એક વસ્તુ ઉમેરો", weightRateRequired: "બધી વસ્તુ માટે વજન અને દર દાખલ કરો",
  purchaseRecorded: "ખરીદી નોંધાઈ", savePurchaseFailed: "ખરીદી સાચવવામાં નિષ્ફળ",
  searchFailed: "શોધ નિષ્ફળ", documentUploaded: "દસ્તાવેજ અપલોડ", uploadFailed: "અપલોડ નિષ્ફળ",
  address: "સરનામું", cheque: "ચેક",
  intakeTypeLabel: "પ્રવેશ પ્રકાર", intakeMaterial: "સામગ્રી / જૂના દાગીના",
  intakeMelt: "ઓગળવું / રીવર્ક", intakeFinished: "વેચાણ માટે તૈયાર", intakeRestock: "હાલના ઉત્પાદનમાં ઉમેરો",
  notSellableStockHint: "સામગ્રી સ્ટોકમાં જાય — વેચાણ ઉત્પાદન નહીં. બારકોડ નહીં.",
  sellableStockHint: "અપવાદ: વેચાણ ઉત્પાદન + આપમેળે બારકોડ.",
  addMaterialLine: "સામગ્રી લાઇન ઉમેરો", addRestockLine: "કેટલોગમાંથી ઉમેરો",
  intakeLabel: "પ્રવેશ", materialStock: "સામગ્રી સ્ટોક", materialStockLot: "સામગ્રી લોટ",
  notRetailProduct: "રિટેલ ઉત્પાદન નહીં — ફક્ત સામગ્રી સ્ટોક", materialLotStatus: "લોટ સ્થિતિ",
  statusAvailable: "ઉપલબ્ધ", statusConsumed: "વપરાયેલ", statusCancelled: "રદ",
  statusProcessed: "પ્રક્રિયા થઈ",
  sourcePurchase: "સ્ત્રોત ખરીદી", viewMaterialStock: "સામગ્રી સ્ટોક",
  refineRework: "રિફાઇન / રીવર્ક", refineReworkTitle: "સામગ્રી રિફાઇન / રીવર્ક",
  refineReworkConfirm: "રિફાઇન / રીવર્ક ખાતરી કરો", sourceMaterial: "સ્ત્રોત સામગ્રી",
  refineRecorded: "રિફાઇન / રીવર્ક નોંધાયું", refineFailed: "રિફાઇન / રીવર્ક નોંધાઈ શક્યું નહીં",
  selectSourceMaterial: "સ્ત્રોત સામગ્રી પસંદ કરો", searchMaterialLots: "ખરીદી નં., વસ્તુ, ધાતુ શોધો…",
  noMaterialLotsAvailable: "કોઈ ઉપલબ્ધ સામગ્રી લોટ નથી", originalNetWeight: "મૂળ શુદ્ધ વજન",
  remainingNetWeight: "બાકી", inputWeight: "ઇનપુટ વજન (g)", outputWeight: "આઉટપુટ / પુનઃપ્રાપ્ત વજન (g)",
  wastageWeight: "બગાડ", outputPurity: "આઉટપુટ શુદ્ધતા", refineSummary: "રિફાઇન સારાંશ",
  statusPartiallyConsumed: "આંશિક ઉપયોગ", lotOriginPurchase: "ખરીદી", lotOriginRefined: "રિફાઇન",
  resultingMaterialLot: "પરિણામી સામગ્રી લોટ", parentMaterialLot: "પેરેન્ટ સામગ્રી લોટ",
  totalMaterialConsumption: "કુલ સામગ્રી વપરાશ", weightPerPiece: "પ્રતિ નંગ વજન",
  exceedsAvailableMaterial: "ઉપલબ્ધ સામગ્રી કરતાં વધુ", productsFromLot: "આ લોટમાંથી તૈયાર ઉત્પાદનો",
  purchaseReference: "ખરીદી સંદર્ભ", processingHistory: "પ્રક્રિયા ઇતિહાસ",
  processedByLabel: "પ્રક્રિયા કરનાર", lotNotAvailable: "આ લોટ પ્રક્રિયા માટે ઉપલબ્ધ નથી",
  legacyIntakeFinished: "જૂનું (ઉત્પાદન લિંક)",
  createFinishedProduct: "તૈયાર ઉત્પાદન બનાવો", createFinishedProductTitle: "તૈયાર ઉત્પાદન બનાવો",
  createFinishedProductConfirm: "તૈયાર ઉત્પાદન બનાવો", createFinishedProductSuccess: "તૈયાર ઉત્પાદન બન્યું",
  createFinishedProductFailed: "તૈયાર ઉત્પાદન બનાવી શકાયું નહીં",
  selectSourceForProduct: "સ્ત્રોત સામગ્રી પસંદ કરો", noEligibleMaterialSources: "કોઈ યોગ્ય સ્ત્રોત સામગ્રી નથી",
  availableMaterial: "ઉપલબ્ધ સામગ્રી", finishedProductSection: "તૈયાર ઉત્પાદન",
  intakeFinishedExceptional: "અપવાદ: તૈયાર દાગીના ખરીદો",
  exceptionalIntakeHint: "દુર્લભ બાહ્ય ખરીદી માટે. સામાન્ય: સામગ્રી સ્ટોક → તૈયાર ઉત્પાદન બનાવો.",
  load: "લોડ", saleId: "વેચાણ ID", originalSaleStep: "1. મૂળ વેચાણ",
  itemToExchange: "2. એક્સચેન્જ વસ્તુ", eligibilityStep: "3. પાત્રતા",
  replacementItemsStep: "4. બદલી વસ્તુઓ", summaryStep: "5. સારાંશ",
  applyItem: "લાગુ કરો", searchProductPh: "નામ અથવા બારકોડથી ઉત્પાદન શોધો",
  ownerException: "માલિક અપવાદ — પુનરાવર્તન એક્સચેન્જ",
  confirmEligibility: "પરત વસ્તુ ન વપરાયેલ / ફક્ત એક વાર અજમાયેલ હોવાની પુષ્ટિ",
  evenExchange: "સમાન એક્સચેન્જ", customerPays: "ગ્રાહક ચૂકવે", adjustmentLabel: "સમાયોજન (રિફંડ નહીં)",
  saveDraft: "ડ્રાફ્ટ સાચવો", confirmExchange: "એક્સચેન્જ પુષ્ટિ", selectSaleItem: "મૂળ વેચાણ વસ્તુ પસંદ કરો",
  windowExpired: "એક્સચેન્જ વિન્ડો સમાપ્ત (7 દિવસ)", applyReplacement: "ઓછામાં ઓછી એક બદલી વસ્તુ લાગુ કરો",
  draftSaved: "એક્સચેન્જ ડ્રાફ્ટ સાચવ્યો", confirmFailed: "પુષ્ટિ નિષ્ફળ",
  printReplacementInvoice: "બદલી ઇન્વોઇસ પ્રિન્ટ", returned: "પરત", amountToCollect: "વસૂલ રકમ",
  exchangeDateLabel: "એક્સચેન્જ તારીખ", originalValueUsed: "વપરાયેલ મૂળ મૂલ્ય",
  replacementValue: "બદલી મૂલ્ય", confirming: "પુષ્ટિ…",
  replacementItemApplied: "બદલી વસ્તુ લાગુ", removeUnapplied: "ન લાગુ વસ્તુઓ લાગુ કરો અથવા કાઢો",
  enterProductSearch: "ઉત્પાદન નામ અથવા બારકોડ દાખલ કરો", noProductsMatch: "કોઈ સ્ટૉક ઉત્પાદન મળ્યું નહીં",
  couldNotLoadSale: "વેચાણ લોડ ન થયું", validSaleId: "માન્ય વેચાણ ID દાખલ કરો",
  alreadyExchanged: "પહેલેથી એક્સચેન્જ", daysRemaining: "દિવસ બાકી (7-દિવસ વિન્ડો)",
  outsideWindow: "7-દિવસ એક્સચેન્જ વિન્ડો બહાર.", originalSaleDate: "મૂળ વેચાણ તારીખ:",
  addItem: "વસ્તુ ઉમેરો", reasonOptional: "કારણ (વૈકલ્પિક)", appliedToExchange: "એક્સચેન્જમાં લાગુ",
  draftEditApply: "ડ્રાફ્ટ — સંપાદિત પછી લાગુ કરો",
  today: "આજે", noAttendanceRecords: "કોઈ હાજરી રેકોર્ડ નથી", noWorkersToday: "આ તારીખે કોઈ કર્મચારી નથી",
  done: "પૂર્ણ", working: "કામ કરે છે", clockIn: "ક્લોક ઇન", clockOut: "ક્લોક આઉટ", workedHours: "કામ",
  printAll: "બધા પ્રિન્ટ", searchBarcodePh: "નામ, બારકોડ અથવા ID શોધો…",
  sold: "વેચાયું", printTag: "ટેગ પ્રિન્ટ", qtyLabel: "જથ્થો",
  selectAll: "બધા પસંદ", clearSelection: "પસંદગી સાફ", printSelected: "પસંદ પ્રિન્ટ",
  printNow: "પ્રિન્ટ", stickerPageOf: "પૃષ્ઠ {current} / {total}",
  connectPrinter: "પ્રિન્ટર કનેક્ટ કરો", disconnectPrinter: "ડિસ્કનેક્ટ",
  printerConnected: "કનેક્ટેડ", connectingPrinter: "કનેક્ટ થઈ રહ્યું છે…",
  printerStatusLabel: "સ્થિતિ", printerNotConnected: "કનેક્ટ નથી",
  printerNoDeviceFound: "સુસંગત પ્રિન્ટર મળ્યો નહીં.",
  printerUnsupported: "આ ઉપકરણ પર પ્રિન્ટિંગ ઉપલબ્ધ નથી.",
  printerCancelled: "પ્રિન્ટર કનેક્શન રદ થયું.",
  printerPermissionDenied: "પ્રિન્ટર પરવાનગી નકારવામાં આવી.",
  printerConnectFailed: "પ્રિન્ટર સાથે કનેક્ટ થઈ શક્યું નહીં.",
  printerPrintFailed: "પ્રિન્ટ થયું નહીં. પ્રિન્ટર તપાસી ફરી પ્રયાસ કરો.",
  printerPrintPending: "પ્રિન્ટર કનેક્ટ થયો. dtpweb ટેગ પ્રિન્ટ હજુ સક્ષમ નથી.",
  tagPrinted: "ટેગ પ્રિન્ટ થયો", tagsPrinted: "{count} ટેગ પ્રિન્ટ થયા",
  tagPrintSection: "ટેગ પ્રિન્ટ", sheetPrintSection: "A4 શીટ સ્ટિકર",
  tagPreviewHint: "ટેગ પ્રિવ્યૂ (વાસ્તવિક પ્રમાણ)",
  exportJoshSvg: "SVG એક્સપોર્ટ",
  exportJoshPdf: "PDF એક્સપોર્ટ",
  exportWePrintCsv: "WePrint CSV એક્સપોર્ટ",
  revenue: "આવક", percentOfTotal: "કુલનો %", exportExcel: "Excel નિકાસ",
  stepCategory: "શ્રેણી પસંદ", stepPeriod: "નિકાસ અવધિ", stepDates: "મહિનો અને વર્ષ",
  stepSummary: "પુષ્ટિ અને ડાઉનલોડ", customRange: "કસ્ટમ તારીખ શ્રેણી", month: "મહિનો",
  fromDate: "તારીથી", toDate: "તારી સુધી", endDateAfterStart: "અંત તારીખ શરૂઆત પછી હોવી જોઈએ",
  previewSummary: "પૂર્વાવલોકન", salesExportReady: "વેચાણ નિકાસ તૈયાર",
  downloadExcel: "Excel ડાઉનલોડ", preparing: "તૈયાર…", startOver: "← ફરી શરૂ",
  ownerOnly: "માલિક માટે", hide: "છુપાવો", show: "બતાવો", noAuditLogs: "કોઈ ઑડિટ લોગ નથી",
  unknown: "અજાણ્યું", couldNotLoadReport: "રિપોર્ટ ડેટા લોડ ન થયો",
  todayLabel: "આજે", thisMonth: "આ મહિને", thisYear: "આ વર્ષે",
  diamond: "હીરો", platinum: "પ્લેટિનમ", other: "અન્ય",
  exportFailed: "નિકાસ નિષ્ફળ", excelDownloaded: "Excel ડાઉનલોડ",
  reportTabSales: "વેચાણ અહેવાલ", reportTabInventory: "ઇન્વેન્ટરી અને ખરીદી",
  invReportProductStock: "ઉત્પાદન સ્ટોક", invReportMaterialStock: "મટીરિયલ સ્ટોક",
  invReportStockMovements: "સ્ટોક હલનચલન", invReportMaterialMovements: "મટીરિયલ હલનચલન",
  invReportPurchases: "ખરીદી", invReportPayables: "બાકી ખરીદી રકમ",
  invReportRefinements: "રિફાઇનમેન્ટ", invReportFinishedTrace: "તૈયાર ઉત્પાદન ટ્રેસ",
  invReportExchanges: "એક્સચેન્જ",
  invSummaryProducts: "સ્ટોકમાં ઉત્પાદન", invSummaryPieces: "સ્ટોકમાં નંગ",
  invSummaryFinishedWeight: "તૈયાર સ્ટોક (ગ્રામ)", invSummaryMaterial: "ઉપલબ્ધ મટીરિયલ (ગ્રામ)",
  invSummaryPendingPurchases: "બાકી ખરીદી રકમ", invSummaryRecentMovements: "તાજેતરની સ્ટોક હલનચલન (7 દિ.)",
  invStockMovementsGramHint: "જથ્થા કૉલમ pcs માં છે. ગ્રામ કૉલમ ઉત્પાદનના વર્તમાન prati-nag vajan par adharit che — ઐતિહાસિક snapshot નહીં.",
  invCol_sr_no: "ક્રમ", invCol_system_id: "સિસ્ટમ ID", invCol_product_code: "ઉત્પાદન કોડ / બારકોડ",
  invCol_material_lot_code: "મટીરિયલ લોટ", invCol_movement_ref: "મૂવમેન્ટ ref.",
  invCol_id: "સિસ્ટમ ID", invCol_name: "નામ", invCol_barcode: "બારકોડ", invCol_created_at: "તારીખ અને સમય",
  invCol_movement_type: "મૂવમેન્ટ પ્રકાર", invCol_reference: "સંદર્ભ", invCol_product_name: "ઉત્પાદન",
  invCol_material_name: "મટીરિયલ", invCol_purchase_reference: "ખરીદી બિલ", invCol_quantity: "જથ્થો (pcs)",
  invCol_total_weight: "કુલ વજન (g)", invCol_metal_type: "ધાતુ", invCol_purity: "શુદ્ધતા", invCol_status: "સ્થિતિ",
  invCol_category: "શ્રેણી", invCol_item_type_key: "વસ્તુ પ્રકાર", invCol_user_name: "યુઝર", invCol_reason: "કારણ",
  invCol_purchase_id: "ખરીદી ID", invCol_purchase_date: "ખરીદી તારીખ", invCol_seller_source: "સપ્લાયર",
  invCol_remaining_weight: "બાકી (g)", invCol_original_weight: "મૂળ (g)", invCol_weight_delta: "વજન ફેર (g)",
  invCol_pcs_delta: "pcs ફેર",
  invCol_quantity_delta: "ફેરફાર (pcs)", invCol_quantity_before: "પહેલાં (pcs)", invCol_quantity_after: "પછી (pcs)",
  invCol_weight_per_piece: "વજન/pc (g)", invCol_movement_weight_grams: "અંદાજિત વજન ફેર (g)",
  invCol_display_code: "Display code", invCol_purchase_number: "Purchase no.", invCol_lot_code: "Lot code",
  productBarcodeLabel: "બારકોડ / ઉત્પાદન કોડ", systemIdFootnote: "આંતરિક સિસ્ટમ ID (લેબલ પર નહીં)",
  materialLotRefLabel: "મટીરિયલ લોટ", movementRefLabel: "મૂવમેન્ટ સંદર્ભ",
  invMovementTypeFilter: "હલનચલન પ્રકાર", invApplyFilters: "ફિલ્ટર લાગુ કરો", invRows: "પંક્તિઓ",
  invReconciliationTitle: "સુમેળ ચેતવણી", invReconciliationHint: "ઓપરેશનલ માત્રા/વજન લેજર ઇતિહાસ સાથે મેળ ખાવું જોઈએ. તફાવત માત્ર સમીક્ષા માટે.",
  invReconciliationProducts: "ઉત્પાદન માત્રા તફાવત", invReconciliationMaterial: "મટીરિયલ વજન તફાવત",
  yes: "હા", no: "ના",
  openingStockTitle: "ઓપનિંગ સ્ટોક", openingStockAction: "ઓપનિંગ સ્ટોક", stockAdjustmentTitle: "સ્ટોક સમાયોજન", stockAdjustmentAction: "સ્ટોક સમાયોજન",
  openingQuantity: "ઓપનિંગ નંગ", currentQuantity: "વર્તમાન નંગ",
  effectiveDate: "અમલ તારીખ", systemQuantity: "સિસ્ટમ નંગ", physicalCount: "ભૌતિક ગણતરી", difference: "તફાવત",
  reason: "કારણ",
  openingStockSuccess: "ઓપનિંગ સ્ટોક નોંધાયો", openingStockFailed: "ઓપનિંગ સ્ટોક નિષ્ફળ",
  stockAdjustSuccess: "સ્ટોક સમાયોજિત", stockAdjustFailed: "સ્ટોક સમાયોજન નિષ્ફળ",
  openingQtyRequired: "ઓપનિંગ નંગ દાખલ કરો", openingReasonRequired: "કારણ જરૂરી (ઓછામાં ઓછા 3 અક્ષર)",
  physicalCountRequired: "ભૌતિક ગણતરી દાખલ કરો", adjustReasonRequired: "કારણ જરૂરી (ઓછામાં ઓછા 3 અક્ષર)",
  adjustNoChange: "ભૌતિક ગણતરી સિસ્ટમ સાથે મેળ ખાય છે",
  confirmOpeningStock: "ઓપનિંગ સ્ટોક પુષ્ટિ કરો", confirmStockAdjustment: "સમાયોજન પુષ્ટિ કરો",
  openingStockConfirmHint: "{qty} નંગ ({total}g કુલ) ઓપનિંગ સ્ટોક તરીકે ઉમેરવામાં આવશે.",
  openingStockNotEligibleMaterial: "મટીરિયલમાંથી બનાવેલ ઉત્પાદન માટે ઓપનિંગ સ્ટોક નહીં.",
  productMasterQtyZeroHint: "નવા ઉત્પાદનની માત્રા 0 થી શરૂ થાય. ભૌતિક સ્ટોક ઓપનિંગ સ્ટોકથી ઉમેરો.",
  productAvailableView: "ઉપલબ્ધ", productSoldOutView: "વેચાયેલ",
  catalogProductCount: "ઉત્પાદન", catalogProductCountOne: "ઉત્પાદન", catalogPieceCount: "નગ", catalogPieceCountOne: "નગ", catalogCountLegend: "ઉત્પાદન · નગ",
  huidPieceQuantity: "HUID વાળી વસ્તુ એક નંગ છે. માત્રા 1 હોવી જોઈએ.",
  barcodeHuidList: "HUID ઉત્પાદન", barcodeNonHuidList: "HUID વગરના", barcodeSoldOutList: "વેચાયેલ",
  barcodeSelectedCount: "{count} પસંદ",
  trackingMode: "સ્ટોક રાખવાની રીત",
  trackingLabeled: "લેબલવાળો ટુકડો",
  trackingQuantity: "સંખ્યાથી સ્ટોક",
  trackingDesign: "ડિઝાઇન અને રંગ",
  variantColour: "રંગ",
  variantWeightOptional: "અલગ વજન હોય તો",
  addColour: "રંગ ઉમેરો",
  removeColour: "કાઢો",
  trackingDesignHint: "દરેક રંગની સંખ્યા લખો. ડિઝાઇન જાતે વેચાતી નથી.",
  trackingQuantityHint: "સ્ટોકમાં કેટલા ટુકડા છે તે લખો. અલગ લેબલ જરૂરી નથી.",
  designCombinedQty: "રંગોનો કુલ જથ્થો",
  addColourTitle: "રંગ ઉમેરો",
  colourQty: "નંગ",
  colourAdded: "રંગ ઉમેરાયો",
  colourAddFailed: "રંગ ઉમેરાયો નહીં",
  saveColour: "રંગ સાચવો",
  colourSaved: "રંગ બદલાયો",
  colourSaveFailed: "રંગ બદલાયો નહીં",
  deactivateColour: "બંધ કરો",
  reactivateColour: "ફરી ચાલુ કરો",
  colourDeactivated: "રંગ બંધ થયો",
  colourReactivated: "રંગ ફરી ચાલુ થયો",
  variantInactiveBadge: "બંધ",
  variantInactiveSale: "આ રંગ નવા વેચાણ માટે ઉપલબ્ધ નથી",
  adjustVariantStock: "સ્ટોક સમાયોજન",
  designNotSoldHint: "આ ડિઝાઇન વેચાતી નથી. સ્ટોક દરેક રંગ પર રહે છે.",
  barcodeViewPreview: "બારકોડ જુઓ",
  materialOpeningTitle: "ઓપનિંગ મટીરિયલ", materialOpeningAction: "ઓપનિંગ મટીરિયલ",
  materialOpeningHint: "સિસ્ટમ પહેલાંનું મટીરિયલ નોંધો. કોઈ ખરીદી બનશે નહીં.",
  materialOpeningSuccess: "ઓપનિંગ મટીરિયલ નોંધાયું", materialOpeningFailed: "ઓપનિંગ મટીરિયલ નિષ્ફળ",
  materialAdjustmentTitle: "મટીરિયલ સમાયોજન", materialAdjustmentAction: "વજન સમાયોજન",
  materialAdjustSuccess: "મટીરિયલ સમાયોજિત", materialAdjustFailed: "મટીરિયલ સમાયોજન નિષ્ફળ",
  openingWeightGrams: "ઓપનિંગ વજન (ગ્રામ)", physicalWeightGrams: "ભૌતિક વજન (ગ્રામ)",
  systemWeight: "સિસ્ટમ વજન", physicalWeightRequired: "ભૌતિક વજન દાખલ કરો",
  materialName: "મટીરિયલ નામ", materialNameRequired: "મટીરિયલ નામ જરૂરી", openingWeightRequired: "ઓપનિંગ વજન જરૂરી",
  confirmMaterialOpening: "ઓપનિંગ મટીરિયલ પુષ્ટિ", confirmMaterialAdjustment: "મટીરિયલ સમાયોજન પુષ્ટિ",
  lotOriginOpening: "ઓપનિંગ",
  saleRecorded: "વેચાણ નોંધાયું!", itemsLabel: "વસ્તુઓ", printGstInvoice: "GST ઇન્વોઇસ પ્રિન્ટ",
  hidePreview: "પૂર્વાવલોકન છુપાવો", showPreview: "ઇન્વોઇસ પૂર્વાવલોકન",
  viewSaleDetails: "વેચાણ વિગત", backToSales: "વેચાણ પર પાછા",
  outOfStock: "સ્ટૉક નથી", insufficientStock: "અપૂરતો સ્ટૉક",
  saleAddProductTitle: "બિલમાં ઉત્પાદન ઉમેરો",
  saleAddStockTitle: "બિલ માટે સ્ટૉક ઉમેરો",
  saleAddProductStockQty: "ભૌતિક જથ્થો (નંગ)",
  saleAddProductStockHint: "યોગ્ય હોય ત્યારે ઓપનિંગ સ્ટોક, નહીં તો મેનેજર દ્વારા સ્ટોક એડજસ્ટમેન્ટ.",
  saleAddProductCreateAndAdd: "બનાવો અને બિલમાં ઉમેરો",
  saleAddStockForBill: "સ્ટૉક ઉમેરો અને બિલમાં ઉમેરો",
  saleAddProductFromBill: "નવું ઉત્પાદન ઉમેરો",
  saleAddStockBtn: "સ્ટૉક ઉમેરો",
  saleStockManagerRequired: "બિલિંગ દરમિયાન સ્ટૉક ઉમેરવા માટે માલિક/મેનેજર જરૂરી.",
  saleProductAddedToBill: "ઉત્પાદન બિલમાં ઉમેર્યું",
  saleAddProductQtyRequired: "સકારાત્મક જથ્થો દાખલ કરો",
  saleAddToBillTitle: "બિલમાં વસ્તુ ઉમેરો",
  saleAddToBillSubmit: "બિલમાં ઉમેરો",
  saleAddToBillHint: "આ ફક્ત વર્તમાન બિલમાં લાઇન ઉમેરે છે. શોપ ઇન્વેન્ટરી અથવા Products પર દેખાશે નહીં.",
  saleAddToBillShort: "કસ્ટમાઇઝ્ડ ઉત્પાદન",
  saleCreateInventoryProductShort: "નવું સ્ટોક",
  saleCustomisedProductTitle: "કસ્ટમાઇઝ્ડ ઉત્પાદન",
  saleCustomisedProductSubmit: "બિલમાં ઉમેરો",
  saleCustomisedProductHint: "આ ગ્રાહક માટે કસ્ટમ ઓર્ડર નોંધે છે અને બિલ-માત્ર લાઇન ઉમેરે છે (સ્ટૉક લેજર નહીં).",
  saleCustomisedProductFulfilHint: "પૂર્ણ થઈ રહેલા કસ્ટમ ઓર્ડર માટે બિલ-માત્ર લાઇન ઉમેરે છે (નવો ઓર્ડર નહીં, સ્ટૉક લેજર નહીં).",
  saleCustomisedProductShort: "કસ્ટમાઇઝ્ડ ઉત્પાદન",
  saleCustomisedProductAdded: "કસ્ટમ ઓર્ડર લાઇન બિલમાં ઉમેરાઈ",
  customOrderSelectCustomerFirst: "કસ્ટમાઇઝ્ડ ઉત્પાદન પહેલાં ગ્રાહક પસંદ કરો.",
  customProductPhoto: "ઉત્પાદન ફોટો ઉમેરો",
  customProductPhotoSaved: "ફોટો ઉત્પાદન પર સાચવ્યો",
  customProductPhotoAttachFailed: "ફોટો અપલોડ થયો પણ આ ઉત્પાદન સાથે જોડાયો નહીં. ફરી પ્રયાસ કરો.",
  customOrders: "કસ્ટમ ઓર્ડર",
  customOrderNew: "નવો કસ્ટમ ઓર્ડર",
  customOrderStatusRequested: "વિનંતી",
  customOrderStatusInProgress: "પ્રગતિમાં",
  customOrderStatusReady: "તૈયાર",
  customOrderStatusBillDraft: "બિલ ડ્રાફ્ટ",
  customOrderStatusFulfilled: "પૂર્ણ",
  customOrderStatusCancelled: "રદ",
  customOrderAgreedPrice: "સંમત કિંમત",
  customOrderCancelledImmutableHint: "રદ કરેલા ઓર્ડર સંપાદિત કરી શકાતા નથી. જરૂર હોય તો સમાન વિગતો સાથે નવો ઓર્ડર બનાવો. રદ થયેલો ઓર્ડર ઇતિહાસમાં રહે છે.",
  customOrderCreateFromDetails: "વિગતોમાંથી નવો ઓર્ડર બનાવો",
  exportAllCustomOrders: "બધા કસ્ટમ ઓર્ડર",
  exportSpecificDay: "ચોક્કસ દિવસ",
  exportMonthlyReport: "માસિક રિપોર્ટ",
  exportYearlyReport: "વાર્ષિક રિપોર્ટ",
  customOrderFulfilSale: "વેચાણ / બિલ બનાવો",
  customOrderFulfillingBanner: "કસ્ટમ ઓર્ડર પૂર્ણ કરો — લાઇન આઇટમ અને કુલ યથાવત. ગ્રાહક આ ઓર્ડર માટે નિશ્ચિત છે.",
  customOrderStatusFulfilmentReview: "પૂર્ણતા સમીક્ષા",
  customOrderStatusReadyForRebill: "ફરી બિલ માટે તૈયાર",
  customOrderVoidedFulfilmentHint: "લિંક કરેલ વેચાણ રદ થયું. મૂળ બિલ અને ઇતિહાસ સાચવેલ છે. બદલી બિલ પહેલાં મેનેજરની મંજૂરી જોઈએ.",
  customOrderApproveRebill: "બદલી બિલ મંજૂર કરો",
  customOrderCreateReplacementSale: "બદલી વેચાણ બનાવો",
  customOrderOriginalVoidedSale: "મૂળ રદ વેચાણ",
  customOrderReplacementSale: "બદલી વેચાણ",
  customOrderReplacementVoidedSale: "રદ બદલી વેચાણ",
  saleAvailableProducts: "ઉપલબ્ધ ઉત્પાદનો",
  saleSearchProductsPh: "ઉત્પાદન / બારકોડ / ID શોધો",
  saleSearchByNamePh: "ઉત્પાદન નામથી શોધો…",
  saleSearchByNameHint: "વસ્તુ શોધવા ઉત્પાદન નામ દાખલ કરો.",
  salePcsAvailable: "નંગ ઉપલબ્ધ",
  adjustReasonPlaceholder: "દા.ત. નવો સ્ટોક મળ્યો અથવા ભૌતિક ગણતરી સુધારો",
  adjustReasonFieldRequired: "કારણ જરૂરી છે",
  adjustReasonFieldTooShort: "કારણ ઓછામાં ઓછા 3 અક્ષરનું હોવું જોઈએ",
  productLoadFailed: "ઉત્પાદન લોડ થયું નહીં",
  retryLoad: "ફરી પ્રયાસ કરો",
  cancelEdit: "રદ કરો",
  metalRateLabel: "ધાતુ દર (₹/ગ્રા)", applyToAllItems: "બધી વસ્તુ માટે",
  fixedLabel: "₹ નિશ્ચિત", percentLabel: "% ટકા", selectStaff: "સ્ટાફ પસંદ કરો",
  worker: "કર્મચારી", changeLabel: "બદલો", paymentDetails: "ચુકવણી વિગત",
  paymentMethodLabel: "ચુકવણી પદ્ધતિ", saleNotes: "નોંધ", outLabel: "ખતમ",
  paymentRecorded: "ચુકવણી નોંધાઈ", paymentFailed: "ચુકવણી નિષ્ફળ",
  allowPopupsPrint: "પ્રિન્ટ માટે પોપઅપ મંજૂર કરો",
  voidSale: "વેચાણ રદ", voidSaleTitle: "આ વેચાણ રદ કરવું?",
  voidSaleConfirm: "વેચાણ VOIDED તરીકે ચિહ્નિત થશે અને વેચાયેલ સ્ટોક પાછો મળશે. મૂળ ઇન્વોઇસ અને ચુકવણી ઇતિહાસ સાચવાશે.",
  voidSaleReason: "રદ કરવાનું કારણ", voidSaleReasonPh: "બિલિંગ ભૂલ વર્ણવો…",
  voidSaleSuccess: "વેચાણ રદ થયું અને સ્ટોક પાછો મળ્યો", voidSaleFailed: "વેચાણ રદ ન થઈ શક્યું",
  voided: "રદ", voidedAt: "રદ તારીખ", voidedBy: "રદ કરનાર", voidReason: "રદ કારણ",
  invoiceNoLabel: "ઇન્વોઇસ નં.",
  catChains: "સાંકળ", catEarrings: "ઈયરિંગ", catPendants: "પેન્ડન્ટ", catRings: "વીંટી",
  catBangles: "ચુડીઓ", catNecklaces: "હાર",
  catLucky: "લકી", catBracelet: "બ્રેસલેટ", catMala: "માળા", catTops: "ટોપ્સ",
  catMangalsutra: "મંગળસૂત્ર", catBali: "બાલી", catJhumka: "ઝુમકા", catKada: "કડા",
  catPayal: "પાયલ", catToeRing: "બિછિયા", catRudraksha: "રૂદ્રાક્ષ", catAnklet: "એન્કલેટ",
  catBrooch: "બ્રોચ", catOtherJewellery: "અન્ય દાગીના",
  failed: "નિષ્ફળ", loadBtn: "લોડ", rateLabel: "દર", supplierLabel: "વિક્રેતા / સ્ત્રોત",
  itemsLabel2: "વસ્તુઓ", paidLabel: "ચૂકવ્યું", payments: "ચુકવણી", addPayment: "ઉમેરો",
  optionalNotes: "નોંધ (વૈકલ્પિક)", viewAttachedDoc: "જોડાયેલ દસ્તાવેજ", even: "સમાન",
  lineItemNameOverride: "લાઇન વસ્તુ નામ ઓવરરાઇડ",
  eligibilityCheckbox: "હું પુષ્ટિ કરું છું કે પરત કરેલી વસ્તુ ન વપરાયેલ / ફક્ત એક વાર અજમાયેલ છે અને એક્સચેન્જ માટે પાત્ર છે.",
  originalValueEditable: "મૂળ / એક્સચેન્જ મૂલ્ય (સંપાદન)",
  exchangeConfirmedMsg: "એક્સચેન્જ પુષ્ટિ",
  metalValueLabel: "ધાતુ મૂલ્ય",
  makingChargeAmtLabel: "મેકિંગ ચાર્જ",
  taxableValueLabel: "કરપાત્ર મૂલ્ય",
  makingChargePctLabel: "મેકિંગ ચાર્જ %",
  welcomeTitle: "સ્વાગત છે",
  noStaffYet: "હજૂ કોઈ સ્ટાફ નથી", tapToAddStaff: "+ દબાવીને કર્મચારી અથવા મેનેજર ઉમેરો",
  profileTab: "પ્રોફાઇલ", idProofsTab: "ID પુરાવા",
  statusLabel: "સ્થિતિ", roleLabel: "ભૂમિકા", profileSaved: "પ્રોફાઇલ સાચવી", failedSaveChanges: "ફેરફાર સાચવવામાં નિષ્ફળ",
  documentRemoved: "દસ્તાવેજ કાઢ્યો", failedRemoveDocument: "દસ્તાવેજ કાઢવામાં નિષ્ફળ",
  staffFieldsRequired: "નામ, મોબાઈલ અને PIN જરૂરી છે",
  managerAdded: "મેનેજર ઉમેર્યો", workerAdded: "કર્મચારી ઉમેર્યો", failedAddStaff: "સ્ટાફ ઉમેરવામાં નિષ્ફળ",
  staffRemoved: "સ્ટાફ કાઢ્યો", failedRemoveStaff: "સ્ટાફ કાઢવામાં નિષ્ફળ",
  joiningDateLabel: "જોડાણ તારીખ", internalNotesPh: "આંતરિક નોંધ (વૈકલ્પિક)",
  cancelPinReset: "PIN રીસેટ રદ", resetLoginPin: "લૉગિન PIN રીસેટ",
  newPinPh6: "નવો PIN (4–6 અંક)", pinUpdateOnSave: "સાચવો પર PIN અપડેટ થશે",
  uploadIdDocument: "ID દસ્તાવેજ અપલોડ", chooseFileUpload: "ફાઈલ પસંદ કરો અને અપલોડ",
  docUploadHint: "JPG, PNG, PDF · મહત્તમ 20 MB",
  noDocumentsYet: "હજૂ કોઈ દસ્તાવેજ અપલોડ નથી", saveChanges: "ફેરફાર સાચવો",
  removeStaffMember: "સ્ટાફ કાઢો", removeStaffConfirm: "સ્ટાફ કાઢો?",
  removeStaffWarning: "આ ખાતું અને બધા દસ્તાવેજ કાયમી કાઢી નાખે છે. નિષ્ક્રિય સ્થિતિ વિચારો.",
  removing: "કાઢી રહ્યા…",
  docAadhaar: "આધાર કાર્ડ", docPan: "PAN કાર્ડ", docDrivingLicence: "ડ્રાઇવિંગ લાઇસન્સ",
  docPassport: "પાસપોર્ટ", docOther: "અન્ય ID પુરાવો",
  emailOptionalPh: "ઈમેલ (વૈકલ્પિક)", addressOptionalPh: "સરનામું (વૈકલ્પિક)",
  loginPinPh6: "લૉગિન PIN (4–6 અંક) *",
  fullNameRequiredPh: "પૂરું નામ *", mobileRequiredPh: "મોબાઈલ નં. *",
  activeStatus: "સક્રિય", inactiveStatus: "નિષ્ક્રિય", inactiveBadge: "નિષ્ક્રિય",
  roleShortMgr: "મેનેજર", roleShortWorker: "કર્મચારી", emailLabel: "ઈમેલ",
  todaysAttendance: "આજની હાજરી", updateClockIn: "ઇન અપડેટ", updateClockOut: "આઉટ અપડેટ",
  enterPinConfirm: "પુષ્ટિ માટે PIN દાખલ કરો", currentTimeCannotChange: "વર્તમાન સમય — બદલી શકાતો નથી",
  staffAttendance: "સ્ટાફ હાજરી", barcodeManagement: "બારકોડ વ્યવસ્થા",
  staffAttendanceDesc: "કર્મચારી ક્લોક-ઇન/આઉટ રેકોર્ડ જુઓ",
  barcodeManagementDesc: "ઉત્પાદન બારકોડ ટેગ બનાવો, પ્રિન્ટ અને રિપ્રિન્ટ",
  welcomeBack: "પાછા આવ્યા", managerBadge: "મેનેજર",
  myAttendance: "મારી હાજરી", staffToday: "આજના સ્ટાફ", notIn: "હાજર નથી",
  photoUploaded: "ફોટો અપલોડ", photoUploadFailedFormat: "ફોટો અપલોડ નિષ્ફળ — ફાઈલ તપાસો",
  photoOptimizing: "ઑપ્ટિમાઇઝ",
  fillRequiredFields: "બધા જરૂરી ક્ષેત્ર ભરો",
  qtyZeroOrGreater: "જથ્થો શૂન્ય અથવા વધુ હોવો જોઈએ",
  netWeightRequired: "નેટ વજન શૂન્ય કરતાં વધુ હોવું જોઈએ",
  productAdded: "ઉત્પાદન ઉમેર્યું", productAddedBarcode: "બારકોડ: {barcode}",
  failedAddProduct: "ઉત્પાદન ઉમેરવામાં નિષ્ફળ", editPurities: "શુદ્ધતા સંપાદિત",
  doneEditingPurities: "પૂર્ણ", autoBarcodePh: "ખાલી હોય તો ઓટો",
  barcodeAssigned: "બારકોડ સોંપ્યો", failedAssignBarcode: "બારકોડ સોંપવામાં નિષ્ફળ",
  productUpdated: "ઉત્પાદન અપડેટ", failedUpdateProduct: "ઉત્પાદન અપડેટ નિષ્ફળ",
  productDeleted: "ઉત્પાદન કાઢ્યું", failedDeleteProduct: "કાઢવામાં નિષ્ફળ",
  editProduct: "ઉત્પાદન સંપાદિત",
  editingProduct: "સંપાદન {name}",
  stockQuantityReadOnlyHelp: "સ્ટોક જથ્થો વેચાણ, ખરીદી, એક્સચેન્જ, તૈયાર ઉત્પાદન બનાવવા અથવા અધિકૃત ઇન્વેન્ટરી એડજસ્ટમેન્ટ દ્વારા બદલાય છે.",
  productQuantityInvalid: "જથ્થો પૂર્ણ સંખ્યા હોવી જોઈએ (0 અથવા વધુ).",
  makingChargeLabel: "મેકિંગ ચાર્જ",
  salesHistory: "વેચાણ ઇતિહાસ", saleRef: "વેચાણ #{id}", productIdLabel: "ઉત્પાદન ID",
  assignBarcode: "બારકોડ સોંપો", searchByNameBarcode: "નામ અથવા બારકોડથી શોધો…",
  outShort: "ખતમ",
  purityMismatchWarning: "સાચવતા પહેલાં ધાતુ અથવા શુદ્ધતા સુધારો.",
  correctMetalPurity: "ધાતુ અને શુદ્ધતા મેળ ખાતી નથી",
  sectionItem: "વસ્તુ", sectionMetal: "ધાતુ", sectionPurity: "શુદ્ધતા", sectionWeight: "વજન",
  sectionPricing: "કિંમત", sectionInventory: "સ્ટોક",
  goldPurityHint: "સોનાનું કેરેટ/શુદ્ધતા પસંદ કરો.",
  silverPurityHint: "ચાંદીની શુદ્ધતા પસંદ કરો, જેમ કે 925.",
  metalLabel: "ધાતુ",
  enterPin4: "4-અંક PIN દાખલ કરો", customerLoginCreated: "ગ્રાહક લૉગિન બન્યું",
  failedCreateLogin: "લૉગિન બનાવવામાં નિષ્ફળ", nameRequired: "નામ જરૂરી છે",
  contactUpdated: "સંપર્ક અપડેટ", customerLogin: "ગ્રાહક લૉગિન",
  linkedLoginAccount: "લિંક્ડ લૉગિન (યુઝર #{id})",
  createLogin: "લૉગિન બનાવો", creatingLogin: "બનાવી રહ્યા…",
  pin4Placeholder: "4-અંક PIN", nameMobileRequired: "નામ અને મોબાઈલ જરૂરી",
  customerAdded: "ગ્રાહક ઉમેર્યો", failedAddCustomer: "ગ્રાહક ઉમેરવામાં નિષ્ફળ",
  syncCustomersFromBills: "બિલ રેકોર્ડથી ગ્રાહક સિંક",
  whatsappBroadcast: "WhatsApp બ્રોડકાસ્ટ",
  billDeleted: "બિલ કાઢ્યું", failedDeleteBill: "કાઢવામાં નિષ્ફળ",
  couldNotLoadPreview: "ફાઈલ પૂર્વાવલોકન લોડ ન થયું",
  pdfAttachedSuccess: "PDF જોડાયો", failedAttachPdf: "PDF જોડવામાં નિષ્ફળ",
  failedShareLink: "શેર લિંક બનાવવામાં નિષ્ફળ", billCopied: "બિલ વિગત કોપી",
  failedCopy: "કોપી નિષ્ફળ", noPdfFiles: "કોઈ PDF ફાઈલ નથી",
  onlyPdfSupported: "ફક્ત PDF ફાઈલો સપોર્ટ થાય છે.",
  relinkFailed: "રી-લિંક નિષ્ફળ",
  relinkConfirmTitle: "સ્કેન કરેલા બિલ ફરી જોડવા?",
  relinkConfirmBody: "ફાઇલનામ એક જ ખુલ્લા રેકોર્ડ સાથે બંધબેસે ત્યારે જ સ્કેન જોડાશે. પહેલેથી જોડાયેલા સ્કેન બદલાશે નહીં.",
  relinkConfirmAction: "પુષ્ટિ",
  smartMatchingTitle: "સ્માર્ટ મેચિંગ કેવી રીતે કામ કરે",
  matchingByLabel: "મેચિંગ આના દ્વારા:",
  sellerNameRequired: "વિક્રેતા નામ અને મોબાઈલ જરૂરી",
  netPayableRequired: "ચુકવવાની રકમ જરૂરી",
  purchaseBillSaved: "ખરીદી બિલ સાચવ્યું", failedSavePurchaseBill: "બિલ સાચવવામાં નિષ્ફળ",
  idProofUploaded: "ID પુરાવો અપલોડ", idProofUploadFailed: "ID અપલોડ નિષ્ફળ",
  fullNameSellerPh: "વિક્રેતાનું પૂરું નામ", streetAreaPh: "શેરી / વિસ્તાર",
  cityPh: "શહેર", ratePerGramPh: "દર પ્રતિ ગ્રામ",
  autoCalculatedPh: "ઓટો ગણતરી", totalPayablePh: "ચુકવવાની કુલ રકમ",
  purchaseRemarksPh: "આ ખરીદી વિશે વધારાની નોંધ...",
  recordPurchaseBill: "ખરીદી બિલ નોંધો", sellerDetails: "વિક્રેતા વિગત",
  itemDetails: "વસ્તુ વિગત",
  validNetWeightRequired: "માન્ય નેટ વજન દાખલ કરો.",
  noCustomersFor: "\"{query}\" માટે કોઈ ગ્રાહક નથી",
  tapUploadPhoto: "ફોટો લો અથવા અપલોડ કરો",
  chooseFromGallery: "ગેલેરી",
  takePhoto: "કૅમેરા",
  useThisPhoto: "ફોટો વાપરો",
  retakePhoto: "ફરી લો",
  chooseAgain: "ફરી પસંદ કરો",
  cameraFallbackHint: "કૅમેરા ન ખુલે તો ગેલેરી પસંદ કરો.",
  capturePhoto: "ફોટો કેપ્ચર કરો",
  cameraStarting: "કૅમેરા શરૂ થઈ રહ્યો છે…",
  cameraPermissionDenied: "કૅમેરા પરવાનગી નથી. બ્રાઉઝર સેટિંગમાં કૅમેરા મંજૂર કરો, અથવા ગેલેરી વાપરો.",
  cameraUnavailable: "આ ડિવાઇસ પર કૅમેરા ઉપલબ્ધ નથી. ગેલેરીમાંથી ફોટો પસંદ કરો.",
  cameraUnsupported: "આ બ્રાઉઝર લાઇવ કૅમેરા ખોલી શકતું નથી. ગેલેરી વાપરો.",
  customOrderScreenshot: "ડિઝાઇન રેફરન્સ",
  customOrderDesignReference: "ડિઝાઇન રેફરન્સ",
  customOrderNoPhoto: "આ ઓર્ડર સાથે કોઈ ફોટો નથી",
  customOrderHandoverPhotoKept: "વેચાણ હેન્ડઓવર ફોટો અલગ રાખ્યો છે અને બદલાયો નથી.",
  customOrderPhotoNeedsProduct: "ફોટો ઉમેરતા પહેલા આ ઓર્ડરને ઉત્પાદન સાથે લિંક કરો.",

  grossWtField: "કુલ વજન (ગ્રા)", netWtField: "શુદ્ધ વજન (ગ્રા)", makingChargeField: "મેકિંગ ચાર્જ",
  pricingModeLabel: "કિંમત", pricingMetalPlusMaking: "ધાતુ દર + મેકિંગ ચાર્જ", pricingFixedDesign: "નિશ્ચિત ડિઝાઇન કિંમત",
  designMetalMakingHint: "રંગો સામાન્ય ઘરેણાંની જેમ વેચાય છે: વજન × દર + મેકિંગ, પછી GST.",
  restoreMetalMaking: "ધાતુ દર + મેકિંગ પર ફેરવો",
  legacyFixedDesignNotice: "આ ડિઝાઇન પર જૂની નિશ્ચિત કિંમત છે. પાછા ફેરવો ત્યાં સુધી નવા વેચાણ તેનો ઉપયોગ કરે છે.",
  multiPieceToggle: "એક જ નામની ઘણી પીસ ઉમેરો",
  multiPieceHint: "સામાન્ય વિગતો એકવાર. દરેક પીસનું વજન, HUID અને બારકોડ અલગ.",
  multiPieceHuidRequired: "દરેક પીસને અલગ HUID જોઈએ",
  duplicateHuidInForm: "એક જ HUID બે વાર છે",
  multiPieceCreated: "{count} પીસ ઉમેરાયા",
  pieceLabel: "પીસ {n}",
  addPiece: "બીજી પીસ ઉમેરો",
  removePiece: "પીસ કાઢો",
  setAsPrimaryPhoto: "મુખ્ય ફોટો બનાવો",
  primaryPhotoBadge: "મુખ્ય",
  removePhoto: "ફોટો કાઢો",
  photoRemoved: "ફોટો કાઢ્યો",
  primaryPhotoUpdated: "મુખ્ય ફોટો બદલાયો",
  scannedProductPhoto: "સ્કેન થયેલ આઇટમ",
  designPriceLabel: "ડિઝાઇન કિંમત", designPriceHint: "આ એક પીસની વેચાણ કિંમત છે, GST અલગ ઉમેરાશે. આ મેકિંગ ચાર્જ નથી.",
  designPriceLine: "ડિઝાઇન કિંમત", pricingSharedHint: "દરેક રંગ આ જ કિંમત વાપરે છે.",
  selectWorkerTitle: "સ્ટાફ પસંદ કરો",
  scanBarcodePh: "બારકોડ સ્કેન અથવા ટાઈપ…", searchProductNamePh: "ઉત્પાદન નામ શોધો…",
  searchProductIdPh: "ઉત્પાદન ID દાખલ…", newSaleTitle: "નવી વેચાણ", addItemsBelow: "નીચે વસ્તુઓ ઉમેરો",
  findProduct: "ઉત્પાદન શોધો", searchModeBarcode: "બારકોડ", searchModeName: "નામ", searchModeId: "ID",
  cameraScan: "કેમેરા સ્કેન", scannerReadyLabel: "સ્કેનર તૈયાર", usbBtScanner: "USB/BT સ્કેનર",
  scanReadyPh: "તૈયાર — હવે સ્કેન કરો…",
  addAnotherProduct: "બીજું ઉત્પાદન / વસ્તુ ઉમેરો", billedBy: "બિલ કરનાર", billedByRequired: "સ્ટાફ પસંદ કરો…",
  billPhoto: "બિલ ફોટો", billPhotoOptional: "(વૈકલ્પિક)", photoSavedToBills: "ફોટો બિલમાં સાચવ્યો",
  paidFullAmount: "પૂરી રકમ ચૂકવી", advancePaidLabel: "અગાઉ ચૂકવણી (₹)", remainingLabel: "બાકી",
  gstBreakdown: "GST @ 3% (1.5% CGST + 1.5% SGST)", itemTotalInclGst: "વસ્તુ કુલ (GST સહિત)",
  metalCalc: "ધાતુ", stoneWastage: "પથ્થર/બરબાદી", notCharged: "ચાર્જ નથી", makingLabel: "મેકિંગ",
  pleaseFillIn: "કૃપા કરી ભરો:", noProductForBarcode: "ઉત્પાદન મળ્યું નહીં:", scanCodeInvalid: "અમાન્ય કોડ — MLJ QR ટેગ સ્કેન કરો",
  failedRecordSale: "વેચાણ નોંધવામાં નિષ્ફળ", itemsCountSuffix: "વસ્તુ(ઓ)",
  browseAddCustomer: "બધા જુઓ / નવો ગ્રાહક", addNewCustomerShort: "નવો ગ્રાહક ઉમેરો",
  availShort: "ઉપલબ્ધ", gstPercentLabel: "GST (3%)", metalRateExample: "દા.ત. 6000",
  cardPayment: "કાર્ડ", mixedPayment: "મિશ્ર", bankPayment: "બેંક",
};

const hi: Translations = {
  home: "होम", products: "उत्पाद", sales: "बिक्री", customers: "ग्राहक", bills: "बिल",
  workers: "स्टाफ", profile: "प्रोफ़ाइल", purchases: "खरीदारी",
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
  scanFile: "स्कैन फ़ाइल", scanFileMissing: "एक्सेल फ़ाइलनाम इस बिल पर अभी सेव नहीं है",
  scanDocument: "स्कैन दस्तावेज़", scanDocumentUploaded: "अपलोड है", scanDocumentMissing: "अपलोड नहीं",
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
  addProduct: "उत्पाद जोड़ें", newSale: "नई बिक्री", createBill: "बिल बनाएं", viewProducts: "उत्पाद देखें",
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
  category: "श्रेणी", categoryNotListed: "सहेजने से पहले सूची में से श्रेणी चुनें.", productName: "उत्पाद का नाम", weightG: "वजन (ग्रा.)", photos: "फ़ोटो",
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
  tapMicSpeak: "बोलने के लिए माइक दबाएं", recordingSale: "बिक्री दर्ज हो रही है…",
  voiceNotSupported: "इस डिवाइस पर वॉइस इनपुट उपलब्ध नहीं",
  voiceSelectFieldFirst: "पहले टेक्स्ट फ़ील्ड चुनें, फिर माइक का उपयोग करें।",
  speechLanguageLabel: "बोली की भाषा",
  stopListening: "सुनना बंद करें",
  selectCustomerProduct: "उत्पाद और ग्राहक चुनें और कीमत की गणना करें",
  searchCustomerTitle: "ग्राहक चुनें",
  exchanges: "एक्सचेंज", reports: "रिपोर्ट", navMore: "और",
  itemType: "वस्तु प्रकार", searchItemType: "वस्तु प्रकार खोजें…", customItemName: "कस्टम वस्तु नाम",
  customItemPlaceholder: "नाम मैन्युअल दर्ज करें…",
  useCustomItem: "कस्टम वस्तु उपयोग करें", customItemNameHint: "केवल इस खरीद पंक्ति के लिए वैकल्पिक नोट — मास्टर वस्तु प्रकार नहीं बदलता.",
  itemNameOverride: "बिल वस्तु नाम", itemNameOverrideHint: "वैकल्पिक — केवल इस बिल के लिए",
  huidField: "HUID", huidFieldPlaceholder: "वैकल्पिक हॉलमार्क ID",
  huidFieldHint: "वैकल्पिक — इस बिल और उत्पाद/टैग पर सेव होगा",
  cityField: "शहर",
  customOrderLinkExistingSale: "मौजूदा बिल लिंक करें",
  customOrderLinkSaleHint: "सटीक बिक्री/बिल नंबर लिखें। मिलते-जुलते विवरण से अनुमान न लगाएँ।",
  customOrderSaleIdPlaceholder: "बिक्री ID",
  customOrderLinkSaleButton: "बिल इस ऑर्डर से लिंक करें",
  customOrderLinkSaleSuccess: "बिल कस्टम ऑर्डर से लिंक हो गया",
  customOrderLinkSaleFailed: "बिल लिंक नहीं हो सका",
  noExchangesYet: "अभी कोई एक्सचेंज नहीं", replacement: "प्रतिस्थापन", confirmed: "पुष्ट", draft: "ड्राफ्ट",
  newExchange: "नया एक्सचेंज", exchangeDetails: "एक्सचेंज विवरण",
  reportsTitle: "रिपोर्ट", exportReport: "निर्यात", auditLog: "ऑडिट लॉग", allMetals: "सभी धातु",
  goldMetal: "सोना", silverMetal: "चाँदी", daily: "दैनिक", monthly: "मासिक", yearly: "वार्षिक",
  billsCount: "बिल", totalWeight: "वजन", loadFailed: "डेटा लोड नहीं हुआ",
  attendance: "उपस्थिति", markAttendance: "उपस्थिति दर्ज करें", present: "उपस्थित", absent: "अनुपस्थित",
  recorded: "दर्ज", notRecorded: "दर्ज नहीं", archivedStaff: "संग्रहीत स्टाफ", customerGstin: "ग्राहक GSTIN",
  barcodes: "बारकोड", scanBarcode: "बारकोड स्कैन",
  pageNotFound: "पृष्ठ नहीं मिला", goHome: "होम पर जाएं",
  newPurchase: "नई खरीदारी", supplier: "विक्रेता / स्रोत", supplierNamePh: "विक्रेता / स्रोत नाम *",
  itemsSection: "वस्तुएं", paymentSection: "भुगतान", savePurchase: "खरीदारी सहेजें",
  recordPurchase: "खरीदारी दर्ज करें", searchSupplierPh: "विक्रेता, खरीद नं., सप्लायर बिल…",
  searchProductRestock: "रीस्टॉक के लिए उत्पाद खोजें…", newProductLine: "नई उत्पाद लाइन",
  newProduct: "नया उत्पाद", attachPurchaseBill: "बिल/फोटो जोड़ें (वैकल्पिक)",
  attachBillOptional: "केवल सहायक दस्तावेज़ — व्यक्तिगत विक्रेताओं के लिए आवश्यक नहीं।",
  purchaseAdjustment: "खरीद समायोजन", purchaseAdjustmentHint: "इस पंक्ति के लिए वैकल्पिक समायोजन राशि (बिक्री का मेकिंग चार्ज नहीं)।",
  purchaseGstZero: "कोई GST नहीं", purchaseGstOptional: "खरीद GST (%)",
  barcodeAutoHint: "सहेजने पर बारकोड स्वचालित बनेगा।",
  documentAttached: "दस्तावेज़ जुड़ा ✓", billNoAuto: "सप्लायर बिल नं. (वैकल्पिक)", purchaseDetails: "खरीदारी विवरण",
  supplierBillNumber: "सप्लायर बिल नंबर",
  supplierBillOptionalPh: "सप्लायर बिल नं. (वैकल्पिक)",
  purchaseNumberInternal: "खरीद नं.",
  purchaseNumberAssignedOnSave: "सहेजने पर स्वचालित मिलता है (PUR-009, PUR-010, …).",
  notProvided: "उपलब्ध नहीं",
  viewDocument: "संलग्न दस्तावेज़ देखें", amountPaidLabel: "भुगतान राशि", fixedCharge: "निश्चित शुल्क",
  percentCharge: "% शुल्क", lineTotal: "पंक्ति कुल", purchaseRate: "खरीद दर/ग्रा *",
  grossWt: "कुल वजन (ग्रा)", netWt: "शुद्ध वजन (ग्रा)",
  grossWtPerPiece: "प्रति नग कुल वजन", netWtPerPiece: "प्रति नग शुद्ध वजन",
  pcs: "pcs", pcSingular: "pc", weightTotalLabel: "कुल", gold: "सोना", silver: "चाँदी",
  subtotalLabel: "उप-कुल", gstPercent: "खरीद GST", totalLabel: "कुल", supplierRequired: "विक्रेता / स्रोत नाम आवश्यक",
  addOneItem: "कम से कम एक वस्तु जोड़ें", weightRateRequired: "सभी वस्तुओं के लिए वजन और दर दर्ज करें",
  purchaseRecorded: "खरीदारी दर्ज", savePurchaseFailed: "खरीदारी सहेजने में विफल",
  searchFailed: "खोज विफल", documentUploaded: "दस्तावेज़ अपलोड", uploadFailed: "अपलोड विफल",
  address: "पता", cheque: "चेक",
  intakeTypeLabel: "प्रवेश प्रकार", intakeMaterial: "सामग्री / पुराने आभूषण",
  intakeMelt: "पिघलाना / रीवर्क", intakeFinished: "बिक्री के लिए तैयार", intakeRestock: "मौजूदा उत्पाद में जोड़ें",
  notSellableStockHint: "सामग्री स्टॉक में जाता है — बिक्री उत्पाद नहीं। कोई बारकोड नहीं।",
  sellableStockHint: "अपवाद: बिक्री उत्पाद + स्वचालित बारकोड।",
  addMaterialLine: "सामग्री लाइन जोड़ें", addRestockLine: "कैटलॉग से जोड़ें",
  intakeLabel: "प्रवेश", materialStock: "सामग्री स्टॉक", materialStockLot: "सामग्री लॉट",
  notRetailProduct: "खुदरा उत्पाद नहीं — केवल सामग्री स्टॉक", materialLotStatus: "लॉट स्थिति",
  statusAvailable: "उपलब्ध", statusConsumed: "उपयोग", statusCancelled: "रद्द",
  statusProcessed: "प्रसंस्कृत",
  sourcePurchase: "स्रोत खरीद", viewMaterialStock: "सामग्री स्टॉक",
  refineRework: "रिफाइन / रीवर्क", refineReworkTitle: "सामग्री रिफाइन / रीवर्क",
  refineReworkConfirm: "रिफाइन / रीवर्क पुष्टि करें", sourceMaterial: "स्रोत सामग्री",
  refineRecorded: "रिफाइन / रीवर्क दर्ज", refineFailed: "रिफाइन / रीवर्क दर्ज नहीं हो सका",
  selectSourceMaterial: "स्रोत सामग्री चुनें", searchMaterialLots: "खरीद नं., वस्तु, धातु खोजें…",
  noMaterialLotsAvailable: "कोई उपलब्ध सामग्री लॉट नहीं", originalNetWeight: "मूल शुद्ध वजन",
  remainingNetWeight: "शेष", inputWeight: "इनपुट वजन (g)", outputWeight: "आउटपुट / पुनर्प्राप्त वजन (g)",
  wastageWeight: "बर्बादी", outputPurity: "आउटपुट शुद्धता", refineSummary: "रिफाइन सारांश",
  statusPartiallyConsumed: "आंशिक उपयोग", lotOriginPurchase: "खरीद", lotOriginRefined: "रिफाइन",
  resultingMaterialLot: "परिणामी सामग्री लॉट", parentMaterialLot: "मूल सामग्री लॉट",
  totalMaterialConsumption: "कुल सामग्री खपत", weightPerPiece: "प्रति टुकड़ा वजन",
  exceedsAvailableMaterial: "उपलब्ध सामग्री से अधिक", productsFromLot: "इस लॉट से तैयार उत्पाद",
  purchaseReference: "खरीद संदर्भ", processingHistory: "प्रसंस्करण इतिहास",
  processedByLabel: "प्रसंस्करण करने वाला", lotNotAvailable: "यह लॉट प्रसंस्करण के लिए उपलब्ध नहीं",
  legacyIntakeFinished: "पुराना (उत्पाद लिंक)",
  createFinishedProduct: "तैयार उत्पाद बनाएं", createFinishedProductTitle: "तैयार उत्पाद बनाएं",
  createFinishedProductConfirm: "तैयार उत्पाद बनाएं", createFinishedProductSuccess: "तैयार उत्पाद बन गया",
  createFinishedProductFailed: "तैयार उत्पाद नहीं बन सका",
  selectSourceForProduct: "स्रोत सामग्री चुनें", noEligibleMaterialSources: "कोई योग्य स्रोत सामग्री नहीं",
  availableMaterial: "उपलब्ध सामग्री", finishedProductSection: "तैयार उत्पाद",
  intakeFinishedExceptional: "अपवाद: तैयार आभूषण खरीदें",
  exceptionalIntakeHint: "दुर्लभ बाहरी खरीद के लिए। सामान्य: सामग्री स्टॉक → तैयार उत्पाद बनाएं।",
  load: "लोड", saleId: "बिक्री ID", originalSaleStep: "1. मूल बिक्री",
  itemToExchange: "2. एक्सचेंज वस्तु", eligibilityStep: "3. पात्रता",
  replacementItemsStep: "4. प्रतिस्थापन वस्तुएं", summaryStep: "5. सारांश",
  applyItem: "लागू", searchProductPh: "नाम या बारकोड से उत्पाद खोजें",
  ownerException: "मालिक अपवाद — दोहरा एक्सचेंज",
  confirmEligibility: "लौटाई गई वस्तु अप्रयुक्त / केवल एक बार आज़माई गई हो, इसकी पुष्टि",
  evenExchange: "समान एक्सचेंज", customerPays: "ग्राहक भुगतान", adjustmentLabel: "समायोजन (कोई रिफंड नहीं)",
  saveDraft: "ड्राफ्ट सहेजें", confirmExchange: "एक्सचेंज पुष्टि", selectSaleItem: "मूल बिक्री वस्तु चुनें",
  windowExpired: "एक्सचेंज विंडो समाप्त (7 दिन)", applyReplacement: "कम से कम एक प्रतिस्थापन लागू करें",
  draftSaved: "एक्सचेंज ड्राफ्ट सहेजा", confirmFailed: "पुष्टि विफल",
  printReplacementInvoice: "प्रतिस्थापन इनवॉइस प्रिंट", returned: "वापस", amountToCollect: "वसूली राशि",
  exchangeDateLabel: "एक्सचेंज तारीख", originalValueUsed: "प्रयुक्त मूल मूल्य",
  replacementValue: "प्रतिस्थापन मूल्य", confirming: "पुष्टि…",
  replacementItemApplied: "प्रतिस्थापन वस्तु लागू", removeUnapplied: "अप्रयुक्त वस्तुएं लागू करें या हटाएं",
  enterProductSearch: "उत्पाद नाम या बारकोड दर्ज करें", noProductsMatch: "कोई स्टॉक उत्पाद नहीं मिला",
  couldNotLoadSale: "बिक्री लोड नहीं हुई", validSaleId: "मान्य बिक्री ID दर्ज करें",
  alreadyExchanged: "पहले से एक्सचेंज", daysRemaining: "दिन शेष (7-दिन विंडो)",
  outsideWindow: "7-दिन एक्सचेंज विंडो के बाहर.", originalSaleDate: "मूल बिक्री तारीख:",
  addItem: "वस्तु जोड़ें", reasonOptional: "कारण (वैकल्पिक)", appliedToExchange: "एक्सचेंज में लागू",
  draftEditApply: "ड्राफ्ट — संपादित करें फिर लागू",
  today: "आज", noAttendanceRecords: "कोई उपस्थिति रिकॉर्ड नहीं", noWorkersToday: "इस तारीख को कोई कर्मचारी नहीं",
  done: "पूर्ण", working: "काम कर रहे", clockIn: "क्लॉक इन", clockOut: "क्लॉक आउट", workedHours: "काम",
  printAll: "सभी प्रिंट", searchBarcodePh: "नाम, बारकोड या ID खोजें…",
  sold: "बिका", printTag: "टैग प्रिंट", qtyLabel: "मात्रा",
  selectAll: "सभी चुनें", clearSelection: "चयन साफ़", printSelected: "चयनित प्रिंट",
  printNow: "प्रिंट", stickerPageOf: "पृष्ठ {current} / {total}",
  connectPrinter: "प्रिंटर कनेक्ट करें", disconnectPrinter: "डिस्कनेक्ट",
  printerConnected: "कनेक्टेड", connectingPrinter: "कनेक्ट हो रहा है…",
  printerStatusLabel: "स्थिति", printerNotConnected: "कनेक्ट नहीं",
  printerNoDeviceFound: "कोई संगत प्रिंटर नहीं मिला।",
  printerUnsupported: "इस उपकरण पर प्रिंटिंग उपलब्ध नहीं है।",
  printerCancelled: "प्रिंटर कनेक्शन रद्द किया गया।",
  printerPermissionDenied: "प्रिंटर अनुमति अस्वीकार की गई।",
  printerConnectFailed: "प्रिंटर से कनेक्ट नहीं हो सका।",
  printerPrintFailed: "प्रिंट विफल। प्रिंटर जाँचें और पुनः प्रयास करें।",
  printerPrintPending: "प्रिंटर कनेक्ट है। dtpweb टैग प्रिंट अभी सक्षम नहीं है।",
  tagPrinted: "टैग प्रिंट हुआ", tagsPrinted: "{count} टैग प्रिंट हुए",
  tagPrintSection: "टैग प्रिंट", sheetPrintSection: "A4 शीट स्टिकर",
  tagPreviewHint: "टैग पूर्वावलोकन (वास्तविक अनुपात)",
  exportJoshSvg: "SVG निर्यात",
  exportJoshPdf: "PDF निर्यात",
  exportWePrintCsv: "WePrint CSV निर्यात",
  revenue: "आय", percentOfTotal: "कुल का %", exportExcel: "Excel निर्यात",
  stepCategory: "श्रेणी चुनें", stepPeriod: "निर्यात अवधि", stepDates: "महीना और वर्ष",
  stepSummary: "पुष्टि और डाउनलोड", customRange: "कस्टम तारीख श्रेणी", month: "महीना",
  fromDate: "तारीख से", toDate: "तारीख तक", endDateAfterStart: "अंत तारीख शुरू के बाद होनी चाहिए",
  previewSummary: "पूर्वावलोकन", salesExportReady: "बिक्री निर्यात तैयार",
  downloadExcel: "Excel डाउनलोड", preparing: "तैयार…", startOver: "← फिर शुरू",
  ownerOnly: "केवल मालिक", hide: "छुपाएं", show: "दिखाएं", noAuditLogs: "कोई ऑडिट लॉग नहीं",
  unknown: "अज्ञात", couldNotLoadReport: "रिपोर्ट डेटा लोड नहीं हुआ",
  todayLabel: "आज", thisMonth: "इस महीने", thisYear: "इस वर्ष",
  diamond: "हीरा", platinum: "प्लैटिनम", other: "अन्य",
  exportFailed: "निर्यात विफल", excelDownloaded: "Excel डाउनलोड",
  reportTabSales: "बिक्री रिपोर्ट", reportTabInventory: "इन्वेंटरी और खरीद",
  invReportProductStock: "उत्पाद स्टॉक", invReportMaterialStock: "सामग्री स्टॉक",
  invReportStockMovements: "स्टॉक गतिविधि", invReportMaterialMovements: "सामग्री गतिविधि",
  invReportPurchases: "खरीद", invReportPayables: "बकाया खरीद राशि",
  invReportRefinements: "रिफाइनमेंट", invReportFinishedTrace: "तैयार उत्पाद ट्रेस",
  invReportExchanges: "एक्सचेंज",
  invSummaryProducts: "स्टॉक में उत्पाद", invSummaryPieces: "स्टॉक में नग",
  invSummaryFinishedWeight: "तैयार स्टॉक (ग्राम)", invSummaryMaterial: "उपलब्ध सामग्री (ग्राम)",
  invSummaryPendingPurchases: "बकाया खरीद राशि", invSummaryRecentMovements: "हाल की स्टॉक गतिविधि (7 दिन)",
  invStockMovementsGramHint: "मात्रा कॉलम pcs में हैं। ग्राम कॉलम वर्तमान प्रति-नग वजन का उपयोग करते हैं — ऐतिहासिक स्नैपशॉट नहीं।",
  invCol_sr_no: "क्रम", invCol_system_id: "सिस्टम ID", invCol_product_code: "उत्पाद कोड / बारकोड",
  invCol_material_lot_code: "मटीरियल लॉट", invCol_movement_ref: "मूवमेंट ref.",
  invCol_id: "सिस्टम ID", invCol_name: "नाम", invCol_barcode: "बारकोड", invCol_created_at: "दिनांक और समय",
  invCol_movement_type: "मूवमेंट प्रकार", invCol_reference: "संदर्भ", invCol_product_name: "उत्पाद",
  invCol_material_name: "मटीरियल", invCol_purchase_reference: "खरीद बिल", invCol_quantity: "मात्रा (pcs)",
  invCol_total_weight: "कुल वजन (g)", invCol_metal_type: "धातु", invCol_purity: "शुद्धता", invCol_status: "स्थिति",
  invCol_category: "श्रेणी", invCol_item_type_key: "वस्तु प्रकार", invCol_user_name: "उपयोगकर्ता", invCol_reason: "कारण",
  invCol_purchase_id: "खरीद ID", invCol_purchase_date: "खरीद तिथि", invCol_seller_source: "आपूर्तिकर्ता",
  invCol_remaining_weight: "शेष (g)", invCol_original_weight: "मूल (g)", invCol_weight_delta: "वजन परिवर्तन (g)",
  invCol_pcs_delta: "pcs परिवर्तन",
  invCol_quantity_delta: "परिवर्तन (pcs)", invCol_quantity_before: "पहले (pcs)", invCol_quantity_after: "बाद (pcs)",
  invCol_weight_per_piece: "वजन/pc (g)", invCol_movement_weight_grams: "अनुमानित वजन परिवर्तन (g)",
  invCol_display_code: "Display code", invCol_purchase_number: "Purchase no.", invCol_lot_code: "Lot code",
  productBarcodeLabel: "बारकोड / उत्पाद कोड", systemIdFootnote: "आंतरिक सिस्टम ID (लेबल पर नहीं)",
  materialLotRefLabel: "मटीरियल लॉट", movementRefLabel: "मूवमेंट संदर्भ",
  invMovementTypeFilter: "गतिविधि प्रकार", invApplyFilters: "फ़िल्टर लागू करें", invRows: "पंक्तियाँ",
  invReconciliationTitle: "मेल-जोड़ चेतावनी", invReconciliationHint: "ऑपरेशनल मात्रा/वजन लेजर इतिहास से मेल खाना चाहिए। अंतर केवल समीक्षा के लिए।",
  invReconciliationProducts: "उत्पाद मात्रा अंतर", invReconciliationMaterial: "सामग्री वजन अंतर",
  yes: "हाँ", no: "नहीं",
  openingStockTitle: "ओपनिंग स्टॉक", openingStockAction: "ओपनिंग स्टॉक", stockAdjustmentTitle: "स्टॉक समायोजन", stockAdjustmentAction: "स्टॉक समायोजन",
  openingQuantity: "ओपनिंग नग", currentQuantity: "वर्तमान नग",
  effectiveDate: "प्रभावी तिथि", systemQuantity: "सिस्टम नग", physicalCount: "भौतिक गिनती", difference: "अंतर",
  reason: "कारण",
  openingStockSuccess: "ओपनिंग स्टॉक दर्ज", openingStockFailed: "ओपनिंग स्टॉक विफल",
  stockAdjustSuccess: "स्टॉक समायोजित", stockAdjustFailed: "स्टॉक समायोजन विफल",
  openingQtyRequired: "ओपनिंग नग दर्ज करें", openingReasonRequired: "कारण आवश्यक (न्यूनतम 3 अक्षर)",
  physicalCountRequired: "भौतिक गिनती दर्ज करें", adjustReasonRequired: "कारण आवश्यक (न्यूनतम 3 अक्षर)",
  adjustNoChange: "भौतिक गिनती सिस्टम से मेल खाती है",
  confirmOpeningStock: "ओपनिंग स्टॉक पुष्टि", confirmStockAdjustment: "समायोजन पुष्टि",
  openingStockConfirmHint: "{qty} नग ({total}g कुल) ओपनिंग स्टॉक के रूप में जोड़े जाएंगे।",
  openingStockNotEligibleMaterial: "सामग्री से बना उत्पाद ओपनिंग स्टॉक नहीं ले सकता।",
  productMasterQtyZeroHint: "नए उत्पाद की मात्रा 0 से शुरू होती है। भौतिक स्टॉक ओपनिंग स्टॉक से जोड़ें।",
  productAvailableView: "उपलब्ध", productSoldOutView: "बिक चुका",
  catalogProductCount: "उत्पाद", catalogProductCountOne: "उत्पाद", catalogPieceCount: "नग", catalogPieceCountOne: "नग", catalogCountLegend: "उत्पाद · नग",
  huidPieceQuantity: "HUID वाली वस्तु एक नग है। मात्रा 1 होनी चाहिए।",
  barcodeHuidList: "HUID उत्पाद", barcodeNonHuidList: "बिना HUID", barcodeSoldOutList: "बिक चुका",
  barcodeSelectedCount: "{count} चयनित",
  trackingMode: "स्टॉक रखने का तरीका",
  trackingLabeled: "लेबल वाला टुकड़ा",
  trackingQuantity: "संख्या से स्टॉक",
  trackingDesign: "डिज़ाइन और रंग",
  variantColour: "रंग",
  variantWeightOptional: "अलग वजन हो तो",
  addColour: "रंग जोड़ें",
  removeColour: "हटाएँ",
  trackingDesignHint: "हर रंग की संख्या लिखें. डिज़ाइन खुद नहीं बिकता.",
  trackingQuantityHint: "स्टॉक में कितने टुकड़े हैं लिखें. अलग लेबल ज़रूरी नहीं.",
  designCombinedQty: "रंगों की कुल संख्या",
  addColourTitle: "रंग जोड़ें",
  colourQty: "नग",
  colourAdded: "रंग जुड़ गया",
  colourAddFailed: "रंग नहीं जुड़ सका",
  saveColour: "रंग सहेजें",
  colourSaved: "रंग बदल गया",
  colourSaveFailed: "रंग नहीं बदल सका",
  deactivateColour: "बंद करें",
  reactivateColour: "फिर चालू करें",
  colourDeactivated: "रंग बंद हो गया",
  colourReactivated: "रंग फिर चालू हो गया",
  variantInactiveBadge: "बंद",
  variantInactiveSale: "यह रंग नई बिक्री के लिए उपलब्ध नहीं है",
  adjustVariantStock: "स्टॉक समायोजन",
  designNotSoldHint: "यह डिज़ाइन नहीं बिकता. स्टॉक हर रंग पर रहता है.",
  barcodeViewPreview: "बारकोड देखें",
  materialOpeningTitle: "ओपनिंग सामग्री", materialOpeningAction: "ओपनिंग सामग्री",
  materialOpeningHint: "सिस्टम से पहले की सामग्री दर्ज करें। कोई खरीद नहीं बनेगी।",
  materialOpeningSuccess: "ओपनिंग सामग्री दर्ज", materialOpeningFailed: "ओपनिंग सामग्री विफल",
  materialAdjustmentTitle: "सामग्री समायोजन", materialAdjustmentAction: "वजन समायोजन",
  materialAdjustSuccess: "सामग्री समायोजित", materialAdjustFailed: "सामग्री समायोजन विफल",
  openingWeightGrams: "ओपनिंग वजन (ग्राम)", physicalWeightGrams: "भौतिक वजन (ग्राम)",
  systemWeight: "सिस्टम वजन", physicalWeightRequired: "भौतिक वजन दर्ज करें",
  materialName: "सामग्री नाम", materialNameRequired: "सामग्री नाम आवश्यक", openingWeightRequired: "ओपनिंग वजन आवश्यक",
  confirmMaterialOpening: "ओपनिंग सामग्री पुष्टि", confirmMaterialAdjustment: "सामग्री समायोजन पुष्टि",
  lotOriginOpening: "ओपनिंग",
  saleRecorded: "बिक्री दर्ज!", itemsLabel: "वस्तुएं", printGstInvoice: "GST इनवॉइस प्रिंट",
  hidePreview: "पूर्वावलोकन छुपाएं", showPreview: "इनवॉइस पूर्वावलोकन",
  viewSaleDetails: "बिक्री विवरण", backToSales: "बिक्री पर वापस",
  outOfStock: "स्टॉक नहीं", insufficientStock: "अपर्याप्त स्टॉक",
  saleAddProductTitle: "बिल में उत्पाद जोड़ें",
  saleAddStockTitle: "बिल के लिए स्टॉक जोड़ें",
  saleAddProductStockQty: "भौतिक मात्रा (नग)",
  saleAddProductStockHint: "योग्य होने पर ओपनिंग स्टॉक, अन्यथा मैनेजर द्वारा स्टॉक समायोजन।",
  saleAddProductCreateAndAdd: "बनाएं और बिल में जोड़ें",
  saleAddStockForBill: "स्टॉक जोड़ें और बिल में जोड़ें",
  saleAddProductFromBill: "नया उत्पाद जोड़ें",
  saleAddStockBtn: "स्टॉक जोड़ें",
  saleStockManagerRequired: "बिलिंग के दौरान स्टॉक जोड़ने के लिए मालिक/मैनेजर आवश्यक।",
  saleProductAddedToBill: "उत्पाद बिल में जोड़ा गया",
  saleAddProductQtyRequired: "सकारात्मक मात्रा दर्ज करें",
  saleAddToBillTitle: "बिल में आइटम जोड़ें",
  saleAddToBillSubmit: "बिल में जोड़ें",
  saleAddToBillHint: "यह केवल वर्तमान बिल में लाइन जोड़ता है। यह दुकान स्टॉक या Products पर नहीं दिखेगा।",
  saleAddToBillShort: "कस्टमाइज़्ड उत्पाद",
  saleCreateInventoryProductShort: "नया स्टॉक",
  saleCustomisedProductTitle: "कस्टमाइज़्ड उत्पाद",
  saleCustomisedProductSubmit: "बिल में जोड़ें",
  saleCustomisedProductHint: "इस ग्राहक के लिए कस्टम ऑर्डर दर्ज करता है और बिल-ओनली लाइन जोड़ता है (स्टॉक लेजर नहीं).",
  saleCustomisedProductFulfilHint: "पूरे हो रहे कस्टम ऑर्डर के लिए बिल-ओनली लाइन जोड़ता है (नया ऑर्डर नहीं, स्टॉक लेजर नहीं).",
  saleCustomisedProductShort: "कस्टमाइज़्ड उत्पाद",
  saleCustomisedProductAdded: "कस्टम ऑर्डर लाइन बिल में जोड़ी गई",
  customOrderSelectCustomerFirst: "कस्टमाइज़्ड उत्पाद से पहले ग्राहक चुनें.",
  customProductPhoto: "उत्पाद फ़ोटो जोड़ें",
  customProductPhotoSaved: "फोटो उत्पाद पर सहेजा",
  customProductPhotoAttachFailed: "फोटो अपलोड हुआ पर इस उत्पाद से नहीं जुड़ा। फिर कोशिश करें।",
  customOrders: "कस्टम ऑर्डर",
  customOrderNew: "नया कस्टम ऑर्डर",
  customOrderStatusRequested: "अनुरोधित",
  customOrderStatusInProgress: "प्रगति में",
  customOrderStatusReady: "तैयार",
  customOrderStatusBillDraft: "बिल ड्राफ्ट",
  customOrderStatusFulfilled: "पूर्ण",
  customOrderStatusCancelled: "रद्द",
  customOrderAgreedPrice: "सहमत मूल्य",
  customOrderCancelledImmutableHint: "रद्द ऑर्डर संपादित नहीं किए जा सकते। जरूरत हो तो उन्हीं विवरणों से नया ऑर्डर बनाएं। रद्द ऑर्डर इतिहास में रहता है।",
  customOrderCreateFromDetails: "विवरण से नया ऑर्डर बनाएं",
  exportAllCustomOrders: "सभी कस्टम ऑर्डर",
  exportSpecificDay: "विशिष्ट दिन",
  exportMonthlyReport: "मासिक रिपोर्ट",
  exportYearlyReport: "वार्षिक रिपोर्ट",
  customOrderFulfilSale: "बिक्री / बिल बनाएं",
  customOrderFulfillingBanner: "कस्टम ऑर्डर पूरा करें — लाइन आइटम और कुल सामान्य रूप से जोड़ें। इस ऑर्डर के लिए ग्राहक तय है।",
  customOrderStatusFulfilmentReview: "पूर्ति समीक्षा",
  customOrderStatusReadyForRebill: "पुनः बिल के लिए तैयार",
  customOrderVoidedFulfilmentHint: "लिंक की गई बिक्री रद्द हो गई। मूल बिल और इतिहास सुरक्षित है। प्रतिस्थापन बिल से पहले प्रबंधक की मंजूरी आवश्यक है।",
  customOrderApproveRebill: "प्रतिस्थापन बिल स्वीकृत करें",
  customOrderCreateReplacementSale: "प्रतिस्थापन बिक्री बनाएं",
  customOrderOriginalVoidedSale: "मूल रद्द बिक्री",
  customOrderReplacementSale: "प्रतिस्थापन बिक्री",
  customOrderReplacementVoidedSale: "रद्द प्रतिस्थापन बिक्री",
  saleAvailableProducts: "उपलब्ध उत्पाद",
  saleSearchProductsPh: "उत्पाद / बारकोड / ID खोजें",
  saleSearchByNamePh: "उत्पाद नाम से खोजें…",
  saleSearchByNameHint: "वस्तु खोजने के लिए उत्पाद नाम दर्ज करें।",
  salePcsAvailable: "नग उपलब्ध",
  adjustReasonPlaceholder: "जैसे नया स्टॉक मिला या भौतिक गिनती सुधार",
  adjustReasonFieldRequired: "कारण आवश्यक है",
  adjustReasonFieldTooShort: "कारण कम से कम 3 अक्षर का होना चाहिए",
  productLoadFailed: "उत्पाद लोड नहीं हुआ",
  retryLoad: "फिर कोशिश करें",
  cancelEdit: "रद्द करें",
  metalRateLabel: "धातु दर (₹/ग्रा)", applyToAllItems: "सभी वस्तुओं पर",
  fixedLabel: "₹ निश्चित", percentLabel: "% प्रतिशत", selectStaff: "स्टाफ चुनें",
  worker: "कर्मचारी", changeLabel: "बदलें", paymentDetails: "भुगतान विवरण",
  paymentMethodLabel: "भुगतान विधि", saleNotes: "नोट", outLabel: "खत्म",
  paymentRecorded: "भुगतान दर्ज", paymentFailed: "भुगतान विफल",
  allowPopupsPrint: "प्रिंट के लिए पॉपअप अनुमति दें",
  voidSale: "बिक्री रद्द", voidSaleTitle: "यह बिक्री रद्द करें?",
  voidSaleConfirm: "बिक्री VOIDED चिह्नित होगी और बेचा स्टॉक वापस होगा। मूल इनवॉइस और भुगतान इतिहास सुरक्षित रहेगा।",
  voidSaleReason: "रद्द करने का कारण", voidSaleReasonPh: "बिलिंग गलती लिखें…",
  voidSaleSuccess: "बिक्री रद्द और स्टॉक बहाल", voidSaleFailed: "बिक्री रद्द नहीं हो सकी",
  voided: "रद्द", voidedAt: "रद्द समय", voidedBy: "रद्द करने वाला", voidReason: "रद्द कारण",
  invoiceNoLabel: "इनवॉइस नं.",
  catChains: "चेन", catEarrings: "ईयररिंग", catPendants: "पेंडेंट", catRings: "अंगूठी",
  catBangles: "चूड़ी", catNecklaces: "हार",
  catLucky: "लकी", catBracelet: "ब्रेसलेट", catMala: "माला", catTops: "टॉप्स",
  catMangalsutra: "मंगलसूत्र", catBali: "बाली", catJhumka: "झुमका", catKada: "कड़ा",
  catPayal: "पायल", catToeRing: "बिछुआ", catRudraksha: "रुद्राक्ष", catAnklet: "नूपुर",
  catBrooch: "ब्रोच", catOtherJewellery: "अन्य आभूषण",
  failed: "विफल", loadBtn: "लोड", rateLabel: "दर", supplierLabel: "विक्रेता / स्रोत",
  itemsLabel2: "वस्तुएं", paidLabel: "चुकाया", payments: "भुगतान", addPayment: "जोड़ें",
  optionalNotes: "नोट (वैकल्पिक)", viewAttachedDoc: "संलग्न दस्तावेज़", even: "समान",
  lineItemNameOverride: "पंक्ति वस्तु नाम ओवरराइड",
  eligibilityCheckbox: "मैं पुष्टि करता/करती हूं कि लौटाई गई वस्तु अप्रयुक्त / केवल एक बार आज़माई गई है और एक्सचेंज के लिए पात्र है।",
  originalValueEditable: "मूल / एक्सचेंज मूल्य (संपादन)",
  exchangeConfirmedMsg: "एक्सचेंज पुष्टि",
  metalValueLabel: "धातु मूल्य",
  makingChargeAmtLabel: "मेकिंग चार्ज",
  taxableValueLabel: "कर योग्य मूल्य",
  makingChargePctLabel: "मेकिंग चार्ज %",
  welcomeTitle: "स्वागत है",
  noStaffYet: "अभी कोई स्टाफ नहीं", tapToAddStaff: "+ दबाकर कर्मचारी या मैनेजर जोड़ें",
  profileTab: "प्रोफ़ाइल", idProofsTab: "ID प्रमाण",
  statusLabel: "स्थिति", roleLabel: "भूमिका", profileSaved: "प्रोफ़ाइल सहेजी", failedSaveChanges: "बदलाव सहेजने में विफल",
  documentRemoved: "दस्तावेज़ हटाया", failedRemoveDocument: "दस्तावेज़ हटाने में विफल",
  staffFieldsRequired: "नाम, मोबाइल और PIN आवश्यक",
  managerAdded: "मैनेजर जोड़ा", workerAdded: "कर्मचारी जोड़ा", failedAddStaff: "स्टाफ जोड़ने में विफल",
  staffRemoved: "स्टाफ हटाया", failedRemoveStaff: "स्टाफ हटाने में विफल",
  joiningDateLabel: "जॉइनिंग तारीख", internalNotesPh: "आंतरिक नोट (वैकल्पिक)",
  cancelPinReset: "PIN रीसेट रद्द", resetLoginPin: "लॉगिन PIN रीसेट",
  newPinPh6: "नया PIN (4–6 अंक)", pinUpdateOnSave: "सहेजने पर PIN अपडेट होगा",
  uploadIdDocument: "ID दस्तावेज़ अपलोड", chooseFileUpload: "फ़ाइल चुनें और अपलोड",
  docUploadHint: "JPG, PNG, PDF · अधिकतम 20 MB",
  noDocumentsYet: "अभी कोई दस्तावेज़ नहीं", saveChanges: "बदलाव सहेजें",
  removeStaffMember: "स्टाफ हटाएं", removeStaffConfirm: "स्टाफ हटाएं?",
  removeStaffWarning: "यह खाता और सभी दस्तावेज़ स्थायी हटाता है। निष्क्रिय स्थिति पर विचार करें।",
  removing: "हटा रहे…",
  docAadhaar: "आधार कार्ड", docPan: "PAN कार्ड", docDrivingLicence: "ड्राइविंग लाइसेंस",
  docPassport: "पासपोर्ट", docOther: "अन्य ID प्रमाण",
  emailOptionalPh: "ईमेल (वैकल्पिक)", addressOptionalPh: "पता (वैकल्पिक)",
  loginPinPh6: "लॉगिन PIN (4–6 अंक) *",
  fullNameRequiredPh: "पूरा नाम *", mobileRequiredPh: "मोबाइल नं. *",
  activeStatus: "सक्रिय", inactiveStatus: "निष्क्रिय", inactiveBadge: "निष्क्रिय",
  roleShortMgr: "मैनेजर", roleShortWorker: "कर्मचारी", emailLabel: "ईमेल",
  todaysAttendance: "आज की उपस्थिति", updateClockIn: "इन अपडेट", updateClockOut: "आउट अपडेट",
  enterPinConfirm: "पुष्टि के लिए PIN दर्ज करें", currentTimeCannotChange: "वर्तमान समय — बदला नहीं जा सकता",
  staffAttendance: "स्टाफ उपस्थिति", barcodeManagement: "बारकोड प्रबंधन",
  staffAttendanceDesc: "कर्मचारी क्लॉक-इन/आउट रिकॉर्ड देखें",
  barcodeManagementDesc: "उत्पाद बारकोड टैग बनाएं, प्रिंट और रिप्रिंट",
  welcomeBack: "वापसी पर स्वागत", managerBadge: "मैनेजर",
  myAttendance: "मेरी उपस्थिति", staffToday: "आज के स्टाफ", notIn: "उपस्थित नहीं",
  photoUploaded: "फ़ोटो अपलोड", photoUploadFailedFormat: "फ़ोटो अपलोड विफल — फ़ाइल जांचें",
  photoOptimizing: "अनुकूलन",
  fillRequiredFields: "सभी आवश्यक फ़ील्ड भरें",
  qtyZeroOrGreater: "मात्रा शून्य या अधिक हो",
  netWeightRequired: "शुद्ध वजन शून्य से अधिक हो",
  productAdded: "उत्पाद जोड़ा", productAddedBarcode: "बारकोड: {barcode}",
  failedAddProduct: "उत्पाद जोड़ने में विफल", editPurities: "शुद्धता संपादित",
  doneEditingPurities: "पूर्ण", autoBarcodePh: "खाली हो तो ऑटो",
  barcodeAssigned: "बारकोड सौंपा", failedAssignBarcode: "बारकोड सौंपने में विफल",
  productUpdated: "उत्पाद अपडेट", failedUpdateProduct: "उत्पाद अपडेट विफल",
  productDeleted: "उत्पाद हटाया", failedDeleteProduct: "हटाने में विफल",
  editProduct: "उत्पाद संपादित",
  editingProduct: "संपादन {name}",
  stockQuantityReadOnlyHelp: "स्टॉक मात्रा बिक्री, खरीद, एक्सचेंज, तैयार उत्पाद निर्माण या अधिकृत इन्वेंटरी समायोजन से बदलती है।",
  productQuantityInvalid: "मात्रा पूर्ण संख्या होनी चाहिए (0 या अधिक)।",
  makingChargeLabel: "मेकिंग चार्ज",
  salesHistory: "बिक्री इतिहास", saleRef: "बिक्री #{id}", productIdLabel: "उत्पाद ID",
  assignBarcode: "बारकोड सौंपें", searchByNameBarcode: "नाम या बारकोड से खोजें…",
  outShort: "खत्म",
  purityMismatchWarning: "सहेजने से पहले धातु या शुद्धता सुधारें।",
  correctMetalPurity: "धातु और शुद्धता मेल नहीं खाते",
  sectionItem: "वस्तु", sectionMetal: "धातु", sectionPurity: "शुद्धता", sectionWeight: "वजन",
  sectionPricing: "मूल्य", sectionInventory: "स्टॉक",
  goldPurityHint: "सोने का कैरेट/शुद्धता चुनें।",
  silverPurityHint: "चांदी की शुद्धता चुनें, जैसे 925।",
  metalLabel: "धातु",
  enterPin4: "4-अंक PIN दर्ज करें", customerLoginCreated: "ग्राहक लॉगिन बना",
  failedCreateLogin: "लॉगिन बनाने में विफल", nameRequired: "नाम आवश्यक",
  contactUpdated: "संपर्क अपडेट", customerLogin: "ग्राहक लॉगिन",
  linkedLoginAccount: "लिंक्ड लॉगिन (यूज़र #{id})",
  createLogin: "लॉगिन बनाएं", creatingLogin: "बना रहे…",
  pin4Placeholder: "4-अंक PIN", nameMobileRequired: "नाम और मोबाइल आवश्यक",
  customerAdded: "ग्राहक जोड़ा", failedAddCustomer: "ग्राहक जोड़ने में विफल",
  syncCustomersFromBills: "बिल रिकॉर्ड से ग्राहक सिंक",
  whatsappBroadcast: "WhatsApp ब्रॉडकास्ट",
  billDeleted: "बिल हटाया", failedDeleteBill: "हटाने में विफल",
  couldNotLoadPreview: "फ़ाइल पूर्वावलोकन लोड नहीं हुआ",
  pdfAttachedSuccess: "PDF जुड़ा", failedAttachPdf: "PDF जोड़ने में विफल",
  failedShareLink: "शेयर लिंक बनाने में विफल", billCopied: "बिल विवरण कॉपी",
  failedCopy: "कॉपी विफल", noPdfFiles: "कोई PDF फ़ाइल नहीं",
  onlyPdfSupported: "केवल PDF फ़ाइल समर्थित।",
  relinkFailed: "री-लिंक विफल",
  relinkConfirmTitle: "स्कैन बिल फिर से जोड़ें?",
  relinkConfirmBody: "फ़ाइल नाम एक ही खुले रिकॉर्ड से मेल खाए तभी स्कैन जुड़ेगा। पहले से जुड़े स्कैन नहीं बदलेंगे।",
  relinkConfirmAction: "पुष्टि करें",
  smartMatchingTitle: "स्मार्ट मैचिंग कैसे काम करती है",
  matchingByLabel: "मैचिंग इनसे:",
  sellerNameRequired: "विक्रेता नाम और मोबाइल आवश्यक",
  netPayableRequired: "देय राशि आवश्यक",
  purchaseBillSaved: "खरीद बिल सहेजा", failedSavePurchaseBill: "बिल सहेजने में विफल",
  idProofUploaded: "ID प्रमाण अपलोड", idProofUploadFailed: "ID अपलोड विफल",
  fullNameSellerPh: "विक्रेता का पूरा नाम", streetAreaPh: "गली / क्षेत्र",
  cityPh: "शहर", ratePerGramPh: "दर प्रति ग्राम",
  autoCalculatedPh: "ऑटो गणना", totalPayablePh: "कुल देय राशि",
  purchaseRemarksPh: "इस खरीद के बारे में अतिरिक्त नोट...",
  recordPurchaseBill: "खरीद बिल दर्ज", sellerDetails: "विक्रेता विवरण",
  itemDetails: "वस्तु विवरण",
  validNetWeightRequired: "मान्य शुद्ध वजन दर्ज करें।",
  noCustomersFor: "\"{query}\" के लिए कोई ग्राहक नहीं",
  tapUploadPhoto: "फ़ोटो लें या अपलोड करें",
  chooseFromGallery: "गैलरी",
  takePhoto: "कैमरा",
  useThisPhoto: "फ़ोटो इस्तेमाल करें",
  retakePhoto: "फिर से लें",
  chooseAgain: "फिर चुनें",
  cameraFallbackHint: "कैमरा न खुले तो गैलरी चुनें.",
  capturePhoto: "फ़ोटो कैप्चर करें",
  cameraStarting: "कैमरा शुरू हो रहा है…",
  cameraPermissionDenied: "कैमरा अनुमति नहीं मिली। ब्राउज़र सेटिंग में कैमरा अनुमति दें, या गैलरी चुनें।",
  cameraUnavailable: "इस डिवाइस पर कैमरा उपलब्ध नहीं है। गैलरी से फ़ोटो चुनें।",
  cameraUnsupported: "यह ब्राउज़र लाइव कैमरा नहीं खोल सकता। गैलरी चुनें।",
  customOrderScreenshot: "डिज़ाइन रेफ़रेंस",
  customOrderDesignReference: "डिज़ाइन रेफ़रेंस",
  customOrderNoPhoto: "इस ऑर्डर से कोई फ़ोटो जुड़ा नहीं है",
  customOrderHandoverPhotoKept: "बिक्री हैंडओवर फ़ोटो अलग सुरक्षित है और बदली नहीं गई.",
  customOrderPhotoNeedsProduct: "फ़ोटो जोड़ने से पहले इस ऑर्डर को उत्पाद से लिंक करें.",

  grossWtField: "कुल वजन (ग्रा)", netWtField: "शुद्ध वजन (ग्रा)", makingChargeField: "मेकिंग चार्ज",
  pricingModeLabel: "कीमत", pricingMetalPlusMaking: "धातु दर + मेकिंग चार्ज", pricingFixedDesign: "निश्चित डिज़ाइन कीमत",
  designMetalMakingHint: "रंग सामान्य जेवर की तरह बिकते हैं: वजन × दर + मेकिंग, फिर GST.",
  restoreMetalMaking: "धातु दर + मेकिंग पर बदलें",
  legacyFixedDesignNotice: "इस डिज़ाइन पर पुरानी निश्चित कीमत है। वापस बदलने तक नए बिल उसी का उपयोग करेंगे।",
  multiPieceToggle: "एक ही नाम के कई पीस जोड़ें",
  multiPieceHint: "साझा विवरण एक बार। हर पीस का वजन, HUID और बारकोड अलग।",
  multiPieceHuidRequired: "हर पीस के लिए अलग HUID चाहिए",
  duplicateHuidInForm: "एक ही HUID दो बार है",
  multiPieceCreated: "{count} पीस जोड़े गए",
  pieceLabel: "पीस {n}",
  addPiece: "और पीस जोड़ें",
  removePiece: "पीस हटाएँ",
  setAsPrimaryPhoto: "मुख्य फोटो बनाएँ",
  primaryPhotoBadge: "मुख्य",
  removePhoto: "फोटो हटाएँ",
  photoRemoved: "फोटो हटाई",
  primaryPhotoUpdated: "मुख्य फोटो बदली",
  scannedProductPhoto: "स्कैन की गई वस्तु",
  designPriceLabel: "डिज़ाइन कीमत", designPriceHint: "यह एक पीस की बिक्री कीमत है। GST अलग जुड़ेगा। यह मेकिंग चार्ज नहीं है।",
  designPriceLine: "डिज़ाइन कीमत", pricingSharedHint: "हर रंग यही कीमत इस्तेमाल करता है।",
  selectWorkerTitle: "स्टाफ चुनें",
  scanBarcodePh: "बारकोड स्कैन या टाइप…", searchProductNamePh: "उत्पाद नाम खोजें…",
  searchProductIdPh: "उत्पाद ID दर्ज…", newSaleTitle: "नई बिक्री", addItemsBelow: "नीचे वस्तुएं जोड़ें",
  findProduct: "उत्पाद खोजें", searchModeBarcode: "बारकोड", searchModeName: "नाम", searchModeId: "ID",
  cameraScan: "कैमरा स्कैन", scannerReadyLabel: "स्कैनर तैयार", usbBtScanner: "USB/BT स्कैनर",
  scanReadyPh: "तैयार — अब स्कैन करें…",
  addAnotherProduct: "दूसरा उत्पाद / वस्तु जोड़ें", billedBy: "बिल किया", billedByRequired: "स्टाफ चुनें…",
  billPhoto: "बिल फ़ोटो", billPhotoOptional: "(वैकल्पिक)", photoSavedToBills: "फ़ोटो बिल में सहेजा",
  paidFullAmount: "पूरी राशि चुकाई", advancePaidLabel: "अग्रिम (₹)", remainingLabel: "शेष",
  gstBreakdown: "GST @ 3% (1.5% CGST + 1.5% SGST)", itemTotalInclGst: "वस्तु कुल (GST सहित)",
  metalCalc: "धातु", stoneWastage: "पत्थर/बर्बादी", notCharged: "चार्ज नहीं", makingLabel: "मेकिंग",
  pleaseFillIn: "कृपया भरें:", noProductForBarcode: "उत्पाद नहीं मिला:", scanCodeInvalid: "अमान्य कोड — MLJ QR टैग स्कैन करें",
  failedRecordSale: "बिक्री दर्ज विफल", itemsCountSuffix: "वस्तु(एं)",
  browseAddCustomer: "सभी देखें / नया ग्राहक", addNewCustomerShort: "नया ग्राहक जोड़ें",
  availShort: "उपलब्ध", gstPercentLabel: "GST (3%)", metalRateExample: "जैसे 6000",
  cardPayment: "कार्ड", mixedPayment: "मिश्र", bankPayment: "बैंक",
};

export const translations: Record<Language, Translations> = { en, gu, hi };

export function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "gu" || value === "hi";
}

export function resolveLanguage(value: unknown): Language {
  return isLanguage(value) ? value : "en";
}

export function t(lang: Language, key: keyof Translations): string {
  const table = translations[resolveLanguage(lang)];
  const value = table[key] ?? translations.en[key];
  if (value != null && value !== "") return value;
  if (import.meta.env?.DEV) {
    console.warn(`[i18n] missing translation: ${String(key)} (${lang})`);
  }
  return String(key);
}

/** Maps inventory report / export column keys to translation keys. */
const INVENTORY_COLUMN_KEYS: Record<string, keyof Translations> = {
  sr_no: "invCol_sr_no",
  id: "invCol_system_id",
  product_code: "invCol_product_code",
  material_lot_code: "invCol_material_lot_code",
  movement_ref: "invCol_movement_ref",
  name: "invCol_name",
  barcode: "invCol_barcode",
  created_at: "invCol_created_at",
  movement_type: "invCol_movement_type",
  reference: "invCol_reference",
  product_name: "invCol_product_name",
  material_name: "invCol_material_name",
  purchase_reference: "invCol_purchase_reference",
  quantity: "invCol_quantity",
  total_weight: "invCol_total_weight",
  metal_type: "invCol_metal_type",
  purity: "invCol_purity",
  status: "invCol_status",
  category: "invCol_category",
  item_type_key: "invCol_item_type_key",
  user_name: "invCol_user_name",
  reason: "invCol_reason",
  purchase_id: "invCol_purchase_id",
  purchase_date: "invCol_purchase_date",
  seller_source: "invCol_seller_source",
  remaining_weight: "invCol_remaining_weight",
  original_weight: "invCol_original_weight",
  weight_delta: "invCol_weight_delta",
  pcs_delta: "invCol_pcs_delta",
  quantity_delta: "invCol_quantity_delta",
  quantity_before: "invCol_quantity_before",
  quantity_after: "invCol_quantity_after",
  weight_per_piece: "invCol_weight_per_piece",
  movement_weight_grams: "invCol_movement_weight_grams",
  display_code: "invCol_display_code",
  purchase_number: "invCol_purchase_number",
  lot_code: "invCol_lot_code",
};

export function inventoryColumnLabel(lang: Language, column: string): string {
  const i18nKey = INVENTORY_COLUMN_KEYS[column];
  if (i18nKey) {
    const label = t(lang, i18nKey);
    if (label !== String(i18nKey)) return label;
  }
  return column.replace(/_/g, " ");
}

export function assertTranslationParity(): string[] {
  const enKeys = Object.keys(translations.en) as (keyof Translations)[];
  const missing: string[] = [];
  for (const lang of ["gu", "hi"] as const) {
    for (const key of enKeys) {
      if (translations[lang][key] == null || translations[lang][key] === "") {
        missing.push(`${lang}.${String(key)}`);
      }
    }
  }
  return missing;
}
