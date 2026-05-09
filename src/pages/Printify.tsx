import { motion } from "motion/react";
import { CheckCircle, TriangleAlert } from "lucide-react";
import { PublishHistorySection } from "../features/printify/PublishHistorySection";
import { StoreConnectionSection } from "../features/printify/StoreConnectionSection";
import { TemplateCatalogSection } from "../features/printify/TemplateCatalogSection";
import { usePrintifyPageController } from "../features/printify/usePrintifyPageController";

export default function PrintifyPage() {
  const {
    connected,
    publishHistorySectionProps,
    storeSectionProps,
    templateCatalogSectionProps,
  } = usePrintifyPageController();

  return (
    <motion.div key="printify" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-display font-bold">Printify Publisher</h2>
          <p className="text-zinc-400 mt-1">Store-aware SEO, template scoping, and safe multi-store draft publishing.</p>
        </div>
        <div
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold border ${
            connected
              ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
              : "bg-red-500/10 border-red-500/20 text-red-400"
          }`}
        >
          {connected ? (
            <>
              <CheckCircle size={15} /> Connected
            </>
          ) : (
            <>
              <TriangleAlert size={15} /> Not Connected
            </>
          )}
        </div>
      </header>

      <StoreConnectionSection {...storeSectionProps} />

      <TemplateCatalogSection {...templateCatalogSectionProps} />

      <PublishHistorySection {...publishHistorySectionProps} />
    </motion.div>
  );
}
