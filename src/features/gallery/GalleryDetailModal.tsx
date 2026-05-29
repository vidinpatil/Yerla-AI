import React from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Download, ExternalLink, ImageOff, LoaderCircle, Paintbrush, RefreshCcw, ShieldAlert, Trash2, WandSparkles } from 'lucide-react';
import { styleNames } from '../../constants/styleGuide';
import { getGalleryDetailImageState, getPreviewSurfaceStyle, type GalleryPreviewSurfaceMode } from './galleryHelpers';

type GalleryDetailModalProps = {
  selectedDesign: any;
  selectedDesignState: any;
  safeVariantStyle: string;
  setSafeVariantStyle: (value: string) => void;
  processingKeys: Set<string>;
  processingIds: Set<number>;
  publishingIds: Set<number>;
  printifyConfig: any;
  onClose: () => void;
  onDownload: () => void;
  onOpenBackgroundEditor: () => void;
  onOpenPublish: () => void;
  onGenerateSaferVariant: () => void;
  // Now opens the in-app GalleryDeleteConfirmDialog instead of immediately deleting.
  // The actual destructive call lives in confirmDeleteSelectedDesign and only fires
  // after the user clicks "Yes, Delete" inside the styled dialog.
  onDeleteDesign: () => void;
  isDeleting: boolean;
  previewSurfaceMode: GalleryPreviewSurfaceMode;
  onPreviewSurfaceModeChange: (mode: GalleryPreviewSurfaceMode) => void;
};

