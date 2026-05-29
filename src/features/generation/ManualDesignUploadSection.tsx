import React from "react";
import { ImageUp, LoaderCircle } from "lucide-react";
import type { Design } from "../../types";
import { useStore } from "../../store/useStore";
import { fetchWithRetry } from "../../utils/fetchWithRetry";
import { GenerationVariantCard } from "./GenerationVariantCard";
import type { GenerationPageController } from "./useGenerationPageController";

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

type ManualDesignUploadSectionProps = {
  controller: GenerationPageController;
};

export function ManualDesignUploadSection({ controller }: ManualDesignUploadSectionProps) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [isDragging, setIsDragging] = React.useState(false);
  const { addToast, fetchDesigns, fetchStats } = useStore();
  const manualUploadedDesigns = controller.manualUploadedDesigns as Design[];

  const uploadFiles = React.useCallback(async (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter((file) => file.type.startsWith("image/"));
    if (imageFiles.length === 0) {
      addToast("Choose one or more PNG, JPG, or WEBP images.", "error");
      return;
    }

    setUploading(true);
    let successCount = 0;
    try {
      for (const file of imageFiles) {
        const imageBase64 = await readFileAsBase64(file);
        const response = await fetchWithRetry("/api/designs/manual-upload", {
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
          throw new Error(payload?.error || `Failed to upload ${file.name}`);
        }
        successCount += 1;
      }

      await Promise.allSettled([fetchDesigns(), fetchStats()]);
      addToast(
        successCount === 1
          ? "Manual design uploaded. Approve it when ready."
          : `Uploaded ${successCount} manual designs. Approve them when ready.`,
        "success",
      );
    } catch (error: any) {
      addToast(error?.message || "Manual upload failed.", "error");
    } finally {
      setUploading(false);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  }, [addToast, fetchDesigns, fetchStats]);

  return (
    <section className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-zinc-100">Uploaded Designs</h2>
        <p className="mt-2 text-sm text-zinc-400">
          Drop images here, then use the same edit, approve, reject, and publish flow as generated designs.
        </p>
      </div>

      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!uploading) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          if (uploading) return;
          if (event.dataTransfer.files?.length) {
            void uploadFiles(event.dataTransfer.files);
          }
        }}
        className={`rounded-[28px] border border-dashed px-8 py-14 text-center transition ${
          isDragging
            ? "border-emerald-400/40 bg-emerald-500/10"
            : "border-white/10 bg-white/[0.02]"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          className="hidden"
          onChange={(event) => {
            if (event.target.files?.length) {
              void uploadFiles(event.target.files);
            }
          }}
        />

        <div className="mx-auto flex max-w-3xl flex-col items-center gap-5">
          <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-300">
            {uploading ? <LoaderCircle className="animate-spin" size={28} /> : <ImageUp size={28} />}
          </div>
          <div className="space-y-2">
            <h3 className="text-3xl font-bold text-zinc-100">Upload designs</h3>
            <p className="text-base leading-relaxed text-zinc-400">
              Drop one or more PNGs / JPGs here, or click to browse. Uploaded designs land in the waiting-approval lane below and move to Approved Designs after approval.
            </p>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-3 rounded-2xl bg-emerald-500 px-8 py-4 text-lg font-bold text-white transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {uploading ? <LoaderCircle className="animate-spin" size={18} /> : <ImageUp size={18} />}
            {uploading ? "Uploading..." : "Choose Images"}
          </button>
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="text-[11px] font-bold uppercase tracking-[0.22em] text-zinc-500">
          Waiting for approval ({manualUploadedDesigns.length})
        </h3>
        {manualUploadedDesigns.length === 0 ? (
          <div className="rounded-[28px] border border-white/8 bg-white/[0.02] px-8 py-16 text-center text-sm text-zinc-500">
            No uploaded designs yet. Add one above and it will show here for cleanup and approval.
          </div>
        ) : (
          <div className="flex flex-wrap gap-4">
            {manualUploadedDesigns.map((design) => (
              <GenerationVariantCard key={design.id} controller={controller} design={design} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
