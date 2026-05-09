import React from "react";
import { Target } from "lucide-react";
import { PRODUCT_TYPE_OPTIONS } from "../../constants/productProfiles";
import type { AutomationSettings, AutomationStatusResponse } from "../../types";
import {
  type Notice,
  type UpdateAutomationDraft,
  ToggleCard,
  getSourcePreview,
} from "./automationUi";

type Props = {
  draft: AutomationSettings;
  deferredStatus: AutomationStatusResponse;
  selectedModeNeedsTrends: boolean;
  qualityTargetNeedsConfig: boolean;
  updateDraft: UpdateAutomationDraft;
  notice: Notice | null;
  error: string;
};

export default function AutomationSettingsForm({
  draft,
  deferredStatus,
  selectedModeNeedsTrends,
  qualityTargetNeedsConfig,
  updateDraft,
  notice,
  error,
}: Props) {
  const sourcePreview = getSourcePreview(draft, deferredStatus.productProfile.label);
  const activeTemplates = deferredStatus.templates.filter((template) => template.is_active);
  const autoPublishNeedsAttention = draft.autoPublishOnApproval && activeTemplates.length === 0;
  const hasSeedTopic = draft.seedTopic.trim().length > 0;

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <label className="space-y-2">
          <span className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Product Type</span>
          <select
            value={draft.productType}
            onChange={(event) => updateDraft((prev) => ({
              ...prev,
              productType: event.target.value,
              selectedTrendTopics: [],
              trendSourceMode: prev.trendSourceMode === "selected" ? "fresh" : prev.trendSourceMode,
            }))}
            className="w-full rounded-2xl bg-zinc-900 border border-white/10 px-4 py-3 text-sm"
          >
            {PRODUCT_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>

        <label className="space-y-2">
          <span className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Trend Source Mode</span>
          <select
            value={draft.trendSourceMode}
            onChange={(event) => updateDraft((prev) => ({
              ...prev,
              trendSourceMode: event.target.value as AutomationSettings["trendSourceMode"],
            }))}
            className="w-full rounded-2xl bg-zinc-900 border border-white/10 px-4 py-3 text-sm"
          >
            <option value="fresh">Fresh Scan Only</option>
            <option value="selected">Use Selected Trends</option>
            <option value="hybrid">Hybrid: Selected First, Then Fresh Fill</option>
          </select>
        </label>

        <label className="space-y-2">
          <span className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Completion Mode</span>
          <select
            value={draft.completionMode}
            onChange={(event) => updateDraft((prev) => ({
              ...prev,
              completionMode: event.target.value as AutomationSettings["completionMode"],
            }))}
            className="w-full rounded-2xl bg-zinc-900 border border-white/10 px-4 py-3 text-sm"
          >
            <option value="attempt_target">Attempt Target</option>
            <option value="quality_target">Quality Target</option>
          </select>
        </label>

        <label className="space-y-2 md:col-span-2 xl:col-span-1">
          <span className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Seed Topic (Optional)</span>
          <input
            value={draft.seedTopic}
            onChange={(event) => updateDraft((prev) => ({ ...prev, seedTopic: event.target.value }))}
            placeholder={`Leave blank for a fresh general ${deferredStatus.productProfile.label.toLowerCase()} trend scan, or try "${deferredStatus.productProfile.searchExample}"`}
            className="w-full rounded-2xl bg-zinc-900 border border-white/10 px-4 py-3 text-sm"
          />
        </label>
      </div>

      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 px-4 py-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Run Preview</p>
            <p className="text-sm text-zinc-300 mt-1">{sourcePreview.title}</p>
            <p className="text-sm text-zinc-500 mt-1 max-w-3xl">{sourcePreview.summary}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm">
              <p className="text-zinc-500">Selected Trends Armed</p>
              <p className="font-bold">{draft.selectedTrendTopics.length}</p>
            </div>
            {draft.selectedTrendTopics.length > 0 && (
              <button
                type="button"
                onClick={() => updateDraft((prev) => ({ ...prev, selectedTrendTopics: [] }))}
                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold transition"
              >
                Clear Armed Trends
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {draft.selectedTrendTopics.length === 0 ? (
            <span className="text-xs text-zinc-500">No Trends Scanner picks are armed yet. Use the new button from Trends Scanner when you want operator-picked topics.</span>
          ) : (
            draft.selectedTrendTopics.map((topic) => (
              <span
                key={topic}
                className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-100"
              >
                <Target size={12} />
                {topic}
              </span>
            ))
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="space-y-2">
          <span className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">
            {draft.completionMode === "quality_target" ? "Ready Image Target" : "Image Stop Count"}
          </span>
          <input
            type="number"
            min={1}
            max={draft.completionMode === "quality_target" ? 500 : 100}
            value={draft.completionMode === "quality_target" ? (draft.targetReadyImages ?? "") : draft.maxImages}
            onChange={(event) => updateDraft((prev) => (
              prev.completionMode === "quality_target"
                ? { ...prev, targetReadyImages: Number(event.target.value || 1) }
                : { ...prev, maxImages: Number(event.target.value || 1) }
            ))}
            className="w-full rounded-2xl bg-zinc-900 border border-white/10 px-4 py-3 text-sm"
          />
          <p className="text-xs text-zinc-500">
            {draft.completionMode === "quality_target"
              ? "Automation keeps going until this many ready images are collected. Weak-review and broken results do not count."
              : "Automation stops after this many image outcomes are generated in the current run."}
          </p>
        </div>

        <label className="space-y-2">
          <span className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">
            {draft.completionMode === "quality_target" ? "Attempt Cap" : "Trends To Explore"}
          </span>
          <input
            type="number"
            min={1}
            max={draft.completionMode === "quality_target" ? 1000 : 10}
            value={draft.completionMode === "quality_target" ? (draft.maxAttempts ?? "") : draft.maxTrendsToExplore}
            onChange={(event) => updateDraft((prev) => (
              prev.completionMode === "quality_target"
                ? { ...prev, maxAttempts: Number(event.target.value || 1) }
                : { ...prev, maxTrendsToExplore: Number(event.target.value || 1) }
            ))}
            className="w-full rounded-2xl bg-zinc-900 border border-white/10 px-4 py-3 text-sm"
          />
          <p className="text-xs text-zinc-500">
            {draft.completionMode === "quality_target"
              ? "Hard safety stop. Quality-target mode will not exceed this many completed image attempts."
              : "How many trend topics the run can explore before it starts refilling or finishing."}
          </p>
        </label>

        <div className="md:col-span-2 grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="space-y-3">
            <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Image Mode</p>
            <div className="grid grid-cols-1 gap-3">
              <ToggleCard
                title="Auto Image Generation"
                description="Automation keeps using the current Gemini image generation step."
                checked={draft.imageMode === "auto"}
                onToggle={() => updateDraft((prev) => ({ ...prev, imageMode: "auto" }))}
                accent="emerald"
              />
              <ToggleCard
                title="Manual Upload Mode"
                description="Automation saves the design and prompt, waits for your upload, then resumes only after your normal approve click."
                checked={draft.imageMode === "manual"}
                onToggle={() => updateDraft((prev) => ({ ...prev, imageMode: "manual" }))}
                accent="amber"
              />
            </div>
          </div>
          <ToggleCard
            title="Auto Publish After Approval"
            description="Queues Printify only after you manually approve a generated design."
            checked={draft.autoPublishOnApproval}
            onToggle={() => updateDraft((prev) => ({ ...prev, autoPublishOnApproval: !prev.autoPublishOnApproval }))}
            accent="emerald"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {draft.completionMode === "quality_target" && (
          <label className="space-y-2">
            <span className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Trends To Explore</span>
            <input
              type="number"
              min={1}
              max={10}
              value={draft.maxTrendsToExplore}
              onChange={(event) => updateDraft((prev) => ({ ...prev, maxTrendsToExplore: Number(event.target.value || 1) }))}
              className="w-full rounded-2xl bg-zinc-900 border border-white/10 px-4 py-3 text-sm"
            />
            <p className="text-xs text-zinc-500">Fresh trend slots per wave while the run is still chasing the ready-image target.</p>
          </label>
        )}

        <label className="space-y-2">
          <span className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Keywords Per Trend</span>
          <input
            type="number"
            min={1}
            max={5}
            value={draft.maxKeywordsPerTrend}
            onChange={(event) => updateDraft((prev) => ({ ...prev, maxKeywordsPerTrend: Number(event.target.value || 1) }))}
            className="w-full rounded-2xl bg-zinc-900 border border-white/10 px-4 py-3 text-sm"
          />
        </label>

        <label className="space-y-2">
          <span className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Designs Per Keyword</span>
          <input
            type="number"
            min={1}
            max={10}
            value={draft.designsPerKeyword}
            onChange={(event) => updateDraft((prev) => ({ ...prev, designsPerKeyword: Number(event.target.value || 1) }))}
            className="w-full rounded-2xl bg-zinc-900 border border-white/10 px-4 py-3 text-sm"
          />
          <p className="text-xs text-zinc-500">How many top ideas automation may save and image from each keyword.</p>
        </label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <label className="space-y-2">
          <span className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Cooldown Seconds</span>
          <input
            type="number"
            min={0}
            max={60}
            value={draft.cooldownSeconds}
            onChange={(event) => updateDraft((prev) => ({ ...prev, cooldownSeconds: Number(event.target.value || 0) }))}
            className="w-full rounded-2xl bg-zinc-900 border border-white/10 px-4 py-3 text-sm"
          />
          <p className="text-xs text-zinc-500">
            Wait time between heavy Gemini steps. Higher values reduce provider spikes; lower values run faster but can hit overload more often.
          </p>
        </label>

        <label className="space-y-2">
          <span className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Daily Image Cap</span>
          <input
            type="number"
            min={1}
            max={500}
            value={draft.dailyImageCap}
            onChange={(event) => updateDraft((prev) => ({ ...prev, dailyImageCap: Number(event.target.value || 1) }))}
            className="w-full rounded-2xl bg-zinc-900 border border-white/10 px-4 py-3 text-sm"
          />
        </label>

        <ToggleCard
          title="Skip Recent Topics"
          description={draft.skipRecentTopics ? "On: avoids repeating recently automated trend topics." : "Off: allows repeated topics if you want volume over freshness."}
          checked={draft.skipRecentTopics}
          onToggle={() => updateDraft((prev) => ({ ...prev, skipRecentTopics: !prev.skipRecentTopics }))}
          accent="emerald"
        />

        <ToggleCard
          title="Stop On Thin Keywords"
          description={draft.stopOnThinKeywordBatch ? "On: stops exploring weak trend branches earlier." : "Off: keeps pushing weak branches for maximum coverage."}
          checked={draft.stopOnThinKeywordBatch}
          onToggle={() => updateDraft((prev) => ({ ...prev, stopOnThinKeywordBatch: !prev.stopOnThinKeywordBatch }))}
          accent="amber"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {selectedModeNeedsTrends && (
          <div className="rounded-2xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
            Selected-only mode is armed, but there are no Trends Scanner picks saved yet. Use a fresh or hybrid mode, or send trends from the Trends page first.
          </div>
        )}
        {!hasSeedTopic && (
          <div className="rounded-2xl border border-sky-500/20 bg-sky-500/10 px-4 py-3 text-sm text-sky-100">
            Seed topic is optional now. Leave it blank if you want automation to request a fresh general broad trend scan for the selected product.
          </div>
        )}
        {autoPublishNeedsAttention && (
          <div className="rounded-2xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
            Auto-publish is enabled, but there are no active Printify templates available right now. Approval can still work, but publish queueing will wait for active templates.
          </div>
        )}
        {draft.completionMode === "quality_target" && (
          <div className={`rounded-2xl border px-4 py-3 text-sm ${qualityTargetNeedsConfig ? "border-red-500/20 bg-red-500/10 text-red-200" : "border-sky-500/20 bg-sky-500/10 text-sky-100"}`}>
            {qualityTargetNeedsConfig
              ? "Quality-target mode requires both a ready image target and a max attempt cap before the run can start."
              : "Quality-target mode keeps generating replacements until the ready target is reached or the attempt / daily safety caps stop the run."}
          </div>
        )}
        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 px-4 py-3 text-sm text-zinc-400">
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold mb-1">Current Copy Direction</p>
          {deferredStatus.productProfile.copyGuidance}
        </div>
      </div>

      {deferredStatus.recentTopics.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 px-4 py-4">
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold mb-2">Recently Explored Topics</p>
          <div className="flex flex-wrap gap-2">
            {deferredStatus.recentTopics.map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => updateDraft((prev) => ({ ...prev, seedTopic: topic }))}
                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 transition"
              >
                {topic}
              </button>
            ))}
          </div>
        </div>
      )}

      {notice && (
        <div className={`rounded-2xl border px-4 py-3 text-sm ${notice.tone === "success" ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-100" : "border-sky-500/20 bg-sky-500/10 text-sky-100"}`}>
          {notice.message}
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}
    </>
  );
}
