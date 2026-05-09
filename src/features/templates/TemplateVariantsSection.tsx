import React from 'react';
import { Check, LoaderCircle, Search } from 'lucide-react';

type TemplateVariantsSectionProps = {
  editingTemplate: any;
  setEditingTemplate: (value: any) => void;
  printifyVariants: any[];
  variantSearch: string;
  setVariantSearch: (value: string) => void;
  loadingVariants: boolean;
  findCostInVariant: (variant: any) => number;
};

export function TemplateVariantsSection({
  editingTemplate,
  setEditingTemplate,
  printifyVariants,
  variantSearch,
  setVariantSearch,
  loadingVariants,
  findCostInVariant,
}: TemplateVariantsSectionProps) {
  if (!editingTemplate.blueprint_id || !editingTemplate.print_provider_id) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-full bg-emerald-500 text-zinc-950 flex items-center justify-center text-xs font-black">3</div>
          <span className="text-sm font-bold text-zinc-200">
            Select Variants
            <span className="ml-2 text-xs font-normal text-zinc-500">({(editingTemplate.variant_ids || []).length} selected)</span>
          </span>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => setEditingTemplate({ ...editingTemplate, variant_ids: printifyVariants.map((variant) => variant.id) })}
            className="text-[10px] font-bold text-emerald-500 hover:text-emerald-400 uppercase tracking-wider transition-colors"
          >
            Select All
          </button>
          <button
            onClick={() => setEditingTemplate({ ...editingTemplate, variant_ids: [] })}
            className="text-[10px] font-bold text-red-400 hover:text-red-300 uppercase tracking-wider transition-colors"
          >
            Clear
          </button>
        </div>
      </div>
      {loadingVariants ? (
        <div className="flex items-center justify-center py-10 gap-2 text-zinc-500 bg-zinc-800/30 rounded-2xl border border-zinc-800">
          <LoaderCircle size={16} className="animate-spin text-emerald-500" />
          <span className="text-sm">Fetching variants from Printify...</span>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" size={14} />
            <input
              type="text"
              placeholder="Search variants (color, size)..."
              value={variantSearch}
              onChange={(e) => setVariantSearch(e.target.value)}
              className="w-full bg-zinc-900/50 border border-zinc-800 rounded-xl pl-9 pr-4 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/50 transition-all"
            />
          </div>
          <div className="border border-zinc-800 rounded-2xl overflow-hidden max-h-[380px] overflow-y-auto custom-scrollbar">
            {Object.entries(
              printifyVariants
                .filter((variant: any) => {
                  if (!variantSearch) return true;
                  const search = variantSearch.toLowerCase();
                  return (
                    (variant.options?.color || '').toLowerCase().includes(search) ||
                    (variant.options?.size || '').toLowerCase().includes(search) ||
                    (variant.title || '').toLowerCase().includes(search)
                  );
                })
                .reduce((acc: Record<string, any[]>, variant: any) => {
                  const color = variant.options?.color || 'Default';
                  if (!acc[color]) acc[color] = [];
                  acc[color].push(variant);
                  return acc;
                }, {})
            ).map(([color, variants], index) => {
              const typedVariants = variants as any[];
              const allIds = typedVariants.map((variant) => variant.id);
              const selectedCount = typedVariants.filter((variant) => (editingTemplate.variant_ids || []).includes(variant.id)).length;
              const isAllSelected = selectedCount === typedVariants.length;
              const colorCode = typedVariants[0]?.options?.color_code || '#888';
              const cost = findCostInVariant(typedVariants[0]);

              return (
                <div key={color} className={`p-4 ${index > 0 ? 'border-t border-zinc-800/60' : ''} hover:bg-zinc-800/20 transition-colors`}>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="relative w-8 h-8 rounded-xl border-2 border-zinc-600 overflow-hidden shadow-lg shrink-0"
                        style={{ backgroundColor: colorCode }}
                      >
                        {isAllSelected && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                            <Check size={14} className="text-white" />
                          </div>
                        )}
                      </div>
                      <div>
                        <span className="text-xs font-bold text-zinc-200 uppercase tracking-wider">{color}</span>
                        {cost > 0 && <span className="ml-2 text-[9px] text-zinc-500 font-bold">from ${(cost / 100).toFixed(2)}</span>}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        const currentIds = editingTemplate.variant_ids || [];
                        setEditingTemplate({
                          ...editingTemplate,
                          variant_ids: isAllSelected
                            ? currentIds.filter((id: number) => !allIds.includes(id))
                            : [...currentIds.filter((id: number) => !allIds.includes(id)), ...allIds],
                        });
                      }}
                      className={`text-[9px] font-bold px-2.5 py-1 rounded-lg border transition-all ${
                        isAllSelected
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                          : 'bg-zinc-800 border-zinc-700 text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      {isAllSelected ? 'Deselect' : 'Select All'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {typedVariants.map((variant: any) => {
                      const size = variant.options?.size || variant.title?.split(' / ').pop() || variant.title;
                      const isSelected = (editingTemplate.variant_ids || []).includes(variant.id);
                      return (
                        <button
                          key={variant.id}
                          onClick={() => {
                            const ids = editingTemplate.variant_ids || [];
                            setEditingTemplate({
                              ...editingTemplate,
                              variant_ids: isSelected ? ids.filter((id: number) => id !== variant.id) : [...ids, variant.id],
                            });
                          }}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all border ${
                            isSelected
                              ? 'bg-emerald-500 border-emerald-400 text-zinc-950 shadow-md shadow-emerald-500/30'
                              : 'bg-zinc-800/60 border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                          }`}
                        >
                          {size}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
