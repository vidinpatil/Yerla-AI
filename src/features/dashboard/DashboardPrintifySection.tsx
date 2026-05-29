import { ExternalLink } from "lucide-react";
import { motion } from "motion/react";
import type { PrintifyConfigState, PrintifyJob } from "../../types";

type DashboardPrintifySectionProps = {
  printifyConfig: PrintifyConfigState | null;
  printifyJobs: PrintifyJob[];
  printifyJobSummary: {
    total: number;
    completed: number;
    pending: number;
    failed: number;
    templates: number;
  };
  recentPrintifyJobs: PrintifyJob[];
  onOpenPrintify: () => void;
};

export function DashboardPrintifySection({
  printifyConfig,
  printifyJobs,
  printifyJobSummary,
  recentPrintifyJobs,
  onOpenPrintify,
}: DashboardPrintifySectionProps) {
  return (
    <section className="glass rounded-3xl p-6 border-white/5">
      <div className="flex items-center justify-between mb-5">
        <h3 className="font-bold flex items-center gap-2">
          <ExternalLink size={18} className="text-blue-400" /> Printify Publishing
        </h3>
        <div
          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border ${
            printifyConfig?.connected
              ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
              : "bg-zinc-800 border-zinc-700 text-zinc-500"
          }`}
        >
          <div className={`w-1.5 h-1.5 rounded-full ${printifyConfig?.connected ? "bg-emerald-400 animate-pulse" : "bg-zinc-600"}`} />
          {printifyConfig?.connected
            ? `Connected - ${printifyConfig.shopName || `Shop ${printifyConfig.shopId}`}`
            : "Not Connected"}
        </div>
      </div>

      {!printifyConfig?.connected ? (
        <div className="flex items-center justify-between p-4 bg-zinc-800/50 rounded-2xl border border-zinc-700">
          <p className="text-sm text-zinc-400">Connect your Printify shop to start publishing designs automatically.</p>
          <motion.button
            onClick={onOpenPrintify}
            whileTap={{ scale: 0.94 }}
            whileHover={{ scale: 1.04 }}
            transition={{ type: "spring", stiffness: 500, damping: 30 }}
            className="px-4 py-2 bg-blue-500/15 hover:bg-blue-500/25 text-blue-400 border border-blue-500/20 rounded-xl text-xs font-bold transition-all"
          >
            Setup Printify
          </motion.button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-5 gap-3">
            {[
              { label: "Total Published", value: printifyJobSummary.total, color: "text-white" },
              { label: "Completed", value: printifyJobSummary.completed, color: "text-emerald-400" },
              { label: "In Progress", value: printifyJobSummary.pending, color: "text-yellow-400" },
              { label: "Failed", value: printifyJobSummary.failed, color: "text-red-400" },
              { label: "Templates", value: printifyJobSummary.templates, color: "text-blue-400" },
            ].map((stat) => (
              <div key={stat.label} className="bg-zinc-800/50 rounded-2xl p-4 text-center border border-zinc-700/50">
                <p className={`text-2xl font-black ${stat.color}`}>{stat.value}</p>
                <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider mt-1">{stat.label}</p>
              </div>
            ))}
          </div>

          {printifyJobs.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Recent Publish Jobs</p>
              {recentPrintifyJobs.map((job) => (
                <div key={job.id} className="flex items-center gap-3 p-3 bg-white/3 rounded-xl border border-white/5">
                  <div
                    className={`w-2 h-2 rounded-full flex-shrink-0 ${
                      job.status === "complete"
                        ? "bg-emerald-500"
                        : job.status === "error"
                          ? "bg-red-500"
                          : "bg-yellow-500 animate-pulse"
                    }`}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{job.idea || `Design #${job.design_id}`}</p>
                    <p className="text-[10px] text-zinc-500 truncate">{job.niche}</p>
                  </div>
                  <span
                    className={`text-[9px] font-bold px-2 py-0.5 rounded-full uppercase ${
                      job.status === "complete"
                        ? "bg-emerald-500/10 text-emerald-400"
                        : job.status === "error"
                          ? "bg-red-500/10 text-red-400"
                          : "bg-yellow-500/10 text-yellow-400"
                    }`}
                  >
                    {job.status}
                  </span>
                  {job.printify_product_id && (
                    <div className="flex gap-1">
                      {job.printify_product_id.split(",").map((id, index) => (
                        <a
                          key={id}
                          href={`https://printify.com/app/products/${id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-zinc-600 hover:text-blue-400 transition-colors"
                          title={`View Product ${index + 1} on Printify`}
                        >
                          <ExternalLink size={12} />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {printifyJobs.length > 4 && (
                <button onClick={onOpenPrintify} className="w-full text-center text-xs text-zinc-500 hover:text-zinc-300 py-2 transition-colors">
                  View all {printifyJobs.length} jobs in Printify tab
                </button>
              )}
            </div>
          )}

          {printifyJobs.length === 0 && (
            <p className="text-center text-zinc-600 text-sm py-4">No publish jobs yet. Approve a design and publish it to Printify.</p>
          )}
        </div>
      )}
    </section>
  );
}
