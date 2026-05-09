import { ExternalLink, FileText, LoaderCircle, RefreshCcw } from "lucide-react";
import type { PrintifyJob, PrintifyTemplateSeoResult } from "../../types";
import {
  groupTemplateResults,
  parseProductIds,
  parseStringList,
  parseTemplateResults,
  type PrintifyTemplateResultGroup,
} from "./publishHistoryHelpers";

type PublishHistorySectionProps = {
  printifyJobs: PrintifyJob[];
  expandedJobId: number | null;
  retryingJobIds: Set<number>;
  onRefreshJobs: () => void | Promise<void>;
  onToggleJobDetails: (jobId: number) => void;
  onRetryJob: (jobId: number) => void | Promise<void>;
};

type PublishHistoryJobCardProps = {
  job: PrintifyJob;
  isExpanded: boolean;
  isRetrying: boolean;
  onToggleJobDetails: (jobId: number) => void;
  onRetryJob: (jobId: number) => void | Promise<void>;
};

type PublishHistoryJobDetailsProps = {
  job: PrintifyJob;
  templateResults: PrintifyTemplateSeoResult[];
  templateResultGroups: PrintifyTemplateResultGroup[];
  bulletPoints: string[];
  productIds: string[];
};

function getPublishJobStatusLabel(status: string) {
  return status.replace(/_/g, " ");
}

function getPublishJobContainerClass(status: string) {
  if (status === "error") return "rounded-2xl border border-red-500/20 bg-red-500/5";
  if (status === "complete") return "rounded-2xl border border-emerald-500/20 bg-emerald-500/5";
  return "rounded-2xl border border-white/8 bg-white/3";
}

function getPublishJobIndicatorClass(status: string) {
  if (status === "error") return "w-2.5 h-2.5 rounded-full bg-red-400";
  if (status === "complete") return "w-2.5 h-2.5 rounded-full bg-emerald-400";
  return "w-2.5 h-2.5 rounded-full bg-yellow-400 animate-pulse";
}

function getTemplateResultClass(status: string) {
  return status === "success"
    ? "rounded-lg px-3 py-2 text-xs border bg-emerald-500/8 border-emerald-500/15 text-emerald-300"
    : "rounded-lg px-3 py-2 text-xs border bg-red-500/8 border-red-500/15 text-red-300";
}

