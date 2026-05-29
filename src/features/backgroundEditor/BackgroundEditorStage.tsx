import React from "react";
import { Image as ImageIcon, LoaderCircle, Upload } from "lucide-react";
import { BackgroundEditorDock } from "./BackgroundEditorDock";
import type { EditorSurfaceMode } from "./backgroundEditorSurface";

type SelectionRect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

type Props = {
  surfaceStyle: React.CSSProperties;
  surfaceMode: EditorSurfaceMode;
  isLoadingImage: boolean;
  loadError: string | null;
  hasImage: boolean;
  currentSelectionRect: SelectionRect | null;
  smartPath: Array<{ x: number; y: number }>;
  brushSize: number;
  canvasSize: { w: number; h: number };
  activeTool: string;
  isMainPanning: boolean;
  mainZoom: number;
  mainPan: { x: number; y: number };
  historyIndex: number;
  historyLength: number;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  maskCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onWheel: (event: React.WheelEvent<HTMLDivElement>) => void;
  onUpload: () => void;
  onCanvasPointerDown: (event: React.PointerEvent<HTMLCanvasElement>) => void;
  onCanvasPointerMove: (event: React.PointerEvent<HTMLCanvasElement>) => void;
  onCanvasPointerUp: (event: React.PointerEvent<HTMLCanvasElement>) => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onResetZoom: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSetSurfaceMode: (mode: EditorSurfaceMode) => void;
};

export function BackgroundEditorStage({
  surfaceStyle,
  surfaceMode,
  isLoadingImage,
  loadError,
  hasImage,
  currentSelectionRect,
  smartPath,
  brushSize,
  canvasSize,
  activeTool,
  isMainPanning,
  mainZoom,
  mainPan,
  historyIndex,
  historyLength,
  canvasRef,
  maskCanvasRef,
  onWheel,
  onUpload,
  onCanvasPointerDown,
  onCanvasPointerMove,
  onCanvasPointerUp,
  onZoomOut,
  onZoomIn,
  onResetZoom,
  onUndo,
  onRedo,
  onSetSurfaceMode,
}: Props) {
  return (
    <div className="relative flex-1 overflow-hidden border-b border-white/8 bg-[#0b0d10]" onWheel={onWheel}>
      <div className="absolute inset-0 flex items-center justify-center p-4" style={surfaceStyle}>
        {isLoadingImage ? (
          <div className="flex flex-col items-center gap-3 text-zinc-400">
            <LoaderCircle size={28} className="animate-spin text-emerald-400" />
            <span className="text-sm font-medium">Loading image...</span>
          </div>
        ) : loadError ? (
          <div className="max-w-md space-y-3 px-6 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-red-500/20 bg-red-500/10 text-red-400">
              <ImageIcon size={24} />
            </div>
            <p className="text-sm font-bold text-white">The editor could not load this image.</p>
            <p className="text-sm text-zinc-400">{loadError}</p>
          </div>
        ) : !hasImage ? (
          <button
            type="button"
            onClick={onUpload}
            className="flex flex-col items-center gap-3 rounded-[24px] border border-dashed border-white/12 bg-black/20 px-10 py-12 text-center transition hover:border-emerald-400/40 hover:bg-black/30"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-400">
              <Upload size={22} />
            </div>
            <div>
              <p className="text-sm font-bold text-white">Upload an image into the editor</p>
              <p className="mt-1 text-xs text-zinc-500">PNG, JPG, or WEBP</p>
            </div>
          </button>
        ) : (
          <div
            className="absolute inset-0 flex items-center justify-center p-4"
            style={{
              transform: `scale(${mainZoom}) translate(${mainPan.x}px, ${mainPan.y}px)`,
              transition: isMainPanning ? "none" : "transform 0.1s ease-out",
            }}
          >
            <div
              className="relative overflow-hidden rounded-[16px] border border-white/10 shadow-[0_0_0_1px_rgba(255,255,255,0.02)]"
              style={surfaceStyle}
            >
              <canvas
                ref={canvasRef}
                className="block"
                style={{
                  maxWidth: "100%",
                  maxHeight: "calc(100vh - 9.5rem)",
                  cursor: activeTool === "pan" ? (isMainPanning ? "grabbing" : "grab") : activeTool.startsWith("protect") ? "pointer" : "crosshair",
                }}
                onContextMenu={(event) => event.preventDefault()}
                onPointerDown={onCanvasPointerDown}
                onPointerMove={onCanvasPointerMove}
                onPointerUp={onCanvasPointerUp}
                onPointerLeave={onCanvasPointerUp}
              />
              <canvas
                ref={maskCanvasRef}
                className="pointer-events-none absolute inset-0"
                style={{
                  maxWidth: "100%",
                  maxHeight: "calc(100vh - 9.5rem)",
                  width: "100%",
                  height: "100%",
                  opacity: activeTool.startsWith("protect") ? 0.82 : 0,
                  transition: "opacity 0.2s ease-in-out",
                }}
              />
              {(currentSelectionRect || smartPath.length > 0) && (
                <svg
                  className="pointer-events-none absolute inset-0"
                  style={{ width: "100%", height: "100%" }}
                  viewBox={`0 0 ${canvasSize.w} ${canvasSize.h}`}
                >
                  {currentSelectionRect && (
                    <rect
                      x={currentSelectionRect.x}
                      y={currentSelectionRect.y}
                      width={currentSelectionRect.w}
                      height={currentSelectionRect.h}
                      fill="rgba(16, 185, 129, 0.15)"
                      stroke="#10b981"
                      strokeWidth={Math.max(1, canvasSize.w / 420)}
                      strokeDasharray={`${Math.max(2, canvasSize.w / 110)},${Math.max(2, canvasSize.w / 110)}`}
                    />
                  )}
                  {smartPath.length > 0 && (
                    <>
                      <polyline
                        points={smartPath.map((point) => `${point.x},${point.y}`).join(" ")}
                        fill="none"
                        stroke={activeTool === "protect_draw" ? "rgba(239, 68, 68, 0.55)" : "rgba(100, 100, 100, 0.55)"}
                        strokeWidth={brushSize}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <polyline
                        points={smartPath.map((point) => `${point.x},${point.y}`).join(" ")}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={Math.max(1, brushSize / 5)}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray="4,4"
                      />
                    </>
                  )}
                </svg>
              )}
            </div>
          </div>
        )}
      </div>

      {hasImage && (
        <BackgroundEditorDock
          zoom={mainZoom}
          canUndo={historyIndex > 0}
          canRedo={historyIndex < historyLength - 1}
          surfaceMode={surfaceMode}
          onSetSurfaceMode={onSetSurfaceMode}
          onZoomOut={onZoomOut}
          onZoomIn={onZoomIn}
          onReset={onResetZoom}
          onUndo={onUndo}
          onRedo={onRedo}
        />
      )}
    </div>
  );
}
