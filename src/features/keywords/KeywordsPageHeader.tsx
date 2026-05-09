type KeywordsPageHeaderProps = {
  onOpenHelp: () => void;
};

export function KeywordsPageHeader({ onOpenHelp }: KeywordsPageHeaderProps) {
  return (
    <div className="flex items-center justify-between">
      <div>
        <h2 className="text-2xl font-display font-bold">Keyword Analysis</h2>
        <p className="text-zinc-500 text-sm">Research-backed niche phrases ready to design</p>
      </div>
      <button
        onClick={onOpenHelp}
        className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-emerald-500/30 text-zinc-400 hover:text-white text-xs font-bold rounded-xl transition-all"
      >
        <span className="w-4 h-4 rounded-full border border-zinc-500 flex items-center justify-center text-[10px] font-black">?</span>
        How to read these metrics
      </button>
    </div>
  );
}
