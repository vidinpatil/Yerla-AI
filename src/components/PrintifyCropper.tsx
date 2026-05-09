import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';

interface PrintifyCropperProps {
  aspectRatio: string;
  designSettings: { x: number; y: number; scale: number };
  onChange: (settings: { x: number; y: number; scale: number }) => void;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const safeNumber = (value: unknown, fallback: number) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
};

export function PrintifyCropper({ aspectRatio, designSettings, onChange }: PrintifyCropperProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const nudgeStep = 0.005;

  const safeX = clamp(safeNumber(designSettings.x, 0.5), 0, 1);
  const safeY = clamp(safeNumber(designSettings.y, 0.5), 0, 1);
  const safeScale = clamp(safeNumber(designSettings.scale, 1), 0.1, 2);

  const nudge = (deltaX: number, deltaY: number) => {
    onChange({
      ...designSettings,
      x: clamp(safeX + deltaX, 0, 1),
      y: clamp(safeY + deltaY, 0, 1),
    });
  };

  const [aw, ah] = aspectRatio.split(':').map(Number);
  const ratio = aw > 0 && ah > 0 ? aw / ah : 1;

  useEffect(() => {
    if (containerRef.current) {
      const { width, height } = containerRef.current.getBoundingClientRect();
      setContainerSize({ width, height });
    }

    const observer = new ResizeObserver((entries) => {
      if (!entries[0]) return;
      const { width, height } = entries[0].contentRect;
      setContainerSize({ width, height });
    });

    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  const containerWidth = Math.max(0, safeNumber(containerSize.width, 0));
  const containerHeight = Math.max(0, safeNumber(containerSize.height, 0));

  let printWidth = containerWidth;
  let printHeight = ratio > 0 ? containerWidth / ratio : 0;

  if (printHeight > containerHeight) {
    printHeight = containerHeight;
    printWidth = containerHeight * ratio;
  }

  printWidth = Math.max(0, safeNumber(printWidth, 0));
  printHeight = Math.max(0, safeNumber(printHeight, 0));

  const designWidth = Math.max(0, printWidth * safeScale);
  const designHeight = Math.max(0, printHeight * safeScale);
  const left = (safeX * printWidth) - (designWidth / 2);
  const top = (safeY * printHeight) - (designHeight / 2);

  const handleDrag = (_: unknown, info: { offset: { x: number; y: number } }) => {
    if (printWidth <= 0 || printHeight <= 0) return;

    const newX = (left + info.offset.x + (designWidth / 2)) / printWidth;
    const newY = (top + info.offset.y + (designHeight / 2)) / printHeight;

    onChange({
      ...designSettings,
      x: clamp(newX, 0, 1),
      y: clamp(newY, 0, 1),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Visual Placement</span>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-[9px] text-zinc-600">Scale:</span>
            <input
              type="range"
              min="0.1"
              max="1.5"
              step="0.01"
              value={safeScale}
              onChange={(e) => onChange({ ...designSettings, scale: clamp(safeNumber(parseFloat(e.target.value), 1), 0.1, 2) })}
              className="w-24 h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
            />
          </div>
          <button
            onClick={() => onChange({ x: 0.5, y: 0.5, scale: 1 })}
            className="text-[9px] font-bold text-blue-400 hover:text-blue-300 transition-colors uppercase"
          >
            Center
          </button>
        </div>
      </div>

      <div className="flex items-start justify-between gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
        <div>
          <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Micro Nudge</p>
          <p className="mt-1 text-[11px] text-zinc-500">Fine placement controls using {nudgeStep.toFixed(3)} steps.</p>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button onClick={() => nudge(-nudgeStep, -nudgeStep)} className="h-9 w-9 rounded-lg border border-zinc-700 bg-zinc-800/80 text-xs font-black text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white">&#8598;</button>
          <button onClick={() => nudge(0, -nudgeStep)} className="h-9 w-9 rounded-lg border border-zinc-700 bg-zinc-800/80 text-xs font-black text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white">&#8593;</button>
          <button onClick={() => nudge(nudgeStep, -nudgeStep)} className="h-9 w-9 rounded-lg border border-zinc-700 bg-zinc-800/80 text-xs font-black text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white">&#8599;</button>
          <button onClick={() => nudge(-nudgeStep, 0)} className="h-9 w-9 rounded-lg border border-zinc-700 bg-zinc-800/80 text-xs font-black text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white">&#8592;</button>
          <button onClick={() => onChange({ x: 0.5, y: 0.5, scale: safeScale })} className="h-9 w-9 rounded-lg border border-blue-500/40 bg-blue-500/10 text-[10px] font-black text-blue-300 transition-colors hover:border-blue-400 hover:text-white">C</button>
          <button onClick={() => nudge(nudgeStep, 0)} className="h-9 w-9 rounded-lg border border-zinc-700 bg-zinc-800/80 text-xs font-black text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white">&#8594;</button>
          <button onClick={() => nudge(-nudgeStep, nudgeStep)} className="h-9 w-9 rounded-lg border border-zinc-700 bg-zinc-800/80 text-xs font-black text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white">&#8601;</button>
          <button onClick={() => nudge(0, nudgeStep)} className="h-9 w-9 rounded-lg border border-zinc-700 bg-zinc-800/80 text-xs font-black text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white">&#8595;</button>
          <button onClick={() => nudge(nudgeStep, nudgeStep)} className="h-9 w-9 rounded-lg border border-zinc-700 bg-zinc-800/80 text-xs font-black text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white">&#8600;</button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative bg-zinc-950 rounded-2xl border border-zinc-800 h-64 flex items-center justify-center overflow-hidden"
      >
        <div
          style={{ width: printWidth, height: printHeight }}
          className="relative bg-zinc-900 shadow-inner border border-white/5 overflow-hidden"
        >
          <div
            className="absolute inset-0 opacity-10 pointer-events-none"
            style={{ backgroundImage: 'radial-gradient(circle, #fff 1px, transparent 1px)', backgroundSize: '20px 20px' }}
          />

          <motion.div
            drag
            dragMomentum={false}
            onDragEnd={handleDrag}
            style={{
              width: designWidth,
              height: designHeight,
              left,
              top,
              position: 'absolute',
            }}
            className="bg-blue-500/20 border-2 border-blue-500/50 rounded-md cursor-move flex items-center justify-center group"
          >
            <div className="bg-blue-500/10 p-2 rounded-lg border border-blue-500/20 group-hover:bg-blue-500/20 transition-colors">
              <span className="text-[8px] font-black text-blue-400 uppercase tracking-tighter">Your Design</span>
            </div>
          </motion.div>
        </div>

        <div className="absolute bottom-2 right-3 text-[8px] text-zinc-600 font-bold uppercase tracking-widest pointer-events-none">
          {aspectRatio} Print Area
        </div>
      </div>
    </div>
  );
}
