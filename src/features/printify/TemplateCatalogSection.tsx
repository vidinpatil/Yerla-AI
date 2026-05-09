import { Database, LoaderCircle } from "lucide-react";
import type { PrintifyStore, PrintifyTemplate } from "../../types";

type TemplateCatalogSectionProps = {
  selectedStore: PrintifyStore | null;
  totalTemplateCount: number;
  visibleTemplates: PrintifyTemplate[];
  togglingTemplateIds: Set<number>;
  deletingTemplateId: number | null;
  onCreateTemplateDraft: () => void;
  onEditTemplate: (template: PrintifyTemplate) => void;
  onToggleTemplate: (template: PrintifyTemplate) => void | Promise<void>;
  onDeleteTemplate: (template: PrintifyTemplate) => void | Promise<void>;
};

function getTemplateCatalogSummaryText(
  selectedStore: PrintifyStore | null,
  visibleTemplateCount: number,
  totalTemplateCount: number,
) {
  return selectedStore
    ? `${visibleTemplateCount} template${visibleTemplateCount === 1 ? "" : "s"} for ${selectedStore.name}`
    : `${totalTemplateCount} total template${totalTemplateCount === 1 ? "" : "s"} across all stores`;
}

function getTemplateCatalogEmptyText(selectedStore: PrintifyStore | null) {
  return selectedStore
    ? "Create a template for this store to define product, provider, variants, and pricing."
    : "Select a store to create a store-scoped template.";
}

function getTemplateCardClass(template: PrintifyTemplate) {
  return `flex items-center gap-4 p-4 rounded-2xl border transition-all ${
    template.is_active
      ? "bg-emerald-500/5 border-emerald-500/15 hover:border-emerald-500/30"
      : "bg-white/3 border-white/5 hover:border-white/10 opacity-60"
  }`;
}

function getTemplateIndicatorClass(template: PrintifyTemplate) {
  return `w-3 h-3 rounded-full shrink-0 ${
    template.is_active ? "bg-emerald-500 shadow-lg shadow-emerald-500/50" : "bg-zinc-600"
  }`;
}

function getTemplateMarkupText(template: PrintifyTemplate) {
  if (template.price_markup.type === "margin") {
    return `${template.price_markup.value}% margin`;
  }
  if (template.price_markup.type === "profit") {
    return `+$${template.price_markup.value} profit`;
  }
  return `$${template.price_markup.value} retail`;
}

function getTemplatePreviewText(template: PrintifyTemplate) {
  return (template.mockup_ids || []).length > 0
    ? `${template.mockup_ids.length} preview refs`
    : "All/default previews";
}

function getTemplateToggleButtonClass(template: PrintifyTemplate) {
  return `flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[10px] font-bold transition-all duration-150 disabled:opacity-60 ${
    template.is_active
      ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400 hover:bg-red-500/10 hover:border-red-500/20 hover:text-red-400"
      : "bg-zinc-800/80 border-zinc-700 text-zinc-500 hover:bg-emerald-500/10 hover:border-emerald-500/20 hover:text-emerald-400"
  }`;
}

function getTemplateToggleIndicatorClass(template: PrintifyTemplate) {
  return `w-2 h-2 rounded-full transition-colors ${
    template.is_active ? "bg-emerald-400 shadow-sm shadow-emerald-500/50" : "bg-zinc-600"
  }`;
}

type TemplateCatalogEmptyStateProps = {
  selectedStore: PrintifyStore | null;
};

function TemplateCatalogEmptyState({ selectedStore }: TemplateCatalogEmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-zinc-500 gap-3">
      <div className="w-12 h-12 bg-white/5 rounded-2xl flex items-center justify-center">
        <Database size={20} className="text-zinc-600" />
      </div>
      <p className="font-bold text-sm">No templates yet</p>
      <p className="text-xs text-zinc-600 text-center max-w-xs">
        {getTemplateCatalogEmptyText(selectedStore)}
      </p>
    </div>
  );
}

type TemplateCatalogCardProps = {
  template: PrintifyTemplate;
  isToggling: boolean;
  deletingTemplateId: number | null;
  onEditTemplate: (template: PrintifyTemplate) => void;
  onToggleTemplate: (template: PrintifyTemplate) => void | Promise<void>;
  onDeleteTemplate: (template: PrintifyTemplate) => void | Promise<void>;
};

