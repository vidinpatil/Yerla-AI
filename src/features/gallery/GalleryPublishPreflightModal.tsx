import React from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Eye, LoaderCircle, ShieldCheck, TriangleAlert } from 'lucide-react';

type GalleryPublishPreflightModalProps = {
  publishTarget: any;
  publishPreflight: any;
  loadingPreflight: boolean;
  confirmingPublish: boolean;
  selectedStoreIds: number[];
  selectedTemplateIds: number[];
  seoPreviewState?: Record<number, {
    loading: boolean;
    error?: string;
    preview?: any;
    draft?: {
      title: string;
      description: string;
      bulletPointsText: string;
      tagsText: string;
      dirty?: boolean;
    };
  }>;
  onToggleStore: (storeId: number) => void;
  onToggleTemplate: (templateId: number) => void;
  onResetSelection: () => void;
  onPreviewSeo?: (templateId: number) => Promise<void> | void;
  onSeoDraftChange?: (
    templateId: number,
    field: "title" | "description" | "bulletPointsText" | "tagsText",
    value: string,
  ) => void;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
};

type PublishPreflightTemplate = {
  id: number;
  name: string;
  storeId?: number | null;
  storeName?: string;
  marketplace?: string;
  blueprintId?: number;
  providerId?: number;
  variantCount?: number;
  mockupCount?: number;
  placement?: string;
  previewSourceSummary?: string;
  status: "ok" | "warn" | "error" | string;
  errors?: string[];
  warnings?: string[];
  alreadyPublished?: boolean;
  publishedProductId?: string;
  publishable?: boolean;
  pricePreview?: Array<{
    size?: string;
    cost?: number;
    price?: number;
    profit?: number;
    costSource?: string;
  }>;
};

type PublishPreflightStore = {
  id: number;
  name: string;
  marketplace: string;
};

