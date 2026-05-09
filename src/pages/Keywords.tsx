import { motion } from "motion/react";
import { KeywordsBatchReviewPanel } from "../features/keywords/KeywordsBatchReviewPanel";
import { KeywordsList } from "../features/keywords/KeywordsList";
import { KeywordsMetricsModal } from "../features/keywords/KeywordsMetricsModal";
import { KeywordsPageHeader } from "../features/keywords/KeywordsPageHeader";
import { useKeywordsPageController } from "../features/keywords/useKeywordsPageController";

export default function KeywordsPage() {
  const {
    closeHelpModal,
    generateIdeasForKeyword,
    keywordBatchAssessment,
    keywordBatchPresentation,
    modeTimers,
    openHelpModal,
    processingKeys,
    showHelpModal,
    sortedKeywords,
  } = useKeywordsPageController();

  return (
    <motion.div
      key="keywords"
      initial={{ opacity: 0, y: 24, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 380, damping: 28, mass: 0.8 }}
      className="space-y-5"
    >
      <KeywordsMetricsModal show={showHelpModal} onClose={closeHelpModal} />
      <KeywordsPageHeader onOpenHelp={openHelpModal} />
      <KeywordsBatchReviewPanel
        keywordBatchAssessment={keywordBatchAssessment}
        keywordBatchPresentation={keywordBatchPresentation}
      />
      <KeywordsList
        keywords={sortedKeywords}
        modeTimers={modeTimers}
        processingKeys={processingKeys}
        onGenerateIdeas={generateIdeasForKeyword}
      />
    </motion.div>
  );
}
