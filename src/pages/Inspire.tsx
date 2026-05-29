import { motion } from "motion/react";
import { Sparkles } from "lucide-react";
import { InspireAnalysisPanel } from "../features/inspire/InspireAnalysisPanel";
import { InspireIdeasGrid } from "../features/inspire/InspireIdeasGrid";
import { useInspirePageController } from "../features/inspire/useInspirePageController";
import { InspireUploadPanel } from "../features/inspire/InspireUploadPanel";
import { InspireSessionsHistory } from "../features/inspire/InspireSessionsHistory";

export default function InspirePage() {
  const { analysisPanelProps, ideasGridProps, showEmptyState, uploadPanelProps, sessionsHistoryProps } = useInspirePageController();

  return (
    <motion.div
      key="inspire"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6 max-w-6xl pb-20"
    >
      <div>
        <h2 className="text-2xl font-display font-bold flex items-center gap-2">
          <Sparkles className="text-purple-400" size={24} />
          Design Inspiration Lab
        </h2>
        <p className="text-zinc-500 text-sm mt-1">
          Upload a bestselling competitor design - AI analyzes its style, humor, and emotion - generates original
          copyright-free designs in the same spirit
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <InspireUploadPanel {...uploadPanelProps} />
        <InspireAnalysisPanel {...analysisPanelProps} />
      </div>

      <InspireIdeasGrid {...ideasGridProps} />

      <InspireSessionsHistory {...sessionsHistoryProps} />

      {showEmptyState && (
        <div className="text-center py-16 text-zinc-600">
          <Sparkles size={40} className="mx-auto mb-3 opacity-30" />
          <p className="font-bold text-zinc-500">Upload a competitor design to get started</p>
          <p className="text-sm mt-1">AI will analyze its style and generate original designs you can sell</p>
        </div>
      )}
    </motion.div>
  );
}
