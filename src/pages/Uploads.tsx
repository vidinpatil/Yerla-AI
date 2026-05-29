import { motion } from "motion/react";
import { ManualDesignUploadSection } from "../features/generation/ManualDesignUploadSection";
import { useGenerationPageController } from "../features/generation/useGenerationPageController";

export default function UploadsPage() {
  const controller = useGenerationPageController();

  return (
    <motion.div
      key="uploads"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      <ManualDesignUploadSection controller={controller} />
    </motion.div>
  );
}
