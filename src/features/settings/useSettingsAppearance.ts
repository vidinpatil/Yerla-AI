import React from "react";
import { fetchWithRetry } from "../../utils/fetchWithRetry";

type AddToast = (message: string, tone: "success" | "error" | "info") => void;

export function useSettingsAppearance({
  themePrimaryColor,
  setSpeedMode,
  addToast,
  fireWithRing,
}: {
  themePrimaryColor: string;
  setSpeedMode: (mode: "free" | "batch" | "paid") => void;
  addToast: AddToast;
  fireWithRing: (id: string, run: () => Promise<void>) => void;
}) {
  const [previewCustomColor, setPreviewCustomColor] = React.useState("");

  const syncServerSpeedMode = React.useCallback(async () => {
    const modeResponse = await fetchWithRetry("/api/settings/mode");
    if (!modeResponse.ok) {
      const errorData = await modeResponse.json().catch(() => ({}));
      throw new Error(errorData?.error || "Failed to load current speed mode");
    }
    const modeData = await modeResponse.json();
    if (modeData?.mode === "free" || modeData?.mode === "batch" || modeData?.mode === "paid") {
      setSpeedMode(modeData.mode);
    }
  }, [setSpeedMode]);

  const handleSetMode = React.useCallback((mode: "free" | "batch" | "paid") => {
    const labelMap = {
      free: "Free (Safe)",
      batch: "Batch (Async)",
      paid: "Paid (Fast)",
    } as const;

    const run = async () => {
      try {
        const response = await fetchWithRetry("/api/settings/mode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode }),
        });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data?.error || "Failed to save speed mode");
        }
        setSpeedMode(mode);
        addToast(`Switched to ${labelMap[mode]} mode`, "success");
      } catch (e: any) {
        addToast("Failed to set mode: " + e.message, "error");
      }
    };

    if (mode === "paid" || mode === "batch") {
      void run();
      return;
    }

    fireWithRing("speedMode", run);
  }, [addToast, fireWithRing, setSpeedMode]);

  React.useEffect(() => {
    const nextPrimary = previewCustomColor || themePrimaryColor;
    document.documentElement.style.setProperty("--primary", nextPrimary);

    return () => {
      document.documentElement.style.setProperty("--primary", themePrimaryColor);
    };
  }, [previewCustomColor, themePrimaryColor]);

  return {
    previewCustomColor,
    setPreviewCustomColor,
    syncServerSpeedMode,
    handleSetMode,
  };
}
