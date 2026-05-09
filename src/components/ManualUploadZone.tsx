import React from "react";
import { ImageUp, LoaderCircle, UploadCloud } from "lucide-react";
import { fetchWithRetry } from "../utils/fetchWithRetry";

type ToastTone = "success" | "error" | "info";

type ManualUploadZoneProps = {
  designId: number;
  disabled?: boolean;
  compact?: boolean;
  // When true, the zone is rendering for a design that already has an
  // image. We swap the heading / description / button copy so the user
  // understands the upload will replace the current image rather than
  // create a fresh one. Behaviour is identical otherwise — the same
  // backend endpoint (/api/designs/:id/upload-image) overwrites the
  // existing image_url, so no server-side change is needed.
  replaceMode?: boolean;
  addToast?: (message: string, tone: ToastTone) => void;
  onUploadComplete?: (payload: { designId: number; imageUrl: string }) => void;
};

function readFileAsBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.split(",")[1] || "";
      if (!base64) {
        reject(new Error("Failed to read the selected image."));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error("Failed to read the selected image."));
    reader.readAsDataURL(file);
  });
}

export default function ManualUploadZone({
  designId,
  disabled = false,
  compact = false,
  replaceMode = false,
  addToast,
  onUploadComplete,
}: ManualUploadZoneProps) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [isDragging, setIsDragging] = React.useState(false);

  const report = React.useCallback((message: string, tone: ToastTone) => {
    addToast?.(message, tone);
  }, [addToast]);

  const uploadFile = React.useCallback(async (file: File) => {
    if (!file.type.startsWith("image/")) {
      report("Choose a PNG, JPG, or WEBP image.", "error");
      return;
    }

    setUploading(true);
    try {
      const imageBase64 = await readFileAsBase64(file);
      const response = await fetchWithRetry(`/api/designs/${designId}/upload-image`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64,
          mimeType: file.type,
          fileName: file.name,
        }),
      }, 1, 0);

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || "Manual image upload failed.");
      }

      report("Image uploaded. Approve it normally to continue.", "success");
      onUploadComplete?.({ designId, imageUrl: String(payload?.imageUrl || "") });
    } catch (error: any) {
      report(error?.message || "Manual image upload failed.", "error");
    } finally {
      setUploading(false);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  }, [designId, onUploadComplete, report]);

  const openPicker = React.useCallback(() => {
    if (!disabled && !uploading) {
      inputRef.current?.click();
    }
  }, [disabled, uploading]);

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled && !uploading) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setIsDragging(false);
        if (disabled || uploading) return;
        const file = event.dataTransfer.files?.[0];
        if (file) {
          void uploadFile(file);
        }
      }}
      className={`rounded-xl border border-dashed px-3 py-3 transition ${
        isDragging
          ? "border-emerald-400/40 bg-emerald-500/10"
          : "border-white/10 bg-white/5"
      } ${disabled ? "opacity-60" : ""}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            void uploadFile(file);
          }
        }}
      />

      <div className={`flex ${compact ? "items-center justify-between gap-3" : "flex-col gap-3"}`}>
        <div className="flex items-center gap-2 min-w-0">
          {uploading ? (
            <LoaderCircle size={16} className="animate-spin text-emerald-300 shrink-0" />
          ) : compact ? (
            <ImageUp size={16} className="text-zinc-400 shrink-0" />
          ) : (
            <UploadCloud size={18} className="text-zinc-400 shrink-0" />
          )}
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-300">
              {uploading
                ? (replaceMode ? "Replacing Image" : "Uploading Manual Image")
                : (replaceMode ? "Replace Image" : "Manual Upload")}
            </p>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              {replaceMode
                ? "Drop a PNG, JPG, or WEBP here, or pick a file. Replaces the current image — does not approve it."
                : "Drop a PNG, JPG, or WEBP here, or pick a file. Upload does not approve it."}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openPicker}
          disabled={disabled || uploading}
          className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[11px] font-bold text-zinc-100 transition hover:bg-white/10 disabled:opacity-50 disabled:pointer-events-none"
        >
          {uploading ? "Uploading..." : (replaceMode ? "Replace" : "Choose Image")}
        </button>
      </div>
    </div>
  );
}
