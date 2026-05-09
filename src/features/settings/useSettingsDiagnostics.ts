import React from "react";
import { fetchWithRetry } from "../../utils/fetchWithRetry";
import { getGeminiDiagnostics, getPrintifyDiagnostics } from "../../services/api";

type AddToast = (message: string, tone: "success" | "error" | "info") => void;

export function useSettingsDiagnostics({
  addToast,
  printifyConfig,
  setSystemHealth,
}: {
  addToast: AddToast;
  printifyConfig: any;
  setSystemHealth: (health: any) => void;
}) {
  const [geminiDiagnostics, setGeminiDiagnostics] = React.useState<any>(null);
  const [printifyDiagnostics, setPrintifyDiagnostics] = React.useState<any>(null);
  const [diagnosticsLoading, setDiagnosticsLoading] = React.useState<"system" | "gemini" | "printify" | null>(null);
  const [selectedPrintifyDiagnosticStoreId, setSelectedPrintifyDiagnosticStoreId] = React.useState<number | null>(null);

  const runHealthDiagnostic = React.useCallback(async () => {
    setDiagnosticsLoading("system");
    try {
      const res = await fetchWithRetry("/api/health");
      const data = await res.json();
      setSystemHealth(data);
      addToast("System health refreshed", "success");
    } catch (e: any) {
      addToast("System diagnostic failed: " + e.message, "error");
    } finally {
      setDiagnosticsLoading(null);
    }
  }, [addToast, setSystemHealth]);

  const runGeminiDiagnostic = React.useCallback(async () => {
    setDiagnosticsLoading("gemini");
    try {
      const data = await getGeminiDiagnostics();
      setGeminiDiagnostics(data);
      addToast("Gemini diagnostics refreshed", "success");
    } catch (e: any) {
      addToast("Gemini diagnostic failed: " + e.message, "error");
    } finally {
      setDiagnosticsLoading(null);
    }
  }, [addToast]);

  const runPrintifyDiagnostic = React.useCallback(async () => {
    setDiagnosticsLoading("printify");
    try {
      const data = await getPrintifyDiagnostics(selectedPrintifyDiagnosticStoreId || printifyConfig?.selectedStoreId || null);
      setPrintifyDiagnostics(data);
      addToast("Printify diagnostics refreshed", "success");
    } catch (e: any) {
      addToast("Printify diagnostic failed: " + e.message, "error");
    } finally {
      setDiagnosticsLoading(null);
    }
  }, [addToast, printifyConfig?.selectedStoreId, selectedPrintifyDiagnosticStoreId]);

  React.useEffect(() => {
    const stores = Array.isArray(printifyConfig?.stores) ? printifyConfig.stores : [];
    if (stores.length === 0) {
      setSelectedPrintifyDiagnosticStoreId(null);
      return;
    }

    setSelectedPrintifyDiagnosticStoreId((current) => {
      if (current && stores.some((store: any) => Number(store.id) === Number(current))) {
        return current;
      }
      const defaultStore =
        stores.find((store: any) => Number(store.id) === Number(printifyConfig?.selectedStoreId || 0))
        || stores.find((store: any) => store.is_default)
        || stores[0];
      return Number(defaultStore?.id || 0) || null;
    });
  }, [printifyConfig]);

  return {
    geminiDiagnostics,
    setGeminiDiagnostics,
    printifyDiagnostics,
    setPrintifyDiagnostics,
    diagnosticsLoading,
    selectedPrintifyDiagnosticStoreId,
    setSelectedPrintifyDiagnosticStoreId,
    runHealthDiagnostic,
    runGeminiDiagnostic,
    runPrintifyDiagnostic,
  };
}
