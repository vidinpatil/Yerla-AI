import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { History, Trash2, ImageOff, CheckCircle2 } from "lucide-react";
import type { InspireSession } from "../../store/slices/types";
import { ConfirmActionDialog } from "../../components/ConfirmActionDialog";

type InspireSessionsHistoryProps = {
  sessions: InspireSession[];
  currentSessionId: string | null;
  onSelect: (id: string | null) => void;
  onRemove: (id: string) => void;
};

function formatRelative(ts: number) {
  const diff = Date.now() - ts;
  if (diff < 60_000) return "just now";
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3600_000)}h ago`;
  const days = Math.floor(diff / 86_400_000);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function InspireSessionsHistory({
  sessions,
  currentSessionId,
  onSelect,
  onRemove,
}: InspireSessionsHistoryProps) {
  const [pendingRemoveId, setPendingRemoveId] = React.useState<string | null>(null);

  if (!Array.isArray(sessions) || sessions.length === 0) return null;

  const pendingSession = pendingRemoveId
    ? sessions.find((s) => s.id === pendingRemoveId) || null
    : null;
  const pendingLabel = pendingSession?.uploadedFileName || "Untitled upload";

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-3"
      aria-label="Previous Inspire Lab sessions"
    >
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-white/8" />
        <span className="text-xs font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-2">
          <History size={12} />
          Previous Generations ({sessions.length})
        </span>
        <div className="h-px flex-1 bg-white/8" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3">
        <AnimatePresence initial={false}>
          {sessions.map((session) => {
            const isActive = session.id === currentSessionId;
            const ideaCount = Array.isArray(session.ideas) ? session.ideas.length : 0;
            const generatedCount = Array.isArray(session.ideas)
              ? session.ideas.filter((i: any) => i?.imageUrl).length
              : 0;
            return (
              <motion.div
                key={session.id}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                className={`relative rounded-2xl border overflow-hidden transition-all cursor-pointer ${
                  isActive
                    ? "border-purple-500/50 ring-2 ring-purple-500/20"
                    : "border-white/8 hover:border-white/20"
                }`}
                onClick={() => onSelect(session.id)}
              >
                {/* Thumbnail */}
                <div className="aspect-square bg-zinc-900 relative">
                  {session.uploadedThumbnail ? (
                    <img
                      src={session.uploadedThumbnail}
                      alt={session.uploadedFileName || "Inspire session"}
                      className="w-full h-full object-cover"
                      draggable={false}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-zinc-600">
                      <ImageOff size={28} />
                    </div>
                  )}
                  {isActive && (
                    <div className="absolute top-2 left-2 bg-purple-500 text-white text-[9px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-md flex items-center gap-1">
                      <CheckCircle2 size={10} />
                      Active
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setPendingRemoveId(session.id);
                    }}
                    className="absolute top-2 right-2 p-1.5 bg-black/60 hover:bg-red-500/80 rounded-md text-zinc-300 hover:text-white transition-colors"
                    aria-label="Remove session"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>

                {/* Meta */}
                <div className="px-2 py-1.5 bg-black/40 space-y-0.5">
                  <p className="text-[10px] font-bold text-zinc-200 truncate" title={session.uploadedFileName}>
                    {session.uploadedFileName || "Untitled upload"}
                  </p>
                  <div className="flex items-center justify-between text-[9px] text-zinc-500">
                    <span>{formatRelative(session.createdAt)}</span>
                    <span>
                      {generatedCount}/{ideaCount} imgs
                    </span>
                  </div>
                  {session.userIdea && (
                    <p className="text-[9px] text-zinc-400 truncate italic" title={session.userIdea}>
                      "{session.userIdea}"
                    </p>
                  )}
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      <ConfirmActionDialog
        isOpen={!!pendingRemoveId}
        title="Remove this session from history?"
        highlightName={pendingLabel}
        description="will be removed from your Inspire Lab history. Generated designs in your Gallery are not affected."
        icon={Trash2}
        tone="danger"
        confirmLabel="Yes, Remove"
        workingLabel="Removing..."
        willRemove={[
          "This Inspire Lab session entry",
          "Cached ideas and analysis for this upload",
        ]}
        willKeep={[
          "Designs already generated and added to your Gallery",
          "Approved designs you've already published",
          "Other Inspire Lab sessions",
        ]}
        onConfirm={() => {
          if (pendingRemoveId) {
            onRemove(pendingRemoveId);
          }
          setPendingRemoveId(null);
        }}
        onCancel={() => setPendingRemoveId(null)}
      />
    </motion.section>
  );
}
