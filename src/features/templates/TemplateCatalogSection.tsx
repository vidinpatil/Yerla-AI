import React from 'react';
import { ChevronDown, LoaderCircle, RefreshCcw, Search } from 'lucide-react';

type TemplateCatalogSectionProps = {
  editingTemplate: any;
  setEditingTemplate: (value: any) => void;
  blueprintSearch: string;
  setBlueprintSearch: (value: string) => void;
  providerSearch: string;
  setProviderSearch: (value: string) => void;
  printifyBlueprints: any[];
  printifyProviders: any[];
  printifyMockups: any;
  loadingPrintify: any;
  loadingMockups: boolean;
  fetchPrintifyBlueprints: () => void;
  fetchPrintifyProviders: (blueprintId: string) => void;
  fetchPrintifyVariants: (blueprintId: string, providerId: string) => void;
  fetchPrintifyMockups: (blueprintId: string, providerId: string) => void;
};

export function TemplateCatalogSection({
  editingTemplate,
  setEditingTemplate,
  blueprintSearch,
  setBlueprintSearch,
  providerSearch,
  setProviderSearch,
  printifyBlueprints,
  printifyProviders,
  printifyMockups,
  loadingPrintify,
  loadingMockups,
  fetchPrintifyBlueprints,
  fetchPrintifyProviders,
  fetchPrintifyVariants,
  fetchPrintifyMockups,
}: TemplateCatalogSectionProps) {
  const previewImages = Array.isArray(printifyMockups?.images) ? printifyMockups.images : [];
  const hasBlueprintFallbackPreviews = previewImages.some((image: any) => image?.source === 'blueprint_image_fallback');
  const fallbackOnlyPreviews = previewImages.length > 0 && previewImages.every((image: any) => image?.source === 'blueprint_image_fallback');
  const selectedPreviewCount = Array.isArray(editingTemplate?.mockup_ids) ? editingTemplate.mockup_ids.length : 0;

  return (
    <>
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-full bg-emerald-500 text-zinc-950 flex items-center justify-center text-xs font-black">1</div>
            <span className="text-sm font-bold text-zinc-200">Select Product Type</span>
          </div>
          <button
            onClick={fetchPrintifyBlueprints}
            className="text-[10px] font-bold text-emerald-500 hover:text-emerald-400 uppercase tracking-wider flex items-center gap-1 transition-colors"
          >
            <RefreshCcw size={9} className={loadingPrintify.blueprints ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
          <input
            type="text"
            value={blueprintSearch}
            onChange={(e) => setBlueprintSearch(e.target.value)}
            placeholder="Search (e.g. T-shirt, Hoodie)..."
            className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl pl-9 pr-4 py-2.5 text-sm focus:outline-none focus:border-emerald-500 transition-all text-white"
          />
        </div>
        <div className="relative">
          <select
            value={editingTemplate.blueprint_id || 0}
            onChange={(e) => {
              const blueprintId = parseInt(e.target.value, 10);
              setEditingTemplate({
                ...editingTemplate,
                blueprint_id: blueprintId,
                print_provider_id: 0,
                variant_ids: [],
                mockup_ids: [],
              });
              if (blueprintId) fetchPrintifyProviders(String(blueprintId));
            }}
            className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500 appearance-none cursor-pointer text-white"
          >
            <option value={0}>
              {loadingPrintify.blueprints
                ? 'Loading blueprints...'
                : printifyBlueprints.length === 0
                  ? 'Click Refresh above to load'
                  : 'Choose a blueprint...'}
            </option>
            {printifyBlueprints
              .filter((blueprint) => blueprint.title?.toLowerCase().includes(blueprintSearch.toLowerCase()))
              .map((blueprint) => (
                <option key={blueprint.id} value={blueprint.id}>
                  [{blueprint.id}] {blueprint.title}
                </option>
              ))}
          </select>
          <ChevronDown size={14} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
        </div>
      </div>

      {!!editingTemplate.blueprint_id && (
        <div className="space-y-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 rounded-full bg-emerald-500 text-zinc-950 flex items-center justify-center text-xs font-black">2</div>
              <span className="text-sm font-bold text-zinc-200">Select Print Provider</span>
              {loadingPrintify.providers && <LoaderCircle size={14} className="animate-spin text-zinc-500 ml-1" />}
            </div>
            <div className="relative">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
              <input
                type="text"
                value={providerSearch}
                onChange={(e) => setProviderSearch(e.target.value)}
                placeholder="Search provider..."
                className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl pl-9 pr-4 py-2.5 text-sm focus:outline-none focus:border-emerald-500 transition-all text-white"
              />
            </div>
            <div className="relative">
              <select
                value={editingTemplate.print_provider_id || 0}
                onChange={(e) => {
                  const providerId = parseInt(e.target.value, 10);
                  setEditingTemplate({
                    ...editingTemplate,
                    print_provider_id: providerId,
                    variant_ids: [],
                    mockup_ids: [],
                  });
                  if (providerId && editingTemplate.blueprint_id) {
                    fetchPrintifyVariants(String(editingTemplate.blueprint_id), String(providerId));
                    fetchPrintifyMockups(String(editingTemplate.blueprint_id), String(providerId));
                  }
                }}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500 appearance-none cursor-pointer text-white"
              >
                <option value={0}>
                  {loadingPrintify.providers
                    ? 'Loading...'
                    : printifyProviders.length === 0
                      ? 'No providers found'
                      : 'Choose a provider...'}
                </option>
                {printifyProviders
                  .filter((provider) => provider.title?.toLowerCase().includes(providerSearch.toLowerCase()))
                  .map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      [{provider.id}] {provider.title}
                    </option>
                  ))}
              </select>
              <ChevronDown size={14} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
            </div>
          </div>

          {!!editingTemplate.print_provider_id && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Preview References</label>
                <div className="flex items-center gap-2">
                  {previewImages.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setEditingTemplate({
                          ...editingTemplate,
                          mockup_ids: previewImages.map((image: any) => String(image.id)),
                        })}
                        className="text-[10px] font-bold text-emerald-400 hover:text-emerald-300 uppercase tracking-wider transition-colors"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTemplate({
                          ...editingTemplate,
                          mockup_ids: [],
                        })}
                        className="text-[10px] font-bold text-zinc-500 hover:text-zinc-300 uppercase tracking-wider transition-colors"
                      >
                        Use Default
                      </button>
                    </>
                  )}
                  {loadingMockups && <LoaderCircle className="w-3 h-3 animate-spin text-emerald-500" />}
                </div>
              </div>
              <div className={`rounded-xl border px-3 py-2 text-[10px] leading-relaxed ${hasBlueprintFallbackPreviews ? 'border-yellow-500/20 bg-yellow-500/8 text-yellow-200' : 'border-blue-500/20 bg-blue-500/8 text-blue-100'}`}>
                {fallbackOnlyPreviews
                  ? 'Printify has no public mockup feed for this blueprint/provider, so Yerla is showing blueprint catalog images only. Printify will still auto-generate the actual product images after publish.'
                  : 'These preview views are local references inside Yerla. Printify auto-generates the final product images, so this selection does not sync back as an exact selected mockup set in Printify.'}
              </div>
              <p className="text-[10px] text-zinc-500">
                {selectedPreviewCount > 0
                  ? `${selectedPreviewCount} preview ref${selectedPreviewCount === 1 ? '' : 's'} pinned in Yerla.`
                  : 'No preview refs pinned. Yerla will use all available preview refs locally, and Printify will use its default generated product images.'}
              </p>
              <div className="bg-zinc-800/50 border border-zinc-700/50 rounded-xl p-4 max-h-48 overflow-y-auto space-y-2 custom-scrollbar">
                {previewImages.length > 0 ? (
                  previewImages.map((image: any) => {
                    const mockupId = String(image.id);
                    const isSelected = (editingTemplate.mockup_ids || []).includes(mockupId);
                    return (
                      <label
                        key={mockupId}
                        className="flex items-center gap-3 p-2 hover:bg-zinc-700/30 rounded-lg cursor-pointer transition-colors group"
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {
                            const current = editingTemplate.mockup_ids || [];
                            const next = isSelected ? current.filter((id: string) => id !== mockupId) : [...current, mockupId];
                            setEditingTemplate({ ...editingTemplate, mockup_ids: next });
                          }}
                          className="w-4 h-4 rounded border-zinc-600 text-emerald-500 focus:ring-emerald-500 bg-zinc-900"
                        />
                        <div className="flex items-center gap-3">
                          <img
                            src={image.src}
                            alt="Preview reference"
                            className="w-10 h-10 rounded bg-white object-contain border border-zinc-700"
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0">
                            <span className="block text-xs text-zinc-300 group-hover:text-white transition-colors">
                              {image.label || 'Preview view'}
                            </span>
                            <span className="block text-[10px] text-zinc-500 uppercase tracking-wider">
                              {image.position || 'front'}
                              {image.available_variant_count ? ` | ${image.available_variant_count} variants` : ''}
                              {image.source === 'blueprint_image_fallback' ? ' | catalog fallback' : ''}
                            </span>
                          </div>
                        </div>
                      </label>
                    );
                  })
                ) : (
                  <div className="text-center py-4">
                    <p className="text-[10px] text-zinc-500 italic">No preview references were found for this blueprint/provider.</p>
                  </div>
                )}
              </div>
              <p className="text-[10px] text-zinc-500">Use these for Yerla-side preview coverage only. Printify product images remain API-generated and read-only.</p>
            </div>
          )}
        </div>
      )}
    </>
  );
}
