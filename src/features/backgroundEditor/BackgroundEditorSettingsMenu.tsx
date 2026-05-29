import React from "react";
import { Cpu, Settings } from "lucide-react";
import type { BackgroundEditorAiEngine } from "./backgroundEditorTypes";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  aiEngine: BackgroundEditorAiEngine;
  onChangeEngine: (engine: BackgroundEditorAiEngine) => void;
};

export function BackgroundEditorSettingsMenu({
  isOpen,
  onClose,
  aiEngine,
  onChangeEngine,
}: Props) {
  if (!isOpen) return null;

  return (
    <>
      <button
        type="button"
        aria-label="Close background editor settings"
        onClick={onClose}
        className="fixed inset-0 z-[131] bg-transparent"
      />
      <div className="absolute right-6 top-[76px] z-[132] w-[280px] rounded-[20px] border border-white/10 bg-[#11141a] p-4 shadow-2xl shadow-black/50">
        <div className="mb-4 flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-200">
            <Settings size={16} />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-zinc-500">Editor Settings</p>
            <p className="text-sm font-semibold text-white">AI Engine</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {([
            {
              key: "browser" as const,
              title: "Browser AI",
              copy: "Runs directly inside Yerla. Easiest setup.",
            },
            {
              key: "local" as const,
              title: "Local Server",
              copy: "Uses an optional Python backend on port 8787.",
            },
          ]).map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => onChangeEngine(option.key)}
              className={`rounded-2xl border p-3 text-left transition ${
                aiEngine === option.key
                  ? "border-emerald-400/35 bg-emerald-500/12 text-white"
                  : "border-white/8 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.06]"
              }`}
            >
              <div className="mb-2 flex items-center gap-2">
                <Cpu size={14} className={aiEngine === option.key ? "text-emerald-300" : "text-zinc-500"} />
                <span className="text-xs font-bold">{option.title}</span>
              </div>
              <p className="text-[11px] leading-5 text-zinc-500">{option.copy}</p>
            </button>
          ))}
        </div>

        <p className="mt-3 text-[11px] leading-5 text-zinc-500">
          Local mode routes through Yerla to an optional Python server on <code>http://127.0.0.1:8787</code>. If that server is unavailable, the editor falls back to Browser AI automatically. Browser AI may download model assets on first use.
        </p>
      </div>
    </>
  );
}
