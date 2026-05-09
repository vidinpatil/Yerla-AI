import React from "react";
import { fetchWithRetry } from "../../utils/fetchWithRetry";

type AddToast = (message: string, tone: "success" | "error" | "info") => void;

type NewAiClient = {
  label: string;
  scopes: string;
  rate_limit_per_min: number;
};

export function useSettingsAiAccess(addToast: AddToast) {
  const [aiAccess, setAiAccess] = React.useState<any>(null);
  const [loadingAiAccess, setLoadingAiAccess] = React.useState(true);
  const [savingPublicBaseUrl, setSavingPublicBaseUrl] = React.useState(false);
  const [publicBaseUrlDraft, setPublicBaseUrlDraft] = React.useState("");
  const [newAiClient, setNewAiClient] = React.useState<NewAiClient>({ label: "", scopes: "admin", rate_limit_per_min: 300 });
  const [creatingAiClient, setCreatingAiClient] = React.useState(false);
  const [latestCreatedAiKey, setLatestCreatedAiKey] = React.useState<any>(null);
  const [workingAiKeyIds, setWorkingAiKeyIds] = React.useState<Set<number>>(new Set());

  const loadAiAccess = React.useCallback(async () => {
    setLoadingAiAccess(true);
    try {
      const res = await fetchWithRetry("/api/settings/ai-access");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to load AI access settings");
      }
      setAiAccess(data);
      setPublicBaseUrlDraft(data?.configuredPublicBaseUrl || "");
    } catch (e: any) {
      addToast("Failed to load AI access settings: " + e.message, "error");
    } finally {
      setLoadingAiAccess(false);
    }
  }, [addToast]);

  React.useEffect(() => {
    void loadAiAccess();
  }, [loadAiAccess]);

  const copyText = React.useCallback(async (text: string, successMessage: string) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      addToast(successMessage, "success");
    } catch (e: any) {
      addToast("Copy failed: " + e.message, "error");
    }
  }, [addToast]);

  const handleSaveAiAccessConfig = React.useCallback(async () => {
    setSavingPublicBaseUrl(true);
    try {
      const response = await fetchWithRetry("/api/settings/ai-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publicBaseUrl: publicBaseUrlDraft.trim() }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Failed to save public URL");
      }
      setAiAccess(data);
      setPublicBaseUrlDraft(data?.configuredPublicBaseUrl || "");
      addToast(data?.configuredPublicBaseUrl ? "Public AI access URL saved." : "Public AI access URL cleared.", "success");
    } catch (e: any) {
      addToast("Failed to save AI access config: " + e.message, "error");
    } finally {
      setSavingPublicBaseUrl(false);
    }
  }, [addToast, publicBaseUrlDraft]);

  const handleCreateAiAccessKey = React.useCallback(async () => {
    setCreatingAiClient(true);
    try {
      const response = await fetchWithRetry("/api/settings/ai-access/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newAiClient),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Failed to create AI key");
      }
      setLatestCreatedAiKey(data);
      setAiAccess(data?.overview || null);
      setPublicBaseUrlDraft(data?.overview?.configuredPublicBaseUrl || "");
      setNewAiClient({ label: "", scopes: "admin", rate_limit_per_min: 300 });
      addToast("AI access key created. Copy it now - it will not be shown again later.", "success");
    } catch (e: any) {
      addToast("Failed to create AI access key: " + e.message, "error");
    } finally {
      setCreatingAiClient(false);
    }
  }, [addToast, newAiClient]);

  const runAiKeyMutation = React.useCallback(async (
    id: number,
    method: "POST" | "DELETE",
    path: string,
    successMessage: string,
  ) => {
    setWorkingAiKeyIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    try {
      const response = await fetchWithRetry(path, { method });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "AI key action failed");
      }
      setAiAccess(data?.overview || null);
      addToast(successMessage, "success");
    } catch (e: any) {
      addToast(e.message || "AI key action failed", "error");
    } finally {
      setWorkingAiKeyIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }, [addToast]);

  const handleRevokeAiAccessKey = React.useCallback(async (id: number) => {
    if (!confirm("Revoke this AI access key? Existing clients using it will stop working immediately.")) return;
    await runAiKeyMutation(id, "POST", `/api/settings/ai-access/keys/${id}/revoke`, "AI access key revoked.");
  }, [runAiKeyMutation]);

  const handleDeleteAiAccessKey = React.useCallback(async (id: number) => {
    if (!confirm("Delete this AI access key permanently?")) return;
    await runAiKeyMutation(id, "DELETE", `/api/settings/ai-access/keys/${id}`, "AI access key deleted.");
  }, [runAiKeyMutation]);

  return {
    aiAccess,
    loadingAiAccess,
    savingPublicBaseUrl,
    publicBaseUrlDraft,
    setPublicBaseUrlDraft,
    newAiClient,
    setNewAiClient,
    creatingAiClient,
    latestCreatedAiKey,
    workingAiKeyIds,
    loadAiAccess,
    copyText,
    handleSaveAiAccessConfig,
    handleCreateAiAccessKey,
    handleRevokeAiAccessKey,
    handleDeleteAiAccessKey,
  };
}
