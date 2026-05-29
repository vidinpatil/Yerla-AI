import React from "react";
import {
  Check,
  Cpu,
  Eraser,
  Hand,
  LoaderCircle,
  MousePointerSquareDashed,
  Paintbrush,
  Pipette,
  Redo,
  Scissors,
  Shield,
  Undo,
  Wand2,
} from "lucide-react";
import { resolveExportScale, type ExportResolution } from "./backgroundEditorExport";
import type { BackgroundEditorToolDefinition, EditorTool } from "./backgroundEditorTypes";

type Props = {
  imageLoaded: boolean;
  isSmartProcessing: boolean;
  aiProgress: string;
  activeTool: EditorTool;
  tools: BackgroundEditorToolDefinition[];
  targetColorHex: string;
  tolerance: number;
  smartTolerance: number;
  brushSize: number;
  isSmartBrush: boolean;
  selectionActive: boolean;
  historyIndex: number;
  historyLength: number;
  exportResolution: ExportResolution;
  enhanceExport: boolean;
  canvasSize: { w: number; h: number };
  onProcessAi: () => void;
  onEdgeRefine: () => void;
  onRemoveHalo: () => void;
  onSetTool: (tool: EditorTool) => void;
  onSetTargetColorHex: (hex: string) => void;
  onSetTolerance: (value: number) => void;
  onClearMap: () => void;
  onSetSmartBrush: (value: boolean) => void;
  onSetSmartTolerance: (value: number) => void;
  onSetBrushSize: (value: number) => void;
  onRemoveAll: () => void;
  onRemoveSelection: () => void;
  onEraseSelection: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSetExportResolution: (value: ExportResolution) => void;
  onSetEnhanceExport: (value: boolean) => void;
};

