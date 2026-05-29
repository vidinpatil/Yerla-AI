import React from "react";
import { ArrowUp, ArrowDown, RotateCcw, Star, Trash2, Plus, Brain, Save, LoaderCircle } from "lucide-react";

type SeoModelLists = {
  text: string[];
  vision: string[];
  defaults: {
    text: string[];
    vision: string[];
  };
};

type SeoModelListKind = "text" | "vision";

// Validation mirror of services/seoModels.ts so we can catch obviously-bad IDs
// (whitespace, garbage characters) before they round-trip to the server.
const MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,79}$/i;

function isValidModelId(value: string) {
  return MODEL_ID_PATTERN.test(value);
}

async function fetchSeoModels(): Promise<SeoModelLists> {
  const response = await fetch("/api/settings/seo-models");
  if (!response.ok) {
    const message = await response.json().catch(() => ({}));
    throw new Error(message?.error || "Failed to load SEO model lists");
  }
  return response.json();
}

async function saveSeoModels(payload: { text?: string[]; vision?: string[] }): Promise<SeoModelLists> {
  const response = await fetch("/api/settings/seo-models", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || "Failed to save SEO model lists");
  }
  return data;
}

function moveItemUp(list: string[], index: number) {
  if (index <= 0 || index >= list.length) return list;
  const next = [...list];
  [next[index - 1], next[index]] = [next[index], next[index - 1]];
  return next;
}

function moveItemDown(list: string[], index: number) {
  if (index < 0 || index >= list.length - 1) return list;
  const next = [...list];
  [next[index], next[index + 1]] = [next[index + 1], next[index]];
  return next;
}

function moveItemToTop(list: string[], index: number) {
  if (index <= 0 || index >= list.length) return list;
  const next = [...list];
  const [picked] = next.splice(index, 1);
  return [picked, ...next];
}

type ModelListEditorProps = {
  title: string;
  description: string;
  kind: SeoModelListKind;
  models: string[];
  defaults: string[];
  draftValue: string;
  draftError: string;
  onDraftChange: (value: string) => void;
  onAdd: () => void;
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
  onMakeDefault: (index: number) => void;
  onRemove: (index: number) => void;
  onResetToDefaults: () => void;
  dirty: boolean;
};

