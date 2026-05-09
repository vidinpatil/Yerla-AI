export type PrintifyMockupSource = "catalog_view" | "blueprint_image_fallback";

export interface NormalizedPrintifyMockup {
  id: string;
  label: string;
  position: string;
  src: string;
  variant_ids: number[];
  is_default: boolean;
  available_variant_count: number;
  source: PrintifyMockupSource;
}

function toVariantIds(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => Number(item))
    .filter((item) => Number.isFinite(item));
}

function getViewFiles(view: any): any[] {
  return Array.isArray(view?.files) ? view.files : [];
}

export function normalizePrintifyMockups(
  rawViews: unknown,
  providerVariantIds: number[] = []
): NormalizedPrintifyMockup[] {
  if (!Array.isArray(rawViews)) return [];

  const providerSet = new Set(providerVariantIds.map((id) => Number(id)).filter((id) => Number.isFinite(id)));
  const normalized = new Map<string, NormalizedPrintifyMockup>();

  for (const rawView of rawViews) {
    const view = rawView as any;
    if (view?.id === undefined || view?.id === null) continue;

    const files = getViewFiles(view);
    const allVariantIds = Array.from(
      new Set(
        files.flatMap((file: any) => toVariantIds(file?.variant_ids))
      )
    );
    const availableVariantIds = providerSet.size
      ? allVariantIds.filter((variantId) => providerSet.has(variantId))
      : allVariantIds;

    const matchingFile =
      files.find((file: any) => {
        const fileVariantIds = toVariantIds(file?.variant_ids);
        return fileVariantIds.length === 0 || fileVariantIds.some((variantId) => providerSet.has(variantId));
      }) || files.find((file: any) => typeof file?.src === "string" && file.src.trim());

    const src = typeof matchingFile?.src === "string" ? matchingFile.src.trim() : "";
    if (!src) continue;

    if (providerSet.size > 0 && allVariantIds.length > 0 && availableVariantIds.length === 0) {
      continue;
    }

    const id = String(view.id);
    const source: PrintifyMockupSource =
      view?.source === "blueprint_image_fallback" || id.startsWith("blueprint-image-")
        ? "blueprint_image_fallback"
        : "catalog_view";
    normalized.set(id, {
      id,
      label: String(view.label || view.title || `${view.position || "Product"} view`),
      position: String(view.position || "front"),
      src,
      variant_ids: availableVariantIds,
      is_default: Boolean(view.is_default),
      available_variant_count: availableVariantIds.length,
      source,
    });
  }

  return Array.from(normalized.values()).sort((left, right) => {
    if (left.is_default !== right.is_default) return left.is_default ? -1 : 1;
    return left.label.localeCompare(right.label);
  });
}

export function selectDefaultVariantIdFromMockups(
  selectedMockupIds: Array<string | number>,
  mockups: NormalizedPrintifyMockup[],
  fallbackVariantIds: number[]
): number | null {
  const selectedIds = new Set(selectedMockupIds.map((id) => String(id)));

  for (const mockup of mockups) {
    if (!selectedIds.has(String(mockup.id))) continue;
    const matchingVariantId = mockup.variant_ids.find((variantId) => fallbackVariantIds.includes(variantId));
    if (matchingVariantId) return matchingVariantId;
  }

  return fallbackVariantIds[0] ?? null;
}
