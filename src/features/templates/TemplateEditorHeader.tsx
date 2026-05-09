import React from 'react';
import { X } from 'lucide-react';

type TemplateEditorHeaderProps = {
  editingTemplate: any;
  onToggleActive: () => void;
  onClose: () => void;
};

export function TemplateEditorHeader({
  editingTemplate,
  onToggleActive,
  onClose,
}: TemplateEditorHeaderProps) {
  return (
    <div className="p-7 border-b border-zinc-800 flex justify-between items-center bg-zinc-900/80">
      <div>
        <h3 className="text-xl font-bold">{editingTemplate.id ? 'Edit Template' : 'Create New Template'}</h3>
        <div className="mt-0.5 flex flex-wrap items-center gap-2">
          <p className="text-zinc-500 text-xs">Configure blueprint, print provider, variants and pricing</p>
          {editingTemplate.store_name && (
            <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              {editingTemplate.store_name}
              {editingTemplate.marketplace ? ` • ${editingTemplate.marketplace}` : ""}
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2.5 bg-zinc-800/60 px-3 py-2 rounded-xl border border-zinc-700/50">
          <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Active</span>
          <button
            onClick={onToggleActive}
            className={`w-10 h-5 rounded-full transition-all relative ${
              editingTemplate.is_active !== false ? 'bg-emerald-500' : 'bg-zinc-700'
            }`}
          >
            <div
              className="absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all shadow-sm"
              style={{ left: editingTemplate.is_active !== false ? '22px' : '2px' }}
            />
          </button>
        </div>
        <button onClick={onClose} className="p-2 text-zinc-500 hover:text-white transition-colors">
          <X size={20} />
        </button>
      </div>
    </div>
  );
}
