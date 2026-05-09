import React from 'react';
import { motion } from 'motion/react';
import { useStore } from '../store/useStore';

interface RingTimerProps {
  current?: number;
  total?: number;
  timerKey?: string;
  size?: number;
  strokeWidth?: number;
  color?: string;
  label?: string;
}

export function RingTimer({ 
  current: manualCurrent, 
  total: manualTotal, 
  timerKey,
  size = 40, 
  strokeWidth = 3, 
  color = '#10b981',
  label
}: RingTimerProps) {
  const { modeTimers, modeCooldowns } = useStore();
  
  const current = timerKey ? (modeTimers[timerKey] || 0) : (manualCurrent || 0);
  const total = timerKey ? (modeCooldowns[timerKey] || 1) : (manualTotal || 1);

  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const progress = Math.max(0, Math.min(1, current / total));
  const offset = circumference - progress * circumference;

  if (current <= 0 && !manualCurrent) return null;

  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="transform -rotate-90">
        {/* Background Circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="currentColor"
          strokeWidth={strokeWidth}
          fill="transparent"
          className="text-zinc-800"
        />
        {/* Progress Circle */}
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="transparent"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 0.5, ease: "linear" }}
          strokeLinecap="round"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[10px] font-black text-white leading-none">{Math.ceil(current)}</span>
        {label && <span className="text-[6px] font-bold text-zinc-500 uppercase tracking-tighter mt-0.5">{label}</span>}
      </div>
    </div>
  );
}
