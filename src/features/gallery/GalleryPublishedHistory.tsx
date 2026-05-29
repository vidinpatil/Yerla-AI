import React from 'react';
import { CheckCircle, RefreshCcw } from 'lucide-react';
import { getPreviewSurfaceStyle, getThumbUrl, type GalleryPreviewSurfaceMode } from './galleryHelpers';

type GalleryPublishedHistoryProps = {
  publishedDesigns: any[];
  hasMorePublished: boolean;
  previewSurfaceModes: Record<number, GalleryPreviewSurfaceMode>;
  onLoadMore: () => void;
  onSelectDesign: (design: any) => void;
};

export function GalleryPublishedHistory({
  publishedDesigns,
  hasMorePublished,
  previewSurfaceModes,
  onLoadMore,
  onSelectDesign,
}: GalleryPublishedHistoryProps) {
  const [previewModes, setPreviewModes] = React.useState<Record<number, 'thumb' | 'raw' | 'failed'>>({});
  // Track loaded image ids in state so re-renders don't reset opacity to 0
  // (see GalleryApprovedGrid for the same fix + rationale — SSE-driven gallery
  // refreshes were causing every published-history thumbnail to re-fade.)
  const [loadedDesignIds, setLoadedDesignIds] = React.useState<Set<number>>(() => new Set());
  const markDesignLoaded = React.useCallback((designId: number) => {
    setLoadedDesignIds((prev) => {
      if (prev.has(designId)) return prev;
      const next = new Set(prev);
      next.add(designId);
      return next;
    });
  }, []);

  return (
    <div className="pt-4 mt-6 border-t border-white/5 flex flex-col flex-shrink-0">
      <h3 className="text-xl font-display font-bold mb-4 flex items-center gap-2">
        <CheckCircle className="text-emerald-500" size={20} />
        Published History
      </h3>

      {publishedDesigns.length === 0 ? (
        <p className="text-sm text-zinc-500 mb-6">No published designs yet.</p>
      ) : (
        <div className="flex overflow-x-auto gap-4 pb-4 custom-scrollbar snap-x">
          {publishedDesigns.map((design) => (
            <div
              key={`pub-${design.id}`}
              onClick={() => onSelectDesign(design)}
              className="glass w-48 shrink-0 rounded-2xl overflow-hidden group cursor-pointer hover:ring-2 hover:ring-[var(--primary)] transition-all snap-start"
            >
              <div
                className="aspect-square flex items-center justify-center"
                style={getPreviewSurfaceStyle(previewSurfaceModes[design.id] || 'grey')}
              >
                {(() => {
                  const previewMode = previewModes[design.id] || 'thumb';
                  const previewSrc = previewMode === 'raw' ? (design.image_url || '') : getThumbUrl(design.image_url);

                  if (previewMode === 'failed') {
                    return <span className="text-xs text-zinc-600">Preview unavailable</span>;
                  }

                  return (
                    <img
                      src={previewSrc}
                      loading="lazy"
                      className="w-full h-full object-contain transition-opacity duration-300"
                      onLoad={() => markDesignLoaded(design.id)}
                      onError={() => {
                        setPreviewModes((prev) => ({
                          ...prev,
                          [design.id]: previewMode === 'thumb' && design.image_url ? 'raw' : 'failed',
                        }));
                      }}
                      style={{ opacity: loadedDesignIds.has(design.id) ? 1 : 0 }}
                      referrerPolicy="no-referrer"
                    />
                  );
                })()}
              </div>
              <div className="p-3">
                <h4 className="font-bold truncate text-xs">{design.idea}</h4>
                <p className="text-[10px] text-zinc-500 truncate">{design.niche}</p>
              </div>
            </div>
          ))}

          {hasMorePublished && (
            <div className="w-32 shrink-0 flex items-center justify-center snap-start pb-4">
              <button
                onClick={onLoadMore}
                className="w-full aspect-square rounded-2xl border-2 border-dashed border-white/10 hover:border-white/30 hover:bg-white/5 transition-all flex flex-col items-center justify-center gap-2 text-zinc-400 hover:text-white"
              >
                <RefreshCcw size={20} />
                <span className="text-xs font-bold">Load More</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