function PublishHistoryJobDetails({
  job,
  templateResults,
  templateResultGroups,
  bulletPoints,
  productIds,
}: PublishHistoryJobDetailsProps) {
  return (
    <div className="px-4 pb-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="rounded-xl border border-white/8 bg-black/20 p-3 space-y-2">
        <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Job Summary</p>
        <p className="text-xs text-zinc-300">Status: <span className="font-bold">{getPublishJobStatusLabel(job.status)}</span></p>
        {Array.isArray(job.store_filter_ids) && job.store_filter_ids.length > 0 && (
          <p className="text-xs text-zinc-400">Scoped stores: {job.store_filter_ids.join(", ")}</p>
        )}
        {job.error_message && <p className="text-xs text-red-300">Error: {job.error_message}</p>}
        {templateResults.length > 0 ? (
          <p className="text-xs text-zinc-400">Template-specific SEO is the source of truth for this job.</p>
        ) : job.seo_title ? (
          <p className="text-xs text-zinc-300">SEO Title: {job.seo_title}</p>
        ) : null}
        {bulletPoints.length > 0 && (
          <p className="text-xs text-zinc-400">Bullets: {bulletPoints.slice(0, 2).join(" | ")}</p>
        )}
        {productIds.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {productIds.map((productId) => (
              <a
                key={productId}
                href={`https://printify.com/app/products/${productId}`}
                target="_blank"
                rel="noreferrer"
                className="text-[10px] font-bold text-blue-300 hover:text-blue-200 bg-blue-500/10 border border-blue-500/20 px-2 py-1 rounded-lg inline-flex items-center gap-1"
              >
                <ExternalLink size={11} /> Product {productId}
              </a>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-white/8 bg-black/20 p-3 space-y-2">
        <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Template SEO Results</p>
        {templateResults.length === 0 ? (
          <p className="text-xs text-zinc-500">No template-level details yet.</p>
        ) : (
          <div className="space-y-3">
            {templateResultGroups.map((group) => (
              <div key={`${job.id}-${group.key}`} className="rounded-lg border border-white/8 bg-black/20 p-2 space-y-2">
                <div className="flex flex-wrap items-center gap-2 px-1">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Store</p>
                  <span className="text-[10px] px-2 py-0.5 rounded-full border border-white/10 bg-white/5 text-zinc-200">
                    {group.storeName} / {group.marketplace}
                  </span>
                </div>
                <div className="space-y-2">
                  {group.results.map((result, index) => {
                    const templateTags = parseStringList(result.seo_tags);
                    return (
                      <div key={`${job.id}-${group.key}-${index}`} className={getTemplateResultClass(result.status)}>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold">{result.template_name || `Template ${result.template_id}`}</p>
                        </div>
                        {result.product_type && <p className="mt-1">Product type: {result.product_type}</p>}
                        {result.product_id && <p>Draft product: {result.product_id}</p>}
                        {result.seo_title && <p>SEO title: {result.seo_title}</p>}
                        {templateTags.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {templateTags.slice(0, 6).map((tag) => (
                              <span key={`${job.id}-${group.key}-${index}-${tag}`} className="text-[10px] px-2 py-0.5 rounded-full border border-white/10 bg-black/20 text-current/90">
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                        {result.error && <p className="mt-1">{result.error}</p>}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function PublishHistoryJobCard({
  job,
  isExpanded,
  isRetrying,
  onToggleJobDetails,
  onRetryJob,
}: PublishHistoryJobCardProps) {
  const templateResults = parseTemplateResults(job.template_results);
  const bulletPoints = parseStringList(job.seo_bullet_points);
  const productIds = parseProductIds(job.printify_product_id);
  const templateResultGroups = groupTemplateResults(templateResults);
  const isError = job.status === "error";

  return (
    <div className={getPublishJobContainerClass(job.status)}>
      <div className="flex items-center gap-4 px-4 py-3">
        <div className={getPublishJobIndicatorClass(job.status)} />
        <div className="flex-1 min-w-0">
          <p className="font-bold text-sm truncate">{job.idea}</p>
          <p className="text-[10px] text-zinc-500 truncate">
            Job #{job.id} / {job.niche || "No niche"} / {getPublishJobStatusLabel(job.status)}
          </p>
        </div>
        <button
          onClick={() => onToggleJobDetails(job.id)}
          className="px-3 py-1.5 bg-white/5 hover:bg-white/10 text-zinc-300 text-[10px] font-bold rounded-lg transition-all"
        >
          {isExpanded ? "Hide" : "Details"}
        </button>
        {isError && (
          <button
            onClick={() => void onRetryJob(job.id)}
            disabled={isRetrying}
            className="px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-300 text-[10px] font-bold rounded-lg transition-all flex items-center gap-1.5 disabled:opacity-50"
          >
            {isRetrying ? <LoaderCircle size={12} className="animate-spin" /> : <RefreshCcw size={12} />}
            Retry
          </button>
        )}
      </div>

      {isExpanded && (
        <PublishHistoryJobDetails
          job={job}
          templateResults={templateResults}
          templateResultGroups={templateResultGroups}
          bulletPoints={bulletPoints}
          productIds={productIds}
        />
      )}
    </div>
  );
}

export function PublishHistorySection({
  printifyJobs,
  expandedJobId,
  retryingJobIds,
  onRefreshJobs,
  onToggleJobDetails,
  onRetryJob,
}: PublishHistorySectionProps) {
  return (
    <div className="glass rounded-3xl overflow-hidden border border-white/5 spring-card">
      <div className="flex items-center justify-between px-6 py-4 border-b border-white/5 bg-white/3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-purple-500/15 rounded-xl flex items-center justify-center">
            <FileText className="text-purple-400" size={16} />
          </div>
          <div>
            <p className="font-bold text-sm">Publish History</p>
            <p className="text-[10px] text-zinc-500">Store-template SEO output and draft creation results</p>
          </div>
        </div>
        <button
          onClick={() => void onRefreshJobs()}
          className="px-3 py-2 bg-white/5 hover:bg-white/10 text-zinc-300 text-xs font-bold rounded-xl transition-all flex items-center gap-2"
        >
          <RefreshCcw size={13} /> Refresh Jobs
        </button>
      </div>

      <div className="p-4">
        {printifyJobs.length === 0 ? (
          <div className="py-10 text-center text-zinc-500 text-sm">
            No publish jobs yet. Use Gallery to queue a store-aware Printify draft.
          </div>
        ) : (
          <div className="space-y-2">
            {printifyJobs.slice(0, 12).map((job) => (
              <PublishHistoryJobCard
                key={job.id}
                job={job}
                isExpanded={expandedJobId === job.id}
                isRetrying={retryingJobIds.has(job.id)}
                onToggleJobDetails={onToggleJobDetails}
                onRetryJob={onRetryJob}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
