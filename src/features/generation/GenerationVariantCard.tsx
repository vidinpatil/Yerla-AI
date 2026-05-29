import React from "react";
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  LoaderCircle,
  TriangleAlert,
  Paintbrush,
  ShieldAlert,
  WandSparkles,
  X,
} from "lucide-react";
import ManualUploadZone from "../../components/ManualUploadZone";
import { RingTimer } from "../../components/RingTimer";
import { styleNames } from "../../constants/styleGuide";
import type { Design } from "../../types";
import {
  getGenerationPreviewSurfaceStyle,
  getImageQualityPresentation,
  isManualUploadedDesign,
  getThumbUrl,
  type GenerationPreviewSurfaceMode,
} from "./generationPresentation";
import type { GenerationPageController } from "./useGenerationPageController";

type GenerationVariantCardProps = {
  controller: GenerationPageController;
  design: Design;
};

export function GenerationVariantCard({
  controller,
  design,
}: GenerationVariantCardProps) {
  const [showApproveWarning, setShowApproveWarning] = React.useState(false);
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);
  const {
    addToast,
    approvingIds,
    backgroundTasks,
    copyPrompt,
    fireWithRing,
    getSafeVariantStyle,
    handleApprove,
    isImageGenerationActive,
    openBackgroundEditorForDesign,
    handleGenerateImage,
    handleGenerateSaferVariant,
    handlePreviewError,
    handleReject,
    modeTimers,
    previewModes,
    previewSurfaceModes,
    processingIds,
    processingKeys,
    setDesignRefinement,
    setSafeVariantStyle,
    setPreviewSurfaceMode,
    speedMode,
  } = controller;

  const isProcessing = processingIds.has(design.id);
  const isImageGenerating = isImageGenerationActive(design);
  const isBatchQueued = design.status === "batch_queued";
  const activeTask = backgroundTasks.find((task) => task.id === `image-${design.id}`);
  const activeTaskLabel = activeTask?.message || "";
  const imageQuality = getImageQualityPresentation(design);
  const previewMode = previewModes[design.id] || "thumb";
  const previewSrc = previewMode === "raw" ? (design.image_url || "") : getThumbUrl(design.image_url);
  // Per-card loaded flag so re-renders don't flash the image. Reset whenever
  // the actual src URL changes (e.g. user regenerates the design, switches
  // thumb vs raw mode). Without this, the inline `style={{ opacity: 0 }}` was
  // being reapplied on every parent re-render, fading every preview from 0 → 1
  // on every state change — the visible "blink" the user reported.
  const [imageLoaded, setImageLoaded] = React.useState(false);
  React.useEffect(() => {
    setImageLoaded(false);
  }, [previewSrc]);
  const previewSurfaceMode = previewSurfaceModes[design.id] || "dark";
  const safeVariantStyle = getSafeVariantStyle(design) || styleNames[0];
  const backgroundEditorApplied = Boolean(Number(design.background_editor_applied || 0));
  const isManualUpload = isManualUploadedDesign(design);

  React.useEffect(() => {
    if (!isImageGenerating) {
      setElapsedSeconds(0);
      return;
    }
    setElapsedSeconds(0);
    const interval = window.setInterval(() => {
      setElapsedSeconds((value) => value + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isImageGenerating]);

  const triggerApprove = React.useCallback(() => {
    if (!backgroundEditorApplied) {
      setShowApproveWarning(true);
      return;
    }
    void handleApprove(design);
  }, [backgroundEditorApplied, design, handleApprove]);

  return (
    <div className="relative flex flex-col gap-2 shrink-0" style={{ width: "200px" }}>
      <div
        className="w-full rounded-xl border border-white/8 relative overflow-hidden flex items-center justify-center"
        style={{ ...getGenerationPreviewSurfaceStyle(previewSurfaceMode), height: "200px" }}
      >
        <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1 rounded-full border border-black/10 bg-black/35 p-1 backdrop-blur-sm">
          {([
            ["light", "bg-[#d9dde3] border-white/40"],
            ["grey", "bg-[#2b2f35] border-white/15"],
            ["dark", "bg-[#14151a] border-white/10"],
            ["white", "bg-white border-zinc-300"],
            ["black", "bg-black border-white/10"],
          ] as const).map(([mode, swatchClass]) => (
            <button
              key={mode}
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                setPreviewSurfaceMode(design.id, mode as GenerationPreviewSurfaceMode);
              }}
              className={`h-2.5 w-2.5 rounded-full border transition ${
                previewSurfaceMode === mode ? "ring-1 ring-white/80 ring-offset-1 ring-offset-black/40" : ""
              } ${swatchClass}`}
              title={`Preview on ${mode} surface`}
              aria-label={`Preview on ${mode} surface`}
            />
          ))}
        </div>
        {design.image_url && previewMode !== "failed" ? (
          <img
            src={previewSrc}
            loading="lazy"
            className="w-full h-full object-contain transition-opacity duration-300"
            onLoad={() => setImageLoaded(true)}
            onError={() => {
              handlePreviewError(design.id, previewMode, design.image_url);
            }}
            style={{ opacity: imageLoaded ? 1 : 0 }}
            referrerPolicy="no-referrer"
          />
        ) : design.image_url ? (
          <div className="flex flex-col items-center gap-2 text-center px-4">
            <ImageIcon className="text-zinc-500" size={36} />
            <span className="text-xs text-zinc-600">Preview unavailable</span>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <ImageIcon className={isBatchQueued ? "text-sky-500" : "text-zinc-700"} size={36} />
            <span className={`text-xs ${isBatchQueued ? "text-sky-300" : "text-zinc-600"}`}>
              {isBatchQueued ? "Queued remotely" : "No image"}
            </span>
          </div>
        )}

        {isImageGenerating && (
          <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-1.5">
            <LoaderCircle className="animate-spin text-emerald-400" size={32} />
            <span className="text-[11px] text-emerald-400 font-bold tracking-wider uppercase">Generating</span>
            <span className="text-[10px] text-zinc-300 tracking-wide">
              {activeTaskLabel || "Running"}{elapsedSeconds > 0 ? ` • ${elapsedSeconds}s` : ""}
            </span>
          </div>
        )}

        {!isImageGenerating && isBatchQueued && (
          <div className="absolute inset-0 bg-sky-950/70 flex flex-col items-center justify-center gap-2">
            <LoaderCircle className="animate-spin text-sky-300" size={30} />
            <span className="text-xs text-sky-200 font-bold tracking-wider uppercase">Batch Queued</span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <span
          className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/15 px-2 py-0.5 rounded-full uppercase tracking-wider truncate max-w-[100px]"
          title={design.style}
        >
          {design.style}
        </span>
        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase tracking-wider ${
            design.trademark_risk === "Low"
              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
              : design.trademark_risk === "Medium"
                ? "bg-orange-500/10 text-orange-400 border-orange-500/20"
                : "bg-red-500/10 text-red-400 border-red-500/20"
          }`}
        >
          AI Risk: {design.trademark_risk}
        </span>
        {imageQuality && (
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase tracking-wider ${imageQuality.chipClass}`}>
            {imageQuality.label}
          </span>
        )}
      </div>

      {imageQuality && (
        <p className="text-[10px] text-zinc-400 leading-relaxed">{imageQuality.summary}</p>
      )}

      {design.trademark_risk !== "Low" && (
        <div
          className={`rounded-xl border p-2.5 space-y-2 ${
            design.trademark_risk === "High"
              ? "bg-red-500/8 border-red-500/20"
              : "bg-orange-500/8 border-orange-500/20"
          }`}
        >
          <div className="flex items-start gap-2 text-[10px] leading-relaxed">
            <ShieldAlert
              size={13}
              className={design.trademark_risk === "High" ? "text-red-400 mt-0.5" : "text-orange-400 mt-0.5"}
            />
            <span className="text-zinc-300">
              This AI trademark/IP risk assessment flags this idea as {design.trademark_risk.toLowerCase()} risk. It is a helpful screen, not legal advice. You can keep it, or generate a safer similar wording while preserving the angle and visual style.
            </span>
          </div>

          <div className="flex gap-2">
            <select
              value={safeVariantStyle}
              onChange={(event) => setSafeVariantStyle(design.id, event.target.value)}
              className="flex-1 bg-zinc-900/80 border border-white/10 rounded-lg px-3 py-2 text-[11px] text-zinc-200 focus:outline-none focus:border-emerald-500/40"
            >
              {styleNames.map((styleName) => (
                <option key={styleName} value={styleName}>
                  {styleName}
                </option>
              ))}
            </select>

            <button
              onClick={() => handleGenerateSaferVariant(design, safeVariantStyle)}
              disabled={processingKeys.has(`safe-${design.id}`)}
              className="px-3 py-2 bg-white/8 hover:bg-white/15 border border-white/10 rounded-lg text-[11px] font-bold text-zinc-100 transition-all flex items-center gap-1.5 disabled:opacity-50"
            >
              {processingKeys.has(`safe-${design.id}`) ? <LoaderCircle className="animate-spin" size={12} /> : <WandSparkles size={12} />}
              Safer Similar
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        {design.image_url ? (
          <div className="flex flex-col gap-2">
            <button
              onClick={triggerApprove}
              disabled={approvingIds.has(design.id)}
              className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-80 disabled:cursor-wait text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-500/25"
            >
              {approvingIds.has(design.id) ? (
                <>
                  <LoaderCircle className="animate-spin" size={13} /> Approving...
                </>
              ) : (
                <>
                  <Check size={13} /> Approve
                </>
              )}
            </button>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                onClick={() => openBackgroundEditorForDesign(design)}
                disabled={isProcessing}
                title="Open Yerla Background Removal Tool"
                className="min-w-0 px-3 py-3 bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 border border-purple-500/25 rounded-xl transition-colors flex items-center justify-center"
              >
                {isProcessing ? <LoaderCircle className="animate-spin" size={13} /> : <Paintbrush size={15} />}
              </button>

              <a
                href={`/api/download?url=${encodeURIComponent(design.image_url)}&filename=preview_${design.id}.png`}
                className="min-w-0 px-3 py-2.5 bg-white/8 hover:bg-white/15 text-zinc-400 hover:text-white border border-white/10 rounded-xl transition-colors flex items-center justify-center"
              >
                <Download size={13} />
              </a>

              <button
                onClick={() => handleReject(design)}
                className="min-w-0 px-3 py-2.5 bg-red-500/10 hover:bg-red-500/25 text-red-400 border border-red-500/20 rounded-xl transition-colors flex items-center justify-center"
              >
                <X size={13} />
              </button>
            </div>

            {/*
              Persistent secondary tools — visible after the image lands so
              the user can still copy the prompt OR pick a different image
              without having to reject + regenerate. Mirrors the same two
              actions that exist in the no-image branch below; backend
              endpoint /api/designs/:id/upload-image already overwrites
              an existing image_url, so this is a UI-only addition.
            */}
            {design.prompt && !isManualUpload && (
              <button
                type="button"
                onClick={() => copyPrompt(design)}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[11px] font-bold text-zinc-100 transition hover:bg-white/10"
              >
                <Copy size={12} />
                Copy Final Prompt
              </button>
            )}

            {!isManualUpload && (
              <ManualUploadZone
                designId={design.id}
                compact
                replaceMode
                addToast={addToast}
              />
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {isBatchQueued ? (
              <div className="rounded-xl border border-sky-500/20 bg-sky-500/10 px-3 py-3 text-[11px] leading-relaxed text-sky-100">
                This design is already queued in batch mode. It will return here automatically when the remote image job finishes.
              </div>
            ) : (
              <>
                {design.prompt && !isManualUpload && (
                  <button
                    type="button"
                    onClick={() => copyPrompt(design)}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[11px] font-bold text-zinc-100 transition hover:bg-white/10"
                  >
                    <Copy size={12} />
                    Copy Final Prompt
                  </button>
                )}

                <ManualUploadZone designId={design.id} compact addToast={addToast} />

                <div className="relative group/refine">
                  <input
                    type="text"
                    value={design.refinement_text || ""}
                    onChange={(event) => setDesignRefinement(design.id, event.target.value)}
                    placeholder="Surgical tweak (e.g. 'make it more distressed')"
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-[10px] text-zinc-300 placeholder:text-zinc-600 focus:outline-none focus:border-cyan-500/40 transition-all"
                  />
                  <WandSparkles
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-600 group-focus-within/refine:text-cyan-400 transition-colors"
                    size={12}
                  />
                </div>

                <button
                  onClick={() => fireWithRing(`genImg_${design.id}`, () => handleGenerateImage(design))}
                  disabled={isImageGenerating}
                  className="flex-1 py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25"
                >
                  {modeTimers[`genImg_${design.id}`] > 0 ? (
                    <>
                      <RingTimer timerKey={`genImg_${design.id}`} size={16} />
                      {modeTimers[`genImg_${design.id}`]}s
                    </>
                  ) : isImageGenerating ? (
                    <>
                      <LoaderCircle className="animate-spin" size={14} />
                      Generating...
                    </>
                  ) : (
                    <>
                      <ImageIcon size={14} />
                      {speedMode === "batch" ? "Queue" : "Generate"}
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {showApproveWarning && (
        <div className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-black/78 p-3 backdrop-blur-sm">
          <div className="w-full rounded-2xl border border-amber-500/25 bg-[#181312] p-4 shadow-2xl">
            <div className="mb-3 flex items-start gap-2">
              <div className="mt-0.5 rounded-xl bg-amber-500/12 p-2 text-amber-300">
                <TriangleAlert size={16} />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber-300">Background Check</p>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-200">
                  You did not save this image through the manual background editor. Approve anyway?
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowApproveWarning(false);
                  void handleApprove(design);
                }}
                className="rounded-xl bg-emerald-500 px-3 py-2 text-[11px] font-bold text-white transition hover:bg-emerald-400"
              >
                Yes, Approve
              </button>
              <button
                type="button"
                onClick={() => setShowApproveWarning(false)}
                className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[11px] font-bold text-zinc-200 transition hover:bg-white/10"
              >
                No
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
