type SeoPreviewCacheEntry = {
  value: any;
  expiresAt: number;
};

const cache = new Map<string, SeoPreviewCacheEntry>();
const DEFAULT_TTL_MS = 5 * 60 * 1000;
const MAX_ENTRIES = 200;

function getTtlMs() {
  const raw = Number(process.env.YERLA_SEO_PREVIEW_CACHE_TTL_MS);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_TTL_MS;
  return Math.round(raw);
}

export function buildSeoPreviewCacheKey(
  designId: number,
  templateId: number | null,
  storeId: number | null,
  marketplace?: string | null,
) {
  // Cache key MUST include marketplace because flipping a store from Amazon → Etsy
  // (or vice versa) changes every aspect of the SEO output (prompts, tag caps, banned
  // chars, title length targets). Keying without marketplace meant the user could
  // switch a store's marketplace and still get the old marketplace's cached draft for
  // up to 5 minutes — a real correctness bug.
  const marketplaceKey = String(marketplace || "generic").trim().toLowerCase() || "generic";
  return `${designId || 0}:${templateId || 0}:${storeId || 0}:${marketplaceKey}`;
}

export function getCachedSeoPreview(key: string): any | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

export function setCachedSeoPreview(key: string, value: any) {
  cache.set(key, { value, expiresAt: Date.now() + getTtlMs() });
  if (cache.size > MAX_ENTRIES) {
    let oldestKey: string | null = null;
    let oldestExpiry = Infinity;
    for (const [entryKey, entry] of cache.entries()) {
      if (entry.expiresAt < oldestExpiry) {
        oldestExpiry = entry.expiresAt;
        oldestKey = entryKey;
      }
    }
    if (oldestKey) cache.delete(oldestKey);
  }
}

export function invalidateSeoPreviewCache(designId?: number) {
  if (designId === undefined) {
    cache.clear();
    return;
  }
  const prefix = `${designId}:`;
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}
