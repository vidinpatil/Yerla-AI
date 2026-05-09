import { useState } from "react";
import { createPortal } from "react-dom";
import { FileText, LoaderCircle, Minimize2, RefreshCcw, Square, TriangleAlert, X } from "lucide-react";
import { RingTimer } from "../../components/RingTimer";
// Canonical list of ratios Gemini 2.5 Flash Image supports (production
// tier: 10 ratios, October 2025+). Pulling from constants keeps the picker
// in sync with the server-side sanitizer / pipeline.
import { ASPECT_RATIO_PICKER_ORDER } from "../../constants/aspectRatios";
import { GEMINI_IMAGE_MODEL_OPTIONS } from "../../constants/geminiModels";
import type { GenerationPageController } from "./useGenerationPageController";

const ASPECT_RATIO_OPTIONS = ASPECT_RATIO_PICKER_ORDER;

type GenerationPageHeaderProps = {
  controller: GenerationPageController;
};

export function GenerationPageHeader({ controller }: GenerationPageHeaderProps) {
  const {
    bulkImageGeneration,
    cancelGenerateAllImages,
    fireWithRing,
    generationAspectRatio,
    handleGenerateAllImages,
    loading,
    modeTimers,
    pendingGenerationDesigns,
    promptMode,
    imageModel,
    setGenerationAspectRatio,
    setPromptMode,
    setImageModel,
    speedMode,
  } = controller;

  const [showGenerateAllConfirm, setShowGenerateAllConfirm] = useState(false);
  const generateAllTimer = modeTimers.generateAllImages;
  const bulkActive = bulkImageGeneration.active;
  const bulkCancelling = bulkImageGeneration.active && bulkImageGeneration.cancelRequested;
  const pendingCount = pendingGenerationDesigns.length;
  const disableGenerateAll = !bulkActive && (loading || pendingCount === 0 || generateAllTimer > 0);

  const handleBulkButtonClick = () => {
    if (bulkActive) {
      cancelGenerateAllImages();
      return;
    }
    if (disableGenerateAll) return;
    setShowGenerateAllConfirm(true);
  };

  const confirmGenerateAll = () => {
    setShowGenerateAllConfirm(false);
    fireWithRing("generateAllImages", handleGenerateAllImages);
  };
  const generateAllConfirmModal = showGenerateAllConfirm && typeof document !== "undefined"
    ? createPortal(
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 px-4">
          <button
            type="button"
            className="absolute inset-0 cursor-default"
            aria-label="Close generate all confirmation"
            onClick={() => setShowGenerateAllConfirm(false)}
          />
          <div className="relative w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowGenerateAllConfirm(false)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200"
              aria-label="Close"
            >
              <X size={18} />
            </button>
            <div className="mb-4 flex items-center gap-3">
              <div className="rounded-xl bg-amber-500/15 p-2 text-amber-300">
                <TriangleAlert size={22} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-zinc-100">Generate all pending images?</h3>
                <p className="text-sm text-zinc-500">{pendingCount} pending design{pendingCount === 1 ? "" : "s"} will be processed.</p>
              </div>
            </div>
            <p className="mb-5 text-sm leading-6 text-zinc-400">
              You can cancel remaining images after it starts. Images already running will finish normally.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowGenerateAllConfirm(false)}
                className="rounded-xl border border-zinc-800 px-4 py-2 text-sm font-semibold text-zinc-300 hover:bg-zinc-900"
              >
                No
              </button>
              <button
                type="button"
                onClick={confirmGenerateAll}
                className="btn-primary px-4 py-2"
              >
                Yes, start
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )
    : null;

  return (
    <>
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-display font-bold">Design Generation</h2>
          <p className="text-zinc-500 text-sm">1 optimized image per slogan - click + for more variants on demand</p>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 bg-zinc-900/50 p-1 rounded-xl border border-zinc-800/50">
            <span className="text-[10px] font-bold text-zinc-500 px-2 uppercase tracking-wider">Model</span>
            {GEMINI_IMAGE_MODEL_OPTIONS.map((option) => (
              <button
                key={option.id}
                onClick={() => setImageModel(option.id)}
                className={`px-3 py-1.5 text-[10px] font-bold rounded-lg transition-all ${
                  imageModel === option.id
                    ? "bg-cyan-500 text-white shadow-md shadow-cyan-500/20"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
                title={option.label}
              >
                {option.shortLabel}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 bg-zinc-900/50 p-1 rounded-xl border border-zinc-800/50">
            <span className="text-[10px] font-bold text-zinc-500 px-2 uppercase tracking-wider">Prompt Mode</span>
            {[
              { mode: "full" as const, label: "Full", icon: FileText },
              { mode: "compact" as const, label: "Compact", icon: Minimize2 },
            ].map(({ mode, label, icon: Icon }) => (
              <button
                key={mode}
                onClick={() => setPromptMode(mode)}
                className={`px-3 py-1.5 text-[10px] font-bold rounded-lg transition-all inline-flex items-center gap-1.5 ${
                  promptMode === mode
                    ? "bg-emerald-500 text-white shadow-md shadow-emerald-500/20"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
                title={mode === "full" ? "Use the current full Gemini prompt" : "Use the shorter high-signal Gemini prompt"}
              >
                <Icon size={11} />
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 bg-zinc-900/50 p-1 rounded-xl border border-zinc-800/50">
            <span className="text-[10px] font-bold text-zinc-500 px-2 uppercase tracking-wider">Aspect Ratio</span>
            <div className="flex items-center gap-1">
              {ASPECT_RATIO_OPTIONS.map((ratio) => (
                <button
                  key={ratio}
                  onClick={() => setGenerationAspectRatio(ratio)}
                  className={`px-3 py-1.5 text-[10px] font-bold rounded-lg transition-all ${
                    generationAspectRatio === ratio
                      ? "bg-cyan-500 text-white shadow-md shadow-cyan-500/20"
                      : "text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={handleBulkButtonClick}
            disabled={disableGenerateAll}
            className={`flex items-center gap-2 ${
              bulkActive
                ? "px-4 py-2 rounded-xl bg-red-500 text-white font-semibold hover:bg-red-400"
                : "btn-primary"
            }`}
          >
            {bulkCancelling ? (
              <LoaderCircle className="animate-spin" size={18} />
            ) : bulkActive ? (
              <Square size={16} />
            ) : generateAllTimer > 0 ? (
              <RingTimer timerKey="generateAllImages" size={18} />
            ) : loading ? (
              <LoaderCircle className="animate-spin" size={18} />
            ) : (
              <RefreshCcw size={18} />
            )}
            {bulkCancelling
              ? "Cancelling..."
              : bulkActive
                ? "Cancel Remaining"
                : generateAllTimer > 0
                  ? `Cooldown ${generateAllTimer}s`
                  : speedMode === "batch"
                    ? "Queue All Pending"
                    : "Generate All Pending"}
          </button>
        </div>
      </div>

      {generateAllConfirmModal}
    </>
  );
}
