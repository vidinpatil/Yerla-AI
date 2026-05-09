import React from "react";
import { CheckCircle2 } from "lucide-react";
import type { AutomationSettings, AutomationStatusResponse } from "../../types";
import type { UpdateAutomationDraft } from "./automationUi";

type Props = {
  draft: AutomationSettings;
  templates: AutomationStatusResponse["templates"];
  updateDraft: UpdateAutomationDraft;
};

export default function AutomationTemplateSelection({ draft, templates, updateDraft }: Props) {
  const activeTemplates = templates.filter((template) => template.is_active);
  const selectedActiveTemplateCount = activeTemplates.filter((template) => draft.selectedTemplateIds.includes(template.id)).length;
  const hasTemplateSelection = draft.selectedTemplateIds.length > 0;

  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Template Selection</p>
          <p className="text-xs text-zinc-500 mt-1">
            Leave all unchecked to use every active template. Select a subset only when you want automation to publish into specific templates.
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-zinc-500">{activeTemplates.length} active template{activeTemplates.length === 1 ? "" : "s"}</p>
          <p className="text-xs text-zinc-400 mt-1">
            {hasTemplateSelection ? `${selectedActiveTemplateCount} selected active template${selectedActiveTemplateCount === 1 ? "" : "s"}` : "Using all active templates"}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => updateDraft((prev) => ({ ...prev, selectedTemplateIds: activeTemplates.map((template) => template.id) }))}
          className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold transition"
        >
          Select All Active
        </button>
        <button
          type="button"
          onClick={() => updateDraft((prev) => ({ ...prev, selectedTemplateIds: [] }))}
          className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold transition"
        >
          Clear Template Filter
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
        {templates.map((template) => {
          const checked = draft.selectedTemplateIds.includes(template.id);
          return (
            <button
              key={template.id}
              type="button"
              onClick={() => updateDraft((prev) => ({
                ...prev,
                selectedTemplateIds: checked
                  ? prev.selectedTemplateIds.filter((id) => id !== template.id)
                  : [...prev.selectedTemplateIds, template.id],
              }))}
              className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 text-left transition ${
                checked
                  ? "border-emerald-400/35 bg-emerald-500/10"
                  : template.is_active
                    ? "border-white/10 bg-white/5 hover:bg-white/10"
                    : "border-red-500/15 bg-red-500/5 hover:bg-red-500/10"
              }`}
            >
              <div>
                <p className="font-semibold text-sm">{template.name}</p>
                <p className={`text-xs mt-1 ${template.is_active ? "text-zinc-500" : "text-red-300"}`}>
                  {template.is_active ? "Active and ready for automation publish." : "Inactive template. Enable it in Printify before relying on it."}
                </p>
              </div>
              <div className={`h-5 w-5 rounded-md border flex items-center justify-center ${checked ? "border-emerald-400 bg-emerald-500 text-zinc-950" : "border-white/20"}`}>
                {checked ? <CheckCircle2 size={14} /> : null}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
