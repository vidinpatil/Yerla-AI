import { getProductProfile } from "../../src/constants/productProfiles.ts";

type TopicFreshnessProfile = {
  topicCount: number;
  overusedTokens: Array<{ token: string; count: number }>;
};

const TOPIC_TOKEN_STOP_WORDS = new Set([
  "about",
  "after",
  "always",
  "and",
  "around",
  "because",
  "before",
  "being",
  "daily",
  "every",
  "from",
  "into",
  "over",
  "still",
  "that",
  "their",
  "them",
  "this",
  "through",
  "under",
  "with",
  "who",
  "your",
]);

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function canonicalizeTopic(value: string): string {
  return normalizeWhitespace(String(value || ""))
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function dedupeTopicList(items: any[]): string[] {
  const seen = new Set<string>();
  const results: string[] = [];

  for (const item of items) {
    const topic = normalizeWhitespace(String(item || ""));
    const canonical = canonicalizeTopic(topic);
    if (!topic || !canonical || seen.has(canonical)) continue;
    seen.add(canonical);
    results.push(topic);
  }

  return results.slice(0, 16);
}

function normalizeTopicToken(token: string): string {
  const normalized = String(token || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (normalized.length > 4 && normalized.endsWith("s")) return normalized.slice(0, -1);
  return normalized;
}

function extractTopicSignalTokens(value: unknown): string[] {
  const canonical = canonicalizeTopic(String(value || ""));
  if (!canonical) return [];
  const tokens = canonical
    .split(" ")
    .map(normalizeTopicToken)
    .filter((token) => {
      if (!token || TOPIC_TOKEN_STOP_WORDS.has(token)) return false;
      return token.length >= 4 || ["cat", "dad", "dog", "mom", "nana"].includes(token);
    });

  return [...new Set(tokens)];
}

function buildTopicFreshnessProfile(
  topics: unknown[],
  options: { minCount?: number; limit?: number } = {},
): TopicFreshnessProfile {
  const minCount = Math.max(2, Number(options.minCount || 2));
  const limit = Math.max(1, Number(options.limit || 12));
  const counts = new Map<string, number>();
  let topicCount = 0;

  for (const item of topics || []) {
    const topic = typeof item === "object" && item !== null && "topic" in item
      ? (item as any).topic
      : item;
    const tokens = extractTopicSignalTokens(topic);
    if (tokens.length === 0) continue;
    topicCount += 1;
    for (const token of tokens) {
      counts.set(token, (counts.get(token) || 0) + 1);
    }
  }

  const overusedTokens = [...counts.entries()]
    .filter(([, count]) => count >= minCount)
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, limit)
    .map(([token, count]) => ({ token, count }));

  return { topicCount, overusedTokens };
}

function scoreTopicFreshnessPenalty(topic: string, profile?: TopicFreshnessProfile): number {
  if (!profile?.overusedTokens?.length) return 0;
  const overused = new Map(profile.overusedTokens.map((item) => [item.token, item.count]));
  let penalty = 0;
  for (const token of extractTopicSignalTokens(topic)) {
    const count = overused.get(token);
    if (!count) continue;
    penalty += Math.min(0.04, 0.012 * count);
  }
  return Math.min(0.14, penalty);
}

function buildTopicFreshnessGuidance(profile?: TopicFreshnessProfile): string {
  if (!profile?.overusedTokens?.length) return "";
  const overused = profile.overusedTokens
    .slice(0, 10)
    .map((item) => `${item.token} (${item.count})`)
    .join(", ");

  return `\nFRESHNESS PRESSURE:\n- Recent saved scans are overusing these buyer-world words: ${overused}.\n- For this force scan, prefer genuinely different buyer worlds, subcultures, seasonal moments, job/hobby intersections, local/regional identities, and current shopping pockets.\n- Do not lead with the overused words above unless the rest of the niche adds a clearly fresh, specific, search-backed angle.\n- The final list should feel newly discovered, not a reshuffle of the overused evergreen lanes above.\n`;
}

function normalizeSearchTopic(topic?: string): string {
  return normalizeWhitespace(String(topic || ""));
}

function buildBroadSearchTarget(topic: string, productType: string): string {
  const productProfile = getProductProfile(productType);
  if (!topic) {
    return `emerging US ${productProfile.marketLabel} POD niches with strong buyer intent, gift potential, identity hooks, humor lanes, long-tail search demand, and ${productProfile.trendResearchFocus}`;
  }

  return `buyer-ready sub-niches, adjacent angles, humor lanes, identity lanes, gifting pockets, recipient/occasion angles, professions, hobbies, lifestyle hooks, and long-tail search branches within or closely related to "${topic}" for ${productProfile.marketLabel}, with emphasis on ${productProfile.trendResearchFocus}`;
}

export {
  buildBroadSearchTarget,
  buildTopicFreshnessGuidance,
  buildTopicFreshnessProfile,
  canonicalizeTopic,
  dedupeTopicList,
  extractTopicSignalTokens,
  normalizeSearchTopic,
  normalizeWhitespace,
  scoreTopicFreshnessPenalty,
};
export type { TopicFreshnessProfile };
