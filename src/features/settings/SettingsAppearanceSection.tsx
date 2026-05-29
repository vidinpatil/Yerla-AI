import React from "react";
import { motion } from "motion/react";
import {
  Activity,
  CheckCircle,
  Moon,
  Palette,
  Sun,
} from "lucide-react";

type SettingsAppearanceSectionProps = {
  previewCustomColor: string;
  setPreviewCustomColor: (value: string) => void;
  themeConfig: any;
  setThemeConfig: (value: any) => void;
  resetThemeToDefault: () => void;
  speedMode: "free" | "batch" | "paid";
  modeTimers: Record<string, number>;
  modeCooldowns: Record<string, number>;
  handleSetMode: (mode: "free" | "batch" | "paid") => void;
};

export function SettingsAppearanceSection({
  previewCustomColor,
  setPreviewCustomColor,
  themeConfig,
  setThemeConfig,
  resetThemeToDefault,
  speedMode,
  modeTimers,
  modeCooldowns,
  handleSetMode,
}: SettingsAppearanceSectionProps) {
  const speedModeMeta = {
    free: {
      label: "Free / Safe",
      badgeClass: "bg-emerald-500/10 border-emerald-500/30 text-emerald-400",
      dotClass: "bg-emerald-400",
    },
    batch: {
      label: "Batch / Async",
      badgeClass: "bg-sky-500/10 border-sky-500/30 text-sky-400",
      dotClass: "bg-sky-400 animate-pulse",
    },
    paid: {
      label: "Paid / Fast",
      badgeClass: "bg-yellow-500/10 border-yellow-500/30 text-yellow-400",
      dotClass: "bg-yellow-400 animate-pulse",
    },
  } as const;

  const modeCards = [
    {
      mode: "free" as const,
      label: "Free Mode",
      emoji: "Free",
      color: "emerald" as const,
      desc: "Throttled to stay within free tier limits",
      limits: [
        "Text (trends/keywords/ideas): 4s delay = 15 RPM max",
        "SEO (Printify listings): 4s delay = 15 RPM max",
        "Image generation: hard-gated at 31s between requests = never above 2 RPM",
        "Daily: stays under 1500 text / 500 image",
      ],
    },
    {
      mode: "batch" as const,
      label: "Batch Mode",
      emoji: "Batch",
      color: "sky" as const,
      desc: "Queues image generation remotely while keeping the current text workflow intact",
      limits: [
        "Trends, keywords, and ideas still use the current sync pipeline",
        "Image generation returns quickly and completes remotely through the batch poller",
        "Remote jobs survive app restarts and laptop shutdowns",
        "Daily image cap still applies when jobs are queued",
      ],
    },
    {
      mode: "paid" as const,
      label: "Paid Mode",
      emoji: "Fast",
      color: "yellow" as const,
      desc: "You are paying - maximize throughput",
      limits: [
        "Text + SEO: backend still respects provider safety limits",
        "Image generation: no UI cooldown and no free-mode hard gate",
        "Bulk generation runs with higher concurrency",
        "Daily: no artificial image cap inside the app",
      ],
    },
  ];

  return (
    <>
      <div className="glass p-6 rounded-3xl border-white/5">
        <div className="flex justify-between items-start mb-6">
          <div>
            <h3 className="text-lg font-bold flex items-center gap-2">
              <Palette className="text-[var(--primary)]" size={18} />
              Appearance & Theme
            </h3>
            <p className="text-zinc-500 text-sm mt-0.5">Customize your app interface</p>
          </div>
          <button
            onClick={resetThemeToDefault}
            className="px-4 py-2 bg-white/5 hover:bg-white/10 text-xs font-bold rounded-xl transition-colors"
          >
            Reset to Default
          </button>
        </div>

        <div className="grid grid-cols-2 gap-6">
          <div>
            <p className="text-sm font-bold mb-3">Color Mode</p>
            <div className="flex bg-black/20 p-1 rounded-2xl border border-white/5">
              <button
                onClick={() => setThemeConfig({ ...themeConfig, mode: "dark" })}
                className={`flex-1 py-2 text-sm font-bold rounded-xl transition-all flex items-center justify-center gap-2 ${themeConfig.mode === "dark" ? "bg-zinc-800 text-white shadow-xl" : "text-zinc-500 hover:text-white"}`}
              >
                <Moon size={16} /> Dark
              </button>
              <button
                onClick={() => setThemeConfig({ ...themeConfig, mode: "light" })}
                className={`flex-1 py-2 text-sm font-bold rounded-xl transition-all flex items-center justify-center gap-2 ${themeConfig.mode === "light" ? "bg-white text-black shadow-xl" : "text-zinc-500 hover:text-white"}`}
              >
                <Sun size={16} /> Light
              </button>
            </div>
          </div>

          <div>
            <p className="text-sm font-bold mb-3">Primary Accent</p>
            <div className="flex gap-3 flex-wrap items-center">
              <button
                onClick={() => setThemeConfig({ ...themeConfig, primaryColor: "#10b981" })}
                className={`w-10 h-10 rounded-full border-2 transition-all hover:scale-110 ${themeConfig.primaryColor === "#10b981" ? "border-zinc-400 scale-110 shadow-lg" : "border-transparent"}`}
                style={{ backgroundColor: "#10b981" }}
                title="Default Emerald"
              />

              <div className="w-px h-6 bg-white/20 mx-1" />

              {(themeConfig.recentColors || []).map((color: string) => (
                <button
                  key={color}
                  onClick={() => setThemeConfig({ ...themeConfig, primaryColor: color })}
                  className={`w-10 h-10 rounded-full border-2 transition-all hover:scale-110 ${themeConfig.primaryColor === color ? "border-zinc-400 scale-110 shadow-lg" : "border-transparent"}`}
                  style={{ backgroundColor: color }}
                  title="Recent Color"
                />
              ))}

              <label
                className="w-10 h-10 rounded-full border-2 border-white/20 hover:border-white/50 border-dashed flex items-center justify-center cursor-pointer transition-all hover:scale-110 overflow-hidden relative"
                title="Pick Custom Color"
              >
                <div className="absolute inset-0 opacity-40" style={{ background: "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }} />
                <span className="relative z-10 text-white font-bold text-[16px] leading-none mb-0.5">+</span>
                <input
                  type="color"
                  value={previewCustomColor || themeConfig.primaryColor}
                  onChange={(e) => setPreviewCustomColor(e.target.value)}
                  className="absolute inset-0 w-[200%] h-[200%] -top-1/2 -left-1/2 opacity-0 cursor-pointer"
                />
              </label>

              {previewCustomColor && previewCustomColor !== themeConfig.primaryColor && (
                <button
                  onClick={() => {
                    const color = previewCustomColor;
                    const recents = themeConfig.recentColors || [];
                    const newRecent = [color, ...recents.filter((c: string) => c !== color)].slice(0, 4);
                    setThemeConfig({ ...themeConfig, primaryColor: color, recentColors: newRecent });
                    setPreviewCustomColor("");
                  }}
                  className="ml-2 px-3 py-1.5 bg-[var(--primary)] text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-lg shadow-black/20"
                >
                  <CheckCircle size={14} /> Save Color
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="glass p-6 rounded-3xl border-white/5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold flex items-center gap-2">
              <Activity className="text-emerald-500" size={18} />
              Speed Mode
            </h3>
            <p className="text-zinc-500 text-sm mt-0.5">Control how fast the system runs requests to stay within free tier limits</p>
          </div>
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border ${speedModeMeta[speedMode].badgeClass}`}>
            <div className={`w-1.5 h-1.5 rounded-full ${speedModeMeta[speedMode].dotClass}`} />
            {speedModeMeta[speedMode].label}
          </div>
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {modeCards.map(({ mode, label, emoji, color, desc, limits }) => {
            const isActive = speedMode === mode;
            const timerKey = "speedMode";
            const timerRemaining = modeTimers[timerKey] || 0;
            const cooldownTotal = modeCooldowns[timerKey] || 0;
            const progress = cooldownTotal > 0 ? (timerRemaining / cooldownTotal) * 100 : 0;
            const colorMap = {
              emerald: {
                bg: "bg-emerald-500/10",
                border: "border-emerald-500/30",
                text: "text-emerald-400",
                btn: "bg-emerald-500 hover:bg-emerald-400 text-zinc-950",
                activeBg: "bg-emerald-500/5 border-emerald-500/25",
                activeClass: "ring-1 ring-emerald-500/30",
              },
              sky: {
                bg: "bg-sky-500/10",
                border: "border-sky-500/30",
                text: "text-sky-400",
                btn: "bg-sky-500 hover:bg-sky-400 text-zinc-950",
                activeBg: "bg-sky-500/5 border-sky-500/25",
                activeClass: "ring-1 ring-sky-500/30",
              },
              yellow: {
                bg: "bg-yellow-500/10",
                border: "border-yellow-500/30",
                text: "text-yellow-400",
                btn: "bg-yellow-500 hover:bg-yellow-400 text-zinc-950",
                activeBg: "bg-yellow-500/5 border-yellow-500/25",
                activeClass: "ring-1 ring-yellow-500/30",
              },
            };
            const c = colorMap[color as keyof typeof colorMap];

            return (
              <div key={mode} className={`rounded-2xl p-5 border transition-all ${isActive ? `${c.activeBg} ${c.activeClass}` : "bg-white/3 border-white/8"}`}>
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <p className="font-bold flex items-center gap-2">{emoji} {label}</p>
                    <p className="text-xs text-zinc-500 mt-0.5">{desc}</p>
                  </div>
                  {isActive && <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border uppercase tracking-wider ${c.bg} ${c.border} ${c.text}`}>Active</span>}
                </div>
                <ul className="space-y-1 mb-4">
                  {limits.map((limit) => (
                    <li key={limit} className="text-[11px] text-zinc-400 flex items-start gap-1.5">
                      <span className={`mt-0.5 shrink-0 ${c.text}`}>.</span>
                      {limit}
                    </li>
                  ))}
                </ul>
                {!isActive && (
                  <motion.button
                    onClick={() => handleSetMode(mode)}
                    whileTap={{ scale: 0.96 }}
                    transition={{ type: "spring", stiffness: 500, damping: 30 }}
                    className={`w-full py-2.5 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-3 ${c.btn}`}
                  >
                    {mode === "free" && progress > 0 ? <span>Click to add more time... ({timerRemaining}s)</span> : <span>Switch to {label}</span>}
                  </motion.button>
                )}
                {isActive && (
                  <div className={`w-full py-2.5 rounded-xl text-sm font-bold text-center ${c.bg} ${c.text} border ${c.border}`}>
                    Currently Active
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