export function BackgroundEditorSidebar({
  imageLoaded,
  isSmartProcessing,
  aiProgress,
  activeTool,
  tools,
  targetColorHex,
  tolerance,
  smartTolerance,
  brushSize,
  isSmartBrush,
  selectionActive,
  historyIndex,
  historyLength,
  exportResolution,
  enhanceExport,
  canvasSize,
  onProcessAi,
  onEdgeRefine,
  onRemoveHalo,
  onSetTool,
  onSetTargetColorHex,
  onSetTolerance,
  onClearMap,
  onSetSmartBrush,
  onSetSmartTolerance,
  onSetBrushSize,
  onRemoveAll,
  onRemoveSelection,
  onEraseSelection,
  onUndo,
  onRedo,
  onSetExportResolution,
  onSetEnhanceExport,
}: Props) {
  const isProtectPaintTool = activeTool === "protect_draw" || activeTool === "protect_erase";
  const isMagicFillTool = activeTool === "protect_fill";
  const showProtectedAreaSection = isProtectPaintTool || isMagicFillTool;
  const showEdgeTolerance = isMagicFillTool || (isProtectPaintTool && isSmartBrush);

  return (
    <aside className="flex w-[376px] shrink-0 flex-col overflow-y-auto border-l border-white/8 bg-[#0a0b0f]">
      <div className="space-y-6 px-6 py-6">
        <section className="space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-zinc-500">Smart AI</p>
          <button
            type="button"
            onClick={onProcessAi}
            disabled={!imageLoaded || isSmartProcessing}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-[15px] bg-gradient-to-r from-fuchsia-500 to-blue-500 px-4 text-[13px] font-bold text-white shadow-lg shadow-fuchsia-500/10 transition hover:from-fuchsia-400 hover:to-blue-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSmartProcessing ? <LoaderCircle size={16} className="animate-spin" /> : <Cpu size={16} />}
            {isSmartProcessing ? (aiProgress || "Processing...") : "AI Auto Remove Background"}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onEdgeRefine}
              disabled={!imageLoaded || isSmartProcessing}
              className="inline-flex h-8 items-center justify-center gap-2 rounded-[12px] border border-white/10 bg-white/5 px-3 text-[12px] font-bold text-zinc-100 transition hover:bg-white/10 disabled:opacity-50"
            >
              <Wand2 size={14} className="text-emerald-300" />
              Edge Refine
            </button>
            <button
              type="button"
              onClick={onRemoveHalo}
              disabled={!imageLoaded || isSmartProcessing}
              className="inline-flex h-8 items-center justify-center gap-2 rounded-[12px] border border-white/10 bg-white/5 px-3 text-[12px] font-bold text-zinc-100 transition hover:bg-white/10 disabled:opacity-50"
            >
              <Scissors size={14} className="text-emerald-300" />
              Remove Halo
            </button>
          </div>
        </section>

        <section className="space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-zinc-500">Tools</p>
          <div className="grid grid-cols-2 gap-3">
            {tools.map((tool) => {
              const Icon = tool.icon;
              const active = activeTool === tool.key;
              return (
                <button
                  key={tool.key}
                  type="button"
                  onClick={() => onSetTool(tool.key)}
                  className={`rounded-[18px] border px-3 py-2.5 text-left transition ${
                    active ? tool.activeClassName : "border-white/8 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.06]"
                  }`}
                >
                  <Icon size={15} className="mb-2" />
                  <p className="text-[13px] font-bold">{tool.title}</p>
                  <p className="mt-1 text-[11px] leading-[1.35rem] text-zinc-500">{tool.copy}</p>
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-zinc-500">Target Color</p>
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 px-2 py-1">
              <span className="text-[11px] font-mono text-zinc-300">{targetColorHex}</span>
              <label className="relative h-6 w-6 overflow-hidden rounded-md border border-white/10">
                <input
                  type="color"
                  value={targetColorHex}
                  onChange={(event) => onSetTargetColorHex(event.target.value)}
                  className="absolute -left-1 -top-1 h-8 w-8 cursor-pointer bg-transparent"
                />
              </label>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm text-zinc-100">
              <label htmlFor="bg-editor-tolerance" className="font-medium">Tolerance</label>
              <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[12px] font-semibold text-zinc-200">{tolerance}</span>
            </div>
            <input
              id="bg-editor-tolerance"
              type="range"
              min="0"
              max="200"
              value={tolerance}
              onChange={(event) => onSetTolerance(Number(event.target.value))}
              className="w-full accent-emerald-500"
            />
          </div>
        </section>

        {showProtectedAreaSection && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-zinc-500">Protected Area</p>
              <button
                type="button"
                onClick={onClearMap}
                className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-bold text-zinc-300 transition hover:bg-white/10"
              >
                Clear Map
              </button>
            </div>

            {isProtectPaintTool && (
              <>
                <label className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-3 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={isSmartBrush}
                    onChange={(event) => onSetSmartBrush(event.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-white/15 bg-transparent text-emerald-500"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-white">Smart Edge-Aware Brush</span>
                    <span className="mt-1 block text-[12px] leading-5 text-zinc-400">
                      Paints contiguous areas matching the color under the cursor.
                    </span>
                  </span>
                </label>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm text-zinc-100">
                    <label htmlFor="bg-editor-brush" className="font-medium">Brush size</label>
                    <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[12px] font-semibold text-zinc-200">{brushSize}px</span>
                  </div>
                  <input
                    id="bg-editor-brush"
                    type="range"
                    min="5"
                    max="100"
                    value={brushSize}
                    onChange={(event) => onSetBrushSize(Number(event.target.value))}
                    className="w-full accent-amber-500"
                  />
                </div>
              </>
            )}

            {showEdgeTolerance && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm text-zinc-100">
                  <label htmlFor="bg-editor-smart-tolerance" className="font-medium">Edge tolerance</label>
                  <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[12px] font-semibold text-zinc-200">{smartTolerance}</span>
                </div>
                <input
                  id="bg-editor-smart-tolerance"
                  type="range"
                  min="5"
                  max="150"
                  value={smartTolerance}
                  onChange={(event) => onSetSmartTolerance(Number(event.target.value))}
                  className="w-full accent-red-500"
                />
              </div>
            )}
          </section>
        )}

        <section className="space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-zinc-500">Actions</p>
          <div className="space-y-2">
            <button type="button" onClick={onRemoveAll} disabled={!imageLoaded} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-400 disabled:opacity-50">
              <Paintbrush size={14} />
              Remove Color Across Image
            </button>
            <button type="button" onClick={onRemoveSelection} disabled={!selectionActive} className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm font-bold text-zinc-200 transition hover:bg-white/[0.06] disabled:text-zinc-500 disabled:opacity-100">
              <Check size={14} />
              Remove Color in Selection
            </button>
            <button type="button" onClick={onEraseSelection} disabled={!selectionActive} className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/20 bg-transparent px-3 py-2.5 text-sm font-bold text-red-300 transition hover:bg-red-500/12 disabled:text-red-900/80 disabled:opacity-100">
              <Eraser size={14} />
              Erase Entire Area
            </button>
          </div>
        </section>

        {imageLoaded && (
          <section className="space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-zinc-500">History</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onUndo}
                disabled={historyIndex <= 0}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-[13px] font-bold text-zinc-200 transition hover:bg-white/[0.06] disabled:opacity-40"
              >
                <Undo size={14} />
                Undo
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={historyIndex >= historyLength - 1}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-[13px] font-bold text-zinc-200 transition hover:bg-white/[0.06] disabled:opacity-40"
              >
                <Redo size={14} />
                Redo
              </button>
            </div>
          </section>
        )}

        <section className="space-y-3 border-t border-white/8 pt-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-zinc-500">Export PNG Resolution</p>
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-1">
            <div className="grid grid-cols-4 gap-1">
              {(["Original", "1080p", "2K", "4K"] as const).map((resolution) => (
                <button
                  key={resolution}
                  type="button"
                  onClick={() => onSetExportResolution(resolution)}
                  className={`rounded-xl px-2 py-3 text-sm font-semibold transition ${
                    exportResolution === resolution ? "bg-emerald-500 text-black" : "text-zinc-300 hover:bg-white/[0.06]"
                  }`}
                >
                  {resolution}
                </button>
              ))}
            </div>
          </div>
          {exportResolution !== "Original" && (
            <label className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-3 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={enhanceExport}
                onChange={(event) => onSetEnhanceExport(event.target.checked)}
                className="mt-1 h-4 w-4 rounded border-white/15 bg-transparent text-emerald-500"
              />
              <span>
                <span className="block text-sm font-semibold text-white">Enhance edge clarity (sharpen)</span>
              </span>
            </label>
          )}
          <p className="text-[12px] leading-6 text-zinc-500">
            The selected resolution applies to both Export PNG and Save Back. PNG transparency is preserved either way.
          </p>
          {canvasSize.w > 0 && canvasSize.h > 0 && (
            <p className="text-[12px] text-zinc-500">
              Output: {Math.round(canvasSize.w * resolveExportScale(canvasSize.w, canvasSize.h, exportResolution))} x {Math.round(canvasSize.h * resolveExportScale(canvasSize.w, canvasSize.h, exportResolution))}
            </p>
          )}
        </section>
      </div>
    </aside>
  );
}
