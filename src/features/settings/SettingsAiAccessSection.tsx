import React from "react";
import {
  Bot,
  CheckCircle2,
  Copy,
  Globe,
  KeyRound,
  Link2,
  LoaderCircle,
  Server,
  ShieldCheck,
  Trash2,
  Ban,
} from "lucide-react";
import { ConfirmActionDialog } from "../../components/ConfirmActionDialog";

type PendingAiKeyAction = {
  kind: "revoke" | "delete";
  id: number;
  label: string;
};

const MAX_AI_ACCESS_RATE_LIMIT_PER_MIN = 10000;

type AiAccessBundle = {
  baseUrl: string;
  apiBaseUrl: string;
  schemaUrl: string;
  endpointsUrl: string;
  authHeaderValue: string;
  configText: string;
  promptText: string;
};

type SettingsAiAccessSectionProps = {
  aiAccess: any | null;
  loadingAiAccess: boolean;
  publicBaseUrlDraft: string;
  setPublicBaseUrlDraft: (value: string) => void;
  savingPublicBaseUrl: boolean;
  handleSavePublicBaseUrl: () => void;
  newAiClient: { label: string; scopes: string; rate_limit_per_min: number };
  setNewAiClient: React.Dispatch<React.SetStateAction<{ label: string; scopes: string; rate_limit_per_min: number }>>;
  creatingAiClient: boolean;
  latestCreatedAiKey: any | null;
  workingAiKeyIds: Set<number>;
  handleCreateAiAccessKey: () => void;
  handleRevokeAiAccessKey: (id: number) => void;
  handleDeleteAiAccessKey: (id: number) => void;
  handleCopyText: (text: string, successMessage: string) => void;
  pendingAction: PendingAiKeyAction | null;
  onConfirmPendingAction: () => void;
  onDismissPendingAction: () => void;
};

function InfoRow({
  label,
  value,
  onCopy,
}: {
  label: string;
  value: string;
  onCopy?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-white/8 bg-white/3 p-3">
      <div className="mb-1 flex items-center justify-between gap-3">
        <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">{label}</p>
        {onCopy && (
          <button
            onClick={onCopy}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-bold uppercase tracking-widest text-zinc-300 transition hover:bg-white/10"
          >
            <Copy size={12} /> Copy
          </button>
        )}
      </div>
      <p className="break-all font-mono text-xs text-zinc-200">{value}</p>
    </div>
  );
}

function formatDate(value?: string | null) {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Never";
  return date.toLocaleString();
}

function AccessBundleCard({
  title,
  icon,
  description,
  bundle,
  handleCopyText,
  configLabel,
  promptLabel,
}: {
  title: string;
  icon: React.ReactNode;
  description: string;
  bundle: AiAccessBundle;
  handleCopyText: (text: string, successMessage: string) => void;
  configLabel: string;
  promptLabel: string;
}) {
  return (
    <div className="glass rounded-3xl p-8">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h3 className="flex items-center gap-2 text-xl font-bold">
            {icon}
            {title}
          </h3>
          <p className="mt-1 text-sm text-zinc-500">{description}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleCopyText(bundle.configText, configLabel)}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/15"
          >
            <Copy size={14} /> Copy Config
          </button>
          <button
            onClick={() => handleCopyText(bundle.promptText, promptLabel)}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 transition hover:bg-white/10"
          >
            <Bot size={14} /> Copy Prompt
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <InfoRow label="Base URL" value={bundle.baseUrl} onCopy={() => handleCopyText(bundle.baseUrl, `${title} base URL copied.`)} />
        <InfoRow label="External API Base" value={bundle.apiBaseUrl} onCopy={() => handleCopyText(bundle.apiBaseUrl, `${title} API base copied.`)} />
        <InfoRow label="OpenAPI Schema" value={bundle.schemaUrl} onCopy={() => handleCopyText(bundle.schemaUrl, `${title} schema URL copied.`)} />
        <InfoRow label="Endpoint Index" value={bundle.endpointsUrl} onCopy={() => handleCopyText(bundle.endpointsUrl, `${title} endpoint index copied.`)} />
        <InfoRow label="Auth Format" value={bundle.authHeaderValue} onCopy={() => handleCopyText(bundle.authHeaderValue, `${title} auth header copied.`)} />
      </div>
    </div>
  );
}

