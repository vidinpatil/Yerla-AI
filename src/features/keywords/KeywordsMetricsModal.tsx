import { AnimatePresence, motion } from "motion/react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

type KeywordsMetricsModalProps = {
  show: boolean;
  onClose: () => void;
};

export function KeywordsMetricsModal({ show, onClose }: KeywordsMetricsModalProps) {
  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {show && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/80 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            className="relative w-full max-w-xl glass rounded-3xl p-8 flex flex-col gap-6 overflow-y-auto max-h-[90vh]"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-display font-bold">Understanding the Metrics</h2>
              <motion.button
                onClick={onClose}
                whileTap={{ scale: 0.85, rotate: -10 }}
                whileHover={{ scale: 1.1 }}
                transition={{ type: "spring", stiffness: 600, damping: 18 }}
                className="p-2 text-zinc-500 hover:text-white transition-colors"
              >
                <X size={20} />
              </motion.button>
            </div>

            <div className="space-y-5">
              <div className="p-4 bg-white/3 border border-white/8 rounded-2xl space-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-lg font-black text-emerald-400">Opp Score</span>
                  <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Opportunity Score</span>
                </div>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  The overall verdict on how strong a keyword phrase is for POD apparel. It combines demand, low competition, and momentum into one quick read.
                </p>
                <div className="p-3 bg-black/30 rounded-xl font-mono text-xs text-emerald-400">
                  Opp Score = (Demand x 0.4) + (Low Competition x 0.4) + (Momentum x 0.2)
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-xs mt-1">
                  <div className="p-2 bg-emerald-500/10 rounded-lg">
                    <span className="font-bold text-emerald-400">75%+</span>
                    <p className="text-zinc-500 mt-0.5">Strong</p>
                  </div>
                  <div className="p-2 bg-yellow-500/10 rounded-lg">
                    <span className="font-bold text-yellow-400">55-74%</span>
                    <p className="text-zinc-500 mt-0.5">Decent</p>
                  </div>
                  <div className="p-2 bg-red-500/10 rounded-lg">
                    <span className="font-bold text-red-400">Below 55%</span>
                    <p className="text-zinc-500 mt-0.5">Weak</p>
                  </div>
                </div>
              </div>

              <div className="p-4 bg-white/3 border border-white/8 rounded-2xl space-y-2">
                <span className="text-lg font-black text-violet-300">Branch Sellability</span>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  This is the new branch-level score. It measures how good the specific buyer branch looks before idea generation, not just the parent trend overall.
                </p>
                <p className="text-xs text-zinc-500">
                  Higher branch sellability means the phrase has a clearer buyer, stronger angle, and better wearable design potential.
                </p>
              </div>

              <div className="p-4 bg-white/3 border border-white/8 rounded-2xl space-y-2">
                <span className="text-lg font-black text-white">Competition</span>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  Estimated by researching Amazon apparel competition for the phrase. Lower competition means it is easier to rank and stand out.
                </p>
              </div>

              <div className="p-4 bg-white/3 border border-white/8 rounded-2xl space-y-2">
                <span className="text-lg font-black text-white">Demand & Momentum</span>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  Demand estimates how many real buyers exist. Momentum estimates how active or rising the niche is right now.
                </p>
              </div>

              <div className="p-4 bg-white/3 border border-white/8 rounded-2xl space-y-2">
                <span className="text-lg font-black text-pink-400">Giftable</span>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  Giftable branches can perform better because people buy them for birthdays, holidays, and identity-driven gifting moments.
                </p>
              </div>

              <div className="p-4 bg-white/3 border border-white/8 rounded-2xl space-y-2">
                <span className="text-lg font-black text-amber-300">Exploratory</span>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  Exploratory branches are intentionally a bit less proven. They are still plausible, but they are included so you can test angles that are fresh without pretending they are the safest option.
                </p>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
