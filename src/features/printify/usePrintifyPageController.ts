import React from "react";
import type { PrintifyTemplate } from "../../types";
import { retryPrintifyJob } from "../../services/api";
import { useStore } from "../../store/useStore";
import { fetchWithRetry } from "../../utils/fetchWithRetry";
import { safeJsonParse } from "../../utils/safeJsonParse";
import {
  buildTemplateDraft,
  getSelectedStore,
  getSelectedStoreStatusTone,
  getVisibleTemplates,
  resolveSavedStore,
} from "./printifyPageHelpers";

export function usePrintifyPageController() {
  const {
    printifyConfig,
    printifyApiKey,
    setPrintifyApiKey,
    printifyShopId,
    setPrintifyShopId,
    printifyConnectError,
    setPrintifyConnectError,
    savingPrintifyConfig,
    setSavingPrintifyConfig,
    fetchPrintifyData,
    setEditingTemplate,
    printifyBlueprints,
    fetchPrintifyBlueprints,
    fetchPrintifyProviders,
    fetchPrintifyVariants,
    fetchPrintifyMockups,
    printifyJobs,
    fetchPrintifyJobs,
    deletingTemplateId,
    setDeletingTemplateId,
    setPrintifyConfig,
    addToast,
    selectedPrintifyStoreId,
    setSelectedPrintifyStoreId,
    printifyStoreName,
    setPrintifyStoreName,
    printifyMarketplace,
    setPrintifyMarketplace,
  } = useStore();

  const [testingConnection, setTestingConnection] = React.useState(false);
  const [retryingJobIds, setRetryingJobIds] = React.useState<Set<number>>(new Set());
  const [togglingTemplateIds, setTogglingTemplateIds] = React.useState<Set<number>>(new Set());
  const [expandedJobId, setExpandedJobId] = React.useState<number | null>(null);
  const [workingStoreId, setWorkingStoreId] = React.useState<number | null>(null);
  const [deletingStoreId, setDeletingStoreId] = React.useState<number | null>(null);

  const stores = printifyConfig?.stores || [];
  const templates = printifyConfig?.templates || [];
  const selectedStore = getSelectedStore(stores, selectedPrintifyStoreId);
  const visibleTemplates = getVisibleTemplates(templates, selectedStore);
  const selectedStoreStatusTone = getSelectedStoreStatusTone(selectedStore);

  const selectStore = (storeId: number | null) => {
    const store = stores.find((row) => row.id === storeId) || null;
    setSelectedPrintifyStoreId(store?.id || null);
    setPrintifyStoreName(store?.name || "");
    setPrintifyMarketplace((store?.marketplace as "generic" | "etsy" | "amazon") || "generic");
    setPrintifyShopId(store?.shop_id || "");
    setPrintifyApiKey("");
    setPrintifyConnectError(store?.authFailureHint || store?.connectionError || "");
  };

  const startNewStoreDraft = () => {
    setSelectedPrintifyStoreId(null);
    setPrintifyStoreName("");
    setPrintifyMarketplace("generic");
    setPrintifyShopId("");
    setPrintifyApiKey("");
    setPrintifyConnectError("");
  };

  const createTemplateDraft = () => {
    if (!selectedStore) {
      addToast("Save or select a Printify store before creating a template.", "info");
      return;
    }

    setEditingTemplate(buildTemplateDraft(selectedStore));

    if (printifyBlueprints.length === 0) {
      void fetchPrintifyBlueprints();
    }
  };

  const handleSaveStore = async () => {
    if (!printifyStoreName.trim()) {
      setPrintifyConnectError("Please enter a store name.");
      return;
    }
    if (!printifyShopId.trim()) {
      setPrintifyConnectError("Please enter your Shop ID.");
      return;
    }
    if (!printifyApiKey.trim() && !selectedStore?.maskedKey) {
      setPrintifyConnectError("Please enter your Printify API key.");
      return;
    }

    setSavingPrintifyConfig(true);
    setPrintifyConnectError("");
    try {
      const res = await fetchWithRetry("/api/printify/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedStore?.id,
          name: printifyStoreName.trim(),
          marketplace: printifyMarketplace,
          apiKey: printifyApiKey.trim() || undefined,
          shopId: printifyShopId.trim(),
          isActive: selectedStore?.is_active ?? true,
          isDefault: selectedStore?.is_default ?? stores.length === 0,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.authFailureHint || data.connectionError || data.error || "Failed to save Printify store.");
      }

      const resolvedStores = Array.isArray(data.stores) ? data.stores : [];
      const savedStore = resolveSavedStore(
        resolvedStores,
        selectedStore?.id,
        printifyShopId.trim(),
        printifyStoreName.trim(),
      );

      setPrintifyApiKey("");
      await fetchPrintifyData();
      if (savedStore?.id) {
        setSelectedPrintifyStoreId(savedStore.id);
        setPrintifyStoreName(savedStore.name || printifyStoreName.trim());
        setPrintifyMarketplace((savedStore.marketplace as "generic" | "etsy" | "amazon") || printifyMarketplace);
        setPrintifyShopId(savedStore.shop_id || printifyShopId.trim());
      }
      addToast(`Connected ${data.shopName || savedStore?.name || printifyStoreName.trim()}`, "success");
    } catch (error: any) {
      setPrintifyConnectError(error.message || "Failed to save Printify store.");
      addToast(error.message || "Failed to save Printify store.", "error");
    } finally {
      setSavingPrintifyConfig(false);
    }
  };

  const handleTestStore = async () => {
    if (!selectedStore?.id) {
      addToast("Save this store first, then run a live connection test.", "info");
      return;
    }

    setTestingConnection(true);
    setPrintifyConnectError("");
    try {
      const res = await fetchWithRetry(`/api/printify/test?storeId=${selectedStore.id}`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.authFailureHint || data.connectionError || data.error || "Printify connection test failed.");
      }
      addToast(`Printify connection is valid for ${data.shopName || `shop ${data.shopId}`}.`, "success");
      await fetchPrintifyData();
      selectStore(selectedStore.id);
    } catch (error: any) {
      setPrintifyConnectError(error.message || "Printify connection test failed.");
      addToast(error.message || "Printify connection test failed.", "error");
    } finally {
      setTestingConnection(false);
    }
  };

  const handleToggleStoreActive = async () => {
    if (!selectedStore?.id) return;

    setWorkingStoreId(selectedStore.id);
    try {
      const res = await fetchWithRetry(`/api/printify/stores/${selectedStore.id}/toggle`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to update store state.");
      }
      await fetchPrintifyData();
      selectStore(selectedStore.id);
    } catch (error: any) {
      addToast(error.message || "Failed to update store state.", "error");
    } finally {
      setWorkingStoreId(null);
    }
  };

  const handleMakeDefaultStore = async () => {
    if (!selectedStore?.id || selectedStore.is_default) return;

    setWorkingStoreId(selectedStore.id);
    try {
      const res = await fetchWithRetry(`/api/printify/stores/${selectedStore.id}/default`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to update default store.");
      }
      await fetchPrintifyData();
      selectStore(selectedStore.id);
    } catch (error: any) {
      addToast(error.message || "Failed to update default store.", "error");
    } finally {
      setWorkingStoreId(null);
    }
  };

  const handleDeleteStore = async () => {
    if (!selectedStore?.id) return;

    if (deletingStoreId !== selectedStore.id) {
      setDeletingStoreId(selectedStore.id);
      window.setTimeout(() => {
        setDeletingStoreId((current) => (current === selectedStore.id ? null : current));
      }, 3000);
      return;
    }

    setWorkingStoreId(selectedStore.id);
    try {
      const res = await fetchWithRetry(`/api/printify/stores/${selectedStore.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete store.");
      }
      await fetchPrintifyData();
      startNewStoreDraft();
      addToast("Store deleted.", "success");
    } catch (error: any) {
      addToast(error.message || "Failed to delete store.", "error");
    } finally {
      setDeletingStoreId(null);
      setWorkingStoreId(null);
    }
  };

  const handleEditTemplate = (template: PrintifyTemplate) => {
    if (template.store_id) {
      selectStore(Number(template.store_id));
    }

    const manualCosts = safeJsonParse(template.manual_costs, {}) as Record<string, number>;
    setEditingTemplate({ ...template, manual_costs: manualCosts });

    if (template.blueprint_id && printifyBlueprints.length === 0) {
      void fetchPrintifyBlueprints();
    }
    if (template.blueprint_id) {
      void fetchPrintifyProviders(String(template.blueprint_id));
    }
    if (template.blueprint_id && template.print_provider_id) {
      void fetchPrintifyVariants(String(template.blueprint_id), String(template.print_provider_id));
      void fetchPrintifyMockups(String(template.blueprint_id), String(template.print_provider_id));
    }
  };

  const handleToggleTemplate = async (template: PrintifyTemplate) => {
    if (togglingTemplateIds.has(template.id)) return;

    const originalActiveState = template.is_active;
    setTogglingTemplateIds((prev) => {
      const next = new Set(prev);
      next.add(template.id);
      return next;
    });
    setPrintifyConfig((prev) => prev ? {
      ...prev,
      templates: prev.templates.map((entry) => entry.id === template.id ? { ...entry, is_active: !entry.is_active } : entry),
    } : prev);

    try {
      const res = await fetchWithRetry(`/api/printify/templates/${template.id}/toggle`, { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to update template state");
      }
      await fetchPrintifyData();
    } catch (error: any) {
      setPrintifyConfig((prev) => prev ? {
        ...prev,
        templates: prev.templates.map((entry) => entry.id === template.id ? { ...entry, is_active: originalActiveState } : entry),
      } : prev);
      addToast(error.message || "Failed to update template state", "error");
    } finally {
      setTogglingTemplateIds((prev) => {
        const next = new Set(prev);
        next.delete(template.id);
        return next;
      });
    }
  };

  const handleDeleteTemplate = async (template: PrintifyTemplate) => {
    if (deletingTemplateId !== template.id) {
      setDeletingTemplateId(template.id);
      window.setTimeout(() => {
        setDeletingTemplateId((current) => current === template.id ? null : current);
      }, 3000);
      return;
    }

    try {
      const res = await fetchWithRetry(`/api/printify/templates/${template.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        addToast(data.error || "Failed to delete template", "error");
        setDeletingTemplateId(null);
        return;
      }
      await fetchPrintifyData();
      addToast("Template deleted", "success");
      setDeletingTemplateId(null);
    } catch (error: any) {
      addToast(error.message || "Failed to delete template", "error");
      setDeletingTemplateId(null);
    }
  };

  const handleToggleJobDetails = (jobId: number) => {
    setExpandedJobId((current) => current === jobId ? null : jobId);
  };

  const handleRetryJob = async (jobId: number) => {
    if (retryingJobIds.has(jobId)) return;

    setRetryingJobIds((prev) => {
      const next = new Set(prev);
      next.add(jobId);
      return next;
    });
    try {
      const data = await retryPrintifyJob(jobId);
      addToast(`Retry queued as job #${data.retryJobId}`, "success");
      await fetchPrintifyData();
    } catch (error: any) {
      addToast(error.message || "Retry failed", "error");
    } finally {
      setRetryingJobIds((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
    }
  };

  return {
    connected: Boolean(printifyConfig?.connected),
    storeSectionProps: {
      stores,
      selectedStore,
      selectedStoreStatusTone,
      printifyConnectError,
      printifyStoreName,
      printifyMarketplace,
      printifyShopId,
      printifyApiKey,
      savingPrintifyConfig,
      testingConnection,
      workingStoreId,
      deletingStoreId,
      onSelectStore: selectStore,
      onStartNewStoreDraft: startNewStoreDraft,
      onStoreNameChange: setPrintifyStoreName,
      onMarketplaceChange: setPrintifyMarketplace,
      onShopIdChange: setPrintifyShopId,
      onApiKeyChange: setPrintifyApiKey,
      onSaveStore: handleSaveStore,
      onTestStore: handleTestStore,
      onToggleStoreActive: handleToggleStoreActive,
      onMakeDefault: handleMakeDefaultStore,
      onDeleteStore: handleDeleteStore,
    },
    templateCatalogSectionProps: {
      selectedStore,
      totalTemplateCount: templates.length,
      visibleTemplates,
      togglingTemplateIds,
      deletingTemplateId,
      onCreateTemplateDraft: createTemplateDraft,
      onEditTemplate: handleEditTemplate,
      onToggleTemplate: handleToggleTemplate,
      onDeleteTemplate: handleDeleteTemplate,
    },
    publishHistorySectionProps: {
      printifyJobs,
      expandedJobId,
      retryingJobIds,
      onRefreshJobs: () => void fetchPrintifyJobs(),
      onToggleJobDetails: handleToggleJobDetails,
      onRetryJob: handleRetryJob,
    },
  };
}

export type PrintifyPageController = ReturnType<typeof usePrintifyPageController>;
