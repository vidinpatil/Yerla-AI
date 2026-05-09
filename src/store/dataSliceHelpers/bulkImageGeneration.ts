import type { Design } from "../../types";

export type BulkImageSpeedMode = "free" | "batch" | "paid";

export type BulkImageGenerationState = {
  active: boolean;
  cancelRequested: boolean;
  total: number;
  processed: number;
  generated: number;
  queued: number;
  failed: number;
};

export type BulkImageGenerationResult = Omit<BulkImageGenerationState, "active" | "cancelRequested"> & {
  cancelled: boolean;
  skipped: number;
};

export type BulkImageOutcome = {
  ok: boolean;
  queued: boolean;
};

export const EMPTY_BULK_IMAGE_GENERATION_STATE: BulkImageGenerationState = {
  active: false,
  cancelRequested: false,
  total: 0,
  processed: 0,
  generated: 0,
  queued: 0,
  failed: 0,
};

export function createActiveBulkImageGenerationState(total: number): BulkImageGenerationState {
  return {
    ...EMPTY_BULK_IMAGE_GENERATION_STATE,
    active: true,
    total: Math.max(0, Math.round(Number(total) || 0)),
  };
}

export function getBulkImageConcurrencyLimit(speedMode: BulkImageSpeedMode) {
  return speedMode === "free" ? 1 : 3;
}

export function selectPendingImageDesigns<T extends Pick<Design, "status" | "image_url">>(designs: T[]) {
  return designs.filter((design) => design.status === "pending" && !design.image_url);
}

export function buildBulkImageSummary(result: BulkImageGenerationResult) {
  const summaryParts: string[] = [];
  if (result.generated > 0) summaryParts.push(`generated ${result.generated}`);
  if (result.queued > 0) summaryParts.push(`queued ${result.queued}`);
  if (result.failed > 0) summaryParts.push(`failed ${result.failed}`);

  if (result.cancelled) {
    const processed = `${result.processed}/${result.total}`;
    const left = `${result.skipped} pending image${result.skipped === 1 ? " was" : "s were"} left untouched`;
    const completed = summaryParts.length > 0 ? ` (${summaryParts.join(", ")})` : "";
    return {
      message: `Cancelled after ${processed} processed${completed}. ${left}.`,
      toastType: "info" as const,
      taskStatus: "complete" as const,
    };
  }

  const message = summaryParts.length > 0
    ? `Processed ${result.total} pending image job${result.total === 1 ? "" : "s"}: ${summaryParts.join(", ")}.`
    : "No image jobs were processed.";

  return {
    message,
    toastType: (result.generated > 0 || result.queued > 0 ? (result.failed > 0 ? "info" : "success") : "error") as "success" | "error" | "info",
    taskStatus: (result.generated > 0 || result.queued > 0 ? "complete" : "error") as "complete" | "error",
  };
}

export async function runBulkImageGenerationQueue<T extends Pick<Design, "id">>(params: {
  designs: T[];
  concurrencyLimit: number;
  generateImage: (design: T) => Promise<BulkImageOutcome>;
  isCancelRequested: () => boolean;
  onProgress?: (state: BulkImageGenerationResult) => void;
}) {
  const total = params.designs.length;
  const concurrencyLimit = Math.max(1, Math.round(Number(params.concurrencyLimit) || 1));
  const result: BulkImageGenerationResult = {
    total,
    processed: 0,
    generated: 0,
    queued: 0,
    failed: 0,
    cancelled: false,
    skipped: 0,
  };

  for (let index = 0; index < params.designs.length; index += concurrencyLimit) {
    if (params.isCancelRequested()) {
      result.cancelled = true;
      result.skipped = total - result.processed;
      break;
    }

    const chunk = params.designs.slice(index, index + concurrencyLimit);
    await Promise.all(chunk.map(async (design) => {
      const outcome = await params.generateImage(design);
      result.processed += 1;
      if (outcome.ok && outcome.queued) {
        result.queued += 1;
      } else if (outcome.ok) {
        result.generated += 1;
      } else {
        result.failed += 1;
      }
      params.onProgress?.({ ...result });
    }));
  }

  if (!result.cancelled && params.isCancelRequested() && result.processed < total) {
    result.cancelled = true;
    result.skipped = total - result.processed;
  }

  return result;
}
