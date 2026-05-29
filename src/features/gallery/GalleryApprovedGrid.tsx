import React from "react";
import { motion } from "motion/react";
import { CheckCircle, Download, ExternalLink, LoaderCircle, RefreshCcw } from "lucide-react";
import { RingTimer } from "../../components/RingTimer";
import type { Design, PrintifyConfigState, PrintifyJob } from "../../types";
import { getConceptPresentation } from "../../utils/marketUi";
import {
  getImageQualityPresentation,
  getPublishStepLabel,
  getPreviewSurfaceStyle,
  getThumbUrl,
  type GalleryPreviewSurfaceMode,
} from "./galleryHelpers";

function jobHasSuccessfulPrintifyDraft(job: PrintifyJob) {
  const templateResults = Array.isArray(job.template_results)
    ? job.template_results
    : (() => {
        try {
          const parsed = JSON.parse(String(job.template_results || "[]"));
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      })();

  if (templateResults.some((result: any) => String(result?.status || "") === "success" && String(result?.product_id || "").trim())) {
    return true;
  }

  return job.status === "complete" && Boolean(String(job.printify_product_id || "").trim());
}

type GalleryApprovedGridProps = {
  designs: Design[];
  printifyJobs: PrintifyJob[];
  publishingIds: Set<number>;
  printifyConfig: PrintifyConfigState | null;
  modeTimers: Record<string, number>;
  previewSurfaceModes: Record<number, GalleryPreviewSurfaceMode>;
  onSelectDesign: (design: Design) => void;
  onDownloadDesign: (design: Design) => void;
  onOpenPublishPreflight: (design: Design) => void;
};

export function GalleryApprovedGrid({
  designs,
  printifyJobs,
  publishingIds,
  printifyConfig,
  modeTimers,
  previewSurfaceModes,
  onSelectDesign,
  onDownloadDesign,
  onOpenPublishPreflight,
}: GalleryApprovedGridProps) {
  const [previewModes, setPreviewModes] = React.useState<Record<number, "thumb" | "raw" | "failed">>({});
  // Track which design images have finished decoding. Without this, the inline
  // `style={{ opacity: 0 }}` was being reapplied on every parent re-render —
  // SSE events refresh the gallery often, so each refresh re-faded every image
  // from 0 → 1, producing the visible "blink" the user reported. Driving
  // opacity from React state means once an image has loaded, opacity stays 1
  // across re-renders.
  const [loadedDesignIds, setLoadedDesignIds] = React.useState<Set<number>>(() => new Set());
  const markDesignLoaded = React.useCallback((designId: number) => {
    setLoadedDesignIds((prev) => {
      if (prev.has(designId)) return prev;
      const next = new Set(prev);
      next.add(designId);
      return next;
    });
  }, []);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {designs.map((design) => {
          const job = printifyJobs.find((item) => item.design_id === design.id);
          const isPublishedToPrintify = printifyJobs.some((item) => item.design_id === design.id && jobHasSuccessfulPrintifyDraft(item));
          const isPublishing = publishingIds.has(design.id);
          const designState = getConceptPresentation(Number(design.brief_score || 0), design.trademark_risk);
          const imageQuality = getImageQualityPresentation(design);
          const previewMode = previewModes[design.id] || "thumb";
          const thumbUrl = getThumbUrl(design.image_url);
          const previewSrc = previewMode === "raw" ? design.image_url || "" : thumbUrl;
          const timerKey = `publish_${design.id}`;
          const timerValue = modeTimers[timerKey] || 0;

          return (
            <div
              key={design.id}
              onClick={() => onSelectDesign(design)}
              className={`glass rounded-3xl overflow-hidden group flex flex-col cursor-pointer border transition-all hover:ring-2 ${designState.cardClass}`}
            >
              <div
                className="aspect-square relative flex-shrink-0 flex items-center justify-center"
                style={getPreviewSurfaceStyle(previewSurfaceModes[design.id] || "grey")}
              >
                {previewMode !== "failed" ? (
                  <img
                    src={previewSrc}
                    loading="lazy"
                    className="w-full h-full object-contain transition-opacity duration-300"
                    onLoad={() => markDesignLoaded(design.id)}
                    onError={() => {
                      setPreviewModes((prev) => ({
                        ...prev,
                        [design.id]: previewMode === "thumb" && design.image_url ? "raw" : "failed",
                      }));
                    }}
                    style={{ opacity: loadedDesignIds.has(design.id) ? 1 : 0 }}
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-center px-4">
                    <CheckCircle className="text-zinc-500" size={28} />
                    <span className="text-xs text-zinc-600">Preview unavailable</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4">
                  <button
                    onClick={(event) => {
                      event.stopPropagation();
                      onDownloadDesign(design);
                    }}
                    className="p-3 bg-white text-black rounded-full hover:scale-110 transition-transform"
                  >
                    <Download size={20} />
                  </button>
                </div>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <h4 className="font-bold truncate text-sm">{design.idea}</h4>
                  <p className="text-xs text-zinc-500 truncate mb-3">{design.niche}</p>
                  <div className="flex flex-wrap gap-1.5 mb-3">
                    <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${designState.chipClass}`}>
                      {designState.label}
                    </span>
                    {design.branch_family && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full border bg-violet-500/10 text-violet-300 border-violet-500/20">
                        {design.branch_family}
                      </span>
                    )}
                    {imageQuality && (
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${imageQuality.chipClass}`}>
                        {imageQuality.label}
                      </span>
                    )}
                  </div>
                  {imageQuality && <p className="text-[10px] text-zinc-400 leading-relaxed mb-3">{imageQuality.summary}</p>}
                </div>

                <div className="mt-auto" onClick={(event) => event.stopPropagation()}>
                  {(() => {
                    if (isPublishedToPrintify) {
                      return (
                        <div className="flex items-center gap-1.5 text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 p-2 rounded-lg">
                          <CheckCircle size={11} /> Published to Printify
                        </div>
                      );
                    }

                    if (job?.status === "error") {
                      return (
                        <motion.button
                          onClick={() => onOpenPublishPreflight(design)}
                          whileTap={{ scale: 0.94 }}
                          whileHover={{ scale: 1.02 }}
                          transition={{ type: "spring", stiffness: 500, damping: 30 }}
                          className="w-full py-1.5 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-400 text-[10px] font-bold rounded-lg transition-all flex items-center justify-center gap-1"
                        >
                          {timerValue > 0 ? (
                            <>
                              <RingTimer timerKey={timerKey} size={12} />
                              {timerValue}s
                            </>
                          ) : (
                            <>
                              <RefreshCcw size={10} /> Retry Publish
                            </>
                          )}
                        </motion.button>
                      );
                    }

                    if (isPublishing || (job && job.status !== "complete" && job.status !== "error")) {
                      return (
                        <div className="flex items-center gap-1.5 text-[10px] text-yellow-400 bg-yellow-500/10 border border-yellow-500/20 p-2 rounded-lg">
                          <LoaderCircle size={10} className="animate-spin" /> {getPublishStepLabel(job?.status || "")}
                        </div>
                      );
                    }

                    return (
                      <button
                        onClick={() => onOpenPublishPreflight(design)}
                        disabled={!printifyConfig?.connected}
                        className="w-full py-1.5 bg-emerald-500 hover:bg-emerald-400 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[10px] font-bold rounded-lg transition-all flex items-center justify-center gap-1 shadow-md shadow-emerald-500/20"
                      >
                        {timerValue > 0 ? (
                          <>
                            <RingTimer timerKey={timerKey} size={12} />
                            {timerValue}s
                          </>
                        ) : (
                          <>
                            <ExternalLink size={10} /> {printifyConfig?.connected ? "Publish to Printify" : "Setup Printify First"}
                          </>
                        )}
                      </button>
                    );
                  })()}

                  {design.exported_path && (
                    <div className="mt-2 flex items-center gap-1.5 text-[10px] text-zinc-500 bg-white/3 p-1.5 rounded-lg">
                      <CheckCircle size={10} /> Exported locally
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
