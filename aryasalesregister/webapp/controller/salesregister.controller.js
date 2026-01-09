sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/export/Spreadsheet",
    "sap/ui/model/Sorter",
    "sap/ui/core/Fragment",
    "sap/ui/core/format/DateFormat"
], function (
    Controller, JSONModel, MessageToast, MessageBox,
    Filter, FilterOperator, Spreadsheet, Sorter, Fragment, DateFormat
) {
    "use strict";

    const PAGE_SIZE = 10000;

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
        ],
        useODataApply: false,
        logDuplicates: true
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
                BILLING_DURATION: "ZXT5",  // New: Invoice raised for month
                NARRATION: "ZXT6",          // New: Narration text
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
                // All columns visible by default as per user requirement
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

        _setupFixedColumns: function () {
            const table = this.byId("salesTable");
            if (table && table.setFixedColumnCount) {
                table.setFixedColumnCount(3);
                console.log("✅ Fixed columns configured for scroll sync");
            }
        },

        // Quick filter methods (same as before - no changes needed)
        onQuickFilterToday: function () {
            const today = new Date();
            const filterModel = this.getView().getModel("filterData");
            filterModel.setProperty("/dateSelectionType", "single");
            filterModel.setProperty("/singleDate", today.toISOString());
            filterModel.setProperty("/fromDate", null);
            filterModel.setProperty("/toDate", null);

            const datePicker = this.byId("singleDateFilter");
            if (datePicker) datePicker.setDateValue(today);

            MessageToast.show("Filter set to today");
            this.onLoadData();
        },

        onQuickFilterYesterday: function () {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);

            const filterModel = this.getView().getModel("filterData");
            filterModel.setProperty("/dateSelectionType", "single");
            filterModel.setProperty("/singleDate", yesterday.toISOString());
            filterModel.setProperty("/fromDate", null);
            filterModel.setProperty("/toDate", null);

            const datePicker = this.byId("singleDateFilter");
            if (datePicker) datePicker.setDateValue(yesterday);

            MessageToast.show("Filter set to yesterday");
            this.onLoadData();
        },

        onQuickFilterLast7Days: function () {
            const today = new Date();
            const sevenDaysAgo = new Date();
            sevenDaysAgo.setDate(today.getDate() - 7);

            const filterModel = this.getView().getModel("filterData");
            filterModel.setProperty("/dateSelectionType", "range");
            filterModel.setProperty("/fromDate", sevenDaysAgo.toISOString());
            filterModel.setProperty("/toDate", today.toISOString());
            filterModel.setProperty("/singleDate", null);

            const dateRangeControl = this.byId("dateRangeFilter");
            if (dateRangeControl) {
                dateRangeControl.setDateValue(sevenDaysAgo);
                dateRangeControl.setSecondDateValue(today);
            }

            MessageToast.show("Filter set to last 7 days");
            this.onLoadData();
        },

        onQuickFilterLast30Days: function () {
            const today = new Date();
            const thirtyDaysAgo = new Date();
            thirtyDaysAgo.setDate(today.getDate() - 30);

            const filterModel = this.getView().getModel("filterData");
            filterModel.setProperty("/dateSelectionType", "range");
            filterModel.setProperty("/fromDate", thirtyDaysAgo.toISOString());
            filterModel.setProperty("/toDate", today.toISOString());
            filterModel.setProperty("/singleDate", null);

            const dateRangeControl = this.byId("dateRangeFilter");
            if (dateRangeControl) {
                dateRangeControl.setDateValue(thirtyDaysAgo);
                dateRangeControl.setSecondDateValue(today);
            }

            MessageToast.show("Filter set to last 30 days");
            this.onLoadData();
        },

        onQuickFilterLast90Days: function () {
            const today = new Date();
            const ninetyDaysAgo = new Date();
            ninetyDaysAgo.setDate(today.getDate() - 90);

            const filterModel = this.getView().getModel("filterData");
            filterModel.setProperty("/dateSelectionType", "range");
            filterModel.setProperty("/fromDate", ninetyDaysAgo.toISOString());
            filterModel.setProperty("/toDate", today.toISOString());
            filterModel.setProperty("/singleDate", null);

            const dateRangeControl = this.byId("dateRangeFilter");
            if (dateRangeControl) {
                dateRangeControl.setDateValue(ninetyDaysAgo);
                dateRangeControl.setSecondDateValue(today);
            }

            MessageToast.show("Filter set to last 90 days");
            this.onLoadData();
        },

        onQuickFilterThisWeek: function () {
            const today = new Date();
            const firstDayOfWeek = new Date(today);
            firstDayOfWeek.setDate(today.getDate() - today.getDay());

            const filterModel = this.getView().getModel("filterData");
            filterModel.setProperty("/dateSelectionType", "range");
            filterModel.setProperty("/fromDate", firstDayOfWeek.toISOString());
            filterModel.setProperty("/toDate", today.toISOString());
            filterModel.setProperty("/singleDate", null);

            const dateRangeControl = this.byId("dateRangeFilter");
            if (dateRangeControl) {
                dateRangeControl.setDateValue(firstDayOfWeek);
                dateRangeControl.setSecondDateValue(today);
            }

            MessageToast.show("Filter set to this week");
            this.onLoadData();
        },

        onQuickFilterCurrentMonth: function () {
            const today = new Date();
            const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
            const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);

            const filterModel = this.getView().getModel("filterData");
            filterModel.setProperty("/dateSelectionType", "range");
            filterModel.setProperty("/fromDate", firstDay.toISOString());
            filterModel.setProperty("/toDate", lastDay.toISOString());
            filterModel.setProperty("/singleDate", null);

            const dateRangeControl = this.byId("dateRangeFilter");
            if (dateRangeControl) {
                dateRangeControl.setDateValue(firstDay);
                dateRangeControl.setSecondDateValue(lastDay);
            }

            MessageToast.show("Filter set to current month");
            this.onLoadData();
        },

        onQuickFilterLastMonth: function () {
            const today = new Date();
            const firstDay = new Date(today.getFullYear(), today.getMonth() - 1, 1);
            const lastDay = new Date(today.getFullYear(), today.getMonth(), 0);

            const filterModel = this.getView().getModel("filterData");
            filterModel.setProperty("/dateSelectionType", "range");
            filterModel.setProperty("/fromDate", firstDay.toISOString());
            filterModel.setProperty("/toDate", lastDay.toISOString());
            filterModel.setProperty("/singleDate", null);

            const dateRangeControl = this.byId("dateRangeFilter");
            if (dateRangeControl) {
                dateRangeControl.setDateValue(firstDay);
                dateRangeControl.setSecondDateValue(lastDay);
            }

            MessageToast.show("Filter set to last month");
            this.onLoadData();
        },

        onQuickFilterCurrentQuarter: function () {
            const today = new Date();
            const quarter = Math.floor(today.getMonth() / 3);
            const firstDay = new Date(today.getFullYear(), quarter * 3, 1);
            const lastDay = new Date(today.getFullYear(), (quarter + 1) * 3, 0);

            const filterModel = this.getView().getModel("filterData");
            filterModel.setProperty("/dateSelectionType", "range");
            filterModel.setProperty("/fromDate", firstDay.toISOString());
            filterModel.setProperty("/toDate", lastDay.toISOString());
            filterModel.setProperty("/singleDate", null);

            const dateRangeControl = this.byId("dateRangeFilter");
            if (dateRangeControl) {
                dateRangeControl.setDateValue(firstDay);
                dateRangeControl.setSecondDateValue(lastDay);
            }

            MessageToast.show("Filter set to current quarter");
            this.onLoadData();
        },

        onQuickFilterCurrentYear: function () {
            const today = new Date();
            const firstDay = new Date(today.getFullYear(), 0, 1);
            const lastDay = new Date(today.getFullYear(), 11, 31);

            const filterModel = this.getView().getModel("filterData");
            filterModel.setProperty("/dateSelectionType", "range");
            filterModel.setProperty("/fromDate", firstDay.toISOString());
            filterModel.setProperty("/toDate", lastDay.toISOString());
            filterModel.setProperty("/singleDate", null);

            const dateRangeControl = this.byId("dateRangeFilter");
            if (dateRangeControl) {
                dateRangeControl.setDateValue(firstDay);
                dateRangeControl.setSecondDateValue(lastDay);
            }

            MessageToast.show("Filter set to current year");
            this.onLoadData();
        },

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
                    hasMore: false, currentSkip: 0, pageSize: PAGE_SIZE,
                    totalRecords: 0, loadedRecords: 0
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

        onLoadData: function () {
            const errors = this._validateFilterData();
            if (errors.length > 0) {
                MessageBox.error("Date Validation Error:\n\n" + errors.join("\n"));
                return;
            }

            this.getView().getModel("pagination").setProperty("/currentSkip", 0);
            this._loadData(0, true);
        },

        onLoadMoreData: function () {
            const paginationModel = this.getView().getModel("pagination");
            const { hasMore, currentSkip } = paginationModel.getData();

            if (hasMore) {
                try {
                    this._loadData(currentSkip, false);
                } catch (error) {
                    console.error("Error loading more data:", error);
                    MessageToast.show("Error loading more data");
                }
            } else {
                MessageToast.show("No more records to load.");
            }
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

            if (resetData) {
                this._setLoading(true, "Loading first batch of data...", 1, 4);
                this._resetDataModels();
            } else {
                this._setLoading(true, `Loading next batch starting from record ${skip + 1}...`, 1, 4);
            }

            this._loadSalesDataWithFilters(skip)
                .then(result => this._processSalesResult(result, skip, resetData))
                .catch(error => this._handleLoadError(error))
                .finally(() => this._setLoading(false));
        },

        _loadSalesDataWithFilters: function (skip, retryCount = 0) {
            const MAX_RETRIES = 2;

            return new Promise((resolve, reject) => {
                const salesModel = this.getView().getModel();

                // ✅ BUILD MANUAL FILTER STRING IN URL PARAMETERS
                const urlParameters = this._buildUrlParametersWithFilters(skip);

                console.log(`🔗 Loading data: skip=${skip}, top=${urlParameters.$top}, retry=${retryCount}`);
                console.log(`🔧 Manual $filter parameter:`, urlParameters.$filter);

                // ❌ DON'T use filters parameter - it's not working!
                salesModel.read(this._CONSTANTS.SERVICE_URLS.SALES_REGISTER, {
                    // filters: filters,  // ❌ REMOVED - not working
                    urlParameters: urlParameters,  // ✅ Filter is in here now
                    success: (data) => {
                        const results = data.results || [];

                        // ✅ Apply server-side distinct filtering
                        let processedResults = results;
                        if (SERVER_SIDE_DISTINCT_CONFIG.enabled) {
                            processedResults = this._getDistinctRecordsServer(results);
                        }

                        let totalCount;
                        if (data.__count) {
                            totalCount = parseInt(data.__count, 10);
                        } else {
                            const paginationModel = this.getView().getModel("pagination");
                            const existingTotal = paginationModel.getProperty("/totalRecords") || 0;
                            totalCount = existingTotal || (skip + processedResults.length);
                        }

                        console.log(`✅ Server-side: ${results.length} raw → ${processedResults.length} distinct (skip=${skip}), Total: ${totalCount}`);
                        resolve({ results: processedResults, totalCount });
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

        // ✅ Server-side distinct record filtering
        _getDistinctRecordsServer: function (records) {
            if (!records || records.length === 0) return records;

            const uniqueMap = new Map();
            const config = SERVER_SIDE_DISTINCT_CONFIG;

            records.forEach((record, index) => {
                const keyParts = config.compareFields.map(field => {
                    const value = record[field];
                    if (value === null || value === undefined) return 'NULL';
                    if (typeof value === 'object') return JSON.stringify(value);
                    return String(value);
                });

                const uniqueKey = keyParts.join('||');

                if (!uniqueMap.has(uniqueKey)) {
                    uniqueMap.set(uniqueKey, record);
                }
            });

            const distinctRecords = Array.from(uniqueMap.values());

            if (distinctRecords.length < records.length) {
                console.log(`🔍 Server-side distinct: ${records.length} → ${distinctRecords.length} (removed ${records.length - distinctRecords.length} duplicates)`);
            }

            return distinctRecords;
        },

        _processSalesResult: async function (salesResult, skip, resetData) {
            const { results: newSalesResult, totalCount } = salesResult;
            const salesDataModel = this.getView().getModel("salesData");
            const paginationModel = this.getView().getModel("pagination");

            let existingRawData = resetData ? [] : (salesDataModel.getProperty("/rawResults") || []);
            let rawDataToProcess = existingRawData.concat(newSalesResult);

            if (rawDataToProcess.length === 0 && resetData) {
                this._finishDataLoad([], 0, 0, []);
                MessageBox.information("No data found for the selected date range.");
                return;
            }

            console.log(`📊 Processing ${rawDataToProcess.length} total records`);

            // ✅ ENHANCED: Text service integration with detailed logging
            if (this.salesOrderTextService && rawDataToProcess.length > 0) {
                try {
                    this._setLoading(true, "Loading ZXT text data (Warehouse, Contract, Narration, Billing Duration)...", 2, 4);

                    // Count records with SalesDocument before text loading
                    const recordsWithSalesDoc = rawDataToProcess.filter(r => r.SalesDocument && r.SalesDocument.trim() !== "").length;
                    console.log(`📋 Records with SalesDocument: ${recordsWithSalesDoc} out of ${rawDataToProcess.length}`);

                    if (recordsWithSalesDoc === 0) {
                        console.warn("⚠️ No records have SalesDocument field populated - ZXT text fields will be empty");
                        MessageToast.show("Note: No Sales Orders found in data. Warehouse and Contract fields will be empty.");
                    } else {
                        console.log(`🔄 Calling SalesOrderTextService for ${recordsWithSalesDoc} records...`);

                        // ✅ DEBUG: Log first record structure to diagnose text service issue
                        if (rawDataToProcess.length > 0) {
                            console.log("🔍 DEBUG - First record fields:", {
                                SalesDocument: rawDataToProcess[0].SalesDocument,
                                SalesDocumentItem: rawDataToProcess[0].SalesDocumentItem,
                                BillingDocument: rawDataToProcess[0].BillingDocument,
                                BillingDocumentItem: rawDataToProcess[0].BillingDocumentItem,
                                allKeys: Object.keys(rawDataToProcess[0]).filter(k => k.includes("Sales") || k.includes("sales"))
                            });
                        }

                        rawDataToProcess = await this.salesOrderTextService.loadAndMapSalesOrderText(rawDataToProcess);

                        // Count records with ZXT data after enrichment
                        const recordsWithZXT = rawDataToProcess.filter(r =>
                            r.ZXT1 || r.ZXT2 || r.ZXT3 || r.ZXT4 || r.ZXT5 || r.ZXT6 || r.ZXT8
                        ).length;

                        console.log(`✅ ZXT text enrichment complete: ${recordsWithZXT} records enriched`);

                        if (recordsWithZXT === 0 && recordsWithSalesDoc > 0) {
                            console.warn("⚠️ Text service returned no ZXT data despite having Sales Orders");
                            console.log("💡 Possible causes:");
                            console.log("  1. Text IDs (ZXT1-ZXT8) don't exist in backend");
                            console.log("  2. Text service endpoint not accessible");
                            console.log("  3. SalesOrderTextService field mapping issue");
                            MessageToast.show("Warning: Text service did not return warehouse/contract data. Check service configuration.");
                        }
                    }
                } catch (e) {
                    console.error("❌ Text enrichment failed:", e);
                    MessageToast.show("Warning: Unable to load warehouse and contract details. Main data will still display.");
                }
            } else if (!this.salesOrderTextService) {
                console.warn("⚠️ SalesOrderTextService not available - ZXT fields will be empty");
                MessageToast.show("Note: Text service not available. Warehouse and Contract fields will be empty.");
            }

            // ❌ REMOVED: Client-side deduplication (now done server-side)
            // this._setLoading(true, "Deduplicating condition records...", 3, 5);
            // rawDataToProcess = this._deduplicateConditionRecords(rawDataToProcess);
            console.log(`📊 Processing ${rawDataToProcess.length} records (already distinct from server)`);

            this._setLoading(true, `Grouping ${rawDataToProcess.length} records...`, 3, 4);
            const groupedData = this._groupByDocumentAndItem(rawDataToProcess);
            this._finishDataLoad(groupedData, totalCount, rawDataToProcess.length, rawDataToProcess);

            const recordsLoadedSoFar = rawDataToProcess.length;
            const pageSize = paginationModel.getProperty("/pageSize") || PAGE_SIZE;
            const backendTotal = totalCount || 0;
            const effectiveTotal = backendTotal && backendTotal >= recordsLoadedSoFar ? backendTotal : recordsLoadedSoFar;

            paginationModel.setProperty("/currentSkip", recordsLoadedSoFar);
            paginationModel.setProperty("/loadedRecords", recordsLoadedSoFar);
            paginationModel.setProperty("/totalRecords", effectiveTotal);

            let hasMore = false;
            if (backendTotal && recordsLoadedSoFar < backendTotal) {
                hasMore = true;
            } else if (newSalesResult.length === pageSize) {
                hasMore = true;
            }

            paginationModel.setProperty("/hasMore", hasMore);

            if (resetData) {
                MessageToast.show(`Loaded first ${newSalesResult.length} of ${backendTotal || recordsLoadedSoFar} records`);
            } else if (hasMore) {
                const remaining = backendTotal ? (backendTotal - recordsLoadedSoFar) : "more";
                MessageToast.show(`Loaded ${newSalesResult.length} more records. Remaining: ${remaining}`);
            } else {
                MessageToast.show(`✅ All ${recordsLoadedSoFar} records loaded successfully!`);
            }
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

                // ✅ NEW FIELDS FROM UPDATED METADATA
                ParentInvoice: item.ParentInvoiceNumber || "",
                ParentInvoiceDate: item.ParentInvoiceDate || null,

                // ✅ CORRECTED: Separate E-Invoice and E-Way Bill dates
                EInvoiceStatus: this._determineEInvoiceStatus(item),
                EWayBillStatus: this._determineEWayBillStatus(item),
                EWayBillNo: item.IN_EDocEInvcEWbillNmbr || "",
                EWayBillDate: item.IN_EDocEInvcEWbillCreateDate || null,  // E-Way Bill date
                EInvoiceDate: item.EInvoiceDate || null,  // ✅ NEW: Separate E-Invoice date
                IRN: item.IN_ElectronicDocInvcRefNmbr || "",

                CustomerGroup1: item.AdditionalCustomerGroup1 || "",
                CustomerGroup2: item.AdditionalCustomerGroup2 || "",
                CustomerGroup3: item.AdditionalCustomerGroup3 || "",
                CustomerGroup4: item.AdditionalCustomerGroup4 || "",
                CustomerGroup5: item.AdditionalCustomerGroup5 || "",

                PPR0: 0, DRV1: 0, ZDV2: 0, JOIG: 0, JOCG: 0, JOSG: 0, ZTCS: 0, ZDV4: 0,

                TotalNetAmount: 0,
                InvoiceAmount: 0,

                // ZXT fields (loaded via SalesOrderTextService)
                ZXT1: item.ZXT1 || "",  // Warehouse Code
                ZXT2: item.ZXT2 || "",  // Warehouse State
                ZXT3: item.ZXT3 || "",  // Warehouse Location
                ZXT4: item.ZXT4 || "",  // Contract ID
                ZXT5: item.ZXT5 || "",  // ✅ NEW: Billing Duration (Invoice raised for month)
                ZXT6: item.ZXT6 || "",  // ✅ NEW: Narration
                ZXT8: item.ZXT8 || "",  // Cluster ID

                DetailRecords: []
            };
        },

        // ✅ NEW: E-Invoice Status using ElectronicDocProcessStatus
        // ✅ FIX: Return raw E-Invoice status or blank
        _determineEInvoiceStatus: function (item) {
            return item.ElectronicDocProcessStatus || "";
        },

        // ✅ FIX: Return raw E-Way Bill status or blank
        _determineEWayBillStatus: function (item) {
            return item.IN_EDocEWbillStatus || "";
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

        _deduplicateConditionRecords: function (salesData) {
            console.log("🔍 Deduplicating condition records...");
            const uniqueMap = new Map();

            salesData.forEach(item => {
                const key = `${item.BillingDocument}_${item.BillingDocumentItem}_${item.ConditionType}`;

                if (!uniqueMap.has(key)) {
                    uniqueMap.set(key, { ...item });
                }
            });

            const deduplicated = Array.from(uniqueMap.values());
            console.log(`✅ Deduplicated: ${salesData.length} records → ${deduplicated.length} unique records`);
            return deduplicated;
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

        _buildFilters: function () {
            const filters = [];
            const data = this.getView().getModel("filterData").getData();
            const dateType = data.dateSelectionType;

            if (data.billingDocument && data.billingDocument.trim()) {
                filters.push(new Filter("BillingDocument", FilterOperator.EQ, data.billingDocument.trim()));
            }
            if (data.salesOrder && data.salesOrder.trim()) {
                filters.push(new Filter("SalesDocument", FilterOperator.EQ, data.salesOrder.trim()));
            }
            if (data.companyCode && data.companyCode.trim()) {
                filters.push(new Filter("CompanyCode", FilterOperator.EQ, data.companyCode.trim()));
            }
            if (data.billingDocumentType && data.billingDocumentType.trim()) {
                filters.push(new Filter("BillingDocumentType", FilterOperator.EQ, data.billingDocumentType.trim()));
            }

            // ✅ FILTER BY CREATIONDATE with proper validation
            if (dateType === "range") {
                if (data.fromDate) {
                    console.log("🔍 DEBUG - Raw fromDate value:", data.fromDate, "Type:", typeof data.fromDate);

                    const fromDate = this._ensureDateObject(data.fromDate);
                    console.log("🔍 DEBUG - Converted fromDate:", fromDate, "Valid?", !isNaN(fromDate.getTime()));

                    // Validate date
                    if (isNaN(fromDate.getTime())) {
                        console.error("❌ Invalid fromDate - skipping filter");
                    } else {
                        fromDate.setHours(0, 0, 0, 0);
                        filters.push(new Filter("CreationDate", FilterOperator.GE, fromDate));
                        console.log("📅 Date filter (FROM): CreationDate >= " + fromDate.toISOString());
                    }
                }
                if (data.toDate) {
                    console.log("🔍 DEBUG - Raw toDate value:", data.toDate, "Type:", typeof data.toDate);

                    const toDate = this._ensureDateObject(data.toDate);
                    console.log("🔍 DEBUG - Converted toDate:", toDate, "Valid?", !isNaN(toDate.getTime()));

                    // Validate date
                    if (isNaN(toDate.getTime())) {
                        console.error("❌ Invalid toDate - skipping filter");
                    } else {
                        toDate.setHours(23, 59, 59, 999);
                        filters.push(new Filter("CreationDate", FilterOperator.LE, toDate));
                        console.log("📅 Date filter (TO): CreationDate <= " + toDate.toISOString());
                    }
                }
            } else {
                if (data.singleDate) {
                    console.log("🔍 DEBUG - Raw singleDate value:", data.singleDate, "Type:", typeof data.singleDate);

                    const singleDate = this._ensureDateObject(data.singleDate);
                    console.log("🔍 DEBUG - Converted singleDate:", singleDate, "Valid?", !isNaN(singleDate.getTime()));

                    // Validate date
                    if (isNaN(singleDate.getTime())) {
                        console.error("❌ Invalid singleDate - skipping filter");
                    } else {
                        const startOfDay = new Date(singleDate);
                        startOfDay.setHours(0, 0, 0, 0);

                        const endOfDay = new Date(singleDate);
                        endOfDay.setHours(23, 59, 59, 999);

                        filters.push(new Filter("CreationDate", FilterOperator.GE, startOfDay));
                        filters.push(new Filter("CreationDate", FilterOperator.LE, endOfDay));
                        console.log("📅 Date filter (SINGLE): " + startOfDay.toISOString() + " to " + endOfDay.toISOString());
                    }
                }
            }

            console.log(`✅ Total filters applied: ${filters.length}`);
            return filters;
        },

        _ensureDateObject: function (dateValue) {
            if (dateValue instanceof Date) {
                return new Date(dateValue); // Return a copy to avoid mutations
            }
            if (typeof dateValue === 'string' || typeof dateValue === 'number') {
                return new Date(dateValue);
            }
            return new Date();
        },

        // ❌ NOT NEEDED: SAP UI5 Filter class handles Date formatting automatically
        // Just pass Date objects to Filter - it will format them correctly for OData
        /*
        _formatDateForOData: function (date, endOfDay = false) {
            if (!date) return null;

            let d = date;
            if (!(date instanceof Date)) {
                d = new Date(date);
            }

            const year = d.getFullYear();
            const month = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');

            if (endOfDay) {
                return `datetime'${year}-${month}-${day}T23:59:59'`;
            } else {
                return `datetime'${year}-${month}-${day}T00:00:00'`;
            }
        },
        */

        _formatDateForSAP: function (date) {
            // Keep this method for other uses
            if (!date) return null;

            let d = date;
            if (!(date instanceof Date)) {
                d = new Date(date);
            }

            const year = d.getFullYear();
            const month = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');

            return `${year}-${month}-${day}`;
        },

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

            // ✅ ADD DATE FILTERS MANUALLY TO URL
            if (dateType === "range") {
                if (data.fromDate) {
                    const fromDate = this._ensureDateObject(data.fromDate);
                    fromDate.setHours(0, 0, 0, 0);
                    const fromDateStr = this._formatDateForODataManual(fromDate);
                    filterParts.push(`CreationDate ge ${fromDateStr}`);
                    console.log(`🔧 Manual filter added (FROM): CreationDate ge ${fromDateStr}`);
                }
                if (data.toDate) {
                    const toDate = this._ensureDateObject(data.toDate);
                    toDate.setHours(23, 59, 59, 999);
                    const toDateStr = this._formatDateForODataManual(toDate);
                    filterParts.push(`CreationDate le ${toDateStr}`);
                    console.log(`🔧 Manual filter added (TO): CreationDate le ${toDateStr}`);
                }
            } else {
                if (data.singleDate) {
                    const startOfDay = this._ensureDateObject(data.singleDate);
                    startOfDay.setHours(0, 0, 0, 0);
                    const startDateStr = this._formatDateForODataManual(startOfDay);

                    const endOfDay = this._ensureDateObject(data.singleDate);
                    endOfDay.setHours(23, 59, 59, 999);
                    const endDateStr = this._formatDateForODataManual(endOfDay);

                    filterParts.push(`CreationDate ge ${startDateStr}`);
                    filterParts.push(`CreationDate le ${endDateStr}`);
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

        _formatDateForODataManual: function (date) {
            if (!date) return null;

            const year = date.getFullYear();
            const month = String(date.getMonth() + 1).padStart(2, '0');
            const day = String(date.getDate()).padStart(2, '0');
            const hours = String(date.getHours()).padStart(2, '0');
            const minutes = String(date.getMinutes()).padStart(2, '0');
            const seconds = String(date.getSeconds()).padStart(2, '0');

            // OData DateTime format for SAP
            return `datetime'${year}-${month}-${day}T${hours}:${minutes}:${seconds}'`;
        },

        _buildUrlParameters: function (skip) {
            const params = {
                $select: this._getSelectFields(),
                $top: PAGE_SIZE,
                $skip: skip,
                $orderby: "BillingDocumentDate desc,BillingDocument asc",
                $inlinecount: "allpages"
            };

            // ✅ NEW: Add server-side distinct filtering using $apply groupby
            // This eliminates duplicate condition records at the server level
            // Groups by BillingDocument + BillingDocumentItem + ConditionType
            // Only returns distinct combinations
            const groupByFields = [
                "BillingDocument",
                "BillingDocumentItem",
                "ConditionType",
                "CreationDate",
                "BillingDocumentDate",
                "SalesDocument"
            ].join(",");

            // Note: $apply is commented out by default as not all SAP systems support it
            // Uncomment if your backend supports OData v4 aggregation
            // params.$apply = `groupby((${groupByFields}))`;

            console.log("📊 Server-side filtering: Using $select with deduplication keys");

            return params;
        },

        // ✅ UPDATED: Select fields matching NEW metadata
        _getSelectFields: function () {
            const fields = [
                // Keys (CHANGED: CreationDate is now a key)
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

                // ✅ NEW: Parent Invoice fields (now exist in metadata!)
                "ParentInvoiceNumber",
                "ParentInvoiceDate",

                // E-Invoice/E-Way Bill fields
                "IN_EDocEInvcEWbillNmbr",
                "IN_EDocEWbillStatus",
                "IN_EDocEInvcEWbillCreateDate",  // E-Way Bill date
                "IN_EDocEInvcEWbillValidityDate",
                "IN_ElectronicDocInvcRefNmbr",
                "ElectronicDocProcessStatus",     // ✅ NEW: E-Invoice process status
                "EInvoiceDate"                    // ✅ NEW: Separate E-Invoice date
            ];

            console.log("📝 Select fields count:", fields.length);
            return fields.filter(Boolean).join(",");
        },

        onExportToExcel: function () {
            const data = this.getView().getModel("salesData").getData();

            if (!data.results || data.results.length === 0) {
                MessageBox.warning("No data to export");
                return;
            }

            try {
                const columns = this._getExportColumns();
                const fileName = `Sales_Register_${new Date().toISOString().split('T')[0]}.xlsx`;

                const spreadsheet = new Spreadsheet({
                    workbook: { columns: columns },
                    dataSource: data.results,
                    fileName: fileName
                });

                spreadsheet.build()
                    .then(() => MessageToast.show(`Exported ${data.results.length} records`))
                    .catch(error => MessageBox.error("Export failed: " + error.message))
                    .finally(() => spreadsheet.destroy());

            } catch (error) {
                MessageBox.error("Export not available: " + error.message);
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

        // Formatters (same as before)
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
        },

        _resetDataModels: function () {
            this.getView().getModel("salesData").setData({
                results: [], count: 0, totalCount: 0, originalRecordCount: 0,
                totalAmount: 0, recordsWithTextData: 0, lastLoadTime: null, rawResults: []
            });

            this.getView().getModel("pagination").setData({
                hasMore: false, currentSkip: 0, pageSize: PAGE_SIZE,
                totalRecords: 0, loadedRecords: 0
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

        _setLoading: function (loading, operation = "", step = 0, total = 0) {
            this.getView().getModel("loadingState").setData({
                loading: loading,
                currentOperation: operation,
                currentStep: step,
                totalSteps: total,
                progress: total > 0 ? Math.round((step / total) * 100) : 0
            });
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

        _handleLoadError: function (error) {
            console.error("❌ Load error:", error);
            this._setLoading(false);
            MessageBox.error(`Loading failed: ${error.message}`);
        },

        onBillingDocumentPress: function (event) {
            const record = event.getSource().getBindingContext("salesData").getObject();
            MessageToast.show(`Viewing details for Billing Document: ${record.BillingDocument}`);
        },

        onSalesDocumentPress: function (event) {
            const record = event.getSource().getBindingContext("salesData").getObject();
            MessageToast.show(`Viewing details for Sales Order: ${record.SalesDocument}`);
        },

        onViewRowDetails: function (event) {
            const record = event.getSource().getBindingContext("salesData").getObject();
            MessageBox.information(
                `Billing Document: ${record.BillingDocument}\n` +
                `Company Code: ${record.CompanyCode}\n` +
                `Sales Order: ${record.SalesDocument}\n` +
                `Customer: ${record.CustomerDisplay}\n` +
                `Amount: ${this.formatNumber(record.InvoiceAmount)}`
            );
        },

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
        }
    });
});