export function SettingsAiAccessSection({
  aiAccess,
  loadingAiAccess,
  publicBaseUrlDraft,
  setPublicBaseUrlDraft,
  savingPublicBaseUrl,
  handleSavePublicBaseUrl,
  newAiClient,
  setNewAiClient,
  creatingAiClient,
  latestCreatedAiKey,
  workingAiKeyIds,
  handleCreateAiAccessKey,
  handleRevokeAiAccessKey,
  handleDeleteAiAccessKey,
  handleCopyText,
  pendingAction,
  onConfirmPendingAction,
  onDismissPendingAction,
}: SettingsAiAccessSectionProps) {
  const isActionWorking = !!pendingAction && workingAiKeyIds.has(pendingAction.id);
  if (loadingAiAccess && !aiAccess) {
    return (
      <div className="glass rounded-3xl p-8">
        <div className="flex items-center gap-3 text-zinc-300">
          <LoaderCircle className="animate-spin text-emerald-400" size={18} />
          <span>Loading AI access configuration...</span>
        </div>
      </div>
    );
  }

  const localBundle = latestCreatedAiKey?.packs?.local || aiAccess?.local?.preferred;
  const publicBundle = latestCreatedAiKey?.packs?.public || aiAccess?.public;

  return (
    <div className="space-y-8">
      <div className="glass rounded-3xl p-8">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h3 className="flex items-center gap-2 text-xl font-bold">
              <ShieldCheck className="text-emerald-500" size={20} />
              Our API Key / AI Access
            </h3>
            <p className="mt-1 text-sm text-zinc-500">
              This section gives another AI everything it needs to control Yerla directly without pressing buttons.
              Create a dedicated external API key, copy the schema URL, and hand over the generated access pack.
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-[11px] text-emerald-200">
            <p className="font-bold uppercase tracking-widest">Safe by default</p>
            <p className="mt-1 text-emerald-100/80">{aiAccess?.keyVisibilityNote}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-white/8 bg-white/3 p-4">
            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Local origins auto-allowed</p>
            <p className="mt-2 text-sm text-zinc-200">{(aiAccess?.loopbackOrigins || []).join(", ")}</p>
          </div>
          <div className="rounded-2xl border border-white/8 bg-white/3 p-4">
            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Configured extra origins</p>
            <p className="mt-2 text-sm text-zinc-200">
              {aiAccess?.configuredCorsOrigins?.length ? aiAccess.configuredCorsOrigins.join(", ") : "None"}
            </p>
          </div>
          <div className="rounded-2xl border border-white/8 bg-white/3 p-4">
            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Master secret</p>
            <p className="mt-2 text-sm text-zinc-200">
              {aiAccess?.masterSecretConfigured ? "Configured" : "Not configured"}
            </p>
          </div>
        </div>
      </div>

      {localBundle && (
        <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
          <AccessBundleCard
            title="Local AI Access"
            icon={<Server className="text-emerald-500" size={20} />}
            description="Use this when the AI is running on the same PC."
            bundle={localBundle}
            handleCopyText={handleCopyText}
            configLabel={latestCreatedAiKey ? "Local AI access pack copied." : "Local AI config copied."}
            promptLabel={latestCreatedAiKey ? "Local AI prompt copied." : "Local AI prompt template copied."}
          />

          <div className="glass rounded-3xl p-8">
            <div className="mb-5">
              <h3 className="flex items-center gap-2 text-xl font-bold">
                <Globe className="text-blue-400" size={20} />
                Online / Remote AI Access
              </h3>
              <p className="mt-1 text-sm text-zinc-500">
                Save your public app URL here after you expose Yerla through your own domain, tunnel, or proxy.
              </p>
            </div>

            <div className="mb-5 space-y-3">
              <label className="block text-xs font-bold uppercase tracking-widest text-zinc-500">Public Base URL</label>
              <div className="flex gap-3">
                <input
                  type="text"
                  value={publicBaseUrlDraft}
                  onChange={(e) => setPublicBaseUrlDraft(e.target.value)}
                  placeholder="https://your-domain-or-tunnel.example"
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white outline-none transition focus:border-emerald-500/40"
                />
                <button
                  onClick={handleSavePublicBaseUrl}
                  disabled={savingPublicBaseUrl}
                  className="shrink-0 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm font-bold text-emerald-300 transition hover:bg-emerald-500/15 disabled:opacity-50"
                >
                  {savingPublicBaseUrl ? <LoaderCircle size={16} className="animate-spin" /> : "Save"}
                </button>
              </div>
              <p className="text-[11px] text-zinc-500">
                Paste either your root app URL or the full `/api/external` URL. The app will normalize it safely.
              </p>
            </div>

            {publicBundle ? (
              <div className="space-y-3">
                <InfoRow label="Public Base URL" value={publicBundle.baseUrl} onCopy={() => handleCopyText(publicBundle.baseUrl, "Public base URL copied.")} />
                <InfoRow label="Public OpenAPI Schema" value={publicBundle.schemaUrl} onCopy={() => handleCopyText(publicBundle.schemaUrl, "Public schema URL copied.")} />
                <div className="flex gap-2 pt-2">
                  <button
                    onClick={() => handleCopyText(publicBundle.configText, latestCreatedAiKey ? "Online AI access pack copied." : "Online AI config copied.")}
                    className="inline-flex items-center gap-2 rounded-xl border border-blue-500/20 bg-blue-500/10 px-3 py-2 text-xs font-bold text-blue-300 transition hover:bg-blue-500/15"
                  >
                    <Copy size={14} /> Copy Online Config
                  </button>
                  <button
                    onClick={() => handleCopyText(publicBundle.promptText, latestCreatedAiKey ? "Online AI prompt copied." : "Online AI prompt template copied.")}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 transition hover:bg-white/10"
                  >
                    <Bot size={14} /> Copy Online Prompt
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/8 bg-white/3 p-4 text-sm text-zinc-400">
                No public URL saved yet. Local AI use already works. Save a public URL here when you want an online AI
                to reach this app through your tunnel or domain.
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        <div className="glass rounded-3xl p-8">
          <div className="mb-5">
            <h3 className="flex items-center gap-2 text-xl font-bold">
              <KeyRound className="text-emerald-500" size={20} />
              Create AI Access Key
            </h3>
            <p className="mt-1 text-sm text-zinc-500">
              Create a dedicated external key for another AI. The full plaintext key is shown once here, then only the prefix remains.
            </p>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-widest text-zinc-500">Label</label>
              <input
                type="text"
                value={newAiClient.label}
                onChange={(e) => setNewAiClient((prev) => ({ ...prev, label: e.target.value }))}
                placeholder="e.g. Claude Desktop Full Access"
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white outline-none transition focus:border-emerald-500/40"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-widest text-zinc-500">Scope</label>
                <select
                  value={newAiClient.scopes}
                  onChange={(e) => setNewAiClient((prev) => ({ ...prev, scopes: e.target.value }))}
                  className="w-full rounded-xl border border-white/10 bg-zinc-900 px-4 py-3 text-white outline-none transition focus:border-emerald-500/40"
                >
                  <option value="admin">Admin - full access</option>
                  <option value="write">Write - read and write</option>
                  <option value="read">Read only</option>
                  <option value="*">Legacy wildcard</option>
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-widest text-zinc-500">Rate Limit / Min</label>
                <input
                  type="number"
                  min={1}
                  max={MAX_AI_ACCESS_RATE_LIMIT_PER_MIN}
                  value={newAiClient.rate_limit_per_min}
                  onChange={(e) => setNewAiClient((prev) => ({ ...prev, rate_limit_per_min: Number(e.target.value) || 0 }))}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white outline-none transition focus:border-emerald-500/40"
                />
              </div>
            </div>

            <button
              onClick={handleCreateAiAccessKey}
              disabled={creatingAiClient}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm font-bold text-emerald-300 transition hover:bg-emerald-500/15 disabled:opacity-50"
            >
              {creatingAiClient ? <LoaderCircle size={16} className="animate-spin" /> : <KeyRound size={16} />}
              {creatingAiClient ? "Creating AI Key..." : "Create AI Key"}
            </button>
          </div>
        </div>

        <div className="glass rounded-3xl p-8">
          <div className="mb-5">
            <h3 className="flex items-center gap-2 text-xl font-bold">
              <Bot className="text-emerald-500" size={20} />
              Existing AI Keys
            </h3>
            <p className="mt-1 text-sm text-zinc-500">
              Existing keys show prefix only. Create a new one any time you need a copyable full token again.
            </p>
          </div>

          <div className="space-y-3">
            {(aiAccess?.externalApiKeys || []).map((key: any) => {
              const isBusy = workingAiKeyIds.has(key.id);
              return (
                <div key={key.id} className="rounded-2xl border border-white/10 bg-white/4 p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold text-zinc-100">{key.label}</p>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${key.is_active ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-700 text-zinc-300"}`}>
                          {key.is_active ? "Active" : "Revoked"}
                        </span>
                        <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-300">
                          {key.scopes}
                        </span>
                      </div>
                      <p className="mt-2 font-mono text-xs text-zinc-400">{key.key_prefix}...</p>
                      <p className="mt-2 text-[11px] text-zinc-500">
                        Requests: {key.request_count} | Rate limit: {key.rate_limit_per_min}/min | Last used: {formatDate(key.last_used_at)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleRevokeAiAccessKey(key.id)}
                        disabled={isBusy || !key.is_active}
                        className="inline-flex items-center gap-1 rounded-lg border border-yellow-500/20 bg-yellow-500/10 px-3 py-2 text-xs font-bold text-yellow-300 transition hover:bg-yellow-500/15 disabled:opacity-50"
                      >
                        {isBusy ? <LoaderCircle size={14} className="animate-spin" /> : <Ban size={14} />}
                        Revoke
                      </button>
                      <button
                        onClick={() => handleDeleteAiAccessKey(key.id)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-300 transition hover:bg-red-500/15 disabled:opacity-50"
                      >
                        {isBusy ? <LoaderCircle size={14} className="animate-spin" /> : <Trash2 size={14} />}
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            {!aiAccess?.externalApiKeys?.length && (
              <div className="rounded-2xl border border-dashed border-white/10 bg-white/3 p-6 text-center text-sm text-zinc-500">
                No dedicated AI access keys created yet.
              </div>
            )}
          </div>
        </div>
      </div>

      {latestCreatedAiKey && (
        <div className="glass rounded-3xl border border-emerald-500/20 p-8">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <h3 className="flex items-center gap-2 text-xl font-bold">
                <CheckCircle2 className="text-emerald-400" size={20} />
                Latest Created AI Key
              </h3>
              <p className="mt-1 text-sm text-zinc-500">
                Copy this now. After you leave this screen, only the key prefix remains stored.
              </p>
            </div>
            <button
              onClick={() => handleCopyText(latestCreatedAiKey.key.key, "AI key copied.")}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/15"
            >
              <Copy size={14} /> Copy Full Key
            </button>
          </div>

          <div className="space-y-3">
            <InfoRow label="Full AI Key" value={latestCreatedAiKey.key.key} onCopy={() => handleCopyText(latestCreatedAiKey.key.key, "AI key copied.")} />
            <InfoRow label="Label" value={latestCreatedAiKey.key.label} />
            <InfoRow label="Scope" value={latestCreatedAiKey.key.scopes} />
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <button
              onClick={() => handleCopyText(latestCreatedAiKey.packs.local.configText, "Local AI access pack copied.")}
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 transition hover:bg-white/10"
            >
              <Link2 size={14} /> Copy Local Pack
            </button>
            <button
              onClick={() => handleCopyText(latestCreatedAiKey.packs.combinedPrompt, "AI control prompt copied.")}
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 transition hover:bg-white/10"
            >
              <Bot size={14} /> Copy AI Prompt
            </button>
            {latestCreatedAiKey.packs.public && (
              <button
                onClick={() => handleCopyText(latestCreatedAiKey.packs.public.configText, "Online AI access pack copied.")}
                className="inline-flex items-center gap-2 rounded-xl border border-blue-500/20 bg-blue-500/10 px-3 py-2 text-xs font-bold text-blue-300 transition hover:bg-blue-500/15"
              >
                <Globe size={14} /> Copy Online Pack
              </button>
            )}
          </div>
        </div>
      )}

      <ConfirmActionDialog
        isOpen={!!pendingAction}
        title={pendingAction?.kind === "revoke" ? "Revoke this AI access key?" : "Delete this AI access key?"}
        highlightName={pendingAction?.label}
        description={
          pendingAction?.kind === "revoke"
            ? "will stop working immediately. The key row stays in your list so you can audit it, but any AI client using it will be rejected."
            : "will be permanently removed. This is irreversible - the key prefix and stats will be gone too."
        }
        icon={pendingAction?.kind === "revoke" ? Ban : Trash2}
        tone={pendingAction?.kind === "revoke" ? "warning" : "danger"}
        confirmLabel={pendingAction?.kind === "revoke" ? "Yes, Revoke" : "Yes, Delete"}
        workingLabel={pendingAction?.kind === "revoke" ? "Revoking..." : "Deleting..."}
        isWorking={isActionWorking}
        willRemove={
          pendingAction?.kind === "revoke"
            ? ["Bearer-token access for any AI client using this key", "Future requests with this key (HTTP 401)"]
            : ["The key row and prefix from your list", "Usage stats (requests, last-used) for this key"]
        }
        willKeep={
          pendingAction?.kind === "revoke"
            ? ["Other active AI keys", "Your Gemini / Printify settings", "Past audit logs for this key"]
            : ["Other AI keys you've created", "Designs already generated or published via this key"]
        }
        onConfirm={onConfirmPendingAction}
        onCancel={onDismissPendingAction}
      />
    </div>
  );
}
