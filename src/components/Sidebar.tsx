import React from 'react';
import {
  LayoutDashboard,
  TrendingUp,
  Search,
  Palette,
  RefreshCcw,
  Image as ImageIcon,
  ImageUp,
  ExternalLink,
  Power,
  Sparkles,
  Settings,
  TriangleAlert
} from 'lucide-react';
import { motion } from 'motion/react';
import { useStore } from '../store/useStore';
import { RingTimer } from './RingTimer';
import { TaskDrawer } from './TaskDrawer';
import { getGeminiImageModelLabel } from '../constants/geminiModels';

export function Sidebar({ sidebarRef }: { sidebarRef: React.RefObject<HTMLElement | null> }) {
  const {
    activeTab, setActiveTab,
    stats,
    speedMode,
    apiKeys,
    imageModel,
    fetchPrintifyData,
    setShowSidebarHelp,
    handleResetKeys
  } = useStore();
  const safeApiKeys = Array.isArray(apiKeys) ? apiKeys : [];

  const now = new Date();
  const isCoolingDown = (rateLimitedUntil?: string | null) => (
    Boolean(rateLimitedUntil && new Date(rateLimitedUntil) > now)
  );
  const hasUsableKey = (key: typeof safeApiKeys[number]) => (
    key.status === 'active' &&
    key.is_verified === 1 &&
    !isCoolingDown(key.rate_limited_until)
  );
  const allKeysExhausted = safeApiKeys.length > 0 && safeApiKeys.every((key) => !hasUsableKey(key));
  const someKeysRateLimited = safeApiKeys.some((key) => isCoolingDown(key.rate_limited_until));
  const speedModeLabel = speedMode === 'paid' ? 'Paid / Fast' : speedMode === 'batch' ? 'Batch / Async' : 'Free / Safe';

  return (
    <aside ref={sidebarRef} className="w-64 border-r border-white/10 flex flex-col p-6 gap-8 elastic-scroll">
      <div className="rubber-band-content flex flex-col gap-8">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center">
            <Palette className="text-white" size={24} />
          </div>
          <h1 className="font-display font-bold text-xl tracking-tight">YERLA AI</h1>
        </div>

        <nav className="flex flex-col gap-2">
          <SidebarItem
            active={activeTab === 'dashboard'}
            onClick={() => setActiveTab('dashboard')}
            icon={<LayoutDashboard size={20} />}
            label="Dashboard"
          />
          <SidebarItem
            active={activeTab === 'trends'}
            onClick={() => setActiveTab('trends')}
            icon={<TrendingUp size={20} />}
            label="Trends Scanner"
            timerKey="scanTrends"
          />
          <SidebarItem
            active={activeTab === 'keywords'}
            onClick={() => setActiveTab('keywords')}
            icon={<Search size={20} />}
            label="Keyword Analysis"
          />
          <SidebarItem
            active={activeTab === 'generation'}
            onClick={() => setActiveTab('generation')}
            icon={<RefreshCcw size={20} />}
            label="Generation"
            timerKey="generateAllImages"
          />
          <SidebarItem
            active={activeTab === 'uploads'}
            onClick={() => setActiveTab('uploads')}
            icon={<ImageUp size={20} />}
            label="Uploads"
          />
          <SidebarItem
            active={activeTab === 'gallery'}
            onClick={() => setActiveTab('gallery')}
            icon={<ImageIcon size={20} />}
            label="Design Gallery"
          />
          <SidebarItem
            active={activeTab === 'printify'}
            onClick={() => { setActiveTab('printify'); fetchPrintifyData(); }}
            icon={<ExternalLink size={20} />}
            label="Printify"
          />
          <SidebarItem
            active={activeTab === 'automation'}
            onClick={() => setActiveTab('automation')}
            icon={<Power size={20} />}
            label="Automation"
          />
          <SidebarItem
            active={activeTab === 'inspire'}
            onClick={() => setActiveTab('inspire')}
            icon={<Sparkles size={20} />}
            label="Inspire Lab"
          />
          <SidebarItem
            active={activeTab === 'settings'}
            onClick={() => setActiveTab('settings')}
            icon={<Settings size={20} />}
            label="Settings"
          />
        </nav>

        <TaskDrawer />

        <div className="mt-auto p-4 glass-dark rounded-3xl space-y-4 border border-white/5">
          {allKeysExhausted && (
            <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl space-y-2">
              <div className="flex items-center gap-2 text-red-400">
                <TriangleAlert size={14} />
                <span className="text-[10px] font-bold uppercase tracking-wider">No Active Keys</span>
              </div>
              <p className="text-[10px] text-zinc-400 leading-tight">No verified active Gemini keys are currently usable. Keys may be exhausted, invalid, cooling down, or still unverified.</p>
              <div className="flex gap-2">
                <motion.button
                  whileTap={{ scale: 0.95 }}
                  whileHover={{ scale: 1.02 }}
                  onClick={() => setActiveTab('settings')}
                  className="flex-1 py-1.5 bg-red-500/20 hover:bg-red-500/30 text-red-400 text-[9px] font-bold uppercase tracking-widest rounded-lg transition-all"
                >
                  Settings
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.95 }}
                  whileHover={{ scale: 1.02 }}
                  onClick={handleResetKeys}
                  className="flex-1 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 text-[9px] font-bold uppercase tracking-widest rounded-lg transition-all"
                >
                  Reset All
                </motion.button>
              </div>
            </div>
          )}

          {someKeysRateLimited && !allKeysExhausted && (
            <div className="p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-xl flex items-center gap-2 text-yellow-500">
              <RefreshCcw size={14} className="animate-spin" />
              <span className="text-[10px] font-bold uppercase tracking-wider">Keys Cooling Down</span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-xs text-zinc-500 font-bold tracking-wider">FREE QUOTA STATUS</p>
              <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">{speedModeLabel}</span>
            </div>
            {stats.userKeyCount === 0 ? (
              <p className="text-[10px] text-zinc-600 italic py-1">Add a key to track quota</p>
            ) : (
              <div className="space-y-2.5">
                {([
                  { label: 'Text+SEO', model: 'gemini-2.5-flash / flash-lite', used: stats.textUsed + stats.seoUsed, limit: stats.userKeyCount * 1000, color: 'bg-blue-500', isUnlimited: false },
                  { label: 'Image', model: getGeminiImageModelLabel(imageModel), used: stats.imageUsed, limit: stats.userKeyCount * 500, color: 'bg-purple-500', isUnlimited: speedMode === 'paid' },
                ] as const).map(q => (
                  <div key={q.label}>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-zinc-400 font-bold">{q.label} <span className="text-zinc-600 font-normal">{q.model}</span></span>
                      <span className="text-zinc-300 font-bold">{q.used}/{q.isUnlimited ? 'unlimited' : q.limit}</span>
                    </div>
                    <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 ${!q.isUnlimited && (q.used / q.limit) > 0.9 ? 'bg-red-500' : q.color}`}
                        style={{ width: `${q.isUnlimited ? 100 : Math.min(100, (q.used / q.limit) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <motion.button
            whileTap={{ scale: 0.98, y: 1 }}
            whileHover={{ scale: 1.01, backgroundColor: 'rgba(255, 255, 255, 0.08)' }}
            onClick={() => setShowSidebarHelp(true)}
            className="w-full flex items-center gap-2 py-2 px-3 bg-white/3 border border-white/8 hover:border-emerald-500/30 text-zinc-500 hover:text-emerald-400 text-[10px] font-bold uppercase tracking-wider rounded-xl transition-all"
          >
            <span className="w-3.5 h-3.5 rounded-full border border-zinc-600 flex items-center justify-center text-[9px] font-black shrink-0">?</span>
            How to read metrics
          </motion.button>
        </div>
      </div>
    </aside>
  );
}

function SidebarItem({ active, onClick, icon, label, timerKey }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string, timerKey?: string }) {
  return (
    <motion.button
      onClick={onClick}
      whileTap={{ scale: 0.96, x: 1 }}
      whileHover={{ scale: 1.02, x: 2 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30, mass: 0.8 }}
      className={`flex items-center gap-3 px-4 py-3 rounded-2xl w-full transition-colors duration-200 relative ${
        active ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25' : 'text-zinc-400 hover:bg-white/5 hover:text-white'
      }`}
    >
      <motion.div
        animate={{ scale: active ? 1.05 : 1 }}
        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
      >
        {icon}
      </motion.div>
      <span className="font-semibold tracking-tight">{label}</span>
      {timerKey && (
        <div className="ml-auto">
          <RingTimer timerKey={timerKey} size={18} strokeWidth={2} />
        </div>
      )}
    </motion.button>
  );
}
