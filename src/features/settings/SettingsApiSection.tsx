import React from "react";
import { motion } from "motion/react";
import {
  CheckCircle,
  Database,
  LoaderCircle,
  RefreshCcw,
  Settings as SettingsIcon,
  Trash2,
  TriangleAlert,
  Zap,
} from "lucide-react";
import { ConfirmActionDialog } from "../../components/ConfirmActionDialog";

type SettingsApiSectionProps = {
  newKey: any;
  setNewKey: (value: any) => void;
  addingKey: "idle" | "adding" | "verifying" | "done";
  handleAddKey: () => void;
  apiKeys: any[];
  resettingKeys: boolean;
  handleResetKeys: () => void;
  handleClearInvalidKeys: () => void;
  testingKeyIds: Set<number>;
  handleTestKey: (id: number) => void;
  handleDeleteKey: (id: number) => void;
  clearInvalidConfirmOpen: boolean;
  clearingInvalid: boolean;
  onDismissClearInvalid: () => void;
  onConfirmClearInvalid: () => void;
};

export function SettingsApiSection({
  newKey,
  setNewKey,
  addingKey,
  handleAddKey,
  apiKeys,
  resettingKeys,
  handleResetKeys,
  handleClearInvalidKeys,
  testingKeyIds,
  handleTestKey,
  handleDeleteKey,
  clearInvalidConfirmOpen,
  clearingInvalid,
  onDismissClearInvalid,
  onConfirmClearInvalid,
}: SettingsApiSectionProps) {
  const safeApiKeys = Array.isArray(apiKeys) ? apiKeys : [];
  const invalidKeyCount = safeApiKeys.filter(
    (k) => k.label !== "Default System Key" && k.is_verified !== 1,
  ).length;

  return (
    <>
    <div className="grid grid-cols-2 gap-8">
      <div className="glass p-8 rounded-3xl space-y-6">
        <h3 className="text-xl font-bold flex items-center gap-2">
          <SettingsIcon className="text-emerald-500" size={20} />
          API Configuration
        </h3>

        <div className="space-y-4">
          <div className="p-3 bg-blue-500/8 border border-blue-500/20 rounded-xl text-[11px] text-zinc-400 leading-relaxed space-y-1">
            <p className="font-bold text-blue-300">Key Pools - How Quota Works</p>
            <p><span className="text-emerald-400 font-bold">Text + SEO</span> - <span className="text-white font-bold">gemini-2.5-flash / flash-lite</span> - <span className="text-yellow-400 font-bold">SHARED 1,000 req/day</span> - trends, keywords, ideas, SEO</p>
            <p><span className="text-purple-400 font-bold">Image keys</span> - <span className="text-white font-bold">gemini-2.5-flash-image</span> - 500 images/day (separate quota)</p>
            <p className="text-yellow-400/80 text-[10px] pt-0.5">Text + SEO use the same model = same 1,000/day limit shared between them</p>
            <p className="text-orange-300/90 text-[10px]">Google Search grounding (used by Scan, Deep Dive, Keywords): <span className="font-bold text-orange-200">5,000 free queries/month</span> across all requests. Exceeding this costs $14/1,000 queries - monitor usage in AI Studio.</p>
            <p className="text-zinc-500 pt-1">Universal (All) - one key handles everything. Best if you have just 1 key.</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Key Type</label>
              <select
                value={newKey.key_type}
                onChange={(e) => setNewKey({ ...newKey, key_type: e.target.value })}
                className="w-full bg-zinc-900 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-emerald-500/50 transition-all"
              >
                <option value="all">Universal - All Tasks (1 key for everything)</option>
                <option value="text">Text only - Trends / Keywords / Ideas (1,000/day)</option>
                <option value="image">Image only - Generation (500/day)</option>
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Label</label>
              <input
                type="text"
                placeholder="e.g. Text Key 1"
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                value={newKey.label}
                onChange={(e) => setNewKey({ ...newKey, label: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Gemini API Key</label>
            <input
              type="password"
              placeholder="Paste your API key here"
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
              value={newKey.key}
              onChange={(e) => setNewKey({ ...newKey, key: e.target.value })}
            />
          </div>

          <motion.button
            onClick={handleAddKey}
            disabled={addingKey !== "idle"}
            whileTap={{ scale: addingKey === "idle" ? 0.96 : 1 }}
            transition={{ type: "spring", stiffness: 500, damping: 30 }}
            className={`w-full py-3 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 ${
              addingKey === "verifying"
                ? "bg-blue-500/20 border border-blue-500/30 text-blue-400"
                : addingKey === "done"
                ? "bg-emerald-500/20 border border-emerald-500/30 text-emerald-400"
                : "btn-primary"
            }`}
          >
            {addingKey === "adding" && <><LoaderCircle size={16} className="animate-spin" /> Adding...</>}
            {addingKey === "verifying" && <><LoaderCircle size={16} className="animate-spin" /> Verifying key...</>}
            {addingKey === "done" && <><CheckCircle size={16} /> Key added & verified!</>}
            {addingKey === "idle" && <>Add {newKey.key_type === "image" ? "Image" : newKey.key_type === "all" ? "Universal" : "Text"} Key</>}
          </motion.button>
        </div>
      </div>

      <div className="glass p-8 rounded-3xl space-y-6">
        <div className="flex items-center justify-between">
          <h3 className="text-xl font-bold flex items-center gap-2">
            <Database className="text-emerald-500" size={20} />
            Active Keys
          </h3>
          <div className="flex items-center gap-3">
            <button
              onClick={handleResetKeys}
              disabled={resettingKeys}
              className="text-[10px] font-bold uppercase tracking-widest text-emerald-500 hover:text-emerald-400 transition-colors flex items-center gap-1 group disabled:opacity-50"
            >
              {resettingKeys
                ? <><LoaderCircle size={12} className="animate-spin" /> Resetting...</>
                : <><RefreshCcw size={12} className="group-hover:rotate-180 transition-transform duration-500" /> Reset All</>}
            </button>
            <button
              onClick={handleClearInvalidKeys}
              className="text-[10px] font-bold uppercase tracking-widest text-red-500 hover:text-red-400 transition-colors flex items-center gap-1 group"
            >
              <Trash2 size={12} /> Clear Invalid
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {safeApiKeys.map((key) => {
            const isSystemKey = key.label === "Default System Key";
            return (
              <motion.div
                key={key.id}
                layout
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 400, damping: 25 }}
                className={`flex items-center justify-between p-4 border rounded-2xl spring-card ${isSystemKey ? "bg-emerald-500/5 border-emerald-500/15" : key.is_verified !== 1 && !isSystemKey ? "bg-red-500/5 border-red-500/20" : "bg-white/5 border-white/10"}`}
              >
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-bold">{key.label}</p>
                    {isSystemKey && (
                      <span className="text-[9px] font-bold text-emerald-500 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded-full uppercase tracking-wider">AI Studio</span>
                    )}
                    {key.is_verified === 1 && (
                      <span className="text-[9px] font-bold text-blue-400 bg-blue-500/10 border border-blue-500/20 px-1.5 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1">
                        <CheckCircle size={8} /> Verified
                      </span>
                    )}
                    {key.is_verified !== 1 && !isSystemKey && (
                      <span className="text-[9px] font-bold text-red-400 bg-red-500/10 border border-red-500/20 px-1.5 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1">
                        <TriangleAlert size={8} /> Unverified
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`w-2 h-2 rounded-full ${
                      key.is_verified !== 1 && !isSystemKey
                        ? "bg-red-500"
                        : key.rate_limited_until && new Date(key.rate_limited_until) > new Date()
                        ? "bg-yellow-500 animate-pulse"
                        : key.status === "active"
                        ? "bg-emerald-500"
                        : key.status === "exhausted"
                        ? "bg-orange-500"
                        : "bg-red-500"
                    }`} />
                    <span className="text-[10px] uppercase font-bold tracking-wider">
                      {key.is_verified !== 1 && !isSystemKey ? (
                        <span className="text-red-400">Inactive - Unverified</span>
                      ) : key.rate_limited_until && new Date(key.rate_limited_until) > new Date() ? (
                        <span className="text-yellow-500">Rate Limited ({Math.ceil((new Date(key.rate_limited_until).getTime() - new Date().getTime()) / 1000)}s)</span>
                      ) : key.status === "active" ? <span className="text-zinc-500">Active</span> : key.status === "exhausted" ? <span className="text-orange-400">Quota Reached</span> : <span className="text-red-400">Invalid Key</span>}
                    </span>
                    <span className="text-[10px] text-zinc-500">.</span>
                    <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">Used: {key.used_today}</span>
                    <span className="text-[10px] text-zinc-500">.</span>
                    <span className="text-[10px] text-emerald-500 font-bold uppercase tracking-wider">
                      {key.key_type === "all"
                        ? `T:${key.text_used_today || 0} - I:${key.image_used_today || 0} - S:${key.seo_used_today || 0}`
                        : key.key_type === "image"
                        ? `${key.image_used_today || 0}/500 imgs`
                        : `${key.text_used_today || 0}/1500 text`}
                    </span>
                    <span className="text-[10px] text-zinc-500">.</span>
                    <span className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md ${key.key_type === "image" ? "bg-purple-500/15 text-purple-400" : key.key_type === "all" ? "bg-yellow-500/15 text-yellow-400" : "bg-blue-500/15 text-blue-400"}`}>
                      {key.key_type === "image" ? "Image" : key.key_type === "all" ? "Universal" : "Text"}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleTestKey(key.id)}
                    disabled={testingKeyIds.has(key.id)}
                    className={`p-2 transition-all rounded-lg ${testingKeyIds.has(key.id) ? "text-zinc-500 animate-pulse" : "text-emerald-500 hover:bg-emerald-500/10"}`}
                    title="Test Key Connection"
                  >
                    {testingKeyIds.has(key.id) ? <LoaderCircle size={16} className="animate-spin" /> : <Zap size={16} />}
                  </button>
                  <button
                    onClick={() => handleDeleteKey(key.id)}
                    className="p-2 text-zinc-500 hover:text-red-500 transition-all rounded-lg hover:bg-red-500/10"
                    title="Delete Key"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </motion.div>
            );
          })}
          {safeApiKeys.length === 0 && (
            <p className="text-center text-zinc-500 py-8 italic">No API keys configured.</p>
          )}
        </div>
      </div>
    </div>

    <ConfirmActionDialog
      isOpen={clearInvalidConfirmOpen}
      title="Clear all invalid Gemini keys?"
      description={
        invalidKeyCount > 0
          ? `${invalidKeyCount} unverified key${invalidKeyCount === 1 ? "" : "s"} will be removed from your local app. The "Default System Key" and verified keys stay.`
          : "Removes any unverified Gemini keys from your local app. Verified keys stay."
      }
      icon={Trash2}
      tone="danger"
      confirmLabel="Yes, Clear Invalid"
      workingLabel="Clearing..."
      isWorking={clearingInvalid}
      willRemove={["Unverified Gemini API keys", "Their labels and metadata"]}
      willKeep={["Verified / working Gemini keys", "The Default System Key", "Your Printify settings"]}
      onConfirm={onConfirmClearInvalid}
      onCancel={onDismissClearInvalid}
    />
    </>
  );
}