function ModelListEditor({
  title,
  description,
  models,
  defaults,
  draftValue,
  draftError,
  onDraftChange,
  onAdd,
  onMoveUp,
  onMoveDown,
  onMakeDefault,
  onRemove,
  onResetToDefaults,
  dirty,
}: ModelListEditorProps) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/20 p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h4 className="font-bold text-zinc-100 flex items-center gap-2 min-h-[1.75rem]">
            <Brain size={16} className="text-emerald-400" />
            {title}
            {dirty && <span className="text-[10px] uppercase tracking-widest text-amber-400">Unsaved</span>}
          </h4>
          {/* Reserve 2-line height so the description never pushes the model
              list below it out of alignment with the sibling card next to it.
              Some titles wrap to 1 line, others to 2 — without this min-h every
              row downstream would sit at a different y position across the two
              cards. */}
          <p className="mt-1 text-[11px] text-zinc-500 leading-relaxed min-h-[2.25rem]">{description}</p>
        </div>
        <button
          type="button"
          onClick={onResetToDefaults}
          className="shrink-0 whitespace-nowrap rounded-lg border border-white/10 px-2 py-1 text-[11px] text-zinc-400 hover:bg-white/5 flex items-center gap-1"
          title="Reset this list to the recommended defaults"
        >
          <RotateCcw size={12} />
          Reset to defaults
        </button>
      </div>

      <ol className="space-y-2">
        {models.length === 0 && (
          <li className="text-[11px] text-zinc-500 italic">No models configured — add one below or click "Reset to defaults".</li>
        )}
        {models.map((model, index) => {
          const isFirst = index === 0;
          const isLast = index === models.length - 1;
          return (
            <li
              key={`${model}-${index}`}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 transition-colors ${
                isFirst
                  ? "border-emerald-500/40 bg-emerald-500/10"
                  : "border-white/8 bg-black/30"
              }`}
            >
              <span className="text-[10px] font-mono text-zinc-500 w-5 text-right">#{index + 1}</span>
              {isFirst && (
                <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-300 flex items-center gap-1">
                  <Star size={10} fill="currentColor" />
                  Default
                </span>
              )}
              <span className="flex-1 font-mono text-xs text-zinc-200 truncate" title={model}>{model}</span>
              <button
                type="button"
                onClick={() => onMakeDefault(index)}
                disabled={isFirst}
                className="shrink-0 whitespace-nowrap rounded-md border border-white/10 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/5 disabled:opacity-30"
                title="Make this the default (move to top)"
              >
                Make default
              </button>
              <button
                type="button"
                onClick={() => onMoveUp(index)}
                disabled={isFirst}
                className="rounded-md p-1 text-zinc-400 hover:bg-white/5 disabled:opacity-30"
                title="Move up"
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                onClick={() => onMoveDown(index)}
                disabled={isLast}
                className="rounded-md p-1 text-zinc-400 hover:bg-white/5 disabled:opacity-30"
                title="Move down"
              >
                <ArrowDown size={14} />
              </button>
              <button
                type="button"
                onClick={() => onRemove(index)}
                className="rounded-md p-1 text-red-400 hover:bg-red-500/10"
                title="Remove this model"
              >
                <Trash2 size={14} />
              </button>
            </li>
          );
        })}
      </ol>

      <div className="space-y-1.5">
        <div className="flex items-stretch gap-2">
          <input
            type="text"
            value={draftValue}
            onChange={(event) => onDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onAdd();
              }
            }}
            placeholder="e.g. gemma-4-31b-it"
            className="flex-1 rounded-xl bg-zinc-900 border border-white/10 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-emerald-500/50"
          />
          <button
            type="button"
            onClick={onAdd}
            disabled={!draftValue.trim() || !isValidModelId(draftValue.trim())}
            className="rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-30 px-3 text-sm text-white flex items-center gap-1"
          >
            <Plus size={14} />
            Add
          </button>
        </div>
        {draftError && <p className="text-[10px] text-red-400">{draftError}</p>}
        <p className="text-[10px] text-zinc-600">
          Recommended defaults: <span className="font-mono">{defaults.join(" → ")}</span>
        </p>
      </div>
    </div>
  );
}

export function SettingsSeoModelsSection() {
  const [state, setState] = React.useState<SeoModelLists | null>(null);
  const [savedSnapshot, setSavedSnapshot] = React.useState<SeoModelLists | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string>("");
  const [successAt, setSuccessAt] = React.useState<number>(0);

  const [textDraft, setTextDraft] = React.useState("");
  const [textDraftError, setTextDraftError] = React.useState("");
  const [visionDraft, setVisionDraft] = React.useState("");
  const [visionDraftError, setVisionDraftError] = React.useState("");

  React.useEffect(() => {
    let cancelled = false;
    fetchSeoModels()
      .then((data) => {
        if (cancelled) return;
        setState(data);
        setSavedSnapshot(data);
        setLoading(false);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(err.message);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const dirtyText = React.useMemo(() => {
    if (!state || !savedSnapshot) return false;
    return state.text.join("|") !== savedSnapshot.text.join("|");
  }, [state, savedSnapshot]);

  const dirtyVision = React.useMemo(() => {
    if (!state || !savedSnapshot) return false;
    return state.vision.join("|") !== savedSnapshot.vision.join("|");
  }, [state, savedSnapshot]);

  const dirty = dirtyText || dirtyVision;

  function updateList(kind: SeoModelListKind, next: string[]) {
    setState((current) => (current ? { ...current, [kind]: next } : current));
  }

  function handleAdd(kind: SeoModelListKind) {
    if (!state) return;
    const draftRaw = kind === "text" ? textDraft : visionDraft;
    const setDraft = kind === "text" ? setTextDraft : setVisionDraft;
    const setDraftError = kind === "text" ? setTextDraftError : setVisionDraftError;
    const candidate = draftRaw.trim();
    if (!candidate) return;
    if (!isValidModelId(candidate)) {
      setDraftError("Model id can only contain letters, numbers, dots, dashes, and underscores.");
      return;
    }
    if (state[kind].includes(candidate)) {
      setDraftError("That model is already in the list.");
      return;
    }
    updateList(kind, [...state[kind], candidate]);
    setDraft("");
    setDraftError("");
  }

  function handleRemove(kind: SeoModelListKind, index: number) {
    if (!state) return;
    updateList(kind, state[kind].filter((_, i) => i !== index));
  }

  function handleMoveUp(kind: SeoModelListKind, index: number) {
    if (!state) return;
    updateList(kind, moveItemUp(state[kind], index));
  }

  function handleMoveDown(kind: SeoModelListKind, index: number) {
    if (!state) return;
    updateList(kind, moveItemDown(state[kind], index));
  }

  function handleMakeDefault(kind: SeoModelListKind, index: number) {
    if (!state) return;
    updateList(kind, moveItemToTop(state[kind], index));
  }

  function handleResetToDefaults(kind: SeoModelListKind) {
    if (!state) return;
    updateList(kind, [...state.defaults[kind]]);
  }

  async function handleSave() {
    if (!state) return;
    setSaving(true);
    setError("");
    try {
      const payload: { text?: string[]; vision?: string[] } = {};
      if (dirtyText) payload.text = state.text;
      if (dirtyVision) payload.vision = state.vision;
      const next = await saveSeoModels(payload);
      setState(next);
      setSavedSnapshot(next);
      setSuccessAt(Date.now());
    } catch (err: any) {
      setError(err?.message || "Failed to save SEO model lists");
    } finally {
      setSaving(false);
    }
  }

  function handleDiscard() {
    if (!savedSnapshot) return;
    setState(savedSnapshot);
    setTextDraft("");
    setVisionDraft("");
    setTextDraftError("");
    setVisionDraftError("");
    setError("");
  }

  if (loading) {
    return (
      <div className="glass p-8 rounded-3xl flex items-center gap-2 text-sm text-zinc-400">
        <LoaderCircle size={16} className="animate-spin" />
        Loading SEO model configuration…
      </div>
    );
  }

  if (!state) {
    return (
      <div className="glass p-8 rounded-3xl">
        <p className="text-sm text-red-400">{error || "Failed to load SEO model lists."}</p>
      </div>
    );
  }

  return (
    <div className="glass p-8 rounded-3xl space-y-6">
      <header>
        <h3 className="text-xl font-bold flex items-center gap-2">
          <Brain className="text-emerald-500" size={20} />
          SEO Models
        </h3>
        <p className="mt-1 text-[11px] text-zinc-500 leading-relaxed max-w-2xl">
          Position 1 is the model that runs first. Numbers 2 and beyond are fallbacks tried only if
          the previous model fails (timeout, overloaded, rate-limited). The quality gate runs on every
          attempt, so reordering or swapping models never lowers output quality. Add any new Google
          Generative AI text model id here the moment it ships — no code change required.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ModelListEditor
          title="Listing copy (Etsy / Amazon SEO)"
          description="Used to draft titles, descriptions, bullets, and tags. Position 1 runs first."
          kind="text"
          models={state.text}
          defaults={state.defaults.text}
          draftValue={textDraft}
          draftError={textDraftError}
          onDraftChange={(value) => {
            setTextDraft(value);
            setTextDraftError("");
          }}
          onAdd={() => handleAdd("text")}
          onMoveUp={(index) => handleMoveUp("text", index)}
          onMoveDown={(index) => handleMoveDown("text", index)}
          onMakeDefault={(index) => handleMakeDefault("text", index)}
          onRemove={(index) => handleRemove("text", index)}
          onResetToDefaults={() => handleResetToDefaults("text")}
          dirty={dirtyText}
        />
        <ModelListEditor
          title="Image vision (artwork analysis)"
          description="Used to read the artwork and extract image-only facts that feed SEO drafts."
          kind="vision"
          models={state.vision}
          defaults={state.defaults.vision}
          draftValue={visionDraft}
          draftError={visionDraftError}
          onDraftChange={(value) => {
            setVisionDraft(value);
            setVisionDraftError("");
          }}
          onAdd={() => handleAdd("vision")}
          onMoveUp={(index) => handleMoveUp("vision", index)}
          onMoveDown={(index) => handleMoveDown("vision", index)}
          onMakeDefault={(index) => handleMakeDefault("vision", index)}
          onRemove={(index) => handleRemove("vision", index)}
          onResetToDefaults={() => handleResetToDefaults("vision")}
          dirty={dirtyVision}
        />
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      <div className="flex items-center justify-end gap-2">
        {successAt > 0 && Date.now() - successAt < 4000 && (
          <span className="text-[11px] text-emerald-400">Saved.</span>
        )}
        <button
          type="button"
          onClick={handleDiscard}
          disabled={!dirty || saving}
          className="rounded-xl border border-white/10 px-3 py-2 text-xs text-zinc-300 hover:bg-white/5 disabled:opacity-30"
        >
          Discard changes
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!dirty || saving}
          className="rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-30 px-4 py-2 text-xs font-bold text-white flex items-center gap-2"
        >
          {saving ? <LoaderCircle size={14} className="animate-spin" /> : <Save size={14} />}
          Save
        </button>
      </div>
    </div>
  );
}
