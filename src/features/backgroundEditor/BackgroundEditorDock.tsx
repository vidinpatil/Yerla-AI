import React from "react";
import { Maximize, Redo, Undo, ZoomIn, ZoomOut } from "lucide-react";
import type { EditorSurfaceMode } from "./backgroundEditorSurface";

type Props = {
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
  surfaceMode: EditorSurfaceMode;
  onSetSurfaceMode: (mode: EditorSurfaceMode) => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onReset: () => void;
  onUndo: () => void;
  onRedo: () => void;
};

export function BackgroundEditorDock({
  zoom,
  canUndo,
  canRedo,
  surfaceMode,
  onSetSurfaceMode,
  onZoomOut,
  onZoomIn,
  onReset,
  onUndo,
  onRedo,
}: Props) {
  return (
    <div className="absolute bottom-6 right-8 z-10 flex items-center gap-2 rounded-[18px] border border-white/10 bg-[#12151b]/95 px-3 py-2 shadow-xl shadow-black/30 backdrop-blur">
      <div className="mr-1 flex items-center gap-1 rounded-full border border-white/10 bg-black/30 p-1">
        {([
          ["light", "L"],
          ["grey", "G"],
          ["dark", "D"],
          ["white", "W"],
          ["black", "B"],
        ] as const).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            onClick={() => onSetSurfaceMode(mode)}
            className={`h-6 min-w-6 rounded-full px-1.5 text-[10px] font-bold transition ${
              surfaceMode === mode ? "bg-white text-black" : "text-zinc-200 hover:bg-white/10"
            }`}
            title={`View on ${mode} surface`}
            aria-label={`View on ${mode} surface`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="h-4 w-px bg-white/10" />
      <button type="button" onClick={onZoomOut} className="rounded-lg p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white">
        <ZoomOut size={16} />
      </button>
      <span className="w-12 text-center text-[11px] font-medium text-zinc-300">{Math.round(zoom * 100)}%</span>
      <button type="button" onClick={onZoomIn} className="rounded-lg p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white">
        <ZoomIn size={16} />
      </button>
      <div className="mx-1 h-4 w-px bg-white/10" />
      <button type="button" onClick={onReset} className="rounded-lg p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white">
        <Maximize size={16} />
      </button>
      <button type="button" onClick={onUndo} disabled={!canUndo} className="rounded-lg p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-40">
        <Undo size={16} />
      </button>
      <button type="button" onClick={onRedo} disabled={!canRedo} className="rounded-lg p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-40">
        <Redo size={16} />
      </button>
    </div>
  );
}