export function GalleryPublishPreflightModal({
  publishTarget,
  publishPreflight,
  loadingPreflight,
  confirmingPublish,
  selectedStoreIds,
  selectedTemplateIds,
  seoPreviewState = {},
  onToggleStore,
  onToggleTemplate,
  onResetSelection,
  onPreviewSeo,
  onSeoDraftChange,
  onClose,
  onConfirm,
}: GalleryPublishPreflightModalProps) {
  if (!publishTarget) return null;
  if (typeof document === 'undefined') return null;

  const allTemplates: PublishPreflightTemplate[] = Array.isArray(publishPreflight?.templates) ? publishPreflight.templates : [];
  const availableStores = Array.from(
    new Map<number, PublishPreflightStore>(
      allTemplates
        .filter((template: any) => template.storeId)
        .map((template: any) => [
          Number(template.storeId),
          {
            id: Number(template.storeId),
            name: template.storeName || `Store ${template.storeId}`,
            marketplace: template.marketplace || "generic",
          },
        ])
    ).values()
  );
  const visibleTemplates = allTemplates.filter((template) => {
    const storeMatch = selectedStoreIds.length === 0 ? false : selectedStoreIds.includes(Number(template.storeId || 0));
    return storeMatch;
  });
  const selectedTemplates = visibleTemplates.filter((template) => {
    return selectedTemplateIds.includes(Number(template.id));
  });
  const filteredSummary = {
    activeTemplates: selectedTemplates.length,
    readyTemplates: selectedTemplates.filter((template) => template.status === "ok").length,
    warningTemplates: selectedTemplates.filter((template) => template.status === "warn").length,
    errorTemplates: selectedTemplates.filter((template) => template.status === "error").length,
  };
  const selectedPublishableTemplates = selectedTemplates.filter((template) => template.publishable !== false && template.status !== "error");
  const hasSelection = selectedStoreIds.length > 0 && selectedPublishableTemplates.length > 0;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={onClose}>
      <motion.div
        initial={{ scale: 0.96, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="glass max-w-4xl w-full max-h-[calc(100dvh-2rem)] overflow-hidden rounded-3xl border border-white/10 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h3 className="text-xl font-bold">Publish Preflight</h3>
            <p className="text-sm text-zinc-500 mt-1">{publishTarget.idea}</p>
          </div>
          <button onClick={onClose} className="px-3 py-2 bg-white/5 hover:bg-white/10 rounded-xl text-xs font-bold text-zinc-300">
            Close
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar p-6 space-y-4">
          {loadingPreflight ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-zinc-500">
              <LoaderCircle className="animate-spin text-emerald-400" size={28} />
              <p className="text-sm font-bold">Checking image, templates, pricing, and Printify connection...</p>
            </div>
          ) : publishPreflight && (
            <>
              <div className={`rounded-2xl border px-4 py-3 flex items-center gap-3 ${publishPreflight.ready ? 'bg-emerald-500/8 border-emerald-500/20' : 'bg-red-500/8 border-red-500/20'}`}>
                {publishPreflight.ready ? <ShieldCheck className="text-emerald-400" size={18} /> : <TriangleAlert className="text-red-400" size={18} />}
                <div>
                  <p className="font-bold text-sm">{publishPreflight.ready ? 'Ready to publish draft' : 'Fix the red items before publishing'}</p>
                  <p className="text-[11px] text-zinc-400">
                    {publishPreflight.safeMode
                      ? 'Safe mode is on, so publish jobs queue up and run one by one automatically.'
                      : 'Safe mode is off, so jobs can still queue, but queue protection is lighter.'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                {[
                  ['Selected templates', filteredSummary.activeTemplates],
                  ['Ready', filteredSummary.readyTemplates],
                  ['Warnings', filteredSummary.warningTemplates],
                  ['Errors', filteredSummary.errorTemplates],
                  ['Pending jobs', publishPreflight.summary.pendingJobs],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-2xl border border-white/8 bg-white/3 px-4 py-3">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">{label}</p>
                    <p className="text-xl font-bold mt-1">{value}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                {publishPreflight.checks.map((check: any) => (
                  <div key={check.key} className={`rounded-2xl border px-4 py-3 ${check.status === 'error' ? 'bg-red-500/8 border-red-500/15' : check.status === 'warn' ? 'bg-yellow-500/8 border-yellow-500/15' : 'bg-emerald-500/8 border-emerald-500/15'}`}>
                    <p className="text-xs font-bold">{check.label}</p>
                    <p className="text-xs text-zinc-300 mt-1">{check.message}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl border border-white/8 bg-white/3 p-4 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-sm">Selection Scope</p>
                    <p className="text-[11px] text-zinc-500">All active stores are selected by default. Narrow the publish job here if you only want certain stores or templates.</p>
                  </div>
                  <button
                    onClick={onResetSelection}
                    className="px-3 py-2 bg-white/5 hover:bg-white/10 rounded-xl text-[10px] font-bold text-zinc-300"
                  >
                    Reset to All
                  </button>
                </div>

                {availableStores.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Stores</p>
                    <div className="flex flex-wrap gap-2">
                      {availableStores.map((store) => {
                        const checked = selectedStoreIds.includes(store.id);
                        return (
                          <label
                            key={store.id}
                            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-all ${checked ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200" : "border-white/10 bg-white/5 text-zinc-300"}`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => onToggleStore(store.id)}
                              className="rounded border-zinc-600 bg-zinc-900"
                            />
                            <span className="font-bold">{store.name}</span>
                            <span className="text-zinc-500">{store.marketplace}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                {visibleTemplates.map((template: any) => {
                  const templateId = Number(template.id);
                  const selected = selectedTemplateIds.includes(templateId);
                  const disabled = template.publishable === false || template.status === "error";
                  const seoState = seoPreviewState[templateId];
                  const seoDraft = seoState?.draft;
                  return (
                  <div key={template.id} className="rounded-2xl border border-white/8 bg-white/3 overflow-hidden">
                    <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={selected}
                          disabled={disabled}
                          onChange={() => onToggleTemplate(templateId)}
                          className="mt-0.5 rounded border-zinc-600 bg-zinc-900"
                        />
                        <div>
                        <p className="font-bold text-sm">{template.name}</p>
                        <p className="text-[10px] text-zinc-500">
                          {template.storeName || `Store ${template.storeId || "?"}`} / {template.marketplace || "generic"} / Blueprint {template.blueprintId} / Provider {template.providerId} / {template.variantCount} variants / {template.mockupCount} preview refs / {template.placement}
                        </p>
                        {template.previewSourceSummary && template.previewSourceSummary !== 'none' && (
                          <p className="text-[10px] text-zinc-500 mt-1">
                            Preview source: {template.previewSourceSummary === 'catalog_only'
                              ? 'catalog views'
                              : template.previewSourceSummary === 'fallback_only'
                              ? 'blueprint fallback images'
                              : 'mixed'}
                          </p>
                        )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {template.alreadyPublished && (
                          <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider bg-blue-500/10 text-blue-300">
                            Published
                          </span>
                        )}
                        <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider ${
                          template.status === 'error' ? 'bg-red-500/10 text-red-300'
                          : template.status === 'warn' ? 'bg-yellow-500/10 text-yellow-300'
                          : 'bg-emerald-500/10 text-emerald-300'
                        }`}>
                          {template.status}
                        </span>
                      </div>
                    </div>

                    <div className="p-4 space-y-3">
                      {(template.errors || []).map((message: string, index: number) => (
                        <div key={`error-${index}`} className="rounded-xl border border-red-500/15 bg-red-500/8 px-3 py-2 text-xs text-red-300">
                          {message}
                        </div>
                      ))}
                      {(template.warnings || []).map((message: string, index: number) => (
                        <div key={`warn-${index}`} className="rounded-xl border border-yellow-500/15 bg-yellow-500/8 px-3 py-2 text-xs text-yellow-200">
                          {message}
                        </div>
                      ))}
                      {template.alreadyPublished && (
                        <div className="rounded-xl border border-blue-500/15 bg-blue-500/8 px-3 py-2 text-xs text-blue-200">
                          This template already has a successful Printify draft{template.publishedProductId ? ` (${template.publishedProductId})` : ""}. It will not be queued again.
                        </div>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => void onPreviewSeo?.(templateId)}
                          disabled={!onPreviewSeo || Boolean(seoState?.loading)}
                          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-zinc-300 hover:bg-white/10 disabled:opacity-50"
                        >
                          {seoState?.loading ? <LoaderCircle className="animate-spin" size={14} /> : <Eye size={14} />}
                          {seoState?.preview ? "Refresh SEO" : "Preview SEO"}
                        </button>
                      </div>

                      {seoState?.error && (
                        <div className="rounded-xl border border-red-500/15 bg-red-500/8 px-3 py-2 text-xs text-red-300">
                          {seoState.error}
                        </div>
                      )}

                      {seoDraft && (
                        <div className="rounded-xl border border-emerald-500/15 bg-emerald-500/5 p-3 space-y-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                              {seoDraft.dirty ? "Edited SEO Draft" : "SEO Draft"}
                            </p>
                            <span className="text-[10px] text-emerald-200">
                              This exact draft will be used for this template when queued.
                            </span>
                          </div>
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">SEO Title</p>
                              <span className="text-[10px] text-zinc-500">{seoDraft.title.length}/140</span>
                            </div>
                            <input
                              value={seoDraft.title}
                              onChange={(event) => onSeoDraftChange?.(templateId, "title", event.target.value)}
                              className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-emerald-400/50"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">Description</p>
                              <span className="text-[10px] text-zinc-500">{seoDraft.description.length}/10000</span>
                            </div>
                            <textarea
                              value={seoDraft.description}
                              onChange={(event) => onSeoDraftChange?.(templateId, "description", event.target.value)}
                              rows={4}
                              className="mt-1 w-full resize-y rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs leading-relaxed text-zinc-100 outline-none focus:border-emerald-400/50"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">Bullet Points</p>
                              <span className="text-[10px] text-zinc-500">
                                {seoDraft.bulletPointsText.split(/\n+/).filter((item) => item.trim()).length}/5
                              </span>
                            </div>
                            <textarea
                              value={seoDraft.bulletPointsText}
                              onChange={(event) => onSeoDraftChange?.(templateId, "bulletPointsText", event.target.value)}
                              rows={5}
                              placeholder="One bullet per line"
                              className="mt-1 w-full resize-y rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs leading-relaxed text-zinc-100 outline-none focus:border-emerald-400/50"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">Tags / Search Phrases</p>
                              <span className="text-[10px] text-zinc-500">
                                {seoDraft.tagsText.split(/[\n,;|]+/).filter((item) => item.trim()).length}
                                {template.marketplace === "etsy" ? "/13" : template.marketplace === "amazon" ? "/10" : "/10"}
                              </span>
                            </div>
                            <textarea
                              value={seoDraft.tagsText}
                              onChange={(event) => onSeoDraftChange?.(templateId, "tagsText", event.target.value)}
                              rows={3}
                              placeholder="Separate tags with commas or new lines"
                              className="mt-1 w-full resize-y rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs leading-relaxed text-zinc-100 outline-none focus:border-emerald-400/50"
                            />
                          </div>
                        </div>
                      )}

                      {template.pricePreview?.length > 0 && (
                        <div className="rounded-xl border border-white/8 overflow-hidden">
                          <div className="grid grid-cols-[72px_72px_72px_72px_1fr] gap-2 px-3 py-2 bg-black/20 text-[10px] uppercase tracking-widest text-zinc-500 font-bold">
                            <span>Size</span>
                            <span>Cost</span>
                            <span>Final</span>
                            <span>Profit</span>
                            <span>Source</span>
                          </div>
                          {template.pricePreview.map((row: any) => (
                            <div key={`${template.id}-${row.size}`} className="grid grid-cols-[72px_72px_72px_72px_1fr] gap-2 px-3 py-2 text-xs border-t border-white/5">
                              <span className="font-bold text-zinc-200">{row.size}</span>
                              <span>${(row.cost / 100).toFixed(2)}</span>
                              <span className="text-emerald-300">${(row.price / 100).toFixed(2)}</span>
                              <span className="text-blue-300">${(row.profit / 100).toFixed(2)}</span>
                              <span className="text-zinc-500">{row.costSource}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
                })}
                {visibleTemplates.length === 0 && (
                  <div className="rounded-2xl border border-red-500/20 bg-red-500/8 px-4 py-3 text-sm text-red-300">
                    Select at least one store with publishable templates to queue a publish job.
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <div className="shrink-0 px-6 py-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-xs text-zinc-500">This publish flow creates Printify drafts only. Printify still auto-generates product images, and no job is queued until you confirm here.</p>
          <button
            disabled={loadingPreflight || !publishPreflight?.ready || confirmingPublish || !hasSelection || selectedPublishableTemplates.length === 0}
            onClick={() => void onConfirm()}
            className="shrink-0 px-5 py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2"
          >
            {confirmingPublish ? <LoaderCircle className="animate-spin" size={16} /> : <ShieldCheck size={16} />}
            {publishPreflight?.safeMode ? 'Queue Draft Safely' : 'Queue Publish Draft'}
          </button>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}
