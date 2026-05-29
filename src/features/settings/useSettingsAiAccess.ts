import React from "react";
import { fetchWithRetry } from "../../utils/fetchWithRetry";

type AddToast = (message: string, tone: "success" | "error" | "info") => void;

type NewAiClient = {
  label: string;
  scopes: string;
  rate_limit_per_min: number;
};

type PendingAiKeyAction = {
  kind: "revoke" | "delete";
  id: number;
  label: string;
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
  const [pendingAction, setPendingAction] = React.useState<PendingAiKeyAction | null>(null);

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

  // External keys are mapped by id to recover the label when the user confirms.
  const aiKeyLabelById = React.useMemo(() => {
    const map = new Map<number, string>();
    for (const key of aiAccess?.externalApiKeys || []) {
      map.set(key.id, String(key.label || "this AI access key"));
    }
    return map;
  }, [aiAccess?.externalApiKeys]);

  const handleRevokeAiAccessKey = React.useCallback((id: number) => {
    setPendingAction({ kind: "revoke", id, label: aiKeyLabelById.get(id) || "this AI access key" });
  }, [aiKeyLabelById]);

  const handleDeleteAiAccessKey = React.useCallback((id: number) => {
    setPendingAction({ kind: "delete", id, label: aiKeyLabelById.get(id) || "this AI access key" });
  }, [aiKeyLabelById]);

  const dismissPendingAction = React.useCallback(() => {
    setPendingAction((current) => {
      if (current && workingAiKeyIds.has(current.id)) return current;
      return null;
    });
  }, [workingAiKeyIds]);

  const confirmPendingAction = React.useCallback(async () => {
    if (!pendingAction) return;
    const { id, kind } = pendingAction;
    if (kind === "revoke") {
      await runAiKeyMutation(id, "POST", `/api/settings/ai-access/keys/${id}/revoke`, "AI access key revoked.");
    } else {
      await runAiKeyMutation(id, "DELETE", `/api/settings/ai-access/keys/${id}`, "AI access key deleted.");
    }
    setPendingAction(null);
  }, [pendingAction, runAiKeyMutation]);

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
    pendingAction,
    confirmPendingAction,
    dismissPendingAction,
  };
}
