import React from "react";
import { FileText, RefreshCcw } from "lucide-react";

type SettingsDiagnosticsSectionProps = {
  diagnosticsLoading: "system" | "gemini" | "printify" | null;
  runHealthDiagnostic: () => Promise<void>;
  runGeminiDiagnostic: () => Promise<void>;
  runPrintifyDiagnostic: () => Promise<void>;
  printifyStores: Array<{ id: number; name: string; marketplace?: string; is_default?: boolean }>;
  selectedPrintifyDiagnosticStoreId: number | null;
  setSelectedPrintifyDiagnosticStoreId: (value: number | null) => void;
  logLevel: "all" | "info" | "warn" | "error";
  setLogLevel: (value: "all" | "info" | "warn" | "error") => void;
  fetchLogs: (level?: "all" | "info" | "warn" | "error") => Promise<void>;
  logsAutoRefresh: boolean;
  setLogsAutoRefresh: (value: boolean) => void;
  clearLogs: () => Promise<void>;
  systemHealth: any;
  geminiDiagnostics: any;
  printifyDiagnostics: any;
  logs: Array<{ timestamp?: string; level: string; context?: string; message: string }>;
};

export function SettingsDiagnosticsSection({
  diagnosticsLoading,
  runHealthDiagnostic,
  runGeminiDiagnostic,
  runPrintifyDiagnostic,
  printifyStores,
  selectedPrintifyDiagnosticStoreId,
  setSelectedPrintifyDiagnosticStoreId,
  logLevel,
  setLogLevel,
  fetchLogs,
  logsAutoRefresh,
  setLogsAutoRefresh,
  clearLogs,
  systemHealth,
  geminiDiagnostics,
  printifyDiagnostics,
  logs,
}: SettingsDiagnosticsSectionProps) {
  return (
    <div className="glass p-6 rounded-3xl border-white/5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xl font-bold flex items-center gap-2">
          <FileText className="text-blue-400" size={20} />
          Live Server Logs
        </h3>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          <button
            onClick={() => {
              void runHealthDiagnostic();
            }}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all border ${
              diagnosticsLoading === "system"
                ? "bg-blue-500/20 text-blue-300 border-blue-500/30"
                : "bg-white/3 text-zinc-400 border-white/8 hover:text-zinc-200"
            }`}
          >
            {diagnosticsLoading === "system" ? "Checking..." : "System"}
          </button>
          <button
            onClick={() => {
              void runGeminiDiagnostic();
            }}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all border ${
              diagnosticsLoading === "gemini"
                ? "bg-purple-500/20 text-purple-300 border-purple-500/30"
                : "bg-white/3 text-zinc-400 border-white/8 hover:text-zinc-200"
            }`}
          >
            {diagnosticsLoading === "gemini" ? "Checking..." : "Gemini"}
          </button>
          <button
            onClick={() => {
              void runPrintifyDiagnostic();
            }}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all border ${
              diagnosticsLoading === "printify"
                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                : "bg-white/3 text-zinc-400 border-white/8 hover:text-zinc-200"
            }`}
          >
            {diagnosticsLoading === "printify" ? "Checking..." : "Printify"}
          </button>
          {printifyStores.length > 0 && (
            <select
              value={selectedPrintifyDiagnosticStoreId ?? ""}
              onChange={(event) => {
                const nextValue = Number(event.target.value || 0);
                setSelectedPrintifyDiagnosticStoreId(nextValue > 0 ? nextValue : null);
              }}
              className="px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider bg-white/3 text-zinc-400 border border-white/8 hover:text-zinc-200"
            >
              {printifyStores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}{store.is_default ? " (default)" : ""}{store.marketplace ? ` / ${store.marketplace}` : ""}
                </option>
              ))}
            </select>
          )}
          {(["all", "info", "warn", "error"] as const).map((lvl) => (
            <button
              key={lvl}
              onClick={() => {
                setLogLevel(lvl);
                void fetchLogs(lvl);
              }}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
                logLevel === lvl
                  ? lvl === "error"
                    ? "bg-red-500/20 text-red-400 border border-red-500/30"
                    : lvl === "warn"
                      ? "bg-yellow-500/20 text-yellow-400 border border-yellow-500/30"
                      : lvl === "info"
                        ? "bg-blue-500/20 text-blue-400 border border-blue-500/30"
                        : "bg-white/10 text-zinc-300 border border-white/20"
                  : "bg-white/3 text-zinc-500 border border-white/8 hover:text-zinc-300"
              }`}
            >
              {lvl}
            </button>
          ))}
          <button
            onClick={() => setLogsAutoRefresh(!logsAutoRefresh)}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all border ${
              logsAutoRefresh
                ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/25"
                : "bg-white/3 text-zinc-500 border-white/8 hover:text-zinc-300"
            }`}
          >
            {logsAutoRefresh ? "Pause Auto" : "Start Auto"}
          </button>
          <button
            onClick={() => {
              void fetchLogs();
            }}
            className="px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider bg-white/5 text-zinc-400 border border-white/10 hover:text-white transition-all flex items-center gap-1"
          >
            <RefreshCcw size={10} />
            Refresh
          </button>
          <button
            onClick={() => {
              void clearLogs();
            }}
            className="px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider bg-red-500/8 text-red-400/60 border border-red-500/15 hover:text-red-400 transition-all"
          >
            Clear
          </button>
        </div>
      </div>

      {(systemHealth || geminiDiagnostics || printifyDiagnostics) && (
        <div className="mb-4 grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-white/8 bg-white/3 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 mb-1">System</p>
            <p className={`text-sm font-bold ${(systemHealth?.status || "ok") === "ok" ? "text-emerald-300" : "text-red-300"}`}>
              {(systemHealth?.status || "ok").toUpperCase()}
            </p>
            <p className="text-[11px] text-zinc-500 mt-1">
              DB: {systemHealth?.database || "unknown"} . Queue: {systemHealth?.pendingPrintifyJobs ?? 0} pending . Batch: {systemHealth?.pendingBatchJobs ?? 0} remote
            </p>
            {systemHealth?.runtime && (
              <p className="text-[11px] text-zinc-500 mt-1 break-all">
                Runtime: {systemHealth.runtime.mode} . Data: {systemHealth.runtime.dataRoot || "unknown"}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-white/8 bg-white/3 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 mb-1">Gemini</p>
            <p className={`text-sm font-bold ${geminiDiagnostics?.textReady && geminiDiagnostics?.imageReady ? "text-emerald-300" : "text-yellow-300"}`}>
              {geminiDiagnostics
                ? `${geminiDiagnostics.textReady ? "Text Ready" : "Text Missing"} . ${geminiDiagnostics.imageReady ? "Image Ready" : "Image Missing"}`
                : "Run Gemini check"}
            </p>
            <p className="text-[11px] text-zinc-500 mt-1">
              {geminiDiagnostics
                ? `Mode: ${geminiDiagnostics.speedMode} . Keys: T ${geminiDiagnostics.textReadyCount} . I ${geminiDiagnostics.imageReadyCount} . RL ${geminiDiagnostics.rateLimitedCount} . Batch ${geminiDiagnostics.pendingBatchJobs ?? 0}`
                : "Shows whether text/image key pools are ready without burning quota."}
            </p>
          </div>

          <div className="rounded-2xl border border-white/8 bg-white/3 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 mb-1">Printify</p>
            <p className={`text-sm font-bold ${printifyDiagnostics?.printify?.connected ? "text-emerald-300" : "text-yellow-300"}`}>
              {printifyDiagnostics
                ? printifyDiagnostics.printify.connected
                  ? `Connected . ${printifyDiagnostics.printify.shopName || printifyDiagnostics.printify.shopId}`
                  : "Not connected"
                : "Run Printify check"}
            </p>
            <p className="text-[11px] text-zinc-500 mt-1">
              {printifyDiagnostics
                ? `Store ${printifyDiagnostics.printify.storeName || printifyDiagnostics.printify.shopId || "unset"} . ${printifyDiagnostics.printify.marketplace || "generic"} . BP ${printifyDiagnostics.printify.blueprintCount} . Providers ${printifyDiagnostics.printify.providerCount}`
                : "Verifies connection plus catalog access for your usual blueprint/provider."}
            </p>
            {printifyDiagnostics?.printify?.error && (
              <p className="text-[11px] mt-2 text-red-300">
                {printifyDiagnostics.printify.authFailureCode
                  ? `${printifyDiagnostics.printify.authFailureCode}: ${printifyDiagnostics.printify.error}`
                  : printifyDiagnostics.printify.error}
              </p>
            )}
            {printifyDiagnostics?.printify?.authFailureHint && (
              <p className="text-[11px] mt-1 text-zinc-400">{printifyDiagnostics.printify.authFailureHint}</p>
            )}
            {Array.isArray(printifyDiagnostics?.printify?.accessibleShops) && printifyDiagnostics.printify.accessibleShops.length > 0 && (
              <p className="text-[11px] mt-1 text-zinc-500">
                Accessible shops: {printifyDiagnostics.printify.accessibleShops.map((shop: any) => shop.title || shop.id).join(" | ")}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="bg-zinc-950 border border-white/8 rounded-2xl overflow-hidden">
        {logs.length === 0 ? (
          <div className="p-8 text-center text-zinc-600 text-sm font-mono italic">
            No logs yet. Perform an action (scan trends, generate image, and so on) to see logs here.
          </div>
        ) : (
          // overscroll-contain stops the inner log scroll from chaining to the
          // parent Settings page — without it, selecting text and dragging near
          // the top/bottom of this panel also scrolled the outer page, which
          // broke "select + copy" inside the logs.
          <div className="max-h-96 overflow-y-auto overscroll-contain custom-scrollbar font-mono text-[11px] divide-y divide-white/5 select-text">
            {logs.map((entry, i) => {
              // Render timestamps in the user's local clock instead of the raw
              // UTC ISO substring the server sends. "12:34:56 UTC" looked stale
              // because it didn't match the wall clock the user is reading.
              let displayTime = "";
              if (entry.timestamp) {
                const parsed = new Date(entry.timestamp);
                displayTime = Number.isNaN(parsed.getTime())
                  ? String(entry.timestamp).substring(11, 19)
                  : parsed.toLocaleTimeString(undefined, { hour12: false });
              }
              return (
              <div
                key={i}
                className={`flex gap-3 px-4 py-2 hover:bg-white/3 transition-colors ${
                  entry.level === "error" ? "bg-red-500/5" : entry.level === "warn" ? "bg-yellow-500/5" : ""
                }`}
              >
                <span className="text-zinc-600 shrink-0 w-20" title={entry.timestamp}>{displayTime}</span>
                <span
                  className={`shrink-0 w-12 font-bold uppercase text-center ${
                    entry.level === "error" ? "text-red-400" : entry.level === "warn" ? "text-yellow-400" : "text-blue-400"
                  }`}
                >
                  {entry.level}
                </span>
                <span className="text-zinc-500 shrink-0 w-20 truncate">[{entry.context}]</span>
                <span
                  className={`flex-1 break-all leading-relaxed ${
                    entry.level === "error" ? "text-red-300" : entry.level === "warn" ? "text-yellow-300" : "text-zinc-300"
                  }`}
                >
                  {entry.message}
                </span>
              </div>
              );
            })}
          </div>
        )}
      </div>
      <p className="text-[10px] text-zinc-600 mt-2">Last 100 server logs. Errors in red, warnings in yellow. Enable Auto to refresh every second.</p>
    </div>
  );
}
