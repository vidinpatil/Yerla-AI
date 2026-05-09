import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { LoaderCircle, CheckCircle, XCircle } from 'lucide-react';
import { useStore } from '../store/useStore';

export const TaskDrawer: React.FC = () => {
  const { backgroundTasks, removeBackgroundTask } = useStore();

  if (backgroundTasks.length === 0) return null;

  return (
    <div className="mt-4 px-2 space-y-2">
      <div className="flex items-center justify-between px-2 text-[10px] uppercase tracking-widest font-bold text-zinc-500">
        <span>Background Tasks</span>
        <span className="bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded-full">{backgroundTasks.length}</span>
      </div>
      <div className="space-y-1.5 max-h-[240px] overflow-y-auto custom-scrollbar pr-1">
        <AnimatePresence initial={false}>
          {backgroundTasks.map((task) => (
            <motion.div
              key={task.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="group relative flex flex-col gap-1.5 p-3 rounded-2xl bg-white/3 border border-white/8 hover:bg-white/5 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {task.status === 'active' ? (
                    <LoaderCircle className="animate-spin text-emerald-400" size={12} />
                  ) : task.status === 'complete' ? (
                    <CheckCircle className="text-emerald-400" size={12} />
                  ) : (
                    <XCircle className="text-red-400" size={12} />
                  )}
                  <span className="text-[11px] font-bold truncate text-zinc-200">{task.name}</span>
                </div>
                {task.status !== 'active' && (
                  <button
                    onClick={() => removeBackgroundTask(task.id)}
                    className="p-1 hover:bg-white/10 rounded-md text-zinc-500 hover:text-zinc-300 transition-colors"
                  >
                    <XCircle size={10} />
                  </button>
                )}
              </div>

              {task.status === 'active' && (
                <div className="w-full h-1 bg-white/5 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${task.progress}%` }}
                    className="h-full bg-emerald-500"
                  />
                </div>
              )}

              {task.message && (
                <p className="text-[9px] text-zinc-500 truncate">{task.message}</p>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
};
