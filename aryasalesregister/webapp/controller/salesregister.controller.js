sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/export/Spreadsheet",
    "sap/ui/core/format/DateFormat"
], function (
    Controller, JSONModel, MessageToast, MessageBox,
    Filter, FilterOperator, Spreadsheet, DateFormat
) {
    "use strict";

    const PAGE_SIZE = 20000;

    // ✅ Server-side distinct configuration
    const SERVER_SIDE_DISTINCT_CONFIG = {
        enabled: true,
        compareFields: [
            "BillingDocument",
            "BillingDocumentItem",
            "ConditionType",
            "CreationDate",
            "SalesDocument",
            "ConditionAmount",
            "TransactionCurrency",
            "BillingDocumentDate"
        ]
    };

    return Controller.extend("aryasalesregister.controller.salesregister", {

        _CONSTANTS: {
            SERVICE_URLS: {
                SALES_REGISTER: "/YY1_SALESREGISTER",
                SALES_ORDER: "/A_SalesOrder"
            },
            CONDITION_TYPES: {
                BASE_PRICE: "PPR0",
                DISCOUNT: "DRV1",
                ADDITIONAL_CHARGES: "ZDV2",
                IGST: "JOIG",
                CGST: "JOCG",
                SGST: "JOSG",
                TCS: "ZTCS",
                DELAY_CHARGES: "ZDV4"
            },
            CUSTOMER_TYPES: {
                B2B: "B2B",
                B2C: "B2C"
            },
            ZXT_TEXT_IDS: {
                WAREHOUSE_CODE: "ZXT1",
                WAREHOUSE_STATE: "ZXT2",
                WAREHOUSE_LOCATION: "ZXT3",
                CONTRACT_ID: "ZXT4",
                BILLING_DURATION: "ZXT5",
                NARRATION: "ZXT6",
                CLUSTER_ID: "ZXT8"
            },
            ALL_COLUMNS: [
                "invoiceDateCol", "aryaDTRCol", "sapInvoiceCol", "contractIdCol",
                "customerInfoCol", "customerStateCol", "shipToCol", "customerGSTINCol",
                "paymentTermsCol", "salesOrderCol", "dueDateCol", "plantCol",
                "invoiceTypeCol", "taxCodeCol", "customerCodeCol", "headOfficeCol",
                "custGroup1Col", "custGroup2Col", "custGroup3Col", "custGroup4Col", "custGroup5Col",
                "customerTypeCol", "billingDurationCol", "salesDivisionCol", "distChannelCol",
                "glCodeCol", "controlCodeCol", "materialCodeCol", "materialDescCol",
                "panCol", "taxableAmountCol", "discountCol", "addChargesCol",
                "igstCol", "cgstCol", "sgstCol", "invoiceAmountCol", "profitCenterCol",
                "warehouseCodeCol", "warehouseStateCol", "warehouseLocationCol", "clusterIdCol",
                "parentInvoiceCol", "parentInvoiceDateCol", "eInvoiceStatusCol", "eWayBillStatusCol",
                "quantityCol", "ratePerMTCol", "delayChargesCol", "ewayBillCol",
                "ewayBillDateCol", "eInvoiceDateCol", "tcsCol", "irnCol", "narrationCol"
            ],
            DEFAULT_COLUMNS: [
                "invoiceDateCol", "aryaDTRCol", "sapInvoiceCol", "contractIdCol",
                "customerInfoCol", "customerStateCol", "shipToCol", "customerGSTINCol",
                "paymentTermsCol", "salesOrderCol", "dueDateCol", "plantCol",
                "invoiceTypeCol", "taxCodeCol", "customerCodeCol", "headOfficeCol",
                "custGroup1Col", "custGroup2Col", "custGroup3Col", "custGroup4Col", "custGroup5Col",
                "customerTypeCol", "billingDurationCol", "salesDivisionCol", "distChannelCol",
                "glCodeCol", "controlCodeCol", "materialCodeCol", "materialDescCol",
                "panCol", "taxableAmountCol", "discountCol", "addChargesCol",
                "igstCol", "cgstCol", "sgstCol", "invoiceAmountCol", "profitCenterCol",
                "warehouseCodeCol", "warehouseStateCol", "warehouseLocationCol", "clusterIdCol",
                "parentInvoiceCol", "parentInvoiceDateCol", "eInvoiceStatusCol", "eWayBillStatusCol",
                "quantityCol", "ratePerMTCol", "delayChargesCol", "ewayBillCol",
                "ewayBillDateCol", "eInvoiceDateCol", "tcsCol", "irnCol", "narrationCol"
            ]
        },

        /* ============================================
         * INITIALIZATION
         * ============================================ */

        onInit: function () {
            console.log("🚀 Sales Register Controller initializing...");

            this.oDateFormat = DateFormat.getDateInstance({
                pattern: "dd-MMM-yyyy"
            });

            this._initializeModels();
            this._validateConfiguration();
            this._loadColumnSettings();
            this._initializeServices();
            this._initializeDateControls();

            if (window.addEventListener) {
                window.addEventListener('resize', this._fixTableScrollBars.bind(this));
            }
            console.log("✅ Controller initialized successfully");
        },

        onExit: function () {
            [this._oDetailDialog, this._oRowDetailsDialog].forEach(dialog => {
                if (dialog) dialog.destroy();
            });
            if (window.removeEventListener) {
                window.removeEventListener('resize', this._fixTableScrollBars.bind(this));
            }
        },

        onAfterRendering: function () {
            this._fixTableScrollBars();
            this._setupFixedColumns();
        },

        _initializeModels: function () {
            const modelDefinitions = {
                salesData: {
                    results: [], count: 0, totalCount: 0, originalRecordCount: 0,
                    totalAmount: 0, recordsWithTextData: 0, lastLoadTime: null, rawResults: []
                },
                filterData: {
                    billingDocument: "",
                    salesOrder: "",
                    companyCode: "",
                    billingDocumentType: "",
                    dateSelectionType: "range",
                    fromDate: null,
                    toDate: null,
                    singleDate: null,
                    pagingTop: PAGE_SIZE,
                    groupingMethod: "salesDocAndItems",
                    autoRefresh: false,
                    showConditionDetails: true
                },
                loadingState: {
                    loading: false, currentOperation: "", progress: 0,
                    totalSteps: 0, currentStep: 0
                },
                pagination: {
                    hasMore: false,
                    currentSkip: 0,              // For display compatibility
                    rawServerPosition: 0,        // ✅ NEW: Track raw server position
                    pageSize: PAGE_SIZE,
                    totalRecords: 0,
                    loadedRecords: 0
                },
                salesText: {
                    textData: {}, loadedSalesOrders: []
                }
            };

            Object.entries(modelDefinitions).forEach(([name, data]) => {
                this.getView().setModel(new JSONModel(data), name);
            });
        },

        _initializeServices: function () {
            sap.ui.require(
                ["aryasalesregister/services/SalesOrderTextService"],
                (SalesOrderTextService) => {
                    this.salesOrderTextService = new SalesOrderTextService(this);
                    console.log("✅ SalesOrderTextService initialized");
                },
                (error) => {
                    console.warn("⚠️ SalesOrderTextService not available:", error);
                    this.salesOrderTextService = null;
                }
            );
        },

        _validateConfiguration: function () {
            const salesModel = this.getView().getModel();
            if (!salesModel) {
                const component = this.getOwnerComponent();
                const componentModel = component?.getModel();
                if (componentModel) {
                    this.getView().setModel(componentModel);
                    console.log("✅ Sales Register Model set from component");
                } else {
                    console.error("❌ Sales Register Model not found");
                    MessageBox.error("Sales Register service not configured. Check manifest.json.");
                    return false;
                }
            }
            console.log("✅ Sales Register Model validated");
            return true;
        },

        _initializeDateControls: function () {
            const today = new Date();
            const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
            const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);

            const filterModel = this.getView().getModel("filterData");
            filterModel.setProperty("/fromDate", firstDay.toISOString());
            filterModel.setProperty("/toDate", lastDay.toISOString());

            const dateRangeControl = this.byId("dateRangeFilter");
            if (dateRangeControl) {
                dateRangeControl.setDateValue(firstDay);
                dateRangeControl.setSecondDateValue(lastDay);
                console.log("✅ Date range control initialized:", firstDay, "to", lastDay);
            }
        },

        _setupFixedColumns: function () {
            const table = this.byId("salesTable");
            if (table && table.setFixedColumnCount) {
                table.setFixedColumnCount(3);
                console.log("✅ Fixed columns configured for scroll sync");
            }
        },

        /* ============================================
         * DATE FILTER HANDLERS
         * ============================================ */

        onDateSelectionTypeChange: function (oEvent) {
            const selectedKey = oEvent.getSource().getSelectedKey();
            const filterModel = this.getView().getModel("filterData");
            filterModel.setProperty("/dateSelectionType", selectedKey);

            if (selectedKey === "range") {
                filterModel.setProperty("/singleDate", null);
                const dateRange = this.byId("dateRangeFilter");
                if (dateRange && !dateRange.getDateValue()) {
                    const today = new Date();
                    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
                    const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);

                    filterModel.setProperty("/fromDate", firstDay.toISOString());
                    filterModel.setProperty("/toDate", lastDay.toISOString());
                    dateRange.setDateValue(firstDay);
                    dateRange.setSecondDateValue(lastDay);
                }
            } else {
                filterModel.setProperty("/fromDate", null);
                filterModel.setProperty("/toDate", null);
            }

            MessageToast.show(`Date selection changed to ${selectedKey === "range" ? "Date Range" : "Single Date"}`);
        },

        onDateRangeChange: function (oEvent) {
            const oDateRangeSelection = oEvent.getSource();
            const oFilterModel = this.getView().getModel("filterData");

            const oFromDate = oDateRangeSelection.getDateValue();
            const oToDate = oDateRangeSelection.getSecondDateValue();

            if (oFromDate && oToDate) {
                oFilterModel.setProperty("/fromDate", oFromDate.toISOString());
                oFilterModel.setProperty("/toDate", oToDate.toISOString());
                oFilterModel.setProperty("/singleDate", null);
                console.log("✅ Date range manually selected:", oFromDate, "to", oToDate);
            }
        },

        onSingleDateChange: function (oEvent) {
            const oDatePicker = oEvent.getSource();
            const oFilterModel = this.getView().getModel("filterData");

            const oDate = oDatePicker.getDateValue();

            if (oDate) {
                oFilterModel.setProperty("/singleDate", oDate.toISOString());
                oFilterModel.setProperty("/fromDate", null);
                oFilterModel.setProperty("/toDate", null);
                console.log("✅ Single date manually selected:", oDate);
            }
        },

        /* ============================================
         * QUICK FILTER METHODS
         * ============================================ */

        onQuickFilterToday: function () {
            const today = new Date();
            this._setQuickFilterDate("single", today, null);
            MessageToast.show("Filter set to today");
            this.onLoadData();
        },

        onQuickFilterYesterday: function () {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            this._setQuickFilterDate("single", yesterday, null);
            MessageToast.show("Filter set to yesterday");
            this.onLoadData();
        },

        onQuickFilterLast7Days: function () {
            const today = new Date();
            const sevenDaysAgo = new Date();
            sevenDaysAgo.setDate(today.getDate() - 7);
            this._setQuickFilterDate("range", sevenDaysAgo, today);
            MessageToast.show("Filter set to last 7 days");
            this.onLoadData();
        },

        onQuickFilterLast30Days: function () {
            const today = new Date();
            const thirtyDaysAgo = new Date();
            thirtyDaysAgo.setDate(today.getDate() - 30);
            this._setQuickFilterDate("range", thirtyDaysAgo, today);
            MessageToast.show("Filter set to last 30 days");
            this.onLoadData();
        },

        onQuickFilterLast90Days: function () {
            const today = new Date();
            const ninetyDaysAgo = new Date();
            ninetyDaysAgo.setDate(today.getDate() - 90);
            this._setQuickFilterDate("range", ninetyDaysAgo, today);
            MessageToast.show("Filter set to last 90 days");
            this.onLoadData();
        },

        onQuickFilterThisWeek: function () {
            const today = new Date();
            const firstDayOfWeek = new Date(today);
            firstDayOfWeek.setDate(today.getDate() - today.getDay());
            this._setQuickFilterDate("range", firstDayOfWeek, today);
            MessageToast.show("Filter set to this week");
            this.onLoadData();
        },

        onQuickFilterCurrentMonth: function () {
            const today = new Date();
            const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
            const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
            this._setQuickFilterDate("range", firstDay, lastDay);
            MessageToast.show("Filter set to current month");
            this.onLoadData();
        },

        onQuickFilterLastMonth: function () {
            const today = new Date();
            const firstDay = new Date(today.getFullYear(), today.getMonth() - 1, 1);
            const lastDay = new Date(today.getFullYear(), today.getMonth(), 0);
            this._setQuickFilterDate("range", firstDay, lastDay);
            MessageToast.show("Filter set to last month");
            this.onLoadData();
        },

        onQuickFilterCurrentQuarter: function () {
            const today = new Date();
            const quarter = Math.floor(today.getMonth() / 3);
            const firstDay = new Date(today.getFullYear(), quarter * 3, 1);
            const lastDay = new Date(today.getFullYear(), (quarter + 1) * 3, 0);
            this._setQuickFilterDate("range", firstDay, lastDay);
            MessageToast.show("Filter set to current quarter");
            this.onLoadData();
        },

        onQuickFilterCurrentYear: function () {
            const today = new Date();
            const firstDay = new Date(today.getFullYear(), 0, 1);
            const lastDay = new Date(today.getFullYear(), 11, 31);
            this._setQuickFilterDate("range", firstDay, lastDay);
            MessageToast.show("Filter set to current year");
            this.onLoadData();
        },

        _setQuickFilterDate: function (type, fromOrSingleDate, toDate) {
            const filterModel = this.getView().getModel("filterData");
            filterModel.setProperty("/dateSelectionType", type);

            if (type === "range") {
                filterModel.setProperty("/fromDate", fromOrSingleDate.toISOString());
                filterModel.setProperty("/toDate", toDate.toISOString());
                filterModel.setProperty("/singleDate", null);

                const dateRangeControl = this.byId("dateRangeFilter");
                if (dateRangeControl) {
                    dateRangeControl.setDateValue(fromOrSingleDate);
                    dateRangeControl.setSecondDateValue(toDate);
                }
            } else {
                filterModel.setProperty("/singleDate", fromOrSingleDate.toISOString());
                filterModel.setProperty("/fromDate", null);
                filterModel.setProperty("/toDate", null);

                const datePicker = this.byId("singleDateFilter");
                if (datePicker) {
                    datePicker.setDateValue(fromOrSingleDate);
                }
            }
        },

        onClearFilters: function () {
            console.log("🧹 Clearing all filters...");
            const filterModel = this.getView().getModel("filterData");
            const today = new Date();
            const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

            filterModel.setData({
                billingDocument: "",
                salesOrder: "",
                companyCode: "",
                billingDocumentType: "",
                dateSelectionType: "range",
                fromDate: firstDayOfMonth.toISOString(),
                toDate: today.toISOString(),
                singleDate: null,
                pagingTop: PAGE_SIZE,
                groupingMethod: "salesDocAndItems",
                autoRefresh: false,
                showConditionDetails: true
            });

            const dateRangeControl = this.byId("dateRangeFilter");
            if (dateRangeControl) {
                dateRangeControl.setDateValue(firstDayOfMonth);
                dateRangeControl.setSecondDateValue(today);
            }

            this._resetDataModels();
            MessageToast.show("Filters cleared to current month range");
        },

        onClearDateFilters: function () {
            const filterModel = this.getView().getModel("filterData");
            const dateType = filterModel.getProperty("/dateSelectionType");

            if (dateType === "range") {
                filterModel.setProperty("/fromDate", null);
                filterModel.setProperty("/toDate", null);
                MessageToast.show("Date range cleared");
            } else {
                filterModel.setProperty("/singleDate", null);
                MessageToast.show("Single date cleared");
            }
        },

        /* ============================================
         * DATA LOADING - MAIN METHODS
         * ============================================ */

        onLoadData: function () {
            const errors = this._validateFilterData();
            if (errors.length > 0) {
                MessageBox.error("Date Validation Error:\n\n" + errors.join("\n"));
                return;
            }

            // Reset and load FIRST batch only
            this.getView().getModel("pagination").setProperty("/currentSkip", 0);
            this._loadData(0, true);
        },

        onLoadMoreData: function () {
            const paginationModel = this.getView().getModel("pagination");
            const { hasMore, currentSkip, loadedRecords, totalRecords } = paginationModel.getData();

            if (!hasMore) {
                MessageToast.show("✅ All records have been loaded!");
                return;
            }

            try {
                const remaining = totalRecords - loadedRecords;
                console.log(`📦 Loading more: ${remaining} records remaining`);
                this._loadData(currentSkip, false);
            } catch (error) {
                console.error("Error loading more data:", error);
                MessageToast.show("Error loading more data");
            }
        },

        onLoadAllRemaining: function () {
            const paginationModel = this.getView().getModel("pagination");
            const { hasMore, totalRecords, loadedRecords } = paginationModel.getData();

            if (!hasMore) {
                MessageToast.show("All records already loaded");
                return;
            }

            const remaining = totalRecords - loadedRecords;

            MessageBox.confirm(
                `Load all remaining ${remaining > 0 ? remaining : ''} records?\n\n` +
                `This may take some time for large datasets.`,
                {
                    title: "Load All Data",
                    onClose: (action) => {
                        if (action === MessageBox.Action.OK) {
                            this._loadAllRemainingData();
                        }
                    }
                }
            );
        },

        _loadData: function (skip, resetData = false) {
            const salesModel = this.getView().getModel();
            if (!salesModel) {
                MessageBox.error("Sales Register service not available");
                return;
            }

            const errors = this._validateFilterData();
            if (errors.length > 0) {
                MessageBox.error("Validation Error:\n\n" + errors.join("\n"));
                return;
            }

            const batchNumber = Math.floor(skip / PAGE_SIZE) + 1;

            if (resetData) {
                this._setLoading(true, "Loading first batch of data...", 1, 4);
                this._resetDataModels();
            } else {
                this._setLoading(true, `Loading batch ${batchNumber}...`, 1, 4);
            }

            this._loadSalesDataWithFilters(skip)
                .then(result => this._processSalesResult(result, skip, resetData))
                .catch(error => this._handleLoadError(error))
                .finally(() => this._setLoading(false));
        },

        _loadAllRemainingData: async function () {
            const paginationModel = this.getView().getModel("pagination");

            while (paginationModel.getProperty("/hasMore")) {
                const currentSkip = paginationModel.getProperty("/currentSkip");

                try {
                    await new Promise((resolve, reject) => {
                        this._loadData(currentSkip, false);

                        // Wait for load to complete
                        const checkInterval = setInterval(() => {
                            const loading = this.getView().getModel("loadingState").getProperty("/loading");
                            if (!loading) {
                                clearInterval(checkInterval);
                                resolve();
                            }
                        }, 100);
                    });

                    // Small delay between batches
                    await new Promise(resolve => setTimeout(resolve, 100));

                } catch (error) {
                    console.error("Error loading all data:", error);
                    MessageBox.error("Failed to load all data: " + error.message);
                    break;
                }
            }

            MessageToast.show("✅ All remaining data loaded successfully!");
        },

        _loadSalesDataWithFilters: function (skip, retryCount = 0) {
            const MAX_RETRIES = 2;

            return new Promise((resolve, reject) => {
                const salesModel = this.getView().getModel();
                const urlParameters = this._buildUrlParametersWithFilters(skip);

                console.log(`🔗 Loading data: skip=${skip}, top=${urlParameters.$top}, retry=${retryCount}`);
                console.log(`🔧 Manual $filter parameter:`, urlParameters.$filter);

                salesModel.read(this._CONSTANTS.SERVICE_URLS.SALES_REGISTER, {
                    urlParameters: urlParameters,
                    success: (data) => {
                        const results = data.results || [];

                        // Get total count
                        let totalCount = null;
                        if (data.__count !== undefined) {
                            totalCount = parseInt(data.__count, 10);
                        } else if (data["odata.count"] !== undefined) {
                            totalCount = parseInt(data["odata.count"], 10);
                        }

                        console.log(`✅ Server returned: ${results.length} records (skip=${skip})${totalCount ? `, Total: ${totalCount}` : ''}`);

                        resolve({
                            results: results,
                            totalCount: totalCount
                        });
                    },
                    error: (error) => {
                        console.error(`❌ Load error (attempt ${retryCount + 1}/${MAX_RETRIES + 1}):`, error);

                        if (retryCount < MAX_RETRIES &&
                            (error.statusCode === 0 ||
                                error.message?.includes("HTTP2") ||
                                error.message?.includes("network"))) {

                            console.log(`🔄 Retrying in 2 seconds... (attempt ${retryCount + 2})`);
                            setTimeout(() => {
                                this._loadSalesDataWithFilters(skip, retryCount + 1)
                                    .then(resolve)
                                    .catch(reject);
                            }, 2000);
                        } else {
                            reject(new Error(this._formatError("Sales Data", error)));
                        }
                    }
                });
            });
        },

        _processSalesResult: async function (salesResult, skip, resetData) {
            const { results: newBatchRecords, totalCount } = salesResult;
            const salesDataModel = this.getView().getModel("salesData");
            const paginationModel = this.getView().getModel("pagination");

            console.log(`📊 Processing batch: ${newBatchRecords.length} new records (skip=${skip})`);

            // Get existing data
            let existingRawData = resetData ? [] : (salesDataModel.getProperty("/rawResults") || []);
            let existingSeenKeys = new Set();

            // Build set of existing keys for deduplication
            if (!resetData) {
                existingRawData.forEach(record => {
                    const key = this._generateDistinctKey(record);
                    existingSeenKeys.add(key);
                });
            }

            // Apply server-side distinct to NEW batch only
            const distinctNewRecords = [];
            let duplicatesInBatch = 0;

            newBatchRecords.forEach(record => {
                const key = this._generateDistinctKey(record);
                if (!existingSeenKeys.has(key)) {
                    existingSeenKeys.add(key);
                    distinctNewRecords.push(record);
                } else {
                    duplicatesInBatch++;
                }
            });

            console.log(`🔍 Server-side distinct: ${newBatchRecords.length} → ${distinctNewRecords.length} (removed ${duplicatesInBatch} duplicates)`);

            // Combine with existing data
            const allRawData = existingRawData.concat(distinctNewRecords);

            if (allRawData.length === 0 && resetData) {
                this._finishDataLoad([], 0, 0, []);
                MessageBox.information("No data found for the selected date range.");
                return;
            }

            console.log(`📊 Processing ${allRawData.length} total distinct records`);

            // ✅ FIX: Calculate next RAW server position (not distinct count)
            const currentRawServerPosition = resetData ? 0 : (paginationModel.getProperty("/rawServerPosition") || 0);
            const nextRawServerPosition = currentRawServerPosition + newBatchRecords.length;

            console.log(`📍 Server position: ${currentRawServerPosition} → ${nextRawServerPosition} (fetched ${newBatchRecords.length} raw)`);

            // Load ZXT text data for NEW records only (optimization)
            let enrichedNewRecords = distinctNewRecords;
            if (this.salesOrderTextService && distinctNewRecords.length > 0) {
                try {
                    this._setLoading(true, "Loading ZXT text data (Warehouse, Contract, Narration, Billing Duration)...", 2, 4);

                    const recordsWithSalesDoc = distinctNewRecords.filter(r => r.SalesDocument && r.SalesDocument.trim() !== "").length;
                    console.log(`📋 Records with SalesDocument: ${recordsWithSalesDoc} out of ${distinctNewRecords.length}`);

                    if (recordsWithSalesDoc > 0) {
                        console.log(`🔄 Calling SalesOrderTextService for ${recordsWithSalesDoc} records...`);
                        enrichedNewRecords = await this.salesOrderTextService.loadAndMapSalesOrderText(distinctNewRecords);

                        const recordsWithZXT = enrichedNewRecords.filter(r =>
                            r.ZXT1 || r.ZXT2 || r.ZXT3 || r.ZXT4 || r.ZXT5 || r.ZXT6 || r.ZXT8
                        ).length;

                        console.log(`✅ ZXT text enrichment complete: ${recordsWithZXT} records enriched`);
                    }
                } catch (e) {
                    console.error("❌ Text enrichment failed:", e);
                    MessageToast.show("Warning: Unable to load warehouse and contract details. Main data will still display.");
                }
            }

            // Update raw data with enriched records
            const finalRawData = existingRawData.concat(enrichedNewRecords);

            // Group ALL data (existing + new)
            this._setLoading(true, `Grouping ${finalRawData.length} records...`, 3, 4);
            const groupedData = this._groupByDocumentAndItem(finalRawData);

            // Finish and display
            this._finishDataLoad(groupedData, totalCount, finalRawData.length, finalRawData);

            // ✅ FIX: Determine if there's more data based on RAW server count
            const backendTotal = totalCount || 0;
            const distinctRecordsLoadedSoFar = finalRawData.length;

            let hasMore = false;
            if (backendTotal > 0) {
                // We know the total raw count from server
                if (nextRawServerPosition < backendTotal) {
                    hasMore = true;
                    console.log(`✅ More data available: ${nextRawServerPosition}/${backendTotal} raw records fetched`);
                } else {
                    console.log(`✅ All data fetched: ${nextRawServerPosition}/${backendTotal} raw records`);
                }
            } else {
                // No count available - check if we got a full batch
                if (newBatchRecords.length === PAGE_SIZE) {
                    hasMore = true;
                    console.log(`✅ Full batch received, assuming more data available`);
                }
            }

            // ✅ FIX: Update pagination with BOTH raw position and distinct count
            paginationModel.setProperty("/rawServerPosition", nextRawServerPosition);  // For next fetch
            paginationModel.setProperty("/currentSkip", nextRawServerPosition);         // For display compatibility
            paginationModel.setProperty("/loadedRecords", distinctRecordsLoadedSoFar);  // Distinct count
            paginationModel.setProperty("/totalRecords", backendTotal || distinctRecordsLoadedSoFar);
            paginationModel.setProperty("/hasMore", hasMore);

            // User feedback
            const batchNumber = Math.floor(skip / PAGE_SIZE) + 1;
            if (resetData) {
                if (hasMore) {
                    MessageToast.show(`Loaded batch 1: ${distinctNewRecords.length} distinct records (${distinctRecordsLoadedSoFar}/${backendTotal || '?'} total, ${backendTotal - nextRawServerPosition} raw remaining)`);
                } else {
                    MessageToast.show(`✅ Loaded all ${distinctRecordsLoadedSoFar} distinct records from ${backendTotal} raw records!`);
                }
            } else {
                if (hasMore) {
                    const rawRemaining = backendTotal - nextRawServerPosition;
                    MessageToast.show(`Loaded batch ${batchNumber}: +${distinctNewRecords.length} distinct (${distinctRecordsLoadedSoFar} total distinct from ${nextRawServerPosition}/${backendTotal} raw, ${rawRemaining} raw remaining)`);
                } else {
                    MessageToast.show(`✅ All data loaded! ${distinctRecordsLoadedSoFar} distinct records from ${nextRawServerPosition} raw records`);
                }
            }
        },

        /* ============================================
         * DATA PROCESSING & GROUPING
         * ============================================ */

        _generateDistinctKey: function (record) {
            const config = SERVER_SIDE_DISTINCT_CONFIG;

            const keyParts = config.compareFields.map(field => {
                const value = record[field];
                if (value === null || value === undefined) return 'NULL';
                if (value instanceof Date) return value.getTime().toString();
                if (typeof value === 'object') return JSON.stringify(value);
                return String(value);
            });

            return keyParts.join('||');
        },

        _groupByDocumentAndItem: function (salesData) {
            console.log("📊 Grouping sales data...");
            const grouped = {};

            salesData.forEach(item => {
                const key = this._createGroupKey(item);
                if (!grouped[key]) {
                    grouped[key] = this._createGroupRecord(item);
                }
                this._accumulateGroupAmounts(grouped[key], item);
            });

            Object.values(grouped).forEach(group => {
                this._calculateTotals(group);
            });

            const result = Object.values(grouped);
            this._sortGroups(result);
            console.log(`✅ Grouped ${salesData.length} items → ${result.length} groups`);
            return result;
        },

        _createGroupKey: function (item) {
            return `${item.BillingDocument || 'N/A'}_${item.BillingDocumentItem || 'N/A'}_${item.SalesDocument || 'N/A'}`;
        },

        _createGroupRecord: function (item) {
            return {
                BillingDocument: item.BillingDocument,
                BillingDocumentItem: item.BillingDocumentItem,
                AssignmentReference: item.AssignmentReference || "",
                CompanyCode: item.CompanyCode || "",
                SalesDocument: item.SalesDocument,
                BillingDocumentDate: item.BillingDocumentDate,
                InvoiceMonth: this.formatInvoiceMonth(item.BillingDocumentDate),
                BillingDocumentType: item.BillingDocumentType,
                CreationDate: item.CreationDate,

                CustomerNumber: item.PayerParty || "",
                CustomerDisplay: item.CustomerFullName || item.SoldToParty || "",
                SoldToParty: item.SoldToParty || "",
                CustomerState: item.Region || "",
                ShipToParty: item.BillToParty || "",
                ShipToDisplay: item.BusinessPartnerName1 || "",
                CustomerGSTIN: item.BPTaxNumber || "",
                CustomerPaymentTerms: item.CustomerPaymentTerms || "",
                CustomerHeadOffice: item.CustomerHeadOffice || "",
                PAN: item.PAN || "",

                Product: item.Product || "",
                ProductName: item.ProductName || "",
                Plant: item.Plant || "",
                SAC_HSN: item.ConsumptionTaxCtrlCode || "",

                PurchaseOrderByCustomer: item.PurchaseOrderByCustomer || "",

                BillingQuantity: this._parseNumber(item.BillingQuantity),

                DistributionChannel: item.DistributionChannel || "",
                Division: item.Division || "",
                SalesOrderDistributionChannel: item.SalesOrderDistributionChannel || "",
                TaxCode: item.TaxCode || "",
                ConsumptionTaxCtrlCode: item.ConsumptionTaxCtrlCode || "",
                ProfitCenter: item.ProfitCenter || "",
                GLAccount: item.GLAccount || "",
                TaxAmount: this._parseNumber(item.TaxAmount),

                NetDueDate: item.NetDueDate,
                CustomerType: this._deriveCustomerType(item),

                ParentInvoice: item.ParentInvoiceNumber || "",
                ParentInvoiceDate: item.ParentInvoiceDate || null,

                EInvoiceStatus: item.ElectronicDocProcessStatus || "",
                EWayBillStatus: item.IN_EDocEWbillStatus || "",
                EWayBillNo: item.IN_EDocEInvcEWbillNmbr || "",
                EWayBillDate: item.IN_EDocEInvcEWbillCreateDate || null,
                EInvoiceDate: item.EInvoiceDate || null,
                IRN: item.IN_ElectronicDocInvcRefNmbr || "",

                CustomerGroup1: item.AdditionalCustomerGroup1 || "",
                CustomerGroup2: item.AdditionalCustomerGroup2 || "",
                CustomerGroup3: item.AdditionalCustomerGroup3 || "",
                CustomerGroup4: item.AdditionalCustomerGroup4 || "",
                CustomerGroup5: item.AdditionalCustomerGroup5 || "",

                PPR0: 0, DRV1: 0, ZDV2: 0, JOIG: 0, JOCG: 0, JOSG: 0, ZTCS: 0, ZDV4: 0,

                TotalNetAmount: 0,
                InvoiceAmount: 0,
                RatePerMT: 0,

                ZXT1: item.ZXT1 || "",
                ZXT2: item.ZXT2 || "",
                ZXT3: item.ZXT3 || "",
                ZXT4: item.ZXT4 || "",
                ZXT5: item.ZXT5 || "",
                ZXT6: item.ZXT6 || "",
                ZXT8: item.ZXT8 || "",

                DetailRecords: []
            };
        },

        _accumulateGroupAmounts: function (group, item) {
            const amount = this._parseNumber(item.ConditionAmount);
            const condType = item.ConditionType;

            if (condType && group.hasOwnProperty(condType)) {
                group[condType] += amount;
            }

            this._fillMissingAttributes(group, item);
            group.DetailRecords.push(item);
        },

        _fillMissingAttributes: function (group, item) {
            const attributeFields = [
                "CustomerNumber", "CustomerDisplay", "CustomerState", "SoldToParty",
                "BusinessPartnerName1", "ShipToDisplay", "CustomerGSTIN",
                "CustomerPaymentTerms", "CustomerHeadOffice", "PAN",
                "AssignmentReference", "CompanyCode",
                "Product", "ProductName", "Plant", "SAC_HSN",
                "PurchaseOrderByCustomer",
                "Division", "DistributionChannel", "SalesOrderDistributionChannel",
                "TaxCode", "ConsumptionTaxCtrlCode", "ProfitCenter", "GLAccount", "TaxAmount",
                "CustomerGroup1", "CustomerGroup2", "CustomerGroup3",
                "CustomerGroup4", "CustomerGroup5",
                "EInvoiceStatus", "EWayBillStatus", "EWayBillNo", "EWayBillDate", "EInvoiceDate", "IRN",
                "ZXT1", "ZXT2", "ZXT3", "ZXT4", "ZXT5", "ZXT6", "ZXT8",
                "ParentInvoice", "ParentInvoiceDate"
            ];

            attributeFields.forEach(function (field) {
                const current = group[field];
                const candidate = item[field];

                if ((current === undefined || current === null || current === "") &&
                    candidate !== undefined && candidate !== null && candidate !== "") {
                    group[field] = candidate;
                }
            });
        },

        _calculateTotals: function (group) {
            const { PPR0, DRV1, ZDV2, JOIG, JOCG, JOSG, ZTCS, ZDV4 } = group;

            group.TotalNetAmount = this._round(PPR0);

            const invoiceAmount = PPR0 + DRV1 + ZDV2 + JOIG + JOCG + JOSG + ZTCS + ZDV4;
            group.InvoiceAmount = this._round(invoiceAmount);

            // Calculate Rate/MT
            if (group.BillingQuantity && group.BillingQuantity > 0) {
                group.RatePerMT = this._round(group.TotalNetAmount / group.BillingQuantity);
            } else {
                group.RatePerMT = 0;
            }
        },

        _sortGroups: function (groups) {
            groups.sort((a, b) => {
                if (a.SalesDocument !== b.SalesDocument) {
                    return a.SalesDocument.localeCompare(b.SalesDocument);
                }
                return a.BillingDocument.localeCompare(b.BillingDocument);
            });
        },

        /* ============================================
         * FILTER BUILDING
         * ============================================ */

        _buildUrlParametersWithFilters: function (skip) {
            const data = this.getView().getModel("filterData").getData();
            const dateType = data.dateSelectionType;

            const params = {
                $select: this._getSelectFields(),
                $top: PAGE_SIZE,
                $skip: skip,
                $orderby: "BillingDocumentDate desc,BillingDocument asc",
                $inlinecount: "allpages"
            };

            // ✅ BUILD MANUAL FILTER STRING
            const filterParts = [];

            // Add non-date filters
            if (data.billingDocument && data.billingDocument.trim()) {
                filterParts.push(`BillingDocument eq '${data.billingDocument.trim()}'`);
            }
            if (data.salesOrder && data.salesOrder.trim()) {
                filterParts.push(`SalesDocument eq '${data.salesOrder.trim()}'`);
            }
            if (data.companyCode && data.companyCode.trim()) {
                filterParts.push(`CompanyCode eq '${data.companyCode.trim()}'`);
            }
            if (data.billingDocumentType && data.billingDocumentType.trim()) {
                filterParts.push(`BillingDocumentType eq '${data.billingDocumentType.trim()}'`);
            }

            // ✅ CHANGED: Use BillingDocumentDate instead of CreationDate
            if (dateType === "range") {
                if (data.fromDate) {
                    const fromDate = this._ensureDateObject(data.fromDate);
                    fromDate.setHours(0, 0, 0, 0);
                    const fromDateStr = this._formatDateForODataManual(fromDate);
                    filterParts.push(`BillingDocumentDate ge ${fromDateStr}`);
                    console.log(`🔧 Manual filter added (FROM): BillingDocumentDate ge ${fromDateStr}`);
                }
                if (data.toDate) {
                    const toDate = this._ensureDateObject(data.toDate);
                    toDate.setHours(23, 59, 59, 999);
                    const toDateStr = this._formatDateForODataManual(toDate);
                    filterParts.push(`BillingDocumentDate le ${toDateStr}`);
                    console.log(`🔧 Manual filter added (TO): BillingDocumentDate le ${toDateStr}`);
                }
            } else {
                if (data.singleDate) {
                    const startOfDay = this._ensureDateObject(data.singleDate);
                    startOfDay.setHours(0, 0, 0, 0);
                    const startDateStr = this._formatDateForODataManual(startOfDay);

                    const endOfDay = this._ensureDateObject(data.singleDate);
                    endOfDay.setHours(23, 59, 59, 999);
                    const endDateStr = this._formatDateForODataManual(endOfDay);

                    filterParts.push(`BillingDocumentDate ge ${startDateStr}`);
                    filterParts.push(`BillingDocumentDate le ${endDateStr}`);
                    console.log(`🔧 Manual filter added (SINGLE): ${startDateStr} to ${endDateStr}`);
                }
            }

            // Combine all filters with AND
            if (filterParts.length > 0) {
                params.$filter = filterParts.join(' and ');
                console.log(`🔧 Complete $filter string: ${params.$filter}`);
            } else {
                console.log(`⚠️ No filters applied - loading all data`);
            }

            return params;
        },

        _getSelectFields: function () {
            const fields = [
                // Keys
                "BillingDocument",
                "CreationDate",

                // Core fields
                "BillingDocumentItem",
                "ConditionType",
                "ConditionAmount",
                "TransactionCurrency",
                "BillingDocumentDate",
                "BillingDocumentType",
                "BillingQuantity",
                "BillingQuantityUnit",

                // Company/Plant
                "CompanyCode",
                "Plant",

                // Customer fields
                "PayerParty",
                "SoldToParty",
                "BillToParty",
                "CustomerFullName",
                "BusinessPartnerName1",
                "BPTaxNumber",
                "PAN",
                "Region",
                "CustomerPaymentTerms",
                "CustomerHeadOffice",

                // Customer groups
                "AdditionalCustomerGroup1",
                "AdditionalCustomerGroup2",
                "AdditionalCustomerGroup3",
                "AdditionalCustomerGroup4",
                "AdditionalCustomerGroup5",

                // Sales document fields
                "SalesDocument",
                "SalesDocumentItem",
                "PurchaseOrderByCustomer",
                "SalesOrderDistributionChannel",

                // Product fields
                "Product",
                "ProductName",

                // Financial fields
                "TotalNetAmount",
                "TaxAmount",
                "TaxCode",
                "ConsumptionTaxCtrlCode",
                "GLAccount",
                "ProfitCenter",
                "AssignmentReference",

                // Distribution
                "Division",
                "DistributionChannel",

                // Dates
                "NetDueDate",

                // Parent Invoice fields
                "ParentInvoiceNumber",
                "ParentInvoiceDate",

                // E-Invoice/E-Way Bill fields
                "IN_EDocEInvcEWbillNmbr",
                "IN_EDocEWbillStatus",
                "IN_EDocEInvcEWbillCreateDate",
                "IN_EDocEInvcEWbillValidityDate",
                "IN_ElectronicDocInvcRefNmbr",
                "ElectronicDocProcessStatus",
                "EInvoiceDate"
            ];

            console.log("📝 Select fields count:", fields.length);
            return fields.filter(Boolean).join(",");
        },

        /* ============================================
         * HELPER METHODS
         * ============================================ */

        _ensureDateObject: function (dateValue) {
            if (dateValue instanceof Date) {
                return new Date(dateValue);
            }
            if (typeof dateValue === 'string' || typeof dateValue === 'number') {
                return new Date(dateValue);
            }
            return new Date();
        },

        _formatDateForODataManual: function (date) {
            if (!date) return null;

            const year = date.getFullYear();
            const month = String(date.getMonth() + 1).padStart(2, '0');
            const day = String(date.getDate()).padStart(2, '0');
            const hours = String(date.getHours()).padStart(2, '0');
            const minutes = String(date.getMinutes()).padStart(2, '0');
            const seconds = String(date.getSeconds()).padStart(2, '0');

            return `datetime'${year}-${month}-${day}T${hours}:${minutes}:${seconds}'`;
        },

        _validateFilterData: function () {
            const errors = [];
            const data = this.getView().getModel("filterData").getData();
            const dateType = data.dateSelectionType;

            if (dateType === "range") {
                if (!data.fromDate || !data.toDate) {
                    errors.push("⚠️ Date Range is MANDATORY\n\nPlease select both From Date and To Date for range selection.");
                    return errors;
                }

                let fromDate = this._ensureDateObject(data.fromDate);
                let toDate = this._ensureDateObject(data.toDate);

                if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
                    errors.push("Invalid date format. Please select valid dates.");
                    return errors;
                }

                if (fromDate > toDate) {
                    errors.push("From Date cannot be after To Date");
                }

                const diffTime = Math.abs(toDate - fromDate);
                const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                if (diffDays > 365) {
                    errors.push("Date range cannot exceed 365 days for performance reasons.");
                }
            } else {
                if (!data.singleDate) {
                    errors.push("⚠️ Date is MANDATORY\n\nPlease select a date for single date selection.");
                    return errors;
                }

                let singleDate = this._ensureDateObject(data.singleDate);
                if (isNaN(singleDate.getTime())) {
                    errors.push("Invalid date format. Please select a valid date.");
                }
            }

            return errors;
        },

        _resetDataModels: function () {
            this.getView().getModel("salesData").setData({
                results: [], count: 0, totalCount: 0, originalRecordCount: 0,
                totalAmount: 0, recordsWithTextData: 0, lastLoadTime: null, rawResults: []
            });

            this.getView().getModel("pagination").setData({
                hasMore: false,
                currentSkip: 0,
                rawServerPosition: 0,     // ✅ Reset raw position
                pageSize: PAGE_SIZE,
                totalRecords: 0,
                loadedRecords: 0
            });
        },

        _finishDataLoad: function (processedData, totalCount, originalCount, rawDataToProcess) {
            const finalData = processedData;
            const totalAmount = finalData.reduce((sum, r) => sum + (r.InvoiceAmount || 0), 0);

            const textCount = finalData.filter(r =>
                r.ZXT1 || r.ZXT2 || r.ZXT3 || r.ZXT4 || r.ZXT5 || r.ZXT6 || r.ZXT8
            ).length;

            this.getView().getModel("salesData").setData({
                results: finalData,
                count: finalData.length,
                totalCount: totalCount,
                originalRecordCount: originalCount,
                totalAmount: totalAmount,
                recordsWithTextData: textCount,
                lastLoadTime: new Date().toLocaleTimeString(),
                rawResults: rawDataToProcess
            });

            this._setLoading(false);
            this._fixTableScrollBars();
        },

        _setLoading: function (loading, operation = "", step = 0, total = 0) {
            this.getView().getModel("loadingState").setData({
                loading: loading,
                currentOperation: operation,
                currentStep: step,
                totalSteps: total,
                progress: total > 0 ? Math.round((step / total) * 100) : 0
            });
        },

        _handleLoadError: function (error) {
            console.error("❌ Load error:", error);
            this._setLoading(false);
            MessageBox.error(`Loading failed: ${error.message}`);
        },

        _formatError: function (context, error) {
            let msg = `${context} loading failed`;
            if (error.responseText) {
                try {
                    const obj = JSON.parse(error.responseText);
                    if (obj.error?.message) {
                        msg += `: ${obj.error.message.value || obj.error.message}`;
                    }
                } catch (e) {
                    msg += `: ${error.responseText}`;
                }
            } else if (error.message) {
                msg += `: ${error.message}`;
            }
            return msg;
        },

        _deriveCustomerType: function (item) {
            return (item.BPTaxNumber && item.BPTaxNumber.trim()) ?
                this._CONSTANTS.CUSTOMER_TYPES.B2B : this._CONSTANTS.CUSTOMER_TYPES.B2C;
        },

        _parseNumber: function (value) {
            if (typeof value === 'number') return value;
            if (typeof value === 'string') {
                const parsed = parseFloat(value);
                return isNaN(parsed) ? 0 : parsed;
            }
            return 0;
        },

        _round: function (value) {
            return Math.round(value * 100) / 100;
        },

        _fixTableScrollBars: function () {
            const table = this.byId("salesTable");
            if (!table) return;

            setTimeout(() => {
                try {
                    const tableDom = table.getDomRef();
                    if (!tableDom) return;

                    const headerHeight = this.byId("headerToolbar")?.getDomRef()?.offsetHeight || 0;
                    const filterHeight = this.byId("enterpriseFilterPanel")?.getDomRef()?.offsetHeight || 0;
                    const footerHeight = this.getView().byId("mainPage")?.getFooter()?.getDomRef()?.offsetHeight || 0;

                    const estimatedOffset = headerHeight + filterHeight + footerHeight + 150;
                    const availableHeight = window.innerHeight - estimatedOffset;
                    const newHeight = Math.max(300, availableHeight) + "px";

                    tableDom.style.height = newHeight;
                } catch (e) {
                    console.warn("⚠️ _fixTableScrollBars failed:", e);
                }
            }, 500);
        },

        /* ============================================
         * COLUMN MANAGEMENT
         * ============================================ */

        _loadColumnSettings: function () {
            try {
                const settings = localStorage.getItem("salesRegisterColumnSettings");
                if (settings) {
                    this._applyColumnLayout(JSON.parse(settings));
                    console.log("📁 Column settings loaded");
                    return true;
                }
            } catch (error) {
                console.error("Failed to load column settings:", error);
            }
            return false;
        },

        _saveColumnSettings: function () {
            try {
                const layout = this._getColumnLayout();
                localStorage.setItem("salesRegisterColumnSettings", JSON.stringify(layout));
                console.log("💾 Column settings saved");
            } catch (error) {
                console.error("Failed to save column settings:", error);
            }
        },

        _getColumnLayout: function () {
            return this._CONSTANTS.ALL_COLUMNS.map(columnId => {
                const column = this.byId(columnId);
                return {
                    id: columnId,
                    visible: column ? column.getVisible() : true
                };
            });
        },

        _applyColumnLayout: function (layout) {
            layout.forEach(({ id, visible }) => {
                const column = this.byId(id);
                if (column) column.setVisible(visible);
            });
        },

        onSelectAllColumns: function () {
            this._setAllColumnsVisibility(true);
            this._saveColumnSettings();
            MessageToast.show("All columns visible");
        },

        onResetDefaultColumns: function () {
            this._CONSTANTS.ALL_COLUMNS.forEach(columnId => {
                const column = this.byId(columnId);
                if (column) {
                    const visible = this._CONSTANTS.DEFAULT_COLUMNS.includes(columnId);
                    column.setVisible(visible);
                }
            });
            this._saveColumnSettings();
            MessageToast.show("Reset to default layout");
        },

        _setAllColumnsVisibility: function (visible) {
            this._CONSTANTS.ALL_COLUMNS.forEach(columnId => {
                const column = this.byId(columnId);
                if (column) column.setVisible(visible);
            });
        },

        /* ============================================
         * EXPORT FUNCTIONALITY
         * ============================================ */

        onExportToExcel: function () {
            const salesData = this.getView().getModel("salesData").getData();
            const paginationData = this.getView().getModel("pagination").getData();

            if (!salesData.results || salesData.results.length === 0) {
                MessageBox.warning("No data to export. Please load data first.");
                return;
            }

            // ✅ Check if all data has been loaded
            const allDataLoaded = !paginationData.hasMore;
            const groupedRecords = salesData.results.length;
            const distinctRecords = salesData.originalRecordCount;
            const totalAvailable = paginationData.totalRecords;

            console.log(`📊 Export status:`, {
                groupedRecords,
                distinctRecords,
                totalAvailable,
                allDataLoaded,
                hasMore: paginationData.hasMore
            });

            // ✅ Warn if not all data is loaded
            if (!allDataLoaded && totalAvailable > 0) {
                const remaining = totalAvailable - paginationData.rawServerPosition;

                MessageBox.warning(
                    `⚠️ Partial Data Export Warning\n\n` +
                    `You are about to export ${groupedRecords} grouped records (from ${distinctRecords} distinct records).\n\n` +
                    `However, ${remaining} more raw records are available on the server.\n\n` +
                    `Do you want to:\n` +
                    `• Export current data only, OR\n` +
                    `• Load all remaining data first?`,
                    {
                        title: "Incomplete Data",
                        actions: [
                            MessageBox.Action.YES,    // Export current
                            MessageBox.Action.NO,     // Load more first
                            MessageBox.Action.CANCEL
                        ],
                        emphasizedAction: MessageBox.Action.NO,
                        onClose: (action) => {
                            if (action === MessageBox.Action.YES) {
                                // Export current data
                                this._performExport(salesData.results, groupedRecords, distinctRecords, false);
                            } else if (action === MessageBox.Action.NO) {
                                // Load all remaining data first
                                MessageToast.show("Loading all remaining data. Export will start automatically when complete.");
                                this._loadAllRemainingDataThenExport();
                            }
                            // Cancel - do nothing
                        }
                    }
                );
            } else {
                // All data loaded - proceed with export
                const message = allDataLoaded
                    ? `Export ${groupedRecords} grouped records (from ${distinctRecords} distinct records)?`
                    : `Export all ${groupedRecords} grouped records?`;

                MessageBox.confirm(message, {
                    title: "Export to Excel",
                    onClose: (action) => {
                        if (action === MessageBox.Action.OK) {
                            this._performExport(salesData.results, groupedRecords, distinctRecords, allDataLoaded);
                        }
                    }
                });
            }
        },

        /**
 * Perform the actual export to Excel
 * @private
 */
        _performExport: function (dataToExport, groupedCount, distinctCount, isComplete) {
            if (!dataToExport || dataToExport.length === 0) {
                MessageBox.warning("No data to export");
                return;
            }

            try {
                this.getView().setBusy(true);

                const columns = this._getExportColumns();
                const timestamp = new Date().toISOString().split('T')[0];
                const status = isComplete ? "Complete" : "Partial";
                const fileName = `Sales_Register_${status}_${timestamp}.xlsx`;

                console.log(`📤 Starting export:`, {
                    fileName,
                    recordCount: dataToExport.length,
                    isComplete,
                    columnsCount: columns.length
                });

                const spreadsheet = new Spreadsheet({
                    workbook: {
                        columns: columns,
                        context: {
                            application: 'Sales Register Analytics',
                            version: '2.1',
                            exportDate: new Date().toISOString(),
                            recordCount: groupedCount,
                            distinctRecords: distinctCount,
                            status: status
                        }
                    },
                    dataSource: dataToExport,
                    fileName: fileName
                });

                spreadsheet.build()
                    .then(() => {
                        this.getView().setBusy(false);
                        const message = isComplete
                            ? `✅ Successfully exported ALL ${groupedCount} grouped records (from ${distinctCount} distinct records)`
                            : `✅ Exported ${groupedCount} grouped records (from ${distinctCount} distinct records)`;
                        MessageToast.show(message, { duration: 5000 });
                        console.log(`✅ Export completed successfully:`, fileName);
                    })
                    .catch(error => {
                        this.getView().setBusy(false);
                        console.error("❌ Export failed:", error);
                        MessageBox.error("Export failed: " + error.message);
                    })
                    .finally(() => {
                        spreadsheet.destroy();
                    });

            } catch (error) {
                this.getView().setBusy(false);
                console.error("❌ Export error:", error);
                MessageBox.error("Export not available: " + error.message);
            }
        },


        /**
 * Load all remaining data then automatically export
 * @private
 */
        _loadAllRemainingDataThenExport: async function () {
            const paginationModel = this.getView().getModel("pagination");

            // Flag to trigger export after loading completes
            this._exportAfterLoad = true;

            let batchesLoaded = 0;
            const maxBatches = 100; // Safety limit

            try {
                while (paginationModel.getProperty("/hasMore") && batchesLoaded < maxBatches) {
                    const rawPosition = paginationModel.getProperty("/rawServerPosition");

                    console.log(`📦 Auto-loading batch ${batchesLoaded + 1} for export (position: ${rawPosition})...`);

                    await new Promise((resolve, reject) => {
                        this._loadData(rawPosition, false);

                        // Wait for load to complete
                        const checkInterval = setInterval(() => {
                            const loading = this.getView().getModel("loadingState").getProperty("/loading");
                            if (!loading) {
                                clearInterval(checkInterval);
                                resolve();
                            }
                        }, 100);

                        // Timeout after 30 seconds
                        setTimeout(() => {
                            clearInterval(checkInterval);
                            reject(new Error("Timeout loading data"));
                        }, 30000);
                    });

                    batchesLoaded++;

                    // Small delay between batches
                    await new Promise(resolve => setTimeout(resolve, 100));
                }

                if (batchesLoaded >= maxBatches) {
                    MessageBox.warning(`Loaded ${batchesLoaded} batches. Proceeding with partial export.`);
                }

                // All data loaded - now export
                console.log(`✅ All data loaded (${batchesLoaded} batches). Starting export...`);

                const salesData = this.getView().getModel("salesData").getData();
                this._performExport(
                    salesData.results,
                    salesData.results.length,
                    salesData.originalRecordCount,
                    true
                );

            } catch (error) {
                console.error("❌ Error loading all data for export:", error);
                MessageBox.error("Failed to load all data: " + error.message);
            } finally {
                this._exportAfterLoad = false;
            }
        },

        _getExportColumns: function () {
            return [
                { label: "Invoice Date", property: "BillingDocumentDate", type: "date" },
                { label: "Arya DTR Invoice No.", property: "AssignmentReference", type: "string" },
                { label: "SAP Invoice No.", property: "BillingDocument", type: "string" },
                { label: "Contract ID/Trade ID", property: "ZXT4", type: "string" },
                { label: "Customer Name (Sold To)", property: "CustomerDisplay", type: "string" },
                { label: "Customer State", property: "CustomerState", type: "string" },
                { label: "Customer Name (Ship To)", property: "ShipToDisplay", type: "string" },
                { label: "Customer GSTIN", property: "CustomerGSTIN", type: "string" },
                { label: "Terms of Payment", property: "CustomerPaymentTerms", type: "string" },
                { label: "Sales Order No.", property: "SalesDocument", type: "string" },
                { label: "Due Date", property: "NetDueDate", type: "date" },
                { label: "Plant", property: "Plant", type: "string" },
                { label: "Invoice Type", property: "BillingDocumentType", type: "string" },
                { label: "Tax Code", property: "TaxCode", type: "string" },
                { label: "Customer Code", property: "CustomerNumber", type: "string" },
                { label: "Head Office Code", property: "CustomerHeadOffice", type: "string" },
                { label: "Customer Group 1", property: "CustomerGroup1", type: "string" },
                { label: "Customer Group 2", property: "CustomerGroup2", type: "string" },
                { label: "Customer Group 3", property: "CustomerGroup3", type: "string" },
                { label: "Customer Group 4", property: "CustomerGroup4", type: "string" },
                { label: "Customer Group 5", property: "CustomerGroup5", type: "string" },
                { label: "Customer Type", property: "CustomerType", type: "string" },
                { label: "Invoice Raised for Month", property: "ZXT5", type: "string" },
                { label: "Sales Division", property: "Division", type: "string" },
                { label: "Distribution Channel", property: "DistributionChannel", type: "string" },
                { label: "GL Code", property: "GLAccount", type: "string" },
                { label: "SAC/HSN Code", property: "SAC_HSN", type: "string" },
                { label: "Material Code", property: "Product", type: "string" },
                { label: "Material Description", property: "ProductName", type: "string" },
                { label: "PAN No.", property: "PAN", type: "string" },
                { label: "Taxable Amount", property: "TotalNetAmount", type: "number" },
                { label: "Discount", property: "DRV1", type: "number" },
                { label: "Additional Charges", property: "ZDV2", type: "number" },
                { label: "IGST", property: "JOIG", type: "number" },
                { label: "CGST", property: "JOCG", type: "number" },
                { label: "SGST", property: "JOSG", type: "number" },
                { label: "Invoice Amount", property: "InvoiceAmount", type: "number" },
                { label: "Profit Centre", property: "ProfitCenter", type: "string" },
                { label: "Warehouse Code", property: "ZXT1", type: "string" },
                { label: "Warehouse State", property: "ZXT2", type: "string" },
                { label: "Warehouse Location", property: "ZXT3", type: "string" },
                { label: "Cluster ID", property: "ZXT8", type: "string" },
                { label: "Parent Invoice No.", property: "ParentInvoice", type: "string" },
                { label: "Parent Invoice Date", property: "ParentInvoiceDate", type: "date" },
                { label: "E-Invoice Status", property: "EInvoiceStatus", type: "string" },
                { label: "E-Way Bill Status", property: "EWayBillStatus", type: "string" },
                { label: "Quantity", property: "BillingQuantity", type: "number" },
                { label: "Rate/MT", property: "RatePerMT", type: "number" },
                { label: "Delay Charges", property: "ZDV4", type: "number" },
                { label: "E-Way Bill No.", property: "EWayBillNo", type: "string" },
                { label: "E-Way Bill Date", property: "EWayBillDate", type: "date" },
                { label: "E-Invoice Date", property: "EInvoiceDate", type: "date" },
                { label: "TCS", property: "ZTCS", type: "number" },
                { label: "IRN", property: "IRN", type: "string" },
                { label: "Narration", property: "ZXT6", type: "string" }
            ];
        },

        /* ============================================
         * TABLE INTERACTION
         * ============================================ */

        onTableSearch: function (event) {
            const query = event.getParameter("query") || event.getParameter("newValue");
            const table = this.byId("salesTable");
            const binding = table.getBinding("rows");

            if (binding) {
                if (query && query.length > 0) {
                    const filters = [
                        new Filter("BillingDocument", FilterOperator.Contains, query),
                        new Filter("SalesDocument", FilterOperator.Contains, query),
                        new Filter("CustomerDisplay", FilterOperator.Contains, query),
                        new Filter("Product", FilterOperator.Contains, query),
                        new Filter("CompanyCode", FilterOperator.Contains, query)
                    ];
                    binding.filter(new Filter({ filters: filters, and: false }));
                } else {
                    binding.filter([]);
                }
            }
        },

        onBillingDocumentPress: function (event) {
            const record = event.getSource().getBindingContext("salesData").getObject();
            MessageToast.show(`Viewing details for Billing Document: ${record.BillingDocument}`);
        },

        onSalesDocumentPress: function (event) {
            const record = event.getSource().getBindingContext("salesData").getObject();
            MessageToast.show(`Viewing details for Sales Order: ${record.SalesDocument}`);
        },

        /* ============================================
         * FORMATTERS (Used in XML View)
         * ============================================ */

        formatNumber: function (value) {
            if (!value && value !== 0) return "0.00";
            const num = parseFloat(value);
            return isNaN(num) ? "0.00" :
                new Intl.NumberFormat("en-IN", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                }).format(num);
        },

        formatDate: function (date) {
            if (!date) return "";
            try {
                let d = date;
                if (typeof date === 'string' && date.startsWith('/Date(')) {
                    d = new Date(parseInt(date.match(/\d+/)[0], 10));
                } else if (!(date instanceof Date)) {
                    d = new Date(date);
                }
                return d.toLocaleDateString("en-IN");
            } catch (e) {
                return "";
            }
        },

        formatInvoiceMonth: function (date) {
            if (!date) return "";
            let d = date;

            if (typeof date === 'string' && date.startsWith('/Date(')) {
                d = new Date(parseInt(date.match(/\d+/)[0], 10));
            } else if (!(d instanceof Date)) {
                d = new Date(date);
            }

            const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

            return `${months[d.getMonth()]} ${d.getFullYear()}`;
        },

        formatDocTypeState: function (docType) {
            if (!docType) return "None";
            const states = { F2: "Success", G2: "Warning", L2: "Error" };
            return states[docType.toUpperCase()] || "Information";
        },

        formatEInvoiceState: function (status) {
            if (!status) return "None";
            const upper = status.toUpperCase();
            if (["SUCCESS", "COMPLETED", "EWBGEN", "E-INVOICE GENERATED", "PROCESSED"].includes(upper)) return "Success";
            if (["PENDING", "IN_PROGRESS", "PROCESSING"].includes(upper)) return "Warning";
            if (["FAILED", "ERROR"].includes(upper)) return "Error";
            if (upper === "NOT GENERATED") return "None";
            return "Information";
        },

        formatAmountState: function (amount) {
            if (!amount && amount !== 0) return "None";
            return amount > 0 ? "Information" : "Error";
        }
    });
});