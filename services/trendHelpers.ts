import { safeJsonParse } from "./utils.ts";
import { getTrendMerchBriefState, parseTrendMerchBrief } from "./merchBrief.ts";

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeBuyerPersonaText(value: any) {
  const normalized = normalizeWhitespace(String(value || ""));
  return normalized === "[object Object]" ? "" : normalized;
}

export function normalizeTrendSourceLabel(rawSource: any, signalBreakdown: Record<string, string>) {
  const sourceText = normalizeWhitespace(String(rawSource || ""));
  const lower = sourceText.toLowerCase();
  const labels: string[] = [];
  const add = (label: string, shouldAdd: boolean) => {
    if (shouldAdd && !labels.includes(label)) labels.push(label);
  };

  add("Amazon", Boolean(signalBreakdown.amazon_clothing || signalBreakdown.amazon_demand) || /\bamazon\b/.test(lower));
  add("Etsy", Boolean(signalBreakdown.etsy_apparel || signalBreakdown.etsy_presence) || /\betsi\b/.test(lower));
  add("Google Trends", Boolean(signalBreakdown.google_trends) || /google trends|search trends|google\b/.test(lower));
  add("Reddit", Boolean(signalBreakdown.reddit_facebook) || /\breddit\b/.test(lower));
  add("TikTok", Boolean(signalBreakdown.tiktok_youtube) || /tiktok\b/.test(lower));
  add("YouTube", /youtube\b/.test(lower));
  add("Pinterest", Boolean(signalBreakdown.pinterest) || /pinterest\b/.test(lower));
  add("Forums", /forum|forums|community|communities/.test(lower));

  return labels.length > 0 ? labels.join(", ") : sourceText || "AI Discovery";
}

function clamp01(value: number, fallback = 0) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
}

export function computeLegacyTrendQualification(trend: any) {
  const topic = normalizeWhitespace(String(trend?.topic || ""));
  const lower = topic.toLowerCase();
  const words = lower.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const merchHints = [
    "funny",
    "retro",
    "vintage",
    "proud",
    "club",
    "crew",
    "team",
    "squad",
    "league",
    "tribe",
    "life",
    "era",
    "humor",
    "gift",
    "aesthetic",
    "mom",
    "dad",
    "grandma",
    "grandpa",
    "teacher",
    "nurse",
    "gamer",
    "player",
    "maker",
    "builder",
    "artist",
    "retired",
    "weekend",
    "daily",
    "chaos",
    "legend",
  ];
  const interestWorldPatterns = [/\b[a-z]{5,}ing\b/i, /\b[a-z]{6,}graphy\b/i, /\b[a-z]{6,}ics\b/i];
  const genericTerms = ["enthusiast", "enthusiasts", "advocate", "advocates", "community", "communities", "lover", "lovers", "supporters"];

  let merchability = 0.55;
  let expandability = 0.55;

  if (wordCount >= 2 && wordCount <= 5) {
    merchability += 0.08;
    expandability += 0.08;
  } else if (wordCount >= 7) {
    merchability -= 0.06;
    expandability -= 0.10;
  }

  if (merchHints.some((hint) => lower.includes(hint)) || interestWorldPatterns.some((pattern) => pattern.test(lower))) {
    merchability += 0.12;
    expandability += 0.08;
  }

  if (genericTerms.some((term) => lower.endsWith(term))) {
    merchability -= 0.12;
    expandability -= 0.20;
  }

  const evidence = clamp01(Number(trend?.evidence_quality), 0.5);
  const sourceCount = Math.max(1, Number(trend?.source_count || 0));
  merchability = clamp01((merchability * 0.85) + (evidence * 0.15), 0.5);
  expandability = clamp01((expandability * 0.85) + (Math.min(sourceCount, 6) / 6) * 0.15, 0.5);

  return {
    merchability_score: merchability,
    expandability_score: expandability,
    topic_strength_score: clamp01((merchability * 0.55) + (expandability * 0.45), 0.5),
    risk_flags: genericTerms.some((term) => lower.endsWith(term)) ? ["generic_community_label"] : [],
  };
}

export function normalizeTrendRecord(trend: any) {
  const signalBreakdown = typeof trend.signal_breakdown === "string"
    ? safeJsonParse(trend.signal_breakdown, {})
    : (trend.signal_breakdown || {});
  const legacyQualification = computeLegacyTrendQualification(trend);
  const parsedRiskFlags = typeof trend.risk_flags === "string" ? safeJsonParse(trend.risk_flags, []) : (trend.risk_flags || []);
  const merchBrief = parseTrendMerchBrief(trend.merch_brief_json || trend.merch_brief);

  return {
    ...trend,
    source: normalizeTrendSourceLabel(trend.source, signalBreakdown),
    buyer_persona: normalizeBuyerPersonaText(trend.buyer_persona),
    merch_brief: merchBrief,
    merch_brief_state: getTrendMerchBriefState(merchBrief),
    merch_brief_score: merchBrief?.briefScore ?? Number(trend.merch_brief_score || 0),
    ...(Number(trend.merchability_score || 0) > 0 || Number(trend.expandability_score || 0) > 0 || Number(trend.topic_strength_score || 0) > 0
      ? {}
      : legacyQualification),
    risk_flags: parsedRiskFlags.length > 0 ? parsedRiskFlags : legacyQualification.risk_flags,
  };
}