export function GalleryDetailModal({
  selectedDesign,
  selectedDesignState,
  safeVariantStyle,
  setSafeVariantStyle,
  processingKeys,
  processingIds,
  publishingIds,
  printifyConfig,
  onClose,
  onDownload,
  onOpenBackgroundEditor,
  onOpenPublish,
  onGenerateSaferVariant,
  onDeleteDesign,
  isDeleting,
  previewSurfaceMode,
  onPreviewSurfaceModeChange,
}: GalleryDetailModalProps) {
  if (!selectedDesign) return null;
  if (typeof document === 'undefined') return null;
  const [previewFailed, setPreviewFailed] = React.useState(false);
  React.useEffect(() => {
    setPreviewFailed(false);
  }, [selectedDesign.id, selectedDesign.image_url]);
  const imageState = getGalleryDetailImageState(selectedDesign, previewFailed);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={onClose}>
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="glass max-w-4xl w-full max-h-[90vh] overflow-hidden rounded-3xl flex flex-col md:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:w-1/2 p-8 flex items-center justify-center relative" style={getPreviewSurfaceStyle(previewSurfaceMode)}>
          <div className="absolute top-3 right-3 z-10 flex items-center gap-1 rounded-full border border-black/10 bg-black/40 p-1 backdrop-blur-sm">
            {([
              ["light", "L"],
              ["grey", "G"],
              ["dark", "D"],
              ["white", "W"],
              ["black", "B"],
            ] as const).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onPreviewSurfaceModeChange(mode)}
                className={`h-6 min-w-6 rounded-full px-1.5 text-[10px] font-bold transition ${
                  previewSurfaceMode === mode
                    ? "bg-white text-black"
                    : "text-zinc-200 hover:bg-white/10"
                }`}
                title={`Preview on ${mode} surface`}
              >
                {label}
              </button>
            ))}
          </div>
          {imageState.showImage ? (
            <img
              src={selectedDesign.image_url || ''}
              className="max-w-full max-h-full object-contain drop-shadow-2xl"
              referrerPolicy="no-referrer"
              onError={() => setPreviewFailed(true)}
            />
          ) : (
            <div className="max-w-md text-center px-6 py-10 rounded-3xl bg-white/70 border border-zinc-200 shadow-sm">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-zinc-900 text-white">
                <ImageOff size={24} />
              </div>
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-zinc-500 mb-3">{imageState.title}</p>
              <p className="text-sm leading-relaxed text-zinc-700">{imageState.detail}</p>
            </div>
          )}
        </div>
        <div className="md:w-1/2 p-8 flex flex-col">
          <div className="flex justify-between items-start mb-6">
            <div>
              <h3 className="text-2xl font-bold mb-1">{selectedDesign.idea}</h3>
              <p className="text-emerald-400 font-medium">{selectedDesign.niche}</p>
              {selectedDesignState && (
                <div className="flex flex-wrap gap-2 mt-2">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase tracking-wider ${selectedDesignState.chipClass}`}>
                    {selectedDesignState.label}
                  </span>
                  {selectedDesign.branch_family && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-violet-500/10 text-violet-300 border-violet-500/20 tracking-wider">
                      {selectedDesign.branch_family}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onDeleteDesign}
                disabled={isDeleting}
                title="Delete this design from your gallery (also removes the image file and any local publish history)"
                aria-label="Delete design"
                className="p-2 rounded-full transition-colors text-zinc-400 hover:text-red-300 hover:bg-red-500/10 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isDeleting ? <LoaderCircle size={18} className="animate-spin" /> : <Trash2 size={18} />}
              </button>
              <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full transition-colors" aria-label="Close">
                <RefreshCcw size={20} className="rotate-45" />
              </button>
            </div>
          </div>

          <div className="space-y-4 flex-1 overflow-y-auto pr-2 custom-scrollbar">
            <div className="p-4 bg-white/5 rounded-2xl border border-white/10">
              <p className="text-xs text-zinc-500 font-bold uppercase tracking-widest mb-2">Creative Direction</p>
              <p className="text-sm leading-relaxed">{selectedDesign.creative_direction || 'No direction provided.'}</p>
            </div>
            <div className="p-4 bg-white/5 rounded-2xl border border-white/10">
              <p className="text-xs text-zinc-500 font-bold uppercase tracking-widest mb-2">Style Reason</p>
              <p className="text-sm leading-relaxed">{selectedDesign.style_reason || 'No style reason provided.'}</p>
            </div>
            {(selectedDesign.branch_family || selectedDesign.buyer_hook || Number(selectedDesign.brief_score || 0) > 0) && (
              <div className={`p-4 rounded-2xl border ${selectedDesignState?.panelClass || 'bg-violet-500/5 border-violet-500/15'}`}>
                <div className="flex items-center justify-between gap-3 mb-2">
                  <p className="text-xs text-zinc-200 font-bold uppercase tracking-widest">Why This Could Sell</p>
                  {Number(selectedDesign.brief_score || 0) > 0 && (
                    <span className="text-xs font-bold text-zinc-200">
                      {Math.round(((selectedDesign.brief_score > 1 ? selectedDesign.brief_score / 100 : selectedDesign.brief_score) || 0) * 100)}%
                    </span>
                  )}
                </div>
                {selectedDesignState && (
                  <p className="text-sm leading-relaxed text-zinc-500 mb-2">{selectedDesignState.summary}</p>
                )}
                {selectedDesign.branch_family && <p className="text-sm text-violet-200 font-semibold mb-1">{selectedDesign.branch_family}</p>}
                {selectedDesign.buyer_hook && <p className="text-sm leading-relaxed text-zinc-300">{selectedDesign.buyer_hook}</p>}
              </div>
            )}
            {selectedDesign.image_quality_state && (
              <div className={`p-4 rounded-2xl border ${
                selectedDesign.image_quality_state === 'ready'
                  ? 'bg-cyan-500/8 border-cyan-500/20'
                  : selectedDesign.image_quality_state === 'weak_review'
                    ? 'bg-amber-500/8 border-amber-500/20'
                    : 'bg-red-500/8 border-red-500/20'
              }`}>
                <div className="flex items-center justify-between gap-3 mb-2">
                  <p className="text-xs text-zinc-200 font-bold uppercase tracking-widest">Image Quality Review</p>
                  {typeof selectedDesign.image_quality_score === 'number' && (
                    <span className="text-xs font-bold text-zinc-200">
                      {Math.round(selectedDesign.image_quality_score * 100)}%
                    </span>
                  )}
                </div>
                <p className="text-sm leading-relaxed text-zinc-300 mb-2">
                  {selectedDesign.image_quality_state === 'ready'
                    ? 'This image passed the current merch quality gate.'
                    : selectedDesign.image_quality_state === 'weak_review'
                      ? 'This image was kept, but it is still flagged for manual visual review before publish.'
                      : 'This image failed the merch quality gate and should be regenerated before publishing.'}
                </p>
                {selectedDesign.image_quality_review?.reasons?.length > 0 && (
                  <div className="space-y-1">
                    {selectedDesign.image_quality_review.reasons.slice(0, 3).map((reason: string, index: number) => (
                      <p key={`${selectedDesign.id}-quality-${index}`} className="text-sm leading-relaxed text-zinc-400">- {reason}</p>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div className="p-4 bg-white/5 rounded-2xl border border-white/10">
                <p className="text-xs text-zinc-500 font-bold uppercase tracking-widest mb-1">Originality</p>
                <p className="text-lg font-bold">{(selectedDesign.originality_score * 100).toFixed(0)}%</p>
              </div>
              <div className="p-4 bg-white/5 rounded-2xl border border-white/10">
                <p className="text-xs text-zinc-500 font-bold uppercase tracking-widest mb-1">AI IP Risk Assessment</p>
                <p className={`text-lg font-bold ${selectedDesign.trademark_risk === 'Low' ? 'text-emerald-400' : 'text-orange-400'}`}>
                  {selectedDesign.trademark_risk}
                </p>
              </div>
            </div>
            {selectedDesign.trademark_risk !== 'Low' && (
              <div className={`p-4 rounded-2xl border space-y-3 ${selectedDesign.trademark_risk === 'High' ? 'bg-red-500/8 border-red-500/20' : 'bg-orange-500/8 border-orange-500/20'}`}>
                <div className="flex items-start gap-2">
                  <ShieldAlert size={16} className={selectedDesign.trademark_risk === 'High' ? 'text-red-400 mt-0.5' : 'text-orange-400 mt-0.5'} />
                  <p className="text-sm text-zinc-300 leading-relaxed">
                    This approved design is still flagged as {selectedDesign.trademark_risk.toLowerCase()} risk by the AI trademark/IP screen. It is helpful guidance, not legal advice. You can create a safer similar text variant and keep the same general style.
                  </p>
                </div>
                <div className="flex gap-2">
                  <select
                    value={safeVariantStyle || selectedDesign.style || styleNames[0]}
                    onChange={(e) => setSafeVariantStyle(e.target.value)}
                    className="flex-1 bg-zinc-900/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-emerald-500/40"
                  >
                    {styleNames.map((styleName) => (
                      <option key={styleName} value={styleName}>{styleName}</option>
                    ))}
                  </select>
                  <button
                    onClick={onGenerateSaferVariant}
                    disabled={processingKeys.has(`safe-${selectedDesign.id}`)}
                    className="px-4 py-2 bg-white/8 hover:bg-white/15 border border-white/10 rounded-xl text-sm font-bold text-zinc-100 transition-all flex items-center gap-2 disabled:opacity-50"
                  >
                    {processingKeys.has(`safe-${selectedDesign.id}`) ? <LoaderCircle className="animate-spin" size={14} /> : <WandSparkles size={14} />}
                    Safer Similar
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="mt-8 pt-6 border-t border-white/10 flex gap-3">
            <button
              onClick={onDownload}
              disabled={!imageState.canDownload}
              className="flex-1 py-3 bg-white text-black font-bold rounded-xl hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
            >
              <Download size={18} /> Download PNG
            </button>
            <button
              onClick={onOpenBackgroundEditor}
              disabled={processingIds.has(selectedDesign.id) || !imageState.canOpenBackgroundEditor}
              className="px-4 py-3 bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 font-bold rounded-xl border border-purple-500/25 transition-colors flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
              title="Open Yerla Background Removal Tool"
            >
              {processingIds.has(selectedDesign.id) ? <LoaderCircle className="animate-spin" size={18} /> : <Paintbrush size={18} />}
              Yerla Background Removal Tool
            </button>
            <button
              onClick={onOpenPublish}
              disabled={!printifyConfig?.connected || publishingIds.has(selectedDesign.id) || !imageState.canPublish}
              className="flex-1 py-3 bg-emerald-500 text-white font-bold rounded-xl hover:bg-emerald-400 disabled:opacity-40 transition-colors flex items-center justify-center gap-2"
            >
              {publishingIds.has(selectedDesign.id) ? <LoaderCircle className="animate-spin" size={18} /> : <ExternalLink size={18} />}
              {publishingIds.has(selectedDesign.id) ? 'Queueing...' : printifyConfig?.connected ? 'Push to Printify' : 'Connect Printify'}
            </button>
          </div>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}