function TemplateCatalogCard({
  template,
  isToggling,
  deletingTemplateId,
  onEditTemplate,
  onToggleTemplate,
  onDeleteTemplate,
}: TemplateCatalogCardProps) {
  return (
    <div className={getTemplateCardClass(template)}>
      <div className={getTemplateIndicatorClass(template)} />
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-bold text-sm">{template.name}</p>
          {template.store_name && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-blue-500/20 bg-blue-500/10 text-blue-300">
              {template.store_name} / {template.marketplace || "generic"}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 mt-1">
          <span className="text-[10px] text-zinc-500">Blueprint <span className="text-zinc-300 font-bold">{template.blueprint_id}</span></span>
          <span className="text-[10px] text-zinc-500">Provider <span className="text-zinc-300 font-bold">{template.print_provider_id}</span></span>
          <span className="text-[10px] text-zinc-500"><span className="text-zinc-300 font-bold">{template.variant_ids.length || "All"}</span> variants</span>
          <span className="text-[10px] text-emerald-400 font-bold">{getTemplateMarkupText(template)}</span>
          <span className="text-[10px] text-zinc-500 uppercase tracking-tighter font-black">{template.placement || "front"}</span>
          <span className="text-[10px] text-zinc-500">{getTemplatePreviewText(template)}</span>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={() => void onToggleTemplate(template)}
          title={template.is_active ? "Click to deactivate" : "Click to activate"}
          disabled={isToggling}
          className={getTemplateToggleButtonClass(template)}
        >
          {isToggling ? (
            <>
              <LoaderCircle size={11} className="animate-spin" />
              Updating...
            </>
          ) : (
            <>
              <div className={getTemplateToggleIndicatorClass(template)} />
              {template.is_active ? "Active" : "Inactive"}
            </>
          )}
        </button>

        <button
          onClick={() => onEditTemplate(template)}
          className="px-3 py-1.5 bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white text-xs font-bold rounded-lg transition-all"
        >
          Edit
        </button>

        <button
          onClick={() => void onDeleteTemplate(template)}
          className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
            deletingTemplateId === template.id
              ? "bg-red-500 text-white animate-pulse"
              : "bg-red-500/10 hover:bg-red-500/20 text-red-400"
          }`}
        >
          {deletingTemplateId === template.id ? "Confirm Delete" : "Delete"}
        </button>
      </div>
    </div>
  );
}

export function TemplateCatalogSection({
  selectedStore,
  totalTemplateCount,
  visibleTemplates,
  togglingTemplateIds,
  deletingTemplateId,
  onCreateTemplateDraft,
  onEditTemplate,
  onToggleTemplate,
  onDeleteTemplate,
}: TemplateCatalogSectionProps) {
  return (
    <div className="glass rounded-3xl overflow-hidden border border-white/5 spring-card">
      <div className="flex items-center justify-between px-6 py-4 border-b border-white/5 bg-white/3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-blue-500/15 rounded-xl flex items-center justify-center">
            <Database className="text-blue-400" size={16} />
          </div>
          <div>
            <p className="font-bold text-sm">Product Templates</p>
            <p className="text-[10px] text-zinc-500">
              {getTemplateCatalogSummaryText(selectedStore, visibleTemplates.length, totalTemplateCount)}
            </p>
          </div>
        </div>
        <button
          onClick={onCreateTemplateDraft}
          disabled={!selectedStore}
          className="flex items-center gap-2 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 active:scale-95 disabled:opacity-50 text-zinc-950 font-bold text-xs rounded-xl transition-all shadow-lg shadow-emerald-500/20"
        >
          <span className="text-base font-black leading-none">+</span> New Template
        </button>
      </div>

      <div className="p-4">
        {visibleTemplates.length === 0 ? (
          <TemplateCatalogEmptyState selectedStore={selectedStore} />
        ) : (
          <div className="space-y-2">
            {visibleTemplates.map((template) => (
              <TemplateCatalogCard
                key={template.id}
                template={template}
                isToggling={togglingTemplateIds.has(template.id)}
                deletingTemplateId={deletingTemplateId}
                onEditTemplate={onEditTemplate}
                onToggleTemplate={onToggleTemplate}
                onDeleteTemplate={onDeleteTemplate}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
