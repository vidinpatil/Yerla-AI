import React from "react";
import {
  Upload,
  X,
  LoaderCircle,
  Lightbulb,
  Wand2,
  WandSparkles,
  ShieldCheck,
  Paintbrush,
  Pencil,
  Circle,
} from "lucide-react";

type InspireUploadPanelProps = {
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  uploadedImage: string | null;
  uploadedMime: string | null;
  uploadedFileName: string | null;
  isDragging: boolean;
  setIsDragging: (value: boolean) => void;
  handleDrop: (e: React.DragEvent) => void;
  handleFileInput: (e: React.ChangeEvent<HTMLInputElement>) => void;
  openFileDialog: () => void;
  resetInspire: () => void;
  clearCanvas: () => void;
  startDrawing: (e: React.MouseEvent | React.TouchEvent) => void;
  draw: (e: React.MouseEvent | React.TouchEvent) => void;
  stopDrawing: (e?: React.MouseEvent | React.TouchEvent) => void;
  activeTool: "clean" | "protect";
  setActiveTool: (value: "clean" | "protect") => void;
  drawMode: "pencil" | "dot";
  setDrawMode: (value: "pencil" | "dot") => void;
  brushSize: number;
  setBrushSize: (value: number) => void;
  userIdea: string;
  setUserIdea: (value: string) => void;
  quantity: number;
  setQuantity: (value: number) => void;
  onOpenBackgroundEditor: () => void;
  handleAnalyze: () => void;
  handleRefineUpload: () => void;
  isAnalyzing: boolean;
  isRefining: boolean;
};

