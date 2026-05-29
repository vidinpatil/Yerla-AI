import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  TriangleAlert, 
  Trash2, 
  LoaderCircle, 
  CheckCircle, 
  Sparkles, 
  X 
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { TemplateEditorModal } from './TemplateEditorModal';
import { BackgroundEditorModal } from '../features/backgroundEditor/BackgroundEditorModal';

export function ModalContainer() {
  const {
    showResetConfirm, setShowResetConfirm,
    resetting,
    handleSystemReset,
    showSidebarHelp, setShowSidebarHelp,
    toasts, removeToast,
    editingTemplate,
    backgroundEditorSession,
    incrementActiveModals, decrementActiveModals
  } = useStore();

  React.useEffect(() => {
    if (showResetConfirm) {
      incrementActiveModals();
      return () => decrementActiveModals();
    }
  }, [showResetConfirm, incrementActiveModals, decrementActiveModals]);

  React.useEffect(() => {
    if (showSidebarHelp) {
      incrementActiveModals();
      return () => decrementActiveModals();
    }
  }, [showSidebarHelp, incrementActiveModals, decrementActiveModals]);

  return (
    <>
      {/* Template Editor Modal */}
      <AnimatePresence>
        {editingTemplate && <TemplateEditorModal />}
      </AnimatePresence>

      {/* Background Editor Modal */}
      <AnimatePresence>
        {backgroundEditorSession && <BackgroundEditorModal />}
      </AnimatePresence>

      {/* System Reset Confirmation Modal */}
      <AnimatePresence>
        {showResetConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => !resetting && setShowResetConfirm(false)}
              className="absolute inset-0 bg-black/85 backdrop-blur-md"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 24 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 24 }}
              transition={{ type: 'spring', stiffness: 450, damping: 22, mass: 0.75 }}
              className="relative w-full max-w-lg glass rounded-3xl overflow-hidden border border-red-500/25 shadow-2xl shadow-red-500/10"
            >
              {/* Top accent bar */}
              <div className="h-1 w-full bg-gradient-to-r from-red-600 via-red-400 to-orange-400" />

              <div className="p-8 flex flex-col gap-7">
                {/* Header */}
                <div className="flex items-start gap-5">
                  <div className="p-3.5 bg-red-500/12 border border-red-500/20 rounded-2xl text-red-400 flex-shrink-0">
                    <TriangleAlert size={32} />
                  </div>
                  <div>
                    <h3 className="text-2xl font-display font-bold tracking-tight">Power Refresh System</h3>
                    <p className="text-zinc-400 text-sm mt-1.5 leading-relaxed">
                      Clears research and design work AND every local cache (logs, media, UI memory) so the app feels brand new. Your Printify shop, templates, and API keys stay safe.
                    </p>
                  </div>
                </div>

                {/* Two-column delete/keep grid */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-4 bg-red-500/6 border border-red-500/15 rounded-2xl space-y-2.5">
                    <p className="text-[10px] font-black text-red-400 uppercase tracking-widest flex items-center gap-1.5">
                      <Trash2 size={10} /> Will be cleared
                    </p>
                    {[
                      'Scanned trends',
                      'Keyword analysis',
                      'Design ideas & prompts',
                      'Generated images (incl. approved exports)',
                      'Publish job history',
                      'App logs',
                      'Thumbnail / media cache',
                      'Local UI cache (remembered tabs, theme, search)',
                    ].map(item => (
                      <div key={item} className="flex items-start gap-2 text-xs text-zinc-400">
                        <div className="w-1.5 h-1.5 rounded-full bg-red-500/70 flex-shrink-0 mt-1.5" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                  <div className="p-4 bg-emerald-500/6 border border-emerald-500/15 rounded-2xl space-y-2.5">
                    <p className="text-[10px] font-black text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
                      <CheckCircle size={10} /> Will be kept
                    </p>
                    {[
                      'Gemini API keys',
                      'AI access keys (yerla_*)',
                      'Printify API key',
                      'Printify shop ID',
                      'Printify product templates',
                      'App settings (speed mode, safe mode)',
                      'Quota usage today',
                    ].map(item => (
                      <div key={item} className="flex items-start gap-2 text-xs text-zinc-400">
                        <div className="w-1.5 h-1.5 rounded-full bg-emerald-500/70 flex-shrink-0 mt-1.5" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex gap-3">
                  <button onClick={() => setShowResetConfirm(false)} disabled={resetting}
                    className="flex-1 py-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 font-bold transition-all disabled:opacity-50">
                    Cancel
                  </button>
                  <button onClick={handleSystemReset} disabled={resetting}
                    className="flex-1 py-3 bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400 text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-red-500/20 disabled:opacity-60">
                    {resetting
                      ? <><LoaderCircle className="animate-spin" size={18} /> Refreshing...</>
                      : <><Trash2 size={18} /> Yes, Clear & Refresh</>}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Sidebar Help Modal */}
      <AnimatePresence>
        {showSidebarHelp && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShowSidebarHelp(false)} className="absolute inset-0 bg-black/80 backdrop-blur-sm" />
            <motion.div initial={{ opacity: 0, scale: 0.95, y: 16 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 16 }} className="relative w-full max-w-xl glass rounded-3xl p-8 flex flex-col gap-5 overflow-y-auto max-h-[90vh] shadow-2xl border-white/10 pointer-events-auto">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-display font-bold">Understanding All Metrics</h2>
                <motion.button onClick={() => setShowSidebarHelp(false)} whileTap={{ scale: 0.94 }} whileHover={{ scale: 1.05 }} transition={{ type: 'spring', stiffness: 500, damping: 32 }} className="p-2 text-zinc-500 hover:text-white transition-colors"><X size={20} /></motion.button>
              </div>

              <div className="space-y-4">
                <div className="p-4 bg-white/3 border border-white/8 rounded-2xl space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-black text-emerald-400">Sell Probability %</span>
                    <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest">Trend Scanner</span>
                  </div>
                  <p className="text-sm text-zinc-300 leading-relaxed">The overall confidence that a niche will generate real clothing sales. Calculated from 9 platform signals.</p>
                  <div className="grid grid-cols-3 gap-2 text-xs text-center">
                    <div className="p-2 bg-emerald-500/10 rounded-lg"><span className="font-bold text-emerald-400">80%+</span><p className="text-zinc-500 mt-0.5">Strong</p></div>
                    <div className="p-2 bg-yellow-500/10 rounded-lg"><span className="font-bold text-yellow-400">60–79%</span><p className="text-zinc-500 mt-0.5">Decent</p></div>
                    <div className="p-2 bg-red-500/10 rounded-lg"><span className="font-bold text-red-400">Below 60%</span><p className="text-zinc-500 mt-0.5">Weak</p></div>
                  </div>
                </div>
                <div className="p-4 bg-white/3 border border-white/8 rounded-2xl space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-black text-yellow-400">Opp Score %</span>
                    <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest">Keyword Analysis</span>
                  </div>
                  <p className="text-sm text-zinc-300 leading-relaxed">Opportunity Score for a specific keyword phrase. How good is this exact phrase for making a shirt that sells?</p>
                </div>
                <div className="p-4 bg-white/3 border border-white/8 rounded-2xl space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-black text-blue-400">IP Score %</span>
                    <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest">Design Generation</span>
                  </div>
                  <p className="text-sm text-zinc-300 leading-relaxed">AI trademark/IP risk assessment. A helpful originality screen for the slogan, not a substitute for professional legal advice.</p>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Toast Container */}
      <div className="fixed bottom-6 right-6 z-[9999] flex flex-col gap-3 pointer-events-none">
        <AnimatePresence>
          {toasts.map(toast => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.2 } }}
              className={`pointer-events-auto min-w-[300px] max-w-md p-4 rounded-2xl shadow-2xl border flex items-start gap-3 ${
                toast.type === 'success' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' :
                toast.type === 'error' ? 'bg-red-500/10 border-red-500/20 text-red-400' :
                'bg-zinc-800/90 border-white/10 text-zinc-300'
              }`}
            >
              {toast.type === 'success' && <CheckCircle size={18} className="mt-0.5 flex-shrink-0" />}
              {toast.type === 'error' && <TriangleAlert size={18} className="mt-0.5 flex-shrink-0" />}
              {toast.type === 'info' && <Sparkles size={18} className="mt-0.5 flex-shrink-0" />}
              <div className="text-sm font-medium leading-relaxed">{toast.message}</div>
              <button 
                onClick={() => removeToast(toast.id)}
                className="ml-auto p-1 hover:bg-white/10 rounded-lg transition-colors"
              >
                <X size={14} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}
