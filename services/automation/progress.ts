import type { AutomationCompletionReason, AutomationRunState, AutomationSettings } from "./types.ts";

export function getAutomationTargetGoal(settings: AutomationSettings) {
  return settings.completionMode === "quality_target"
    ? Math.max(1, Number(settings.targetReadyImages || 1))
    : Math.max(1, Number(settings.maxImages || 1));
}

export function getReservedAttemptCount(run: Pick<AutomationRunState, "attemptedImages" | "queuedBatchImages">) {
  return run.attemptedImages + run.queuedBatchImages;
}

function getEffectiveAttemptCap(
  settings: AutomationSettings,
  run: Pick<AutomationRunState, "attemptedImages">,
  dailyRemaining: number,
) {
  return Math.min(Number(settings.maxAttempts || 0), run.attemptedImages + Math.max(0, dailyRemaining));
}

export function getEffectiveImageGoal(settings: AutomationSettings, dailyRemaining: number) {
  return Math.min(getAutomationTargetGoal(settings), Math.max(1, dailyRemaining));
}

export function getAutomationImageHeadroom(
  settings: AutomationSettings,
  run: Pick<AutomationRunState, "generatedImages" | "readyImages" | "attemptedImages" | "queuedBatchImages">,
  dailyRemaining: number,
) {
  const dailyHeadroom = Math.max(0, dailyRemaining);

  if (settings.completionMode === "quality_target") {
    const readyHeadroom = Math.max(
      0,
      getAutomationTargetGoal(settings) - (run.readyImages + run.queuedBatchImages),
    );
    const attemptHeadroom = Math.max(
      0,
      getEffectiveAttemptCap(settings, run, dailyRemaining) - getReservedAttemptCount(run),
    );
    return Math.min(dailyHeadroom, readyHeadroom, attemptHeadroom);
  }

  const targetHeadroom = Math.max(
    0,
    getAutomationTargetGoal(settings) - (run.generatedImages + run.queuedBatchImages),
  );
  return Math.min(dailyHeadroom, targetHeadroom);
}

export function shouldStopForImageTarget(
  settings: AutomationSettings,
  run: Pick<AutomationRunState, "generatedImages" | "readyImages" | "attemptedImages" | "queuedBatchImages">,
  dailyRemaining: number,
) {
  return getAutomationImageHeadroom(settings, run, dailyRemaining) <= 0;
}

export function buildAutomationCompletionSummary(
  settings: AutomationSettings,
  reason: AutomationCompletionReason,
  targetGoal: number,
  run: Pick<AutomationRunState, "attemptedImages" | "generatedImages" | "readyImages">,
) {
  const targetLabel = settings.completionMode === "quality_target"
    ? `${run.readyImages}/${targetGoal} ready images`
    : `${run.generatedImages}/${targetGoal} images`;

  switch (reason) {
    case "target_reached":
      return `Automation reached the target with ${targetLabel}.`;
    case "attempt_cap_reached":
      return `Automation stopped at the quality-target attempt cap after ${run.attemptedImages}/${Number(settings.maxAttempts || run.attemptedImages)} completed image attempts and ${targetLabel}.`;
    case "daily_cap_reached":
      return `Automation stopped because the daily image cap was reached after ${targetLabel}.`;
    case "trend_queue_exhausted":
      return settings.trendSourceMode === "selected"
        ? `Automation finished the selected trend queue with ${targetLabel}.`
        : `Automation exhausted the live trend queue with ${targetLabel}.`;
    default:
      return `Automation finished with ${targetLabel}.`;
  }
}
