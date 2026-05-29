import React from "react";
import { LoaderCircle, RefreshCw, TriangleAlert } from "lucide-react";
import { motion } from "motion/react";
import type { SystemHealth } from "../../types";
import { speedModeMeta } from "./dashboardPresentation";

type DashboardHeaderProps = {
  networkStatus: "online" | "offline";
  speedMode: "free" | "batch" | "paid";
  systemHealth: SystemHealth | null;
  onPowerRefresh: () => void;
};

// Time-aware greeting. Picks one of four buckets so the dashboard doesn't
// always say the same thing — small touch but makes the page feel less static.
function getGreeting() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 22) return "Good evening";
  return "Working late";
}

// Hard reload that mirrors Ctrl+Shift+R. We deliberately do NOT touch server
// state here — this is purely a client reload that:
//   1. Clears the Cache API (service worker / fetched-asset caches). Works in
//      both regular browsers and Tauri's WebView2/WKWebView/WebKitGTK.
//   2. Asks the Tauri webview to reload itself when running inside the desktop
//      shell — this bypasses the WebView's asset cache more aggressively than
//      window.location can on its own.
//   3. Falls back to a cache-busting URL navigation, which works everywhere.
// The server-side "Power Refresh System" button still owns the data wipe; the
// two refresh paths are intentionally distinct.
async function performHardRefresh() {
  try {
    if (typeof window !== "undefined" && "caches" in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // Cache clearing is best-effort — never block the reload on it.
  }

  // Tauri 2.x exposes window.__TAURI__ when running inside the desktop shell.
  // The webview API's reload() is the cleanest reload path inside Tauri —
  // it discards the in-process page and re-fetches from the dev server (or
  // bundled assets in production). If the global isn't present we're in a
  // plain browser and fall through to the standard navigation.
  try {
    if (typeof window !== "undefined") {
      const tauri = (window as any).__TAURI__;
      const getCurrentWebview = tauri?.webview?.getCurrentWebview;
      if (typeof getCurrentWebview === "function") {
        const webview = await getCurrentWebview();
        if (webview && typeof webview.reload === "function") {
          await webview.reload();
          return;
        }
      }
    }
  } catch {
    // If the Tauri reload path errors, fall through to the URL-based reload.
  }

  if (typeof window !== "undefined") {
    const url = new URL(window.location.href);
    url.searchParams.set("_hr", String(Date.now()));
    window.location.replace(url.toString());
  }
}

export function DashboardHeader({
  networkStatus,
  speedMode,
  systemHealth,
  onPowerRefresh,
}: DashboardHeaderProps) {
  const [refreshing, setRefreshing] = React.useState(false);
  const greeting = getGreeting();

  const handleRefreshApp = React.useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    await performHardRefresh();
    // No need to reset state — the page is about to reload.
  }, [refreshing]);

  return (
    <header className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-3xl font-display font-bold whitespace-nowrap">{greeting}, Designer</h2>
        <p className="text-zinc-400 mt-1 whitespace-nowrap">Here&apos;s what&apos;s happening across your POD system today.</p>
      </div>
      {/* Single-row pill cluster. Each child uses `shrink-0` + `whitespace-nowrap`
          so it never wraps to a second line. We dropped the larger px-4 padding
          on the two buttons + the uppercase tracking on the labels so the whole
          group fits the header even at common laptop widths (1366px+). */}
      <div className="flex items-center gap-2 shrink-0">
        <motion.button
          whileTap={{ scale: 0.96 }}
          whileHover={{ scale: 1.02 }}
          onClick={(event) => {
            event.stopPropagation();
            void handleRefreshApp();
          }}
          disabled={refreshing}
          title="Fully reload the app (Ctrl+Shift+R equivalent — clears browser caches and reloads with fresh data). Works inside Tauri too."
          className="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3 py-2 bg-sky-500/10 hover:bg-sky-500/20 disabled:opacity-60 disabled:cursor-wait text-sky-400 rounded-xl transition-all border border-sky-500/20 text-xs font-bold"
        >
          {refreshing ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          {refreshing ? "Refreshing..." : "Refresh App"}
        </motion.button>
        <div className={`shrink-0 whitespace-nowrap flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border ${speedModeMeta[speedMode].className}`}>
          <div className={`w-2 h-2 rounded-full ${speedModeMeta[speedMode].dot}`} />
          {speedModeMeta[speedMode].label}
        </div>
        <div
          className={`shrink-0 whitespace-nowrap flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border ${
            networkStatus === "online"
              ? "bg-sky-500/10 border-sky-500/20 text-sky-400"
              : "bg-zinc-800 border-zinc-700 text-zinc-400"
          }`}
        >
          <div className={`w-2 h-2 rounded-full ${networkStatus === "online" ? "bg-sky-400 animate-pulse" : "bg-zinc-500"}`} />
          {networkStatus === "online" ? "Online" : "Offline"}
        </div>
        {systemHealth && (
          <div
            className={`shrink-0 whitespace-nowrap flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border ${
              systemHealth.status === "ok"
                ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                : "bg-red-500/10 border-red-500/20 text-red-400"
            }`}
          >
            <div className={`w-2 h-2 rounded-full ${systemHealth.status === "ok" ? "bg-emerald-400 animate-pulse" : "bg-red-400"}`} />
            {systemHealth.status === "ok" ? "System OK" : "System Error"}
            {/* Middle dot · used instead of " - " so "1 key" doesn't read as
                a negative number. Same fix applies to the other two metrics
                below. */}
            {(systemHealth.activeApiKeys || 0) > 0 && (
              <span className="text-zinc-500 font-normal">
                {" "}
                · {systemHealth.activeApiKeys} key{systemHealth.activeApiKeys !== 1 ? "s" : ""}
              </span>
            )}
            {(systemHealth.failedPrintifyJobs || 0) > 0 && (
              <span className="text-red-400"> · {systemHealth.failedPrintifyJobs} publish failed</span>
            )}
            {(systemHealth.pendingBatchJobs || 0) > 0 && (
              <span className="text-sky-300"> · {systemHealth.pendingBatchJobs} batch pending</span>
            )}
          </div>
        )}
        <motion.button
          whileTap={{ scale: 0.96 }}
          whileHover={{ scale: 1.02 }}
          onClick={(event) => {
            event.stopPropagation();
            onPowerRefresh();
          }}
          title="Power Refresh System — destructive. Wipes research and design data, logs, and local caches. Printify shop, templates, and API keys are preserved."
          className="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl transition-all border border-red-500/20 text-xs font-bold"
        >
          <TriangleAlert size={14} />
          Power Refresh System
        </motion.button>
      </div>
    </header>
  );
}
