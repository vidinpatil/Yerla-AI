import React from 'react';
import { safeJsonParse } from '../../utils/safeJsonParse';

const MAX_TEMPLATE_PRICING_INPUT = 100000;

type TemplatePricingSectionProps = {
  editingTemplate: any;
  setEditingTemplate: (value: any) => void;
  printifyVariants: any[];
  pricingPreviewRows: Array<{
    size: string;
    color: string;
    cost: number;
    price: number;
    profit: number;
    costSource: 'manual' | 'live' | 'base' | 'unknown';
  }>;
  findCostInVariant: (variant: any) => number;
  sanitizeNumber: (value: string, fallback: number, min: number, max: number) => number;
};

export function TemplatePricingSection({
  editingTemplate,
  setEditingTemplate,
  printifyVariants,
  pricingPreviewRows,
  findCostInVariant,
  sanitizeNumber,
}: TemplatePricingSectionProps) {
  if (!(editingTemplate.variant_ids || []).length) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2.5">
        <div className="w-6 h-6 rounded-full bg-emerald-500 text-zinc-950 flex items-center justify-center text-xs font-black">4</div>
        <span className="text-sm font-bold text-zinc-200">Set Pricing</span>
      </div>

      {(() => {
        const selectedVariants = printifyVariants.filter((variant: any) => (editingTemplate.variant_ids || []).includes(variant.id));
        const sizeGroups: Record<string, any[]> = {};
        const hasLiveCosts = selectedVariants.some((variant: any) => findCostInVariant(variant) > 0);
        selectedVariants.forEach((variant: any) => {
          const size = variant.options?.size || variant.title?.split(' / ').pop() || 'Other';
          if (!sizeGroups[size]) sizeGroups[size] = [];
          sizeGroups[size].push(variant);
        });
        const manualCosts =
          typeof editingTemplate.manual_costs === 'string'
            ? safeJsonParse(editingTemplate.manual_costs, {})
            : (editingTemplate.manual_costs || {});

        return (
          <div className="bg-zinc-800/30 border border-zinc-800 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-zinc-800/50 border-b border-zinc-800">
              <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Cost per Size (enter from Printify)</span>
            </div>
            {!hasLiveCosts && (
              <div className="px-4 py-3 border-b border-amber-500/10 bg-amber-500/5 text-[11px] text-amber-300">
                Printify is not returning live fulfillment costs for this provider right now. Enter your size costs manually here to keep retail, profit, and margin pricing exact.
              </div>
            )}
            {pricingPreviewRows.some((row) => row.costSource === 'base') && (
              <div className="px-4 py-3 border-b border-amber-500/10 bg-amber-500/5 text-[11px] text-amber-300">
                Some selected sizes are using the base cost fallback. Review manual size costs or live provider costs before publishing if you need exact profitability.
              </div>
            )}
            <div className="divide-y divide-zinc-800/40">
              {Object.keys(sizeGroups).map((size) => {
                const savedCostDollars = manualCosts[size] ? (manualCosts[size] / 100).toFixed(2) : '';
                return (
                  <div key={size} className="flex items-center gap-4 px-4 py-3">
                    <div className="w-12 font-bold text-zinc-200 text-sm">{size}</div>
                    <div className="flex-1" />
                    <div className="flex items-center gap-2">
                      <span className="text-zinc-600 text-xs">$</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="e.g. 10.50"
                        defaultValue={savedCostDollars}
                        onBlur={(e) => {
                          const value = sanitizeNumber(e.target.value, 0, 0, MAX_TEMPLATE_PRICING_INPUT);
                          const newCosts = { ...manualCosts };
                          if (value <= 0) delete newCosts[size];
                          else newCosts[size] = Math.round(value * 100);
                          setEditingTemplate({ ...editingTemplate, manual_costs: newCosts });
                        }}
                        className="w-24 bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-sm text-zinc-100 font-bold text-right focus:outline-none focus:border-emerald-500 transition-all"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {pricingPreviewRows.length > 0 && (
        <div className="bg-zinc-900/35 border border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-zinc-800/50 border-b border-zinc-800 flex items-center justify-between">
            <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Size-Based Pricing Summary</span>
            <span className="text-[10px] text-zinc-600">One representative variant per size | cost -&gt; final -&gt; profit</span>
          </div>
          {pricingPreviewRows.some((row) => row.costSource === 'base') && (
            <div className="px-4 py-3 border-b border-amber-500/10 bg-amber-500/5 text-[11px] text-amber-300">
              Some selected sizes are using the base cost fallback. Review manual size costs or live provider costs before publishing if you need exact profitability.
            </div>
          )}
          <div className="divide-y divide-zinc-800/40">
            {pricingPreviewRows.map((row) => (
              <div key={row.size} className="grid grid-cols-[72px_1fr_90px_90px_90px] gap-3 px-4 py-3 items-center text-xs">
                <div className="font-bold text-zinc-200">{row.size}</div>
                <div className="flex items-center gap-2 text-zinc-500">
                  <span>{row.color}</span>
                  <span className="text-[9px] text-zinc-600">representative variant</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider ${
                      row.costSource === 'manual'
                        ? 'bg-emerald-500/10 text-emerald-400'
                        : row.costSource === 'live'
                          ? 'bg-blue-500/10 text-blue-400'
                          : row.costSource === 'base'
                            ? 'bg-amber-500/10 text-amber-300'
                            : 'bg-red-500/10 text-red-400'
                    }`}
                  >
                    {row.costSource}
                  </span>
                </div>
                <div className="text-right font-bold text-zinc-200">${(row.cost / 100).toFixed(2)}</div>
                <div className="text-right font-bold text-emerald-300">${(row.price / 100).toFixed(2)}</div>
                <div className="text-right font-bold text-blue-300">${(row.profit / 100).toFixed(2)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-zinc-800/30 border border-zinc-800 rounded-2xl p-5 space-y-4">
        <div className="flex gap-1 p-1 bg-zinc-900 rounded-xl border border-zinc-800">
          {(['retail', 'profit', 'margin'] as const).map((type) => (
            <button
              key={type}
              onClick={() =>
                setEditingTemplate({
                  ...editingTemplate,
                  price_markup: { ...(editingTemplate.price_markup || { value: 40 }), type },
                })
              }
              className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition-all ${
                (editingTemplate.price_markup?.type || 'margin') === type
                  ? 'bg-emerald-500 text-zinc-950 shadow-md'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {type === 'retail' ? 'Fixed Retail' : type === 'profit' ? 'Fixed Profit' : 'Profit Margin %'}
            </button>
          ))}
        </div>
        <div className="relative">
          <input
            type="number"
            min="0"
            step={(editingTemplate.price_markup?.type || 'margin') === 'margin' ? '1' : '0.01'}
            value={editingTemplate.price_markup?.value ?? 40}
            onChange={(e) =>
              setEditingTemplate({
                ...editingTemplate,
                price_markup: {
                  ...(editingTemplate.price_markup || { type: 'margin' }),
                  value: sanitizeNumber(e.target.value, 0, 0, MAX_TEMPLATE_PRICING_INPUT),
                },
              })
            }
            className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-4 font-bold text-xl text-zinc-100 focus:outline-none focus:border-emerald-500 transition-all pr-12"
          />
          <div className="absolute right-0 top-0 bottom-0 w-12 flex items-center justify-center bg-zinc-800 border-l border-zinc-700 rounded-r-xl text-zinc-400 font-bold text-sm">
            {(editingTemplate.price_markup?.type || 'margin') === 'margin' ? '%' : '$'}
          </div>
        </div>
      </div>
    </div>
  );
}
