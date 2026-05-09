type VariantLike = {
  title?: string;
  cost?: number;
  price?: number;
  options?: {
    size?: string;
  };
};

type Markup = {
  type?: string;
  value?: number;
};

export function resolveTemplateCost(
  variant: VariantLike,
  manualCosts: Record<string, number> = {},
  baseCost: number = 0
) {
  const sizeKey = String(variant?.options?.size || "").trim();
  const sizeSpecificCost = sizeKey ? Number(manualCosts[sizeKey] || 0) : 0;
  const variantCost = Number(variant?.cost ?? variant?.price ?? 0);
  const fallbackCost = Number(baseCost || 0) || variantCost;
  return sizeSpecificCost > 0 ? sizeSpecificCost : fallbackCost;
}

export function calculateVariantPrice(cost: number, markup: Markup = {}) {
  if (cost <= 0) return 0;

  const type = markup.type || "margin";
  const value = Number(markup.value || 0);

  if (type === "retail") {
    return Math.max(Math.round(value * 100), cost + 1, 100);
  }

  if (type === "profit") {
    return Math.max(Math.round(cost + (value * 100)), cost + 1, 100);
  }

  const margin = Math.min(99, Math.max(1, value)) / 100;
  return Math.max(Math.round(cost / (1 - margin)), cost + 1, 100);
}
