import React from 'react';
import { Image as ImageIcon, Redo2, Undo2 } from 'lucide-react';
import { PrintifyCropper } from '../../components/PrintifyCropper.tsx';

type TemplatePlacementSectionProps = {
  editingTemplate: any;
  setEditingTemplate: (value: any) => void;
  printifyPrintAreas: Array<{ title: string }>;
  sanitizeNumber: (value: string, fallback: number, min: number, max: number) => number;
  normalizeDesignSettings: (settings: any) => { x: number; y: number; scale: number };
  applyDesignSettings: (settings: any) => void;
  undoPlacement: () => void;
  redoPlacement: () => void;
  historyIndex: number;
  settingsHistoryLength: number;
};

export function TemplatePlacementSection({
  editingTemplate,
  setEditingTemplate,
  printifyPrintAreas,
  sanitizeNumber,
  normalizeDesignSettings,
  applyDesignSettings,
  undoPlacement,
  redoPlacement,
  historyIndex,
  settingsHistoryLength,
}: TemplatePlacementSectionProps) {
  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Template Name</label>
          <input
            type="text"
            value={editingTemplate.name || ''}
            onChange={(e) => setEditingTemplate({ ...editingTemplate, name: e.target.value })}
            className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3.5 text-sm focus:outline-none focus:border-emerald-500 transition-all text-white"
            placeholder="e.g. Classic Unisex T-Shirt"
          />
        </div>

        <div className="space-y-2">
          <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Print Area (Position)</label>
          <div className="flex flex-wrap gap-2">
            {(printifyPrintAreas.length > 0 ? printifyPrintAreas.map((area) => area.title) : ['front', 'back']).map((placement) => (
              <button
                key={placement}
                onClick={() => setEditingTemplate({ ...editingTemplate, placement })}
                className={`px-4 py-2.5 rounded-xl text-[10px] font-bold transition-all ${
                  editingTemplate.placement === placement
                    ? 'bg-emerald-500 text-zinc-950 shadow-md'
                    : 'bg-zinc-800/50 text-zinc-400 border border-zinc-700/50 hover:text-zinc-200'
                }`}
              >
                {placement.charAt(0).toUpperCase() + placement.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Placement Preset</label>
        <div className="grid grid-cols-3 gap-3">
          {[
            { id: 'large_front', label: 'Large Front' },
            { id: 'pocket', label: 'Pocket' },
            { id: 'large_back', label: 'Large Back' },
          ].map((preset) => (
            <button
              key={preset.id}
              onClick={() => {
                let newPlacement = preset.id === 'large_back' ? 'back' : 'front';
                if (printifyPrintAreas.length > 0) {
                  const match = printifyPrintAreas.find((area) => area.title.toLowerCase().includes(newPlacement));
                  if (match) newPlacement = match.title;
                }
                setEditingTemplate({
                  ...editingTemplate,
                  placement_preset: preset.id,
                  placement: newPlacement,
                });
                applyDesignSettings({
                  x: 0.5,
                  y: preset.id === 'pocket' ? 0.25 : 0.5,
                  scale: preset.id === 'pocket' ? 0.3 : 1.0,
                });
              }}
              className={`py-3 rounded-xl text-xs font-bold transition-all ${
                editingTemplate.placement_preset === preset.id
                  ? 'bg-blue-500 text-white shadow-md'
                  : 'bg-zinc-800/50 text-zinc-400 border border-zinc-700/50 hover:text-zinc-200'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-2">
          <ImageIcon size={12} /> Image Aspect Ratio
        </label>
        <div className="grid grid-cols-5 gap-2">
          {['1:1', '3:4', '4:3', '9:16', '16:9'].map((ratio) => (
            <button
              key={ratio}
              onClick={() => setEditingTemplate({ ...editingTemplate, aspect_ratio: ratio })}
              className={`py-2.5 rounded-xl text-[10px] font-bold transition-all flex flex-col items-center gap-1 ${
                editingTemplate.aspect_ratio === ratio
                  ? 'bg-purple-500 text-white shadow-md shadow-purple-500/20'
                  : 'bg-zinc-800/50 text-zinc-400 border border-zinc-700/50 hover:text-zinc-200'
              }`}
            >
              <span>{ratio}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-2">
            <ImageIcon size={12} /> Design Placement
          </label>
          <div className="flex items-center gap-2">
            <button
              onClick={undoPlacement}
              disabled={historyIndex <= 0}
              className={`p-1.5 rounded-lg border transition-all ${
                historyIndex > 0
                  ? 'border-zinc-700 text-zinc-300 hover:bg-zinc-800 hover:text-white'
                  : 'border-zinc-800 text-zinc-600 cursor-not-allowed'
              }`}
              title="Undo placement"
            >
              <Undo2 size={14} />
            </button>
            <button
              onClick={redoPlacement}
              disabled={historyIndex >= settingsHistoryLength - 1}
              className={`p-1.5 rounded-lg border transition-all ${
                historyIndex < settingsHistoryLength - 1
                  ? 'border-zinc-700 text-zinc-300 hover:bg-zinc-800 hover:text-white'
                  : 'border-zinc-800 text-zinc-600 cursor-not-allowed'
              }`}
              title="Redo placement"
            >
              <Redo2 size={14} />
            </button>
          </div>
        </div>
        <PrintifyCropper
          aspectRatio={editingTemplate.aspect_ratio || '1:1'}
          designSettings={normalizeDesignSettings(editingTemplate.design_settings)}
          onChange={(settings) => applyDesignSettings(settings)}
        />

        <div className="bg-zinc-800/30 p-4 rounded-2xl border border-zinc-700/30 grid grid-cols-3 gap-4">
          <div className="space-y-1">
            <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">X Position</span>
            <input
              type="number"
              step="0.01"
              min="0"
              max="1"
              value={normalizeDesignSettings(editingTemplate.design_settings).x}
              onChange={(e) =>
                applyDesignSettings({ ...(editingTemplate.design_settings || {}), x: sanitizeNumber(e.target.value, 0.5, 0, 1) })
              }
              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-emerald-500 text-white"
            />
          </div>
          <div className="space-y-1">
            <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">Y Position</span>
            <input
              type="number"
              step="0.01"
              min="0"
              max="1"
              value={normalizeDesignSettings(editingTemplate.design_settings).y}
              onChange={(e) =>
                applyDesignSettings({ ...(editingTemplate.design_settings || {}), y: sanitizeNumber(e.target.value, 0.5, 0, 1) })
              }
              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-emerald-500 text-white"
            />
          </div>
          <div className="space-y-1">
            <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">Design Scale</span>
            <input
              type="number"
              step="0.01"
              min="0.1"
              max="2"
              value={normalizeDesignSettings(editingTemplate.design_settings).scale}
              onChange={(e) =>
                applyDesignSettings({ ...(editingTemplate.design_settings || {}), scale: sanitizeNumber(e.target.value, 1, 0.1, 2) })
              }
              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-emerald-500 text-white"
            />
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest flex justify-between">
          Base Cost Fallback ($)
          <span className="text-zinc-600 lowercase font-normal italic">Used when a size-specific manual cost is not provided</span>
        </label>
        <div className="relative">
          <input
            type="number"
            min="0"
            step="0.01"
            value={(editingTemplate.base_cost || 1500) / 100}
            onChange={(e) =>
              setEditingTemplate({
                ...editingTemplate,
                base_cost: Math.round(sanitizeNumber(e.target.value, 0, 0, Number.MAX_SAFE_INTEGER / 100) * 100),
              })
            }
            className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500 transition-all text-white"
          />
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-500 text-xs">$</span>
        </div>
        <p className="text-[11px] text-zinc-500">
          Base cost is a fallback helper. The app uses it only when a matching manual size cost or live Printify cost is not available.
        </p>
      </div>
    </>
  );
}
