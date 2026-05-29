import React from "react";
import { Check, Download, Eye, LoaderCircle, Settings, Upload, X } from "lucide-react";

type Props = {
  title: string;
  isSaving: boolean;
  isSettingsOpen: boolean;
  canPreview: boolean;
  canExport: boolean;
  canSave: boolean;
  saveButtonLabel: string | null;
  onReplace: () => void;
  onPreview: () => void;
  onExport: () => void;
  onSave: () => void;
  onToggleSettings: () => void;
  onClose: () => void;
};

export function BackgroundEditorHeader({
  title,
  isSaving,
  isSettingsOpen,
  canPreview,
  canExport,
  canSave,
  saveButtonLabel,
  onReplace,
  onPreview,
  onExport,
  onSave,
  onToggleSettings,
  onClose,
}: Props) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/8 px-6 py-3.5">
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[0.30em] text-emerald-400">Yerla Background Removal Tool</p>
        <h2 className="truncate pr-4 text-[15px] font-bold text-white">{title}</h2>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onReplace}
          className="inline-flex h-[38px] items-center gap-2 whitespace-nowrap rounded-[14px] border border-white/10 bg-white/[0.04] px-4 text-[13px] font-bold text-zinc-100 transition hover:bg-white/[0.08]"
        >
          <Upload size={14} />
          Replace
        </button>
        <button
          type="button"
          onClick={onPreview}
          disabled={!canPreview}
          className="inline-flex h-[38px] items-center gap-2 whitespace-nowrap rounded-[14px] border border-white/10 bg-white/[0.04] px-4 text-[13px] font-bold text-zinc-100 transition hover:bg-white/[0.08] disabled:opacity-50"
        >
          <Eye size={14} />
          Preview
        </button>
        <button
          type="button"
          onClick={onExport}
          disabled={!canExport}
          className="inline-flex h-[38px] items-center gap-2 whitespace-nowrap rounded-[14px] border border-white/10 bg-white/[0.04] px-4 text-[13px] font-bold text-zinc-100 transition hover:bg-white/[0.08] disabled:opacity-50"
        >
          <Download size={14} />
          Export PNG
        </button>
        {saveButtonLabel && (
          <button
            type="button"
            onClick={onSave}
            disabled={!canSave || isSaving}
            className="inline-flex h-[38px] items-center gap-2 whitespace-nowrap rounded-[14px] bg-emerald-500 px-5 text-[13px] font-bold text-black transition hover:bg-emerald-400 disabled:opacity-60"
          >
            {isSaving ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}
            {saveButtonLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onToggleSettings}
          className={`rounded-[14px] border p-[10px] transition ${
            isSettingsOpen
              ? "border-emerald-400/35 bg-emerald-500/12 text-white"
              : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08] hover:text-white"
          }`}
        >
          <Settings size={16} />
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-[14px] border border-white/10 bg-white/[0.04] p-[10px] text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
