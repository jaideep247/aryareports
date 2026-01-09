sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/export/Spreadsheet",
    "sap/ui/model/Sorter"
], function (
    Controller,
    JSONModel,
    MessageToast,
    MessageBox,
    Filter,
    FilterOperator,
    Spreadsheet,
    Sorter
) {
    "use strict";

    return Controller.extend("gsttax.controller.gsttaxreport", {
        _oRowDetailsDialog: null,
        _oDocumentSearchDialog: null,
        _oDocumentRangeDialog: null,
        _isLoadingMore: false,
        _scrollListenerAttached: false,

        // --- Lifecycle Methods ---
        onInit: function () {
            console.log("🚀 GST Tax Report Controller initializing...");
            this._initializeModels();
            this._validateConfiguration();
            console.log("✅ Controller initialized successfully");
        },

        onExit: function () {
            this._cleanupScrollListener();

            if (this._oDocumentSearchDialog) {
                this._oDocumentSearchDialog.destroy();
            }
            if (this._oRowDetailsDialog) {
                this._oRowDetailsDialog.destroy();
            }
            if (this._oDocumentRangeDialog) {
                this._oDocumentRangeDialog.destroy();
            }
        },

        // --- Model Management & Initialization ---
        _initializeModels: function () {
            var mergedDataModel = new JSONModel({
                results: [],
                count: 0,
                totalCount: 0,
                originalRecordCount: 0,
                lastLoadTime: null
            });
            this.getView().setModel(mergedDataModel, "mergedData");

            var filterDataModel = new JSONModel({
                companyCode: "",
                fiscalYear: (new Date).getFullYear().toString(),
                fromDate: null,
                toDate: null,
                accountingDocumentRange: {
                    from: "",
                    to: ""
                },
                pagingTop: 500,
                enableBatchLoading: true,
                groupByEnabled: true
            });
            this.getView().setModel(filterDataModel, "filterData");

            var loadingStateModel = new JSONModel({
                loading: false,
                currentOperation: "",
                progress: 0,
                totalSteps: 0,
                currentStep: 0
            });
            this.getView().setModel(loadingStateModel, "loadingState");

            var paginationModel = new JSONModel({
                hasMore: false,
                currentSkip: 0,
                pageSize: 500,
                totalRecords: 0,
                loadedRecords: 0
            });
            this.getView().setModel(paginationModel, "pagination");
        },

        _validateConfiguration: function () {
            console.group("🔧 Validating Configuration");
            var eoModel = this.getView().getModel();
            if (!eoModel) {
                console.error("❌ EO Model not found in view, checking component...");
                var ownerComponent = this.getOwnerComponent();
                eoModel = ownerComponent?.getModel();
                if (eoModel) {
                    this.getView().setModel(eoModel);
                    console.log("✅ EO Model found in component and set to view");
                } else {
                    console.error("❌ EO Model not found anywhere - check manifest.json");
                }
            }
            if (eoModel) {
                var eoServiceUrl = eoModel.sServiceUrl || eoModel.getServiceUrl();
                console.log("✅ EO Model configured:", eoServiceUrl);
            }

            var gstTaxModel = this.getView().getModel("gstTaxModel");
            if (!gstTaxModel) {
                console.warn("⚠️ GST Model not found in view, checking component...");
                var ownerComponent = this.getOwnerComponent();
                gstTaxModel = ownerComponent?.getModel("gstTaxModel");
                if (gstTaxModel) {
                    this.getView().setModel(gstTaxModel, "gstTaxModel");
                    console.log("✅ GST Model found in component and set to view");
                } else {
                    console.warn("⚠️ GST Model not found - will proceed without GST data");
                }
            }
            if (gstTaxModel) {
                var gstServiceUrl = gstTaxModel.sServiceUrl || gstTaxModel.getServiceUrl();
                console.log("✅ GST Model configured:", gstServiceUrl);
            }
            console.groupEnd();
        },

        // --- Data Loading & Processing ---
        _loadData: function (isLoadMore, skip) {
            console.group("📊 Starting Enhanced Data Load");
            var eoModel = this.getView().getModel();
            if (!eoModel) {
                MessageBox.error("EO Data service is not configured. Please check your manifest.json file.");
                console.groupEnd();
                return;
            }

            var filterData = this.getView().getModel("filterData").getData();
            var validationErrors = this._validateFilterData(filterData);
            if (validationErrors.length > 0) {
                MessageBox.error("Filter validation failed:\n" + validationErrors.join("\n"));
                console.groupEnd();
                return;
            }

            this._setLoading(true, "Initializing data load...", 0, 3);
            if (!isLoadMore) {
                this.getView().getModel("mergedData").setData({
                    results: [],
                    count: 0,
                    totalCount: 0,
                    originalRecordCount: 0,
                    lastLoadTime: null
                });
                this.getView().getModel("pagination").setData({
                    hasMore: false,
                    currentSkip: 0,
                    pageSize: filterData.pagingTop || 500,
                    totalRecords: 0,
                    loadedRecords: 0
                });
            }

            var currentSkip = skip || 0;
            var pageSize = filterData.pagingTop || 500;
            this._loadEODataWithFilters(currentSkip, pageSize)
                .then(eoResult => this._processEOResult(eoResult, isLoadMore))
                .catch(error => this._handleLoadError(error))
                .finally(() => {
                    console.groupEnd();
                });
        },

        _loadEODataWithFilters: function (skip, top) {
            return new Promise((resolve, reject) => {
                this._setLoading(true, "Loading EO documents...", 1, 3);
                var eoModel = this.getView().getModel();
                if (!eoModel) {
                    reject(new Error("EO Model not available"));
                    return;
                }

                var filters = this._buildEOFilters();
                var urlParameters = this._buildEOUrlParameters(skip, top);

                // Get the correct entity set from model metadata
                var entitySet = this._getEOEntitySet();
                var path = entitySet || "/YY1_EO_ODATA_API"; // Fallback to original path

                console.log("📤 EO Request - Path:", path, "Skip:", skip, "Top:", top);
                eoModel.read(path, {
                    filters: filters,
                    urlParameters: urlParameters,
                    success: data => {
                        var results = data.results || [];
                        results.totalCount = data.__count;
                        results.hasNext = !!data.__next;
                        console.log("✅ EO Data loaded:", results.length, "records, Total:", data.__count);
                        resolve(results);
                    },
                    error: error => {
                        var errorMessage = this._buildErrorMessage("EO Data", error);
                        // Try fallback path if first attempt fails
                        if (path !== "/YY1_EO_ODATA_API") {
                            console.log("⚠️ First path failed, trying fallback...");
                            this._tryFallbackEOPath(filters, urlParameters, skip, top)
                                .then(resolve)
                                .catch(reject);
                        } else {
                            reject(new Error(errorMessage));
                        }
                    }
                });
            });
        },


        _getEOEntitySet: function () {
            try {
                var eoModel = this.getView().getModel();
                if (!eoModel) return null;

                // Get metadata to find entity sets
                var metadata = eoModel.getServiceMetadata();
                if (metadata && metadata.dataServices && metadata.dataServices.schema) {
                    var schema = metadata.dataServices.schema;
                    if (schema.entityContainer && schema.entityContainer.entitySet) {
                        var entitySets = schema.entityContainer.entitySet;
                        // Look for EO-related entity sets
                        var eoEntitySets = entitySets.filter(function (es) {
                            return es.name.includes('EO') ||
                                es.name.includes('YY1') ||
                                es.entityType.includes('EO');
                        });

                        if (eoEntitySets.length > 0) {
                            return "/" + eoEntitySets[0].name;
                        }

                        // Return first entity set if no EO-specific one found
                        if (entitySets.length > 0) {
                            return "/" + entitySets[0].name;
                        }
                    }
                }
            } catch (error) {
                console.warn("⚠️ Could not determine EO entity set:", error);
            }
            return null;
        },

        _loadGSTDataForDocuments: function (documentKeys) {
            return new Promise((resolve, reject) => {
                var gstModel = this.getView().getModel("gstTaxModel");
                if (!gstModel) {
                    console.log("ℹ️ GST Model not available, proceeding without GST data");
                    resolve([]);
                    return;
                }

                var filters = this._buildGSTFiltersForDocuments(documentKeys);
                var urlParameters = this._buildGSTUrlParameters();

                // Get the correct entity set from model metadata
                var entitySet = this._getGSTEntitySet();
                var path = entitySet || "/YY1_GSTTAXAMOUNT_API"; // Fallback to original path

                console.log(`📤 GST Request for ${documentKeys.length} documents, Path: ${path}`);
                gstModel.read(path, {
                    filters: filters,
                    urlParameters: urlParameters,
                    success: data => {
                        var results = data.results || [];
                        console.log(`✅ GST Data loaded: ${results.length} records`);
                        resolve(results);
                    },
                    error: error => {
                        console.warn("⚠️ GST Data loading failed, trying fallback...", error);
                        // Try fallback path
                        this._tryFallbackGSTPath(filters, urlParameters, documentKeys)
                            .then(resolve)
                            .catch(() => {
                                console.warn("⚠️ All GST paths failed, proceeding without GST data");
                                resolve([]); // Resolve with empty array to continue
                            });
                    }
                });
            });
        },
        _getGSTEntitySet: function () {
            try {
                var gstModel = this.getView().getModel("gstTaxModel");
                if (!gstModel) return null;

                // Get metadata to find entity sets
                var metadata = gstModel.getServiceMetadata();
                if (metadata && metadata.dataServices && metadata.dataServices.schema) {
                    var schema = metadata.dataServices.schema;
                    if (schema.entityContainer && schema.entityContainer.entitySet) {
                        var entitySets = schema.entityContainer.entitySet;
                        // Look for GST-related entity sets
                        var gstEntitySets = entitySets.filter(function (es) {
                            return es.name.includes('GST') ||
                                es.name.includes('TAX') ||
                                es.name.includes('YY1') ||
                                es.entityType.includes('GST');
                        });

                        if (gstEntitySets.length > 0) {
                            return "/" + gstEntitySets[0].name;
                        }

                        // Return first entity set if no GST-specific one found
                        if (entitySets.length > 0) {
                            return "/" + entitySets[0].name;
                        }
                    }
                }
            } catch (error) {
                console.warn("⚠️ Could not determine GST entity set:", error);
            }
            return null;
        },

        // Add this method to format status messages better
        _getDisplaySummary: function (eoData, groupedData) {
            var eoUniqueDocs = new Set();
            eoData.forEach(item => {
                var key = `${item.CompanyCode}_${item.AccountingDocument}_${item.FiscalYear}`;
                eoUniqueDocs.add(key);
            });

            var docsWithGst = groupedData.filter(doc => doc.HasGSTData).length;

            return {
                lineItems: eoData.length,
                uniqueDocuments: groupedData.length,
                documentsWithGST: docsWithGst,
                documentsWithoutGST: groupedData.length - docsWithGst,
                groupingEfficiency: Math.round((eoData.length / Math.max(groupedData.length, 1)) * 100) / 100
            };
        },

        // Update _finishDataLoad to use this
        _finishDataLoad: function (eoResult, gstResult, isLoadMore, totalCount) {
            this._setLoading(true, "Merging and processing data...", 3, 3);

            console.log(`📊 RAW DATA - EO: ${eoResult.length}, GST: ${gstResult.length}`);

            var mergedItems = this._mergeEOAndGSTData(eoResult, gstResult);
            var groupedSummaries = this._groupDataByDocument(mergedItems, gstResult);

            var displaySummary = this._getDisplaySummary(eoResult, groupedSummaries);

            var existingData = this.getView().getModel("mergedData").getProperty("/results") || [];
            var finalData = isLoadMore ? existingData.concat(groupedSummaries) : groupedSummaries;

            this._updateModelsWithData(finalData, eoResult.length, totalCount, displaySummary);

            this._setLoading(false);

            // Clear, informative message
            var message;
            if (isLoadMore) {
                message = `Added ${groupedSummaries.length} more documents (Total: ${finalData.length})`;
            } else {
                if (displaySummary.documentsWithGST === 0) {
                    message = `Loaded ${displaySummary.lineItems} line items into ${displaySummary.uniqueDocuments} documents. ⚠️ No GST data found.`;
                } else {
                    message = `Loaded ${displaySummary.lineItems} line items → ${displaySummary.uniqueDocuments} documents (${displaySummary.documentsWithGST} with GST data)`;
                }
            }

            MessageToast.show(message);

            this._logDataSummary(eoResult, gstResult, groupedSummaries);
        },

        _updateModelsWithData: function (finalData, loadedRecords, totalCount, displaySummary) {
            var mergedDataModel = this.getView().getModel("mergedData");
            mergedDataModel.setProperty("/results", finalData);
            mergedDataModel.setProperty("/count", finalData.length);
            mergedDataModel.setProperty("/totalCount", totalCount);
            mergedDataModel.setProperty("/originalRecordCount", loadedRecords);
            mergedDataModel.setProperty("/lastLoadTime", (new Date).toISOString());

            // Store display summary
            if (displaySummary) {
                mergedDataModel.setProperty("/displaySummary", displaySummary);
            }

            var oTable = this.byId("gstTaxTable");
            if (oTable) {
                var oBinding = oTable.getBinding("rows");
                if (oBinding) {
                    oBinding.refresh();
                }
            }

            var hasMore = loadedRecords < totalCount;
            var paginationModel = this.getView().getModel("pagination");
            paginationModel.setProperty("/hasMore", hasMore);
            paginationModel.setProperty("/currentSkip", loadedRecords);
            paginationModel.setProperty("/totalRecords", totalCount);
            paginationModel.setProperty("/loadedRecords", loadedRecords);
        },
        _buildErrorMessage: function (context, error) {
            var message = `${context} loading failed`;

            if (error.responseText) {
                try {
                    var errorObj = JSON.parse(error.responseText);
                    if (errorObj.error && errorObj.error.message) {
                        message += `: ${errorObj.error.message.value || errorObj.error.message}`;
                    }
                } catch (e) {
                    message += `: ${error.responseText}`;
                }
            } else if (error.message) {
                message += `: ${error.message}`;
            } else if (error.statusText) {
                message += `: ${error.statusText}`;
            }

            return message;
        },

        _processEOResult: function (eoResult, isLoadMore) {
            console.log(`📊 Processing ${eoResult.length} EO records`);
            if (eoResult.length === 0) {
                this._finishDataLoad([], [], isLoadMore, 0);
                return Promise.resolve();
            }

            var documentKeys = this._extractDocumentKeys(eoResult);
            console.log(`🔑 Extracted ${documentKeys.length} unique document keys`);

            this._setLoading(true, `Loading GST data for ${documentKeys.length} documents...`, 2, 3);
            return this._loadGSTDataForDocuments(documentKeys)
                .then(gstResult => {
                    console.log(`💰 Loaded ${gstResult.length} GST records`);
                    this._finishDataLoad(eoResult, gstResult, isLoadMore, eoResult.totalCount);
                });
        },

        _extractDocumentKeys: function (eoData) {
            var keys = [];
            var seenKeys = new Set();
            eoData.forEach(item => {
                if (!item.CompanyCode || !item.AccountingDocument || !item.FiscalYear) return;
                var key = `${item.CompanyCode}_${item.AccountingDocument}_${item.FiscalYear}`;
                if (!seenKeys.has(key)) {
                    seenKeys.add(key);
                    keys.push({
                        CompanyCode: item.CompanyCode,
                        AccountingDocument: item.AccountingDocument,
                        FiscalYear: item.FiscalYear
                    });
                }
            });
            return keys;
        },

        _loadGSTDataForDocuments: function (documentKeys) {
            return new Promise((resolve, reject) => {
                var gstModel = this.getView().getModel("gstTaxModel");
                if (!gstModel) {
                    console.log("ℹ️ GST Model not available, proceeding without GST data");
                    resolve([]);
                    return;
                }

                var filters = this._buildGSTFiltersForDocuments(documentKeys);
                var urlParameters = this._buildGSTUrlParameters();
                var path = "/YY1_GSTTAXAMOUNT_API_CDS";

                console.log(`📤 GST Request for ${documentKeys.length} documents`);
                gstModel.read(path, {
                    filters: filters,
                    urlParameters: urlParameters,
                    success: data => {
                        var results = data.results || [];
                        console.log(`✅ GST Data loaded: ${results.length} records`);
                        resolve(results);
                    },
                    error: error => {
                        console.warn("⚠️ GST Data loading failed, proceeding without GST data:", error);
                        resolve([]);
                    }
                });
            });
        },

        // --- Filter & URL Parameter Builders ---
        _buildEOFilters: function () {
            var filters = [];
            var filterData = this.getView().getModel("filterData").getData();

            if (filterData.companyCode && filterData.companyCode.trim()) {
                filters.push(new Filter("CompanyCode", FilterOperator.EQ, filterData.companyCode.trim()));
            }
            if (filterData.fiscalYear && filterData.fiscalYear.trim()) {
                filters.push(new Filter("FiscalYear", FilterOperator.EQ, filterData.fiscalYear.trim()));
            }
            if (filterData.fromDate) {
                filters.push(new Filter("PostingDate", FilterOperator.GE, filterData.fromDate));
            }
            if (filterData.toDate) {
                filters.push(new Filter("PostingDate", FilterOperator.LE, filterData.toDate));
            }

            if (filterData.accountingDocumentRange) {
                var docFilters = this._buildDocumentRangeFilters(filterData.accountingDocumentRange);
                if (docFilters.length > 0) {
                    filters.push(...docFilters);
                }
            }

            // 🎯 CRITICAL CHANGE: Always show all documents, not just those with TaxableAmount
            // Remove this filter to show ALL documents
            // if (!filterData.accountingDocumentRange?.from && !filterData.accountingDocumentRange?.to) {
            //     filters.push(new Filter("TaxableAmount", FilterOperator.NE, "0"));
            // }

            console.log("🔍 Built EO filters:", filters);
            return filters;
        },

        _buildDocumentRangeFilters: function (docRange) {
            var filters = [];
            var fromDoc = docRange.from ? docRange.from.trim() : "";
            var toDoc = docRange.to ? docRange.to.trim() : "";

            if (!fromDoc && !toDoc) {
                return filters;
            }

            if (fromDoc && toDoc) {
                if (fromDoc === toDoc) {
                    filters.push(this._createExactDocumentFilter(fromDoc));
                } else {
                    filters.push(
                        new Filter("AccountingDocument", FilterOperator.GE, fromDoc.padStart(10, "0"))
                    );
                    filters.push(
                        new Filter("AccountingDocument", FilterOperator.LE, toDoc.padStart(10, "0"))
                    );
                }
            } else if (fromDoc) {
                filters.push(
                    new Filter("AccountingDocument", FilterOperator.GE, fromDoc.padStart(10, "0"))
                );
            } else if (toDoc) {
                filters.push(
                    new Filter("AccountingDocument", FilterOperator.LE, toDoc.padStart(10, "0"))
                );
            }
            return filters;
        },

        _createExactDocumentFilter: function (docNumber) {
            var exactSearchFilters = [];
            var paddedDoc10 = docNumber.padStart(10, "0");
            exactSearchFilters.push(new Filter("AccountingDocument", FilterOperator.EQ, paddedDoc10));

            if (paddedDoc10 !== docNumber) {
                exactSearchFilters.push(new Filter("AccountingDocument", FilterOperator.EQ, docNumber));
            }

            return new Filter({ filters: exactSearchFilters, and: false });
        },

        _validateFilterData: function (filterData) {
            var errors = [];

            if (!filterData.companyCode || !filterData.companyCode.trim()) {
                errors.push("Company Code is mandatory.");
            }
            if (!filterData.fiscalYear || !filterData.fiscalYear.trim()) {
                errors.push("Fiscal Year is mandatory.");
            }

            if (filterData.companyCode && !/^\d{4}$/.test(filterData.companyCode)) {
                errors.push("Company Code must be 4 digits");
            }
            if (filterData.fiscalYear && !/^\d{4}$/.test(filterData.fiscalYear)) {
                errors.push("Fiscal Year must be 4 digits");
            }
            if (filterData.fromDate && filterData.toDate) {
                if (new Date(filterData.fromDate) > new Date(filterData.toDate)) {
                    errors.push("From Date cannot be later than To Date");
                }
            }

            if (filterData.accountingDocumentRange) {
                var docErrors = this._validateDocumentRange(filterData.accountingDocumentRange);
                errors.push(...docErrors);
            }

            return errors;
        },

        _validateDocumentRange: function (docRange) {
            var errors = [];
            var fromDoc = docRange.from ? docRange.from.trim() : "";
            var toDoc = docRange.to ? docRange.to.trim() : "";

            if (fromDoc && !/^\d+$/.test(fromDoc)) {
                errors.push("From Document must be a numeric value.");
            }
            if (toDoc && !/^\d+$/.test(toDoc)) {
                errors.push("To Document must be a numeric value.");
            }

            if (fromDoc && toDoc) {
                var fromNum = parseInt(fromDoc);
                var toNum = parseInt(toDoc);

                if (fromNum > toNum) {
                    errors.push("From Document cannot be greater than To Document.");
                }
            }

            return errors;
        },

        _buildGSTFiltersForDocuments: function (documentKeys) {
            var filters = [];
            if (documentKeys.length === 0) return filters;

            if (documentKeys.length === 1) {
                var key = documentKeys[0];
                filters.push(new Filter("CompanyCode", FilterOperator.EQ, key.CompanyCode));
                filters.push(new Filter("AccountingDocument", FilterOperator.EQ, key.AccountingDocument));
                filters.push(new Filter("FiscalYear", FilterOperator.EQ, key.FiscalYear));
            } else {
                var orFilters = documentKeys.map(key => new Filter({
                    filters: [
                        new Filter("CompanyCode", FilterOperator.EQ, key.CompanyCode),
                        new Filter("AccountingDocument", FilterOperator.EQ, key.AccountingDocument),
                        new Filter("FiscalYear", FilterOperator.EQ, key.FiscalYear)
                    ],
                    and: true
                }));

                if (orFilters.length > 100) {
                    console.warn("⚠️ Too many documents for single GST query. Capping at 100.");
                    orFilters = orFilters.slice(0, 100);
                }
                filters.push(new Filter({
                    filters: orFilters,
                    and: false
                }));
            }
            return filters;
        },

        _buildEOUrlParameters: function (skip, top) {
            var params = {
                $select: this._getEOSelectFields(),
                $top: top || 500,
                $orderby: "CompanyCode asc,FiscalYear desc,PostingDate desc,AccountingDocument asc",
                $inlinecount: "allpages"
            };
            if (skip > 0) {
                params["$skip"] = skip;
            }
            console.log("📋 EO URL Parameters:", params);
            return params;
        },

        _buildGSTUrlParameters: function () {
            var params = {
                $select: this._getGSTSelectFields(),
                $top: 5000,
                $orderby: "CompanyCode asc,AccountingDocument asc,FiscalYear asc,TaxItem asc",
                $inlinecount: "allpages"
            };
            console.log("📋 GST URL Parameters:", params);
            return params;
        },

        _getEOSelectFields: function () {
            return "ID,CompanyCode,AccountingDocument,Ledger,FiscalYear,LedgerGLLineItem," +
                "PostingDate,DocumentDate,TransactionCurrency,Customer,CustomerName," +
                "AccountingDocumentTypeName_1,AccountingDocumentType_1,IsReversal," +
                "ReversalReferenceDocument,Region,BusinessPlace,BPTaxNumber," +
                "IN_GSTPlaceOfSupply,TaxableAmount,CompanyCodeCurrency," +
                "TransactionTypeDetermination,AccountingDocumentTypeName";
        },

        _getGSTSelectFields: function () {
            return "CompanyCode,AccountingDocument,FiscalYear,TaxItem,TaxItemUUID," +
                "TaxCode,TaxBaseAmountInTransCrcy,TaxAmountInTransCrcy," +
                "TransactionTypeDetermination,TransactionCurrency";
        },

        // --- Data Merging & Finalization ---
        _mergeEOAndGSTData: function (eoData, gstData) {
            console.log("🔄 Merging EO and GST data...");
            console.log("📊 EO Records:", eoData.length);
            console.log("💰 GST Records:", gstData.length);

            var gstDataByDoc = {};
            gstData.forEach(gstItem => {
                var keys = [
                    `${gstItem.CompanyCode}_${gstItem.AccountingDocument}_${gstItem.FiscalYear}`,
                    `${gstItem.CompanyCode}_${String(gstItem.AccountingDocument).padStart(10, '0')}_${gstItem.FiscalYear}`,
                    `${gstItem.CompanyCode}_${String(gstItem.AccountingDocument).replace(/^0+/, '')}_${gstItem.FiscalYear}`
                ];

                keys.forEach(key => {
                    if (!gstDataByDoc[key]) {
                        gstDataByDoc[key] = [];
                    }
                    gstDataByDoc[key].push(gstItem);
                });
            });

            console.log("🗂️ GST Data grouped by documents:", Object.keys(gstDataByDoc).length);

            var mergedData = eoData.map(eoItem => {
                var possibleKeys = [
                    `${eoItem.CompanyCode}_${eoItem.AccountingDocument}_${eoItem.FiscalYear}`,
                    `${eoItem.CompanyCode}_${String(eoItem.AccountingDocument).padStart(10, '0')}_${eoItem.FiscalYear}`,
                    `${eoItem.CompanyCode}_${String(eoItem.AccountingDocument).replace(/^0+/, '')}_${eoItem.FiscalYear}`
                ];

                var relatedGstItems = [];
                for (var key of possibleKeys) {
                    if (gstDataByDoc[key]) {
                        relatedGstItems = gstDataByDoc[key];
                        break;
                    }
                }

                var taxableAmount = Math.abs(parseFloat(eoItem.TaxableAmount || 0));

                return {
                    ...eoItem,
                    TaxableAmount: taxableAmount,
                    _hasGstData: relatedGstItems.length > 0,
                    _documentKey: possibleKeys[0],
                    TaxCodes: [...new Set(relatedGstItems.map(item => item.TaxCode).filter(Boolean))],
                    HasGSTData: relatedGstItems.length > 0,
                    DocumentStatus: this._determineDocumentStatus(eoItem),
                    ComplianceStatus: this._determineComplianceStatus(eoItem, relatedGstItems)
                };
            });

            console.log(`✅ Merged ${mergedData.length} items (${mergedData.filter(m => m._hasGstData).length} with GST data)`);
            return mergedData;
        },

        _groupDataByDocument: function (mergedData, gstData) {
            console.log("📊 Grouping data by document with corrected tax calculation...");

            var gstDataByDoc = {};
            gstData.forEach(gstItem => {
                var key = `${gstItem.CompanyCode}_${gstItem.AccountingDocument}_${gstItem.FiscalYear}`;
                if (!gstDataByDoc[key]) {
                    gstDataByDoc[key] = [];
                }
                gstDataByDoc[key].push(gstItem);
            });

            var groupedData = {};

            mergedData.forEach(item => {
                var docKey = `${item.CompanyCode}-${item.FiscalYear}-${item.AccountingDocument}`;

                if (!groupedData[docKey]) {
                    groupedData[docKey] = {
                        CompanyCode: item.CompanyCode,
                        FiscalYear: item.FiscalYear,
                        AccountingDocument: item.AccountingDocument,
                        AccountingDocumentType_1: item.AccountingDocumentType_1,
                        AccountingDocumentTypeName_1: item.AccountingDocumentTypeName_1,
                        IsReversal: item.IsReversal,
                        ReversalReferenceDocument: item.ReversalReferenceDocument,
                        BusinessPlace: item.BusinessPlace,
                        Customer: item.Customer,
                        CustomerName: item.CustomerName,
                        BPTaxNumber: item.BPTaxNumber,
                        IN_GSTPlaceOfSupply: item.IN_GSTPlaceOfSupply,
                        Region: item.Region,
                        TransactionCurrency: item.TransactionCurrency,
                        PostingDate: item.PostingDate,
                        DocumentDate: item.DocumentDate,
                        Ledger: item.Ledger,
                        LedgerGLLineItem: item.LedgerGLLineItem,
                        AccountingDocumentTypeName: item.AccountingDocumentTypeName,
                        CompanyCodeCurrency: item.CompanyCodeCurrency,
                        TransactionTypeDetermination: item.TransactionTypeDetermination,

                        TaxableAmount: 0,
                        RecordCount: 0,
                        TaxCodes: new Set(),
                        HasGSTData: false,

                        TotalTaxAmount: 0,
                        TotalTaxBaseAmount: 0,
                        TaxItemCount: 0,
                        GrandTotal: 0,

                        _taxCalculated: false,
                        _documentKey: item._documentKey
                    };
                }

                var group = groupedData[docKey];
                group.TaxableAmount += item.TaxableAmount;
                group.RecordCount += 1;
                group.HasGSTData = group.HasGSTData || item.HasGSTData;
                item.TaxCodes.forEach(taxCode => group.TaxCodes.add(taxCode));

                if (!group._taxCalculated && item._hasGstData) {
                    var documentGstItems = gstDataByDoc[item._documentKey] || [];

                    group.TotalTaxAmount = documentGstItems.reduce((sum, gstItem) => {
                        var taxAmount = Math.abs(parseFloat(gstItem.TaxAmountInTransCrcy || 0));
                        return sum + taxAmount;
                    }, 0);

                    group.TotalTaxBaseAmount = documentGstItems.reduce((sum, gstItem) => {
                        var baseAmount = Math.abs(parseFloat(gstItem.TaxBaseAmountInTransCrcy || 0));
                        return sum + baseAmount;
                    }, 0);

                    group.TaxItemCount = documentGstItems.length;
                    group._taxCalculated = true;
                }
            });

            Object.values(groupedData).forEach(group => {
                group.GrandTotal = group.TaxableAmount + group.TotalTaxAmount;

                // 🎯 CRITICAL: Ensure all documents show, even with zero totals
                if (group.TaxableAmount === 0 && !group.HasGSTData) {
                    console.log(`⚠️ Document ${group.AccountingDocument} has zero taxable amount and no GST data`);
                }

                delete group._taxCalculated;
                delete group._documentKey;
            });

            var groupedArray = Object.values(groupedData).map(group => ({
                ...group,
                TaxCodes: Array.from(group.TaxCodes),
                TaxableAmount: Math.round(group.TaxableAmount * 100) / 100,
                TotalTaxAmount: Math.round(group.TotalTaxAmount * 100) / 100,
                TotalTaxBaseAmount: Math.round(group.TotalTaxBaseAmount * 100) / 100,
                GrandTotal: Math.round(group.GrandTotal * 100) / 100
            }));

            groupedArray.sort((a, b) => {
                if (a.CompanyCode !== b.CompanyCode) return a.CompanyCode.localeCompare(b.CompanyCode);
                if (a.FiscalYear !== b.FiscalYear) return b.FiscalYear.localeCompare(a.FiscalYear);
                return a.AccountingDocument.localeCompare(b.AccountingDocument);
            });

            console.log(`✅ Grouped ${mergedData.length} line items into ${groupedArray.length} document summaries`);
            return groupedArray;
        },

        _updateModelsWithData: function (finalData, loadedRecords, totalCount) {
            var mergedDataModel = this.getView().getModel("mergedData");
            mergedDataModel.setProperty("/results", finalData);
            mergedDataModel.setProperty("/count", finalData.length);
            mergedDataModel.setProperty("/totalCount", totalCount);
            mergedDataModel.setProperty("/originalRecordCount", loadedRecords);
            mergedDataModel.setProperty("/lastLoadTime", (new Date).toISOString());

            var oTable = this.byId("gstTaxTable");
            if (oTable) {
                var oBinding = oTable.getBinding("rows");
                if (oBinding) {
                    oBinding.refresh();
                }
            }

            var hasMore = loadedRecords < totalCount;
            var paginationModel = this.getView().getModel("pagination");
            paginationModel.setProperty("/hasMore", hasMore);
            paginationModel.setProperty("/currentSkip", loadedRecords);
            paginationModel.setProperty("/totalRecords", totalCount);
            paginationModel.setProperty("/loadedRecords", loadedRecords);
        },

        _finishDataLoad: function (eoResult, gstResult, isLoadMore, totalCount) {
            this._setLoading(true, "Merging and processing data...", 3, 3);

            console.log(`📊 RAW DATA - EO: ${eoResult.length}, GST: ${gstResult.length}`);

            var mergedItems = this._mergeEOAndGSTData(eoResult, gstResult);
            console.log(`🔗 Merged items: ${mergedItems.length}`);

            var groupedSummaries = this._groupDataByDocument(mergedItems, gstResult);
            console.log(`📦 Grouped summaries: ${groupedSummaries.length}`);

            var existingData = this.getView().getModel("mergedData").getProperty("/results") || [];
            var finalData = isLoadMore ? existingData.concat(groupedSummaries) : groupedSummaries;

            console.log(`📈 Final data: ${finalData.length} groups, Existing: ${existingData.length}`);

            this._updateModelsWithData(finalData, eoResult.length, totalCount);

            this._setLoading(false);

            // In _finishDataLoad method, change the message:
            var message = isLoadMore ?
                `Loaded ${groupedSummaries.length} more documents` :
                `Loaded ${groupedSummaries.length} documents`;

            MessageToast.show(message);

            this._logDataSummary(eoResult, gstResult, groupedSummaries);
        },

        _logDataSummary: function (eoData, gstData, groupedData) {
            console.group("📊 DATA PROCESSING SUMMARY");

            var eoUniqueDocs = new Set();
            eoData.forEach(item => {
                var key = `${item.CompanyCode}_${item.AccountingDocument}_${item.FiscalYear}`;
                eoUniqueDocs.add(key);
            });

            var gstUniqueDocs = new Set();
            gstData.forEach(item => {
                var key = `${item.CompanyCode}_${item.AccountingDocument}_${item.FiscalYear}`;
                gstUniqueDocs.add(key);
            });

            var docsWithGst = new Set();
            groupedData.forEach(doc => {
                if (doc.HasGSTData) {
                    var key = `${doc.CompanyCode}_${doc.AccountingDocument}_${doc.FiscalYear}`;
                    docsWithGst.add(key);
                }
            });

            console.log(`📋 EO Data: ${eoData.length} line items, ${eoUniqueDocs.size} unique documents`);
            console.log(`💰 GST Data: ${gstData.length} tax items, ${gstUniqueDocs.size} unique documents`);
            console.log(`📦 Grouped: ${groupedData.length} document summaries`);
            console.log(`✅ With GST Data: ${docsWithGst.size} documents`);
            console.log(`❌ Without GST Data: ${groupedData.length - docsWithGst.size} documents`);

            // Calculate totals
            var totalTaxable = groupedData.reduce((sum, doc) => sum + (doc.TaxableAmount || 0), 0);
            var totalTax = groupedData.reduce((sum, doc) => sum + (doc.TotalTaxAmount || 0), 0);
            var grandTotal = groupedData.reduce((sum, doc) => sum + (doc.GrandTotal || 0), 0);

            console.log(`💰 Financial Totals:`);
            console.log(`   Taxable Amount: ${totalTaxable.toFixed(2)}`);
            console.log(`   Tax Amount: ${totalTax.toFixed(2)}`);
            console.log(`   Grand Total: ${grandTotal.toFixed(2)}`);

            if (groupedData.length - docsWithGst.size > 0) {
                console.log("📝 Documents without GST data:");
                groupedData.forEach(doc => {
                    if (!doc.HasGSTData) {
                        console.log(`   ${doc.CompanyCode}-${doc.AccountingDocument}-${doc.FiscalYear}: Taxable=${doc.TaxableAmount}`);
                    }
                });
            }

            console.groupEnd();
        },

        // --- Infinite Scrolling Methods ---
        _initScrollListener: function () {
            setTimeout(function () {
                this._attachScrollListener();
            }.bind(this), 1000);
        },

        _attachScrollListener: function () {
            var oTable = this.byId("gstTaxTable");
            if (!oTable) {
                setTimeout(this._attachScrollListener.bind(this), 500);
                return;
            }

            var oScrollContainer = oTable.getDomRef("sapUiTableCnt");
            if (oScrollContainer && !this._scrollListenerAttached) {
                this._boundScrollHandler = this._handleScroll.bind(this);
                oScrollContainer.addEventListener("scroll", this._boundScrollHandler);
                this._scrollListenerAttached = true;
                console.log("✅ Scroll listener attached");
            }
        },

        _handleScroll: function (oEvent) {
            if (this._isLoadingMore || !this._scrollListenerAttached) {
                return;
            }

            var oTable = this.byId("gstTaxTable");
            if (!oTable) return;

            var oScrollContainer = oTable.getDomRef("sapUiTableCnt");
            if (!oScrollContainer) return;

            var scrollTop = oScrollContainer.scrollTop;
            var scrollHeight = oScrollContainer.scrollHeight;
            var clientHeight = oScrollContainer.clientHeight;
            var scrollBottom = scrollHeight - scrollTop - clientHeight;

            // Load more when within 200px of bottom
            if (scrollBottom < 200) {
                var paginationData = this.getView().getModel("pagination").getData();

                if (paginationData.hasMore) {
                    this._isLoadingMore = true;
                    console.log("🔄 Loading more data (scroll position: " + scrollBottom + "px from bottom)");

                    this._setLoading(true, "Loading more data...");
                    this._loadData(true, paginationData.currentSkip);
                }
            }
        },

        _cleanupScrollListener: function () {
            var oTable = this.byId("gstTaxTable");
            if (oTable && this._boundScrollHandler) {
                var oScrollContainer = oTable.getDomRef("sapUiTableCnt");
                if (oScrollContainer) {
                    oScrollContainer.removeEventListener("scroll", this._boundScrollHandler);
                }
                this._scrollListenerAttached = false;
                console.log("✅ Scroll listener cleaned up");
            }
        },

        // Add this to onInit
        onInit: function () {
            console.log("🚀 GST Tax Report Controller initializing...");
            this._initializeModels();
            this._validateConfiguration();

            // Initialize scroll listener
            this.getView().addEventDelegate({
                onAfterRendering: this._initScrollListener.bind(this)
            });

            console.log("✅ Controller initialized successfully");
        },

        // --- Event Handlers ---
        onViewRowDetails: function (oEvent) {
            var oContext = oEvent.getSource().getBindingContext("mergedData");
            if (!oContext) {
                MessageBox.error("Could not retrieve row data.");
                return;
            }

            if (!this._oRowDetailsDialog) {
                sap.ui.core.Fragment.load({
                    name: "gsttax.view.fragments.RowDetails",
                    controller: this
                }).then(function (oDialog) {
                    this._oRowDetailsDialog = oDialog;
                    this.getView().addDependent(this._oRowDetailsDialog);
                    this._openRowDetailsDialog(oContext);
                }.bind(this));
            } else {
                this._openRowDetailsDialog(oContext);
            }
        },

        _openRowDetailsDialog: function (oContext) {
            this._oRowDetailsDialog.setBindingContext(oContext, "mergedData");
            this._oRowDetailsDialog.open();
        },

        onCloseDetailsDialog: function () {
            if (this._oRowDetailsDialog) {
                this._oRowDetailsDialog.close();
            }
        },

        onLoadData: function () {
            var filterData = this.getView().getModel("filterData").getData();

            if (!filterData.companyCode || !filterData.fiscalYear) {
                MessageBox.error("Company Code and Fiscal Year are mandatory for data selection. Please enter these values.");
                return;
            }

            if (!filterData.fromDate && !filterData.toDate && !filterData.accountingDocumentRange?.from) {
                MessageBox.confirm("Only Company Code and Fiscal Year are specified. This may load a large amount of data. Continue?", {
                    title: "Confirm Load",
                    onClose: action => {
                        if (action === MessageBox.Action.OK) {
                            this._loadData(false, 0);
                        }
                    }
                });
            } else {
                this._loadData(false, 0);
            }
        },

        onClearFilters: function () {
            this.getView().getModel("filterData").setData({
                companyCode: "",
                fiscalYear: (new Date).getFullYear().toString(),
                fromDate: null,
                toDate: null,
                accountingDocumentRange: {
                    from: "",
                    to: ""
                },
                pagingTop: 500,
                enableBatchLoading: true,
                groupByEnabled: true
            });
            this.getView().getModel("mergedData").setData({
                results: [],
                count: 0,
                totalCount: 0,
                originalRecordCount: 0
            });
            MessageToast.show("Filters cleared");
        },

        onTestConnection: function () {
            console.group("🔬 Testing Data Service Connection");
            var eoModel = this.getView().getModel();
            if (!eoModel) {
                MessageBox.error("EO Model not found");
                console.groupEnd();
                return;
            }

            var filters = [new Filter("CompanyCode", FilterOperator.EQ, "1000")];
            var urlParameters = {
                $select: "CompanyCode,AccountingDocument,FiscalYear,TaxableAmount",
                $top: 5,
                $orderby: "CompanyCode asc,AccountingDocument asc"
            };

            this._setLoading(true, "Testing connection...");
            eoModel.read("/YY1_EO_ODATA_API_CDS", {
                filters: filters,
                urlParameters: urlParameters,
                success: data => {
                    this._setLoading(false);
                    var results = data.results || [];
                    console.log("✅ Connection test successful. Sample data:", results);
                    if (results.length > 0) {
                        var sampleDoc = results[0];
                        var successMessage = `Connection successful!\n\nSample document found:\n` +
                            `Company: ${sampleDoc.CompanyCode}\n` +
                            `Document: ${sampleDoc.AccountingDocument}\n` +
                            `Fiscal Year: ${sampleDoc.FiscalYear}\n` +
                            `Amount: ${sampleDoc.TaxableAmount}`;
                        MessageBox.success(successMessage);
                    } else {
                        MessageBox.information("Connection successful but no data returned with current filters");
                    }
                    console.groupEnd();
                },
                error: error => {
                    this._setLoading(false);
                    console.error("❌ Connection test failed:", error);
                    console.groupEnd();
                    this._handleLoadError(error);
                }
            });
        },

        onLoadMoreData: function () {
            var paginationData = this.getView().getModel("pagination").getData();
            if (!paginationData.hasMore) {
                MessageToast.show("No more data to load");
                return;
            }

            this._setLoading(true, "Loading more data...");
            this._loadData(true, paginationData.currentSkip);
        },

        onLoadAllData: function () {
            var paginationData = this.getView().getModel("pagination").getData();
            if (!paginationData.hasMore) {
                MessageToast.show("All data is already loaded");
                return;
            }
            MessageBox.confirm("This will load all remaining data. Continue?", {
                title: "Load All Data",
                onClose: action => {
                    if (action === MessageBox.Action.OK) {
                        this._loadAllRemainingData();
                    }
                }
            });
        },

        _loadAllRemainingData: function () {
            var paginationData = this.getView().getModel("pagination").getData();
            var remainingRecords = paginationData.totalRecords - paginationData.loadedRecords;
            if (remainingRecords > 0) {
                this.getView().getModel("filterData").setProperty("/pagingTop", remainingRecords);
                this._setLoading(true, "Loading all remaining data...");
                this._loadData(true, paginationData.loadedRecords);
            }
        },
        // --- Quick Filter Methods ---
        onQuickFilterTimePeriod: function (period) {
            var today = new Date();
            var firstDay, lastDay, fiscalYear;

            switch (period) {
                case "currentMonth":
                    firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
                    lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
                    fiscalYear = today.getFullYear();
                    break;

                case "currentQuarter":
                    var quarter = Math.floor(today.getMonth() / 3);
                    firstDay = new Date(today.getFullYear(), quarter * 3, 1);
                    lastDay = new Date(today.getFullYear(), (quarter + 1) * 3, 0);
                    fiscalYear = today.getFullYear();
                    break;

                case "currentYear":
                    firstDay = new Date(today.getFullYear(), 0, 1);
                    lastDay = new Date(today.getFullYear(), 11, 31);
                    fiscalYear = today.getFullYear();
                    break;

                case "lastMonth":
                    firstDay = new Date(today.getFullYear(), today.getMonth() - 1, 1);
                    lastDay = new Date(today.getFullYear(), today.getMonth(), 0);
                    fiscalYear = firstDay.getFullYear();
                    break;

                default:
                    MessageToast.show("Invalid time period specified");
                    return;
            }

            this.getView().getModel("filterData").setData({
                companyCode: this.getView().getModel("filterData").getProperty("/companyCode") || "",
                fiscalYear: fiscalYear.toString(),
                fromDate: firstDay,
                toDate: lastDay,
                accountingDocumentRange: { from: "", to: "" },
                pagingTop: 500,
                enableBatchLoading: true,
                groupByEnabled: true
            });

            MessageToast.show(`Filter set to ${period.replace(/([A-Z])/g, ' $1').toLowerCase()}`);

            setTimeout(() => {
                this._loadData(false, 0);
            }, 500);
        },

        onQuickFilterCurrentMonth: function () {
            this.onQuickFilterTimePeriod("currentMonth");
        },

        onQuickFilterCurrentQuarter: function () {
            this.onQuickFilterTimePeriod("currentQuarter");
        },

        onQuickFilterCurrentYear: function () {
            this.onQuickFilterTimePeriod("currentYear");
        },

        onQuickFilterLastMonth: function () {
            this.onQuickFilterTimePeriod("lastMonth");
        },

        onQuickFilterPreviousYear: function () {
            var currentYear = new Date().getFullYear();
            var previousYear = (currentYear - 1).toString();

            this.getView().getModel("filterData").setData({
                companyCode: this.getView().getModel("filterData").getProperty("/companyCode") || "",
                fiscalYear: previousYear,
                fromDate: new Date(previousYear, 0, 1),
                toDate: new Date(previousYear, 11, 31),
                accountingDocumentRange: { from: "", to: "" },
                pagingTop: 500,
                enableBatchLoading: true,
                groupByEnabled: true
            });

            MessageToast.show(`Filter set to previous fiscal year: ${previousYear}`);

            setTimeout(() => {
                this._loadData(false, 0);
            }, 500);
        },

        onSearchExactDocument: function () {
            if (!this._oDocumentSearchDialog) {
                this._oDocumentSearchDialog = new sap.m.Dialog({
                    title: "Search Exact Document",
                    type: "Message",
                    content: [
                        new sap.m.VBox({
                            items: [
                                new sap.m.Label({ text: "Company Code:" }),
                                new sap.m.Input({ id: "exactSearchCompanyCode", placeholder: "e.g., 1000", maxLength: 4, width: "200px" }).addStyleClass("sapUiSmallMarginTop"),
                                new sap.m.Label({ text: "Accounting Document:" }).addStyleClass("sapUiMediumMarginTop"),
                                new sap.m.Input({ id: "exactSearchDocument", placeholder: "e.g., 1800000018", maxLength: 12, width: "200px" }).addStyleClass("sapUiSmallMarginTop"),
                                new sap.m.Label({ text: "Fiscal Year:" }).addStyleClass("sapUiMediumMarginTop"),
                                new sap.m.Input({ id: "exactSearchFiscalYear", placeholder: "e.g., 2024", maxLength: 4, width: "200px", value: (new Date).getFullYear().toString() }).addStyleClass("sapUiSmallMarginTop"),
                                new sap.m.Text({ text: "Enter at least Document Number for exact search" }).addStyleClass("sapUiMediumMarginTop")
                            ]
                        }).addStyleClass("sapUiMediumMargin")
                    ],
                    buttons: [
                        new sap.m.Button({
                            text: "Search",
                            type: "Emphasized",
                            press: this._performExactDocumentSearch.bind(this)
                        }),
                        new sap.m.Button({
                            text: "Cancel",
                            press: () => this._oDocumentSearchDialog.close()
                        })
                    ]
                });
                this.getView().addDependent(this._oDocumentSearchDialog);
            }
            this._oDocumentSearchDialog.open();
        },

        _performExactDocumentSearch: function () {
            var companyCode = sap.ui.getCore().byId("exactSearchCompanyCode").getValue().trim();
            var documentNumber = sap.ui.getCore().byId("exactSearchDocument").getValue().trim();
            var fiscalYear = sap.ui.getCore().byId("exactSearchFiscalYear").getValue().trim();

            if (!documentNumber) {
                MessageBox.error("Please enter the Document Number");
                return;
            }

            this.getView().getModel("mergedData").setData({
                results: [],
                count: 0,
                totalCount: 0,
                originalRecordCount: 0
            });
            this.getView().getModel("filterData").setData({
                companyCode: companyCode || "",
                fiscalYear: fiscalYear || "",
                fromDate: null,
                toDate: null,
                accountingDocumentRange: {
                    from: documentNumber,
                    to: documentNumber
                },
                pagingTop: 100,
                enableBatchLoading: false,
                groupByEnabled: true
            });

            this._oDocumentSearchDialog.close();
            console.log("🔍 Starting exact document search for:", documentNumber);
            MessageToast.show(`Searching for document: ${documentNumber}`);
            this._loadData(false, 0);
        },

        onTableSearch: function (event) {
            var query = event.getParameter("query") || event.getParameter("newValue");
            var table = this.byId("gstTaxTable");
            var binding = table.getBinding("rows");

            if (binding) {
                var filters = [];
                if (query && query.length > 0) {
                    var searchFields = [
                        "CompanyCode", "AccountingDocument", "FiscalYear", "Customer", "CustomerName",
                        "BPTaxNumber", "IN_GSTPlaceOfSupply", "Region",
                        "LedgerGLLineItem", "AccountingDocumentType_1", "AccountingDocumentTypeName_1",
                        "ReversalReferenceDocument", "BusinessPlace"
                    ];
                    var orFilters = searchFields.map(function (field) {
                        return new Filter(field, FilterOperator.Contains, query);
                    });
                    filters.push(new Filter({
                        filters: orFilters,
                        and: false
                    }));
                }
                binding.filter(filters);
            }
        },

        onFilterByDocumentType: function (sDocumentType) {
            if (!sDocumentType) {
                MessageToast.show("Please specify a document type");
                return;
            }

            var oTable = this.byId("gstTaxTable");
            var oBinding = oTable.getBinding("rows");

            if (oBinding) {
                var aFilters = [
                    new Filter("AccountingDocumentType_1", FilterOperator.EQ, sDocumentType)
                ];
                oBinding.filter(aFilters);
                MessageToast.show(`Filtered by Document Type: ${sDocumentType}`);
            }
        },

        onFilterByGLLineItem: function (sLineItem) {
            if (!sLineItem) {
                MessageToast.show("Please specify a GL Line Item");
                return;
            }

            var oTable = this.byId("gstTaxTable");
            var oBinding = oTable.getBinding("rows");

            if (oBinding) {
                var aFilters = [
                    new Filter("LedgerGLLineItem", FilterOperator.EQ, sLineItem.padStart(6, '0'))
                ];
                oBinding.filter(aFilters);
                MessageToast.show(`Filtered by GL Line Item: ${sLineItem}`);
            }
        },

        onFilterReversalDocuments: function () {
            var oTable = this.byId("gstTaxTable");
            var oBinding = oTable.getBinding("rows");

            if (oBinding) {
                var aFilters = [
                    new Filter("IsReversal", FilterOperator.EQ, true)
                ];
                oBinding.filter(aFilters);
                MessageToast.show("Showing only reversal documents");
            }
        },

        onFilterNormalDocuments: function () {
            var oTable = this.byId("gstTaxTable");
            var oBinding = oTable.getBinding("rows");

            if (oBinding) {
                var aFilters = [
                    new Filter("IsReversal", FilterOperator.EQ, false)
                ];
                oBinding.filter(aFilters);
                MessageToast.show("Showing only normal (non-reversal) documents");
            }
        },

        onFilterByBusinessPlace: function (sBusinessPlace) {
            if (!sBusinessPlace) {
                MessageToast.show("Please specify a business place");
                return;
            }

            var oTable = this.byId("gstTaxTable");
            var oBinding = oTable.getBinding("rows");

            if (oBinding) {
                var aFilters = [
                    new Filter("BusinessPlace", FilterOperator.EQ, sBusinessPlace)
                ];
                oBinding.filter(aFilters);
                MessageToast.show(`Filtered by Business Place: ${sBusinessPlace}`);
            }
        },

        onToggleColumn: function (event) {
            var button = event.getSource();
            var columnId = button.data("columnId");
            var column = this.byId(columnId);
            if (column) {
                var isVisible = column.getVisible();
                column.setVisible(!isVisible);
                button.setIcon(isVisible ? "sap-icon://decline" : "sap-icon://accept");
                MessageToast.show(isVisible ? "Column hidden" : "Column shown");
            }
        },

        onQuickSort: function (event) {
            var button = event.getSource();
            var property = button.data("property");
            var descending = button.data("descending") === "true";
            var table = this.byId("gstTaxTable");
            var binding = table.getBinding("rows");
            if (binding) {
                var sorter = new Sorter(property, descending);
                binding.sort(sorter);
                var sortDirection = descending ? "descending" : "ascending";
                MessageToast.show(`Table sorted by ${property} (${sortDirection})`);
            }
        },

        // --- Export Functionality ---
        onExportToExcel: function () {
            var data = this.getView().getModel("mergedData").getData();
            if (!data.results || data.results.length === 0) {
                MessageBox.warning("No data available to export. Please load data first.");
                return;
            }

            // Debug columns
            this.debugExportColumns();

            try {
                var columns = this._createCompleteExportColumns();
                console.log(`📤 Exporting ${data.results.length} records with ${columns.length} columns`);

                // Log sample data to verify all fields exist
                if (data.results.length > 0) {
                    console.log("🔍 Sample record for export:", JSON.stringify(data.results[0], null, 2));
                }

                var fileName = `GST_Tax_Report_Complete_${(new Date).toISOString().split("T")[0]}.xlsx`;
                var exportSettings = {
                    workbook: {
                        columns: columns,
                        context: {
                            title: "GST Tax Report - Complete Data",
                            sheetName: "All Data"
                        }
                    },
                    dataSource: data.results,
                    fileName: fileName
                };

                var spreadsheet = new Spreadsheet(exportSettings);
                spreadsheet.build()
                    .then(() => {
                        MessageToast.show(`✅ Exported ${data.results.length} records with ${columns.length} columns`);
                    })
                    .catch(error => {
                        console.error("Export error:", error);
                        MessageBox.error("Export failed: " + (error.message || "Unknown error"));
                    })
                    .finally(() => {
                        spreadsheet.destroy();
                    });
            } catch (error) {
                console.error("Export setup error:", error);
                MessageBox.error("Export functionality error: " + error.message);
            }
        },

        _createCompleteExportColumns: function () {
            return [
                { label: "Company Code", property: "CompanyCode", type: "string" },
                { label: "Accounting Document", property: "AccountingDocument", type: "string" },
                { label: "Fiscal Year", property: "FiscalYear", type: "string" },
                { label: "Ledger", property: "Ledger", type: "string" },
                { label: "Ledger GL Line Item", property: "LedgerGLLineItem", type: "string" },
                { label: "Posting Date", property: "PostingDate", type: "date" },
                { label: "Document Date", property: "DocumentDate", type: "date" },
                { label: "Accounting Document Type", property: "AccountingDocumentType_1", type: "string" },
                { label: "Accounting Document Type Name", property: "AccountingDocumentTypeName_1", type: "string" },
                { label: "Accounting Document Type Name (Alt)", property: "AccountingDocumentTypeName", type: "string" },
                { label: "Is Reversal", property: "IsReversal", type: "boolean" },
                { label: "Reversal Reference Document", property: "ReversalReferenceDocument", type: "string" },
                { label: "Customer", property: "Customer", type: "string" },
                { label: "Customer Name", property: "CustomerName", type: "string" },
                { label: "Region", property: "Region", type: "string" },
                { label: "Business Place", property: "BusinessPlace", type: "string" },
                { label: "BP Tax Number", property: "BPTaxNumber", type: "string" },
                { label: "IN GST Place of Supply", property: "IN_GSTPlaceOfSupply", type: "string" },
                { label: "Taxable Amount", property: "TaxableAmount", type: "number", scale: 2 },
                { label: "Company Code Currency", property: "CompanyCodeCurrency", type: "string" },
                { label: "Transaction Currency", property: "TransactionCurrency", type: "string" },
                { label: "Transaction Type Determination", property: "TransactionTypeDetermination", type: "string" },
                { label: "Record Count", property: "RecordCount", type: "number" },
                { label: "Total Tax Amount", property: "TotalTaxAmount", type: "number", scale: 2 },
                { label: "Total Tax Base Amount", property: "TotalTaxBaseAmount", type: "number", scale: 2 },
                { label: "Tax Item Count", property: "TaxItemCount", type: "number" },
                { label: "Grand Total", property: "GrandTotal", type: "number", scale: 2 },
                { label: "Tax Codes", property: "TaxCodes", type: "string" },
                { label: "Has GST Data", property: "HasGSTData", type: "boolean" },
                { label: "Document Status", property: "DocumentStatus", type: "string" },
                { label: "Compliance Status", property: "ComplianceStatus", type: "string" }
            ];
        },

        onExportCurrentView: function () {
            var table = this.byId("gstTaxTable");
            var binding = table.getBinding("rows");

            if (!binding) {
                MessageBox.warning("No data available to export.");
                return;
            }

            var contexts = binding.getContexts();
            var data = contexts.map(context => context.getObject());
            if (data.length === 0) {
                MessageBox.warning("No data in current view to export.");
                return;
            }

            try {
                var columns = this._createCompleteExportColumns();
                var fileName = `GST_Tax_Report_CurrentView_Complete_${new Date().toISOString().split("T")[0]}.xlsx`;
                var exportSettings = {
                    workbook: {
                        columns: columns,
                        context: {
                            title: "GST Tax Report - Current View (Complete Data)",
                            sheetName: "Current View Data"
                        }
                    },
                    dataSource: data,
                    fileName: fileName
                };
                var spreadsheet = new Spreadsheet(exportSettings);
                spreadsheet.build()
                    .then(() => {
                        MessageToast.show(`Exported ${data.length} records from current view with all ${columns.length} columns`);
                    })
                    .finally(() => {
                        spreadsheet.destroy();
                    });
            } catch (error) {
                MessageBox.error("Export failed: " + error.message);
            }
        },

        // --- Summary and Status Helpers ---
        onShowSummary: function () {
            var data = this.getView().getModel("mergedData").getData();
            if (!data.results || data.results.length === 0) {
                MessageBox.warning("No data available for summary.");
                return;
            }

            var documentGroups = data.results.length;
            var originalRecords = data.originalRecordCount || 0;
            var totalTaxableAmount = data.results.reduce((sum, item) => sum + (item.TaxableAmount || 0), 0);
            var totalTaxAmount = data.results.reduce((sum, item) => sum + (item.TotalTaxAmount || 0), 0);
            var grandTotal = data.results.reduce((sum, item) => sum + (item.GrandTotal || 0), 0);
            var groupsWithGstData = data.results.filter(item => item.HasGSTData).length;

            var uniqueCompanyCodes = new Set(data.results.map(item => item.CompanyCode)).size;
            var uniqueFiscalYears = new Set(data.results.map(item => item.FiscalYear)).size;
            var uniqueDocumentTypes = new Set(data.results.map(item => item.AccountingDocumentType_1).filter(Boolean)).size;
            var reversalDocuments = data.results.filter(item => item.IsReversal === true).length;
            var normalDocuments = documentGroups - reversalDocuments;
            var uniqueBusinessPlaces = new Set(data.results.map(item => item.BusinessPlace).filter(Boolean)).size;
            var documentsWithReversalRef = data.results.filter(item => item.ReversalReferenceDocument && item.ReversalReferenceDocument.trim()).length;

            var summaryText = `GST TAX REPORT SUMMARY\n\n` +
                `📊 OVERVIEW:\n` +
                `• Document Groups: ${documentGroups}\n` +
                `• Original Records: ${originalRecords}\n` +
                `• Groups with GST Data: ${groupsWithGstData}\n` +
                `• Normal Documents: ${normalDocuments}\n` +
                `• Reversal Documents: ${reversalDocuments}\n` +
                `• Documents with Reversal Reference: ${documentsWithReversalRef}\n\n` +

                `💰 FINANCIAL TOTALS:\n` +
                `• Total Taxable Amount: ${this.formatNumber(totalTaxableAmount.toString())}\n` +
                `• Total Tax Amount: ${this.formatNumber(totalTaxAmount.toString())}\n` +
                `• Grand Total: ${this.formatNumber(grandTotal.toString())}\n\n` +

                `🏢 BREAKDOWN:\n` +
                `• Unique Company Codes: ${uniqueCompanyCodes}\n` +
                `• Unique Fiscal Years: ${uniqueFiscalYears}\n` +
                `• Unique Document Types: ${uniqueDocumentTypes}\n` +
                `• Unique Business Places: ${uniqueBusinessPlaces}\n` +
                `• Last Load Time: ${data.lastLoadTime ? (new Date(data.lastLoadTime)).toLocaleString() : "Never"}`;

            MessageBox.information(summaryText, {
                title: "GST Tax Report Summary",
                styleClass: "sapUiSizeCompact"
            });
        },

        _setLoading: function (isLoading, operation, currentStep, totalSteps) {
            this.getView().getModel("loadingState").setData({
                loading: isLoading,
                currentOperation: operation || "",
                currentStep: currentStep || 0,
                totalSteps: totalSteps || 0,
                progress: totalSteps > 0 ? Math.round((currentStep / totalSteps) * 100) : 0
            });
        },

        // --- Error Handling & Formatting ---
        _handleLoadError: function (error) {
            console.error("❌ Data load error:", error);
            this._setLoading(false);
            if (this._isConnectivityError(error)) {
                this._showConnectivityHelp(error);
            } else {
                MessageBox.error(`Data loading failed: ${error.message}\n\nCheck browser console for details.`);
            }
        },

        _isConnectivityError: function (error) {
            var message = (error.message || error.toString()).toLowerCase();
            return message.includes("failed to fetch") || message.includes("cors") || message.includes("network") || error.statusCode === 0;
        },

        _showConnectivityHelp: function (error) {
            MessageBox.error("Connectivity Issue Detected\n\n" +
                "Unable to connect to SAP services. This could be due to:\n" +
                "• Missing proxy configuration in ui5.yaml\n" +
                "• Incorrect destination setup\n" +
                "• Authentication issues\n" +
                "• Network connectivity problems\n\n" +
                `Error: ${error.message}`, {
                title: "Connection Error",
                styleClass: "sapUiSizeCompact"
            });
        },

        _determineDocumentStatus: function (item) {
            if (item.IsReversal === true) return "Reversed";
            if (item.ReversalReferenceDocument) return "Has Reversal";
            return "Active";
        },

        _determineComplianceStatus: function (eoItem, gstItems) {
            var issues = [];
            if (!eoItem.BPTaxNumber) issues.push("Missing GST Number");
            if (!eoItem.IN_GSTPlaceOfSupply) issues.push("Missing Place of Supply");
            if (gstItems.length === 0 && parseFloat(eoItem.TaxableAmount || 0) > 0) {
                issues.push("No GST Data");
            }
            return issues.length === 0 ? "Compliant" : issues.join(", ");
        },

        formatNumber: function (value) {
            if (!value && value !== 0) return "0.00";
            var parsedValue = Math.abs(parseFloat(value));
            if (isNaN(parsedValue)) return "0.00";
            return new Intl.NumberFormat("en-IN", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            }).format(parsedValue);
        },

        formatGLLineItem: function (sLineItem) {
            if (!sLineItem) return "";
            return `Line ${sLineItem}`;
        },

        formatDocumentTypeInfo: function (sType, sTypeName) {
            if (!sType && !sTypeName) return "";
            if (sType && sTypeName) return `${sType} - ${sTypeName}`;
            return sType || sTypeName || "";
        },

        formatReversalStatus: function (bIsReversal) {
            return bIsReversal === true ? "Yes" : "No";
        },

        formatBusinessPlace: function (sBusinessPlace) {
            return sBusinessPlace || "Not Specified";
        },

        formatBoolean: function (bValue) {
            return bValue === true ? "Yes" : "No";
        },

        formatCurrencySimple: function (value) {
            if (!value && value !== 0) return 0;
            var parsedValue = Math.abs(parseFloat(value));
            if (isNaN(parsedValue)) return 0;
            return Math.round(parsedValue * 100) / 100;
        },

        formatDate: function (date) {
            if (!date) return "";
            if (typeof date === "string" && date.includes("/Date(")) {
                var timestamp = parseInt(date.match(/\d+/)[0]);
                return new Date(timestamp).toLocaleDateString();
            }
            return new Date(date).toLocaleDateString();
        },

        formatValue: function (value, type, options = {}) {
            if (!value && value !== 0 && value !== false) return options.defaultValue || "";

            switch (type) {
                case "number":
                case "currency":
                    var parsedValue = Math.abs(parseFloat(value));
                    if (isNaN(parsedValue)) return "0.00";
                    return new Intl.NumberFormat("en-IN", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2
                    }).format(parsedValue);

                case "boolean":
                    return value === true ? "Yes" : "No";

                case "date":
                    if (typeof value === "string" && value.includes("/Date(")) {
                        var timestamp = parseInt(value.match(/\d+/)[0]);
                        return new Date(timestamp).toLocaleDateString();
                    }
                    return new Date(value).toLocaleDateString();

                case "glLineItem":
                    return value ? `Line ${value}` : "";

                case "documentType":
                    var type = options.type || "";
                    var typeName = options.typeName || "";
                    if (type && typeName) return `${type} - ${typeName}`;
                    return type || typeName || "";

                case "businessPlace":
                    return value || "Not Specified";

                default:
                    return value.toString();
            }
        },

        // Document Range Search Methods
        onSearchDocumentRange: function () {
            if (!this._oDocumentRangeDialog) {
                this._oDocumentRangeDialog = new sap.m.Dialog({
                    title: "Set Document Range",
                    type: "Message",
                    content: [
                        new sap.m.VBox({
                            items: [
                                new sap.m.Label({ text: "From Document Number:" }),
                                new sap.m.Input({
                                    id: "rangeFromDocument",
                                    placeholder: "e.g., 1000000001 or 1",
                                    maxLength: 12,
                                    width: "300px",
                                    type: "Number"
                                }).addStyleClass("sapUiSmallMarginTop"),

                                new sap.m.Label({ text: "To Document Number:" }).addStyleClass("sapUiMediumMarginTop"),
                                new sap.m.Input({
                                    id: "rangeToDocument",
                                    placeholder: "e.g., 1000000100 or 100",
                                    maxLength: 12,
                                    width: "300px",
                                    type: "Number"
                                }).addStyleClass("sapUiSmallMarginTop"),

                                new sap.m.FormattedText({
                                    htmlText: "<p><strong>Tips:</strong></p>" +
                                        "<ul>" +
                                        "<li>Leave 'To' empty to search from a document onwards</li>" +
                                        "<li>Leave 'From' empty to search up to a document</li>" +
                                        "<li>Use same number in both fields for exact match</li>" +
                                        "<li>System handles different number formats automatically</li>" +
                                        "</ul>"
                                }).addStyleClass("sapUiMediumMarginTop")
                            ]
                        }).addStyleClass("sapUiMediumMargin")
                    ],
                    buttons: [
                        new sap.m.Button({
                            text: "Apply Range",
                            type: "Emphasized",
                            press: this._applyDocumentRange.bind(this)
                        }),
                        new sap.m.Button({
                            text: "Clear Range",
                            press: this._clearDialogRange.bind(this)
                        }),
                        new sap.m.Button({
                            text: "Cancel",
                            press: () => this._oDocumentRangeDialog.close()
                        })
                    ]
                });
                this.getView().addDependent(this._oDocumentRangeDialog);
            }

            var currentRange = this.getView().getModel("filterData").getProperty("/accountingDocumentRange");
            if (currentRange) {
                sap.ui.getCore().byId("rangeFromDocument").setValue(currentRange.from || "");
                sap.ui.getCore().byId("rangeToDocument").setValue(currentRange.to || "");
            }

            this._oDocumentRangeDialog.open();
        },

        _applyDocumentRange: function () {
            var fromDoc = sap.ui.getCore().byId("rangeFromDocument").getValue().trim();
            var toDoc = sap.ui.getCore().byId("rangeToDocument").getValue().trim();

            var errors = this._validateDocumentRange({ from: fromDoc, to: toDoc });
            if (errors.length > 0) {
                MessageBox.error("Validation errors:\n" + errors.join("\n"));
                return;
            }

            if (!fromDoc && !toDoc) {
                MessageBox.error("Please enter at least one document number");
                return;
            }

            this.getView().getModel("filterData").setProperty("/accountingDocumentRange/from", fromDoc);
            this.getView().getModel("filterData").setProperty("/accountingDocumentRange/to", toDoc);

            this._oDocumentRangeDialog.close();
            MessageToast.show(`Document range set: ${fromDoc || "Start"} to ${toDoc || "End"}`);

            setTimeout(() => {
                this._loadData(false, 0);
            }, 500);
        },

        _clearDialogRange: function () {
            sap.ui.getCore().byId("rangeFromDocument").setValue("");
            sap.ui.getCore().byId("rangeToDocument").setValue("");
            this.getView().getModel("filterData").setProperty("/accountingDocumentRange/from", "");
            this.getView().getModel("filterData").setProperty("/accountingDocumentRange/to", "");
            MessageToast.show("Document range cleared");
        },

        debugDocumentCalculation: function (documentNumber) {
            console.group(`🔬 Debug Calculation for Document: ${documentNumber}`);

            var data = this.getView().getModel("mergedData").getData();
            var document = data.results.find(doc => doc.AccountingDocument === documentNumber);

            if (!document) {
                console.log("❌ Document not found in current results");
                console.groupEnd();
                return;
            }

            console.log("📊 Document Summary:", {
                accountingDocument: document.AccountingDocument,
                companyCode: document.CompanyCode,
                fiscalYear: document.FiscalYear,
                recordCount: document.RecordCount,
                taxableAmount: document.TaxableAmount,
                totalTaxAmount: document.TotalTaxAmount,
                totalTaxBaseAmount: document.TotalTaxBaseAmount,
                grandTotal: document.GrandTotal,
                taxItemCount: document.TaxItemCount,
                hasGSTData: document.HasGSTData
            });

            console.groupEnd();
        }
    });
});