export function InspireUploadPanel({
  fileInputRef,
  canvasRef,
  uploadedImage,
  uploadedMime,
  uploadedFileName,
  isDragging,
  setIsDragging,
  handleDrop,
  handleFileInput,
  openFileDialog,
  resetInspire,
  clearCanvas,
  startDrawing,
  draw,
  stopDrawing,
  activeTool,
  setActiveTool,
  drawMode,
  setDrawMode,
  brushSize,
  setBrushSize,
  userIdea,
  setUserIdea,
  quantity,
  setQuantity,
  onOpenBackgroundEditor,
  handleAnalyze,
  handleRefineUpload,
  isAnalyzing,
  isRefining,
}: InspireUploadPanelProps) {
  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => !uploadedImage && openFileDialog()}
        className={`relative rounded-2xl border-2 border-dashed transition-all duration-200 overflow-hidden ${
          uploadedImage ? "border-purple-500/40 cursor-default" : "cursor-pointer hover:border-purple-500/50"
        } ${isDragging ? "border-purple-500 bg-purple-500/10 scale-[1.01]" : "border-white/15 bg-white/3"}`}
        style={{ minHeight: "280px" }}
      >
        <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileInput} className="hidden" />

        {uploadedImage ? (
          <div className="relative group overflow-hidden rounded-xl min-h-[280px] flex items-center justify-center">
            <div
              className="relative inline-block max-w-full rounded-xl overflow-hidden shadow-2xl"
              style={{
                backgroundColor: "#171717",
                backgroundImage:
                  "linear-gradient(45deg, rgba(255,255,255,0.05) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.05) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.05) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.05) 75%)",
                backgroundSize: "20px 20px",
                backgroundPosition: "0 0, 0 10px, 10px -10px, -10px 0px",
              }}
            >
              <img
                src={`data:${uploadedMime};base64,${uploadedImage}`}
                alt="Uploaded design"
                className="block max-w-full max-h-72 select-none"
                draggable={false}
              />
              <canvas
                ref={canvasRef}
                onMouseDown={startDrawing}
                onMouseMove={draw}
                onMouseUp={stopDrawing}
                onMouseLeave={stopDrawing}
                onTouchStart={startDrawing}
                onTouchMove={draw}
                onTouchEnd={stopDrawing}
                className="absolute inset-0 w-full h-full cursor-crosshair z-10"
                style={{ opacity: 0.6, touchAction: "none" }}
              />
            </div>

            <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent pointer-events-none" />

            <div className="absolute top-3 left-3 flex flex-col gap-2 z-20">
              <div className="flex flex-col gap-1 bg-black/60 backdrop-blur-md p-1 rounded-xl border border-white/10">
                <div className="flex items-center gap-1 border-b border-white/5 pb-1 mb-1">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setDrawMode("pencil");
                    }}
                    className={`p-2 rounded-lg transition-all ${drawMode === "pencil" ? "bg-purple-500 text-white" : "text-zinc-400 hover:text-white"}`}
                    title="Pencil Mode"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setDrawMode("dot");
                    }}
                    className={`p-2 rounded-lg transition-all ${drawMode === "dot" ? "bg-purple-500 text-white" : "text-zinc-400 hover:text-white"}`}
                    title="Dot Mode"
                  >
                    <Circle size={14} />
                  </button>
                </div>

                <div className="flex flex-col gap-1">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveTool("clean");
                    }}
                    className={`p-2 rounded-lg transition-all flex items-center gap-2 ${
                      activeTool === "clean" ? "bg-red-500 text-white shadow-lg shadow-red-500/25" : "text-zinc-400 hover:text-white"
                    }`}
                    title="Clean Background (Red)"
                  >
                    <Pencil size={14} />
                    <span className="text-[10px] font-bold uppercase tracking-wider pr-1">Clean</span>
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveTool("protect");
                    }}
                    className={`p-2 rounded-lg transition-all flex items-center gap-2 ${
                      activeTool === "protect" ? "bg-emerald-500 text-white shadow-lg shadow-emerald-500/25" : "text-zinc-400 hover:text-white"
                    }`}
                    title="Protect Area (Green)"
                  >
                    <ShieldCheck size={14} />
                    <span className="text-[10px] font-bold uppercase tracking-wider pr-1">Protect</span>
                  </button>
                </div>
              </div>

              <div className="bg-black/60 backdrop-blur-md p-2 rounded-xl border border-white/10 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest">Size</span>
                  <span className="text-[9px] font-bold text-zinc-300">{brushSize}px</span>
                </div>
                <input
                  type="range"
                  min="5"
                  max="100"
                  value={brushSize}
                  onChange={(e) => setBrushSize(parseInt(e.target.value, 10))}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  className="w-24 accent-purple-500"
                />
              </div>
            </div>

            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between pointer-events-none z-20">
              <span className="text-xs text-zinc-300 font-medium truncate">{uploadedFileName}</span>
              <div className="flex items-center gap-2 pointer-events-auto">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenBackgroundEditor();
                  }}
                  title="Open Yerla Background Removal Tool"
                  className="px-2 py-1 bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/25 text-[10px] font-bold text-purple-300 rounded-lg transition-all uppercase inline-flex items-center gap-1"
                >
                  <Paintbrush size={12} />
                  Editor
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    clearCanvas();
                  }}
                  className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-[10px] font-bold text-zinc-400 rounded-lg transition-all uppercase"
                >
                  Clear All
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    resetInspire();
                  }}
                  className="p-1.5 bg-red-500/20 hover:bg-red-500/40 border border-red-500/30 text-red-400 rounded-lg transition-all"
                >
                  <X size={13} />
                </button>
              </div>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                openFileDialog();
              }}
              className="absolute top-3 right-3 text-[10px] font-bold uppercase tracking-wider px-2 py-1 bg-white/10 hover:bg-white/20 border border-white/20 text-zinc-300 rounded-lg transition-all pointer-events-auto"
            >
              Change
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
            <div className="w-14 h-14 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center">
              <Upload className="text-purple-400" size={24} />
            </div>
            <div>
              <p className="font-bold text-zinc-300">Drop a competitor design here</p>
              <p className="text-xs text-zinc-500 mt-1">PNG, JPG, WEBP - max 20MB</p>
            </div>
            <p className="text-[10px] text-zinc-600 max-w-[220px]">
              Upload any bestselling t-shirt design from Amazon, Redbubble, Etsy, etc.
            </p>
          </div>
        )}
      </div>

      <div className="glass rounded-2xl border border-white/5 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Lightbulb className="text-yellow-400 shrink-0" size={16} />
          <span className="text-sm font-bold text-zinc-300">Your Direction</span>
          <span className="text-[10px] text-zinc-600 font-medium ml-1">(optional)</span>
        </div>
        <textarea
          value={userIdea}
          onChange={(e) => setUserIdea(e.target.value)}
          placeholder="e.g. Make it about night shift nurses but with a coffee addiction angle... or leave empty and AI will decide"
          className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-zinc-300 placeholder-zinc-600 resize-none focus:outline-none focus:border-purple-500/50 transition-colors"
          rows={3}
        />
      </div>

      <div className="glass rounded-2xl border border-white/5 px-4 py-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-zinc-300">Ideas to generate</span>
          <div className="flex items-center gap-2">
            {[3, 5, 8, 10].map((count) => (
              <button
                key={count}
                onClick={() => setQuantity(count)}
                className={`w-9 h-9 rounded-xl text-sm font-bold transition-all ${
                  quantity === count ? "bg-purple-500 text-white shadow-lg shadow-purple-500/25" : "bg-white/5 text-zinc-400 hover:bg-white/10"
                }`}
              >
                {count}
              </button>
            ))}
            <div className="flex items-center gap-1.5 ml-1">
              <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">Custom</span>
              <input
                type="number"
                min={1}
                max={100}
                step={1}
                value={quantity}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  if (!Number.isFinite(raw)) return;
                  const clamped = Math.max(1, Math.min(100, Math.round(raw)));
                  setQuantity(clamped);
                }}
                className={`w-16 h-9 rounded-xl text-center text-sm font-bold bg-white/5 text-zinc-200 border border-white/10 focus:outline-none focus:border-purple-500/50 transition-all ${
                  ![3, 5, 8, 10].includes(quantity) ? "border-purple-500/40 text-purple-200" : ""
                }`}
              />
            </div>
          </div>
        </div>
        {quantity > 20 && (
          <p className="text-[10px] text-amber-400/90">
            Generating {quantity} ideas in one call. Larger batches take longer (~{Math.ceil(quantity * 1.2)}s typical) and the AI may produce slightly less varied output above ~30. If you need more than 100, run the analyzer again with a different user direction.
          </p>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <button
          onClick={handleAnalyze}
          disabled={!uploadedImage || isAnalyzing || isRefining}
          className="flex-[2] py-3.5 bg-purple-500 hover:bg-purple-400 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-2xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-purple-500/25"
        >
          {isAnalyzing ? (
            <>
              <LoaderCircle className="animate-spin" size={18} /> Analyzing...
            </>
          ) : (
            <>
              <Wand2 size={18} /> Analyze & Generate
            </>
          )}
        </button>
        <button
          onClick={handleRefineUpload}
          disabled={!uploadedImage || isRefining || isAnalyzing}
          className="flex-1 py-3.5 bg-emerald-500/10 hover:bg-emerald-500/20 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed text-emerald-400 border border-emerald-500/20 font-bold rounded-2xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/10"
          title="Refine, Upscale to 4K & Clean Background"
        >
          {isRefining ? (
            <>
              <LoaderCircle className="animate-spin" size={18} /> Refining...
            </>
          ) : (
            <>
              <WandSparkles size={18} /> Refine (4K)
            </>
          )}
        </button>
      </div>
    </div>
  );
}
