import React from "react";
import { fetchWithRetry } from "../../utils/fetchWithRetry";

type AddToast = (message: string, tone: "success" | "error" | "info") => void;

type NewKeyState = {
  key: string;
  label: string;
  key_type: string;
};

type AddingKeyState = "idle" | "adding" | "verifying" | "done";

const ADD_KEY_DONE_RESET_DELAY_MS = 2000;

export function useSettingsApiKeys({
  addToast,
  newKey,
  setNewKey,
  setAddingKey,
  fetchApiKeys,
}: {
  addToast: AddToast;
  newKey: NewKeyState;
  setNewKey: (value: NewKeyState) => void;
  setAddingKey: (value: AddingKeyState) => void;
  fetchApiKeys: () => Promise<void>;
}) {
  const [testingKeyIds, setTestingKeyIds] = React.useState<Set<number>>(new Set());
  const [clearInvalidConfirmOpen, setClearInvalidConfirmOpen] = React.useState(false);
  const [clearingInvalid, setClearingInvalid] = React.useState(false);

  const handleAddKey = React.useCallback(async () => {
    if (!newKey.key.trim()) {
      addToast("Please paste your API key", "error");
      return;
    }

    setAddingKey("adding");
    try {
      const res = await fetchWithRetry("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newKey),
      });
      if (!res.ok) {
        const data = await res.json();
        addToast("Failed: " + (data.error || "Unknown error"), "error");
        setAddingKey("idle");
        return;
      }

      const added = await res.json();
      setNewKey({ key: "", label: "", key_type: "all" });
      await fetchApiKeys();

      if (added.id) {
        setAddingKey("verifying");
        try {
          const verifyResponse = await fetchWithRetry(`/api/keys/verify/${added.id}`, { method: "POST" });
          const verifyData = await verifyResponse.json();
          await fetchApiKeys();
          if (!verifyData.success && !verifyData.network_blocked && !verifyData.unknown_error) {
            setAddingKey("idle");
            addToast(`Key added but verification failed: ${verifyData.message}. The key has been marked invalid.`, "error");
            return;
          }
        } catch {
          // Network failures during verification do not invalidate the newly added key.
        }
      }

      setAddingKey("done");
      setTimeout(() => setAddingKey("idle"), ADD_KEY_DONE_RESET_DELAY_MS);
    } catch (e: any) {
      addToast("Failed to add key: " + e.message, "error");
      setAddingKey("idle");
    }
  }, [addToast, fetchApiKeys, newKey, setAddingKey, setNewKey]);

  const handleDeleteKey = React.useCallback(async (id: number) => {
    try {
      const res = await fetchWithRetry(`/api/keys/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        addToast("Delete failed: " + (data.error || "Unknown"), "error");
        return;
      }
      await fetchApiKeys();
    } catch (e: any) {
      addToast("Failed to delete: " + e.message, "error");
    }
  }, [addToast, fetchApiKeys]);

  const requestClearInvalidKeys = React.useCallback(() => {
    setClearInvalidConfirmOpen(true);
  }, []);

  const dismissClearInvalidKeys = React.useCallback(() => {
    if (clearingInvalid) return;
    setClearInvalidConfirmOpen(false);
  }, [clearingInvalid]);

  const confirmClearInvalidKeys = React.useCallback(async () => {
    setClearingInvalid(true);
    try {
      const res = await fetchWithRetry("/api/keys/clear-invalid", { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to clear invalid keys.");
      }
      await fetchApiKeys();
      addToast("Invalid API keys have been removed.", "success");
      setClearInvalidConfirmOpen(false);
    } catch (err: any) {
      addToast(err.message || "Failed to clear invalid keys.", "error");
    } finally {
      setClearingInvalid(false);
    }
  }, [addToast, fetchApiKeys]);

  const handleTestKey = React.useCallback(async (id: number) => {
    if (testingKeyIds.has(id)) return;

    setTestingKeyIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });

    try {
      const res = await fetchWithRetry(`/api/keys/test/${id}`, { method: "POST" });
      const data = await res.json();
      if (res.ok && data.success) {
        addToast(data.message || `Key "${data.label}" is valid and working!`, "success");
        await fetchApiKeys();
      } else {
        addToast(`Key test failed: ${data.error || "Unknown error"}`, "error");
        await fetchApiKeys();
      }
    } catch {
      addToast("Failed to test API key.", "error");
    } finally {
      setTestingKeyIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }, [addToast, fetchApiKeys, testingKeyIds]);

  return {
    testingKeyIds,
    handleAddKey,
    handleDeleteKey,
    handleClearInvalidKeys: requestClearInvalidKeys,
    handleTestKey,
    clearInvalidConfirmOpen,
    clearingInvalid,
    dismissClearInvalidKeys,
    confirmClearInvalidKeys,
  };
}
