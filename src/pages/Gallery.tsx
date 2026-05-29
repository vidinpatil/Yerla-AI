import { motion } from "motion/react";
import { GalleryApprovedSummary } from "../features/gallery/GalleryApprovedSummary";
import { GalleryApprovedGrid } from "../features/gallery/GalleryApprovedGrid";
import { GalleryDetailModal } from "../features/gallery/GalleryDetailModal";
import { GalleryDeleteConfirmDialog } from "../features/gallery/GalleryDeleteConfirmDialog";
import { GalleryPublishedHistory } from "../features/gallery/GalleryPublishedHistory";
import { GalleryPublishPreflightModal } from "../features/gallery/GalleryPublishPreflightModal";
import { useGalleryPageController } from "../features/gallery/useGalleryPageController";

export default function GalleryPage() {
  const {
    approvedConceptSummary,
    detailModalProps,
    deleteConfirmProps,
    filteredDesigns,
    gridProps,
    publishModalProps,
    publishedHistoryProps,
  } = useGalleryPageController();

  return (
    <motion.div key="gallery" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6 h-full flex flex-col">
      <h2 className="text-2xl font-display font-bold">Approved Designs</h2>

      {filteredDesigns.length > 0 && (
        <GalleryApprovedSummary
          strong={approvedConceptSummary.strong}
          watch={approvedConceptSummary.watch}
          risk={approvedConceptSummary.risk}
        />
      )}

      {filteredDesigns.length === 0 ? (
        <div className="py-20 text-center space-y-4 bg-white/2 border border-dashed border-white/10 rounded-3xl">
          <p className="text-zinc-500">No approved designs yet. Approve some from the Generation tab.</p>
        </div>
      ) : (
        <GalleryApprovedGrid {...gridProps} />
      )}

      <GalleryPublishedHistory {...publishedHistoryProps} />
      <GalleryPublishPreflightModal {...publishModalProps} />
      <GalleryDetailModal {...detailModalProps} />
      <GalleryDeleteConfirmDialog {...deleteConfirmProps} />
    </motion.div>
  );
}
