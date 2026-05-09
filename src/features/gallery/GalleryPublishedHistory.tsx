import React from 'react';
import { CheckCircle, RefreshCcw } from 'lucide-react';
import { getThumbUrl } from './galleryHelpers';

type GalleryPublishedHistoryProps = {
  publishedDesigns: any[];
  hasMorePublished: boolean;
  onLoadMore: () => void;
  onSelectDesign: (design: any) => void;
};

export function GalleryPublishedHistory({
  publishedDesigns,
  hasMorePublished,
  onLoadMore,
  onSelectDesign,
}: GalleryPublishedHistoryProps) {
  const [previewModes, setPreviewModes] = React.useState<Record<number, 'thumb' | 'raw' | 'failed'>>({});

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
                style={{
                  backgroundColor: "#f5f5f4",
                  backgroundImage:
                    "linear-gradient(45deg, rgba(24,24,27,0.06) 25%, transparent 25%), linear-gradient(-45deg, rgba(24,24,27,0.06) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(24,24,27,0.06) 75%), linear-gradient(-45deg, transparent 75%, rgba(24,24,27,0.06) 75%)",
                  backgroundSize: "24px 24px",
                  backgroundPosition: "0 0, 0 12px, 12px -12px, -12px 0px",
                }}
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
                      onLoad={(e) => (e.currentTarget.style.opacity = '1')}
                      onError={() => {
                        setPreviewModes((prev) => ({
                          ...prev,
                          [design.id]: previewMode === 'thumb' && design.image_url ? 'raw' : 'failed',
                        }));
                      }}
                      style={{ opacity: 0 }}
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
