import { motion } from "motion/react";
import { GenerationConceptReview } from "../features/generation/GenerationConceptReview";
import { GenerationDesignGroups } from "../features/generation/GenerationDesignGroups";
import { GenerationPageHeader } from "../features/generation/GenerationPageHeader";
import { useGenerationPageController } from "../features/generation/useGenerationPageController";

export default function GenerationPage() {
  const controller = useGenerationPageController();

  return (
    <motion.div
      key="generation"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      <GenerationPageHeader controller={controller} />
      <GenerationConceptReview
        conceptSummary={controller.conceptSummary}
        pendingDesignCount={controller.generatedPendingDesigns.length}
      />
      <GenerationDesignGroups controller={controller} />
    </motion.div>
  );
}
