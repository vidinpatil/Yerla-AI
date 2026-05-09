import React from "react";
import { motion } from "motion/react";
import { LoaderCircle } from "lucide-react";

type TrendProgressPanelProps = {
  title: string;
  subtitle: string;
  logs: string[];
  totalSteps: number;
  accent: "emerald" | "blue";
  agents: string[];
};

export function TrendProgressPanel({
  title,
  subtitle,
  logs,
  totalSteps,
  accent,
  agents,
}: TrendProgressPanelProps) {
  const isEmerald = accent === "emerald";
  const percent = Math.min(100, (logs.length / totalSteps) * 100);
  const panelClass = isEmerald
    ? "bg-emerald-500/10 border-emerald-500/20"
    : "bg-blue-500/10 border-blue-500/20";
  const iconClass = isEmerald ? "bg-emerald-500 text-black" : "bg-blue-500 text-white";
  const subtitleClass = isEmerald ? "text-emerald-400/70" : "text-blue-400/70";
  const percentClass = isEmerald ? "text-emerald-400" : "text-blue-400";
  const barClass = isEmerald ? "bg-emerald-500" : "bg-blue-500";
  const logClass = isEmerald ? "text-emerald-300/60" : "text-blue-300/60";
  const logAccentClass = isEmerald ? "text-emerald-500" : "text-blue-500";

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 20 }}
      className={`p-6 border rounded-2xl space-y-4 ${panelClass}`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${iconClass}`}>
            <LoaderCircle className="animate-spin" size={20} />
          </div>
          <div>
            <h3 className="font-bold text-white">{title}</h3>
            <p className={`text-xs ${subtitleClass}`}>{subtitle}</p>
          </div>
        </div>
        <div className="text-right">
          <span className={`text-2xl font-black ${percentClass}`}>{percent.toFixed(0)}%</span>
        </div>
      </div>
      <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
        <motion.div className={`h-full ${barClass}`} initial={{ width: 0 }} animate={{ width: `${percent}%` }} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2 max-h-32 overflow-y-auto pr-2 custom-scrollbar">
          {logs.map((log, i) => (
            <motion.p
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              key={i}
              className={`text-[10px] font-mono flex items-center gap-2 ${logClass}`}
            >
              <span className={logAccentClass}>{">"}</span> {log}
            </motion.p>
          ))}
          {logs.length === 0 && <p className="text-[11px] font-mono text-zinc-600 italic">Initializing agents...</p>}
        </div>
        <div className="flex items-center justify-center border-l border-white/5">
          <div className="text-center space-y-1">
            <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Active Agents</p>
            <div className="flex gap-2">
              {agents.map((agent) => (
                <span key={agent} className="px-2 py-1 bg-white/5 rounded text-[9px] text-zinc-400 border border-white/5">
                  {agent}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
