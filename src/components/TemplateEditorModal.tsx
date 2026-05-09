import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { useStore } from '../store/useStore';
import { fetchWithRetry } from '../utils/fetchWithRetry';
import { safeJsonParse } from '../utils/safeJsonParse';
import { calculateVariantPrice, resolveTemplateCost } from '../../services/printifyPricing.ts';
import { TemplateEditorHeader } from '../features/templates/TemplateEditorHeader';
import { TemplatePlacementSection } from '../features/templates/TemplatePlacementSection';
import { TemplateCatalogSection } from '../features/templates/TemplateCatalogSection';
import { TemplateVariantsSection } from '../features/templates/TemplateVariantsSection';
import { TemplatePricingSection } from '../features/templates/TemplatePricingSection';

export function TemplateEditorModal() {
  const {
    editingTemplate,
    setEditingTemplate,
    incrementActiveModals,
    decrementActiveModals,
    printifyBlueprints,
    fetchPrintifyBlueprints,
    printifyProviders,
    fetchPrintifyProviders,
    printifyVariants,
    fetchPrintifyVariants,
    fetchPrintifyMockups,
    printifyPrintAreas,
    printifyMockups,
    loadingPrintify,
    loadingMockups,
    fetchPrintifyData,
    selectedPrintifyStoreId,
    printifyConfig,
    addToast
  } = useStore();

  const [blueprintSearch, setBlueprintSearch] = useState('');
  const [providerSearch, setProviderSearch] = useState('');
  const [variantSearch, setVariantSearch] = useState('');
  const [settingsHistory, setSettingsHistory] = useState<Array<{ x: number; y: number; scale: number }>>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const sanitizeNumber = (value: string, fallback: number, min: number, max: number) => {
    const parsed = parseFloat(value);
    if (Number.isNaN(parsed)) return fallback;
    return Math.max(min, Math.min(max, parsed));
  };
  const normalizeDesignSettings = (settings: any) => ({
    x: Number.isFinite(Number(settings?.x)) ? Math.max(0, Math.min(1, Number(settings.x))) : 0.5,
    y: Number.isFinite(Number(settings?.y)) ? Math.max(0, Math.min(1, Number(settings.y))) : 0.5,
    scale: Number.isFinite(Number(settings?.scale)) ? Math.max(0.1, Math.min(2, Number(settings.scale))) : 1,
  });

  useEffect(() => {
    if (editingTemplate) {
      incrementActiveModals();
      return () => decrementActiveModals();
    }
  }, [editingTemplate, incrementActiveModals, decrementActiveModals]);

  useEffect(() => {
    if (editingTemplate && printifyVariants.length > 0) {
      const costs = printifyVariants
        .map((v: any) => findCostInVariant(v))
        .filter((c: number) => c > 0);
      
      if (costs.length > 0) {
        const minCost = Math.min(...costs);
        // Only update if current base_cost is 1500 (default) or 0
        if (!editingTemplate.base_cost || editingTemplate.base_cost === 1500) {
          setEditingTemplate(prev => prev ? ({ ...prev, base_cost: minCost }) : prev);
        }
      }
    }
  }, [editingTemplate, printifyVariants, setEditingTemplate]);

  useEffect(() => {
    if (!editingTemplate) {
      setSettingsHistory([]);
      setHistoryIndex(-1);
      return;
    }

    const initialSettings = normalizeDesignSettings(editingTemplate.design_settings);
    setSettingsHistory([initialSettings]);
    setHistoryIndex(0);
  }, [Boolean(editingTemplate), editingTemplate?.id]);

  if (!editingTemplate) return null;
  const selectedStore = printifyConfig?.stores?.find((store) => store.id === selectedPrintifyStoreId) || null;

  const pushHistory = (nextSettings: { x: number; y: number; scale: number }) => {
    const baseline = historyIndex >= 0 ? settingsHistory.slice(0, historyIndex + 1) : [];
    const last = baseline[baseline.length - 1];
    if (last && JSON.stringify(last) === JSON.stringify(nextSettings)) return;

    const nextHistory = [...baseline, nextSettings];
    if (nextHistory.length > 50) {
      nextHistory.shift();
    }

    setSettingsHistory(nextHistory);
    setHistoryIndex(nextHistory.length - 1);
  };

  const applyDesignSettings = (settings: any, options?: { recordHistory?: boolean }) => {
    const normalized = normalizeDesignSettings(settings);
    if (options?.recordHistory !== false) {
      pushHistory(normalized);
    }
    setEditingTemplate(prev => prev ? ({ ...prev, design_settings: normalized }) : prev);
  };

  const undoPlacement = () => {
    if (historyIndex <= 0) return;
    const nextIndex = historyIndex - 1;
    setHistoryIndex(nextIndex);
    applyDesignSettings(settingsHistory[nextIndex], { recordHistory: false });
  };

  const redoPlacement = () => {
    if (historyIndex >= settingsHistory.length - 1) return;
    const nextIndex = historyIndex + 1;
    setHistoryIndex(nextIndex);
    applyDesignSettings(settingsHistory[nextIndex], { recordHistory: false });
  };

  const handleSave = async () => {
    if (!editingTemplate.name?.trim()) { addToast('Please enter a template name', 'info'); return; }
    if (!selectedPrintifyStoreId) { addToast('Please select a Printify store first', 'info'); return; }
    if (!editingTemplate.blueprint_id) { addToast('Please select a product type (blueprint)', 'info'); return; }
    if (!editingTemplate.print_provider_id) { addToast('Please select a print provider', 'info'); return; }
    
    const payload = {
      store_id: selectedPrintifyStoreId,
      name: editingTemplate.name,
      blueprint_id: editingTemplate.blueprint_id,
      print_provider_id: editingTemplate.print_provider_id,
      variant_ids: editingTemplate.variant_ids || [],
      price_markup: editingTemplate.price_markup || { type: 'margin', value: 40 },
      design_settings: editingTemplate.design_settings || {},
      placement: editingTemplate.placement || 'front',
      placement_preset: editingTemplate.placement_preset || 'large_front',
      manual_costs: JSON.stringify(editingTemplate.manual_costs || {}),
      mockup_ids: editingTemplate.mockup_ids || [],
      aspect_ratio: editingTemplate.aspect_ratio || '1:1',
      base_cost: editingTemplate.base_cost || 1500,
      is_active: editingTemplate.is_active !== false
    };
    
    const method = editingTemplate.id ? 'PUT' : 'POST';
    const url = editingTemplate.id ? `/api/printify/templates/${editingTemplate.id}` : '/api/printify/templates';
    
    try {
      const res = await fetchWithRetry(url, { 
        method, 
        headers: {'Content-Type':'application/json'}, 
        body: JSON.stringify(payload) 
      });
      
      if (res.ok) {
        addToast(editingTemplate.id ? 'Template updated' : 'Template created', 'success');
        setEditingTemplate(null);
        await fetchPrintifyData();
      } else {
        const err = await res.json().catch(() => ({}));
        addToast('Save failed: ' + (err.error || 'Unknown error'), 'error');
      }
    } catch (e: any) {
      addToast('Save failed: ' + e.message, 'error');
    }
  };

  const findCostInVariant = (v: any): number => {
    if (!v) return 0;
    const c = v.cost;
    if (c !== null && c !== undefined) {
      const n = Number(c);
      if (!isNaN(n) && n > 0) return Math.round(n);
    }
    return 0;
  };

  const getPricingPreviewRows = () => {
    const selectedVariants = printifyVariants.filter((variant: any) => (editingTemplate.variant_ids || []).includes(variant.id));
    const manualCosts = typeof editingTemplate.manual_costs === 'string'
      ? safeJsonParse(editingTemplate.manual_costs, {})
      : (editingTemplate.manual_costs || {});
    const rows = new Map<string, {
      size: string;
      color: string;
      cost: number;
      price: number;
      profit: number;
      costSource: 'manual' | 'live' | 'base' | 'unknown';
    }>();

    for (const variant of selectedVariants) {
      const size = String(variant.options?.size || variant.title || 'Variant').trim();
      if (!size || rows.has(size)) continue;

      const manualCost = Number(manualCosts[size] || 0);
      const liveCost = Number(variant.cost ?? 0);
      const baseCost = Number(editingTemplate.base_cost || 0);
      const cost = resolveTemplateCost(variant, manualCosts, baseCost);
      const price = calculateVariantPrice(cost, editingTemplate.price_markup || { type: 'margin', value: 40 });

      let costSource: 'manual' | 'live' | 'base' | 'unknown' = 'unknown';
      if (manualCost > 0) costSource = 'manual';
      else if (liveCost > 0) costSource = 'live';
      else if (baseCost > 0) costSource = 'base';

      rows.set(size, {
        size,
        color: variant.options?.color || 'Default',
        cost,
        price,
        profit: Math.max(0, price - cost),
        costSource,
      });
    }

    return Array.from(rows.values());
  };

  const pricingPreviewRows = getPricingPreviewRows();

  return (
    <div className="fixed inset-0 bg-black/90 backdrop-blur-md flex items-center justify-center z-50 p-6 overflow-y-auto">
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}
        className="bg-zinc-900 border border-zinc-800 rounded-[2rem] w-full max-w-3xl shadow-2xl overflow-hidden my-8">

        <TemplateEditorHeader
          editingTemplate={{
            ...editingTemplate,
            store_name: editingTemplate.store_name || selectedStore?.name || '',
            marketplace: editingTemplate.marketplace || selectedStore?.marketplace || 'generic',
          }}
          onToggleActive={() => setEditingTemplate({ ...editingTemplate, is_active: !editingTemplate.is_active })}
          onClose={() => setEditingTemplate(null)}
        />

        <div className="p-7 space-y-8 max-h-[75vh] overflow-y-auto custom-scrollbar">

          <TemplatePlacementSection
            editingTemplate={editingTemplate}
            setEditingTemplate={setEditingTemplate}
            printifyPrintAreas={printifyPrintAreas}
            sanitizeNumber={sanitizeNumber}
            normalizeDesignSettings={normalizeDesignSettings}
            applyDesignSettings={applyDesignSettings}
            undoPlacement={undoPlacement}
            redoPlacement={redoPlacement}
            historyIndex={historyIndex}
            settingsHistoryLength={settingsHistory.length}
          />

          <TemplateCatalogSection
            editingTemplate={editingTemplate}
            setEditingTemplate={setEditingTemplate}
            blueprintSearch={blueprintSearch}
            setBlueprintSearch={setBlueprintSearch}
            providerSearch={providerSearch}
            setProviderSearch={setProviderSearch}
            printifyBlueprints={printifyBlueprints}
            printifyProviders={printifyProviders}
            printifyMockups={printifyMockups}
            loadingPrintify={loadingPrintify}
            loadingMockups={loadingMockups}
            fetchPrintifyBlueprints={fetchPrintifyBlueprints}
            fetchPrintifyProviders={fetchPrintifyProviders}
            fetchPrintifyVariants={fetchPrintifyVariants}
            fetchPrintifyMockups={fetchPrintifyMockups}
          />

          <TemplateVariantsSection
            editingTemplate={editingTemplate}
            setEditingTemplate={setEditingTemplate}
            printifyVariants={printifyVariants}
            variantSearch={variantSearch}
            setVariantSearch={setVariantSearch}
            loadingVariants={loadingPrintify.variants}
            findCostInVariant={findCostInVariant}
          />

          <TemplatePricingSection
            editingTemplate={editingTemplate}
            setEditingTemplate={setEditingTemplate}
            printifyVariants={printifyVariants}
            pricingPreviewRows={pricingPreviewRows}
            findCostInVariant={findCostInVariant}
            sanitizeNumber={sanitizeNumber}
          />
        </div>

        {/* Footer */}
        <div className="px-7 py-5 bg-zinc-900/80 border-t border-zinc-800 flex items-center justify-between">
          <motion.button onClick={() => setEditingTemplate(null)} whileTap={{scale:0.95}} whileHover={{scale:1.02}} className="px-6 py-3 text-zinc-400 hover:text-zinc-200 font-bold text-sm transition-colors">Cancel</motion.button>
          <button onClick={handleSave} className="px-8 py-3 bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-zinc-950 font-bold rounded-xl transition-all shadow-lg shadow-emerald-500/20 text-sm">
            {editingTemplate.id ? 'Save Changes' : 'Create Template'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
