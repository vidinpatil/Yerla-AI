import React from "react";
import { motion } from "motion/react";
import { fetchWithRetry } from "../utils/fetchWithRetry";
import AutomationActivitySidebar from "../features/automation/AutomationActivitySidebar";
import AutomationControlsBar from "../features/automation/AutomationControlsBar";
import AutomationRunOverviewSection from "../features/automation/AutomationRunOverviewSection";
import AutomationSettingsForm from "../features/automation/AutomationSettingsForm";
import AutomationTemplateSelection from "../features/automation/AutomationTemplateSelection";
import {
  type AutomationMutationResponse,
  type Notice,
  type RunActionName,
  EMPTY_STATUS,
  getRunProgress,
  getRunTargetGoal,
} from "../features/automation/automationUi";
import type { AutomationSettings, AutomationStatusResponse } from "../types";

const AUTOMATION_EVENT_FRESHNESS_MS = 20000;
const AUTOMATION_STATUS_POLL_INTERVAL_MS = 30000;

export default function AutomationPage() {
  const [status, setStatus] = React.useState<AutomationStatusResponse>(EMPTY_STATUS);
  const [draft, setDraft] = React.useState<AutomationSettings>(EMPTY_STATUS.settings);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [triggering, setTriggering] = React.useState(false);
  const [stopping, setStopping] = React.useState(false);
  const [runActionPending, setRunActionPending] = React.useState<RunActionName | null>(null);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState<Notice | null>(null);
  const [draftDirty, setDraftDirty] = React.useState(false);
  const dirtyRef = React.useRef(false);
  const loadInFlightRef = React.useRef(false);
  const lastAutomationEventAtRef = React.useRef(0);
  const activeRunRef = React.useRef(false);
  const statusRef = React.useRef<AutomationStatusResponse>(EMPTY_STATUS);
  const deferredStatus = React.useDeferredValue(status);

  const applyIncomingStatus = React.useCallback((data: AutomationStatusResponse, overwriteDraft = false) => {
    statusRef.current = data;
    React.startTransition(() => {
      setStatus(data);
      setLoading(false);
      if (overwriteDraft || !dirtyRef.current) {
        setDraft(data.settings);
        setDraftDirty(false);
        dirtyRef.current = false;
      }
    });
  }, []);

  const loadStatus = React.useCallback(async (overwriteDraft = false) => {
    if (loadInFlightRef.current) {
      return statusRef.current;
    }

    loadInFlightRef.current = true;
    const response = await fetchWithRetry("/api/automation/status");
    try {
      if (!response.ok) {
        let message = `Failed to load automation status (${response.status})`;
        try {
          const errorResponse = await response.json() as { error?: string };
          message = errorResponse?.error || message;
        } catch {
          // Keep fallback message when the response is not JSON.
        }
        throw new Error(message);
      }
      const data = await response.json() as AutomationStatusResponse;
      applyIncomingStatus(data, overwriteDraft);
      return data;
    } finally {
      loadInFlightRef.current = false;
    }
  }, [applyIncomingStatus]);

  const fetchAutomationMutation = React.useCallback(
    async (route: string, init: RequestInit = {}) => {
      const response = await fetchWithRetry(route, init, 1, 0);
      const data = await response.json() as AutomationMutationResponse;
      if (!response.ok) {
        throw new Error(data.error || `Request failed for ${route}`);
      }
      return data;
    },
    [],
  );

  React.useEffect(() => {
    activeRunRef.current = status.run.isActive;
  }, [status.run.isActive]);

  React.useEffect(() => {
    let mounted = true;
    setLoading(true);
    loadStatus(true)
      .catch((err: any) => {
        if (mounted) setError(err.message || "Failed to load automation status.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    const interval = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;

      const eventIsFresh = Date.now() - lastAutomationEventAtRef.current < AUTOMATION_EVENT_FRESHNESS_MS;
      if (activeRunRef.current && eventIsFresh) return;

      loadStatus(false).catch(() => {});
    }, AUTOMATION_STATUS_POLL_INTERVAL_MS);

    return () => {
      mounted = false;
      window.clearInterval(interval);
    };
  }, [loadStatus]);

  React.useEffect(() => {
    const eventSource = new EventSource("/api/events");

    eventSource.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload?.type === "automation_update" && payload.data) {
          lastAutomationEventAtRef.current = Date.now();
          applyIncomingStatus(payload.data as AutomationStatusResponse, false);
          setLoading(false);
        }
      } catch {
        // Ignore malformed event payloads.
      }
    };

    return () => {
      eventSource.close();
    };
  }, [applyIncomingStatus]);

  const updateDraft = React.useCallback((updater: (previous: AutomationSettings) => AutomationSettings) => {
    setDraft((previous) => updater(previous));
    setDraftDirty(true);
    dirtyRef.current = true;
    setNotice(null);
  }, []);

  const saveSettings = async () => {
    setSaving(true);
    setError("");
    try {
      const response = await fetchWithRetry("/api/automation/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      }, 1, 0);
      const data = await response.json() as { error?: string; settings?: AutomationSettings };
      if (!response.ok) throw new Error(data.error || "Failed to save automation settings");
      await loadStatus(true);
      setNotice({ tone: "success", message: "Automation settings saved." });
      return true;
    } catch (err: any) {
      setError(err.message || "Failed to save automation settings.");
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const startAutomation = async () => {
    setTriggering(true);
    setError("");
    try {
      await saveSettings();
      const data = await fetchAutomationMutation("/api/automation/start", { method: "POST" });
      applyIncomingStatus(data, true);
      setNotice({ tone: "success", message: "Morning Trigger started. Live progress will appear below." });
    } catch (err: any) {
      setError(err.message || "Failed to start automation.");
    } finally {
      setTriggering(false);
    }
  };

  const stopAutomation = async () => {
    setStopping(true);
    setError("");
    try {
      const data = await fetchAutomationMutation("/api/automation/stop", { method: "POST" });
      applyIncomingStatus(data, false);
      setNotice({ tone: "info", message: "Automation stop requested." });
    } catch (err: any) {
      setError(err.message || "Failed to stop automation.");
    } finally {
      setStopping(false);
    }
  };

  const callRunAction = async (
    actionName: RunActionName,
    route: string,
    noticeMessage: string,
    fallbackMessage: string,
  ) => {
    if (runActionPending) return;

    setRunActionPending(actionName);
    setError("");
    try {
      const data = await fetchAutomationMutation(route, { method: "POST" });
      applyIncomingStatus(data, false);
      setNotice({ tone: "info", message: noticeMessage });
    } catch (err: any) {
      setError(err.message || fallbackMessage);
    } finally {
      setRunActionPending(null);
    }
  };

  const pauseAutomation = () =>
    callRunAction("pause", "/api/automation/pause", "Automation pause requested.", "Failed to pause automation.");

  const resumeAutomation = () =>
    callRunAction("resume", "/api/automation/resume", "Automation resumed.", "Failed to resume automation.");

  const retryStep = () =>
    callRunAction("retry-step", "/api/automation/retry-step", "Retrying the failed automation step.", "Failed to retry the failed step.");

  const retryRun = () =>
    callRunAction("retry-run", "/api/automation/retry-run", "Retrying the full automation run.", "Failed to retry the run.");

  const abandonRun = () =>
    callRunAction("close-run", "/api/automation/abandon", "Run marked as closed.", "Failed to close the run.");

  const copyPrompt = React.useCallback(async (designId: number) => {
    try {
      const response = await fetchWithRetry(`/api/designs/${designId}/final-image-prompt`);
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload?.error || "Failed to build final prompt");
      }
      const payload = await response.json();
      const finalPrompt = String(payload?.finalPrompt || "").trim();
      if (!finalPrompt) throw new Error("Final prompt was empty");
      await navigator.clipboard.writeText(finalPrompt);
      setNotice({ tone: "success", message: `${payload?.promptMode === "compact" ? "Compact" : "Full"} Gemini prompt copied.` });
    } catch (error: any) {
      setError(error?.message || "Failed to copy final Gemini prompt.");
    }
  }, []);

  const handleManualUploadToast = React.useCallback((message: string, tone: "success" | "info" | "error") => {
    if (tone === "error") {
      setError(message);
      return;
    }

    setNotice({ tone, message });
  }, []);

  const hasSelectedTrendTopics = draft.selectedTrendTopics.length > 0;
  const qualityTargetNeedsConfig = draft.completionMode === "quality_target" && (!draft.targetReadyImages || !draft.maxAttempts);
  const progress = getRunProgress(status.run, status.settings);
  const runTargetGoal = getRunTargetGoal(status.run, status.settings);
  const runStatusLabel = status.run.status.replace(/_/g, " ");
  const canPause = status.run.isActive && status.run.status !== "waiting_approval";
  const canResume = status.run.status === "paused";
  const canRetry = status.run.status === "error";
  const canAbandon =
    status.run.status === "error" ||
    status.run.status === "paused" ||
    status.run.status === "stopped" ||
    status.run.status === "waiting_batch_results" ||
    status.run.status === "waiting_manual_images";
  const controlsLocked = saving || triggering || stopping || runActionPending !== null;
  const selectedModeNeedsTrends = draft.trendSourceMode === "selected" && !hasSelectedTrendTopics;
  const saveDisabled = saving || triggering || !draftDirty;
  const startDisabled =
    triggering ||
    controlsLocked ||
    status.run.isActive ||
    ["waiting_batch_results", "waiting_manual_images", "waiting_approval", "paused"].includes(status.run.status) ||
    selectedModeNeedsTrends ||
    qualityTargetNeedsConfig;
  const stopDisabled =
    stopping ||
    runActionPending !== null ||
    (!status.run.isActive && status.run.status !== "waiting_approval" && status.run.status !== "waiting_manual_images");
  const retryRunDisabled = status.run.isActive || runActionPending !== null;
  const runTrendPlan = deferredStatus.run.trendPlan.length > 0
    ? deferredStatus.run.trendPlan
    : deferredStatus.run.selectedTrendTopics.map((topic) => ({
        topic,
        trendId: null,
        origin: "unknown" as const,
        briefState: "brief_missing" as const,
        status: "queued" as const,
        note: null,
      }));

  return (
    <motion.div
      key="automation"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6 min-w-0"
    >
      <div className="glass rounded-3xl p-6 border border-white/10 space-y-5">
        <AutomationControlsBar
          draftDirty={draftDirty}
          saveDisabled={saveDisabled}
          startDisabled={startDisabled}
          stopDisabled={stopDisabled}
          retryRunDisabled={retryRunDisabled}
          canPause={canPause}
          canResume={canResume}
          canRetry={canRetry}
          canAbandon={canAbandon}
          runActionPending={runActionPending}
          saving={saving}
          triggering={triggering}
          stopping={stopping}
          onSaveSettings={saveSettings}
          onStartAutomation={startAutomation}
          onStopAutomation={stopAutomation}
          onPauseAutomation={pauseAutomation}
          onResumeAutomation={resumeAutomation}
          onRetryStep={retryStep}
          onRetryRun={retryRun}
          onAbandonRun={abandonRun}
        />
        <AutomationSettingsForm
          draft={draft}
          deferredStatus={deferredStatus}
          selectedModeNeedsTrends={selectedModeNeedsTrends}
          qualityTargetNeedsConfig={qualityTargetNeedsConfig}
          updateDraft={updateDraft}
          notice={notice}
          error={error}
        />
        <AutomationTemplateSelection
          draft={draft}
          templates={deferredStatus.templates}
          updateDraft={updateDraft}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)] gap-6 min-w-0">
        <AutomationRunOverviewSection
          draft={draft}
          deferredStatus={deferredStatus}
          progress={progress}
          runStatusLabel={runStatusLabel}
          runTargetGoal={runTargetGoal}
          runTrendPlan={runTrendPlan}
          onCopyPrompt={copyPrompt}
          onToast={handleManualUploadToast}
        />
        <AutomationActivitySidebar
          deferredStatus={deferredStatus}
          loading={loading}
        />
      </div>
    </motion.div>
  );
}
