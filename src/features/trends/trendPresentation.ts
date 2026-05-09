import { safeJsonParse } from "../../utils/safeJsonParse";
import { getTrendQualification, normalizePercentLike } from "../../utils/marketUi";

export function isPositiveTrendSignal(value: any) {
  if (typeof value === "number") return value > 0.5;
  const lower = String(value || "").toLowerCase();
  if (!lower) return false;
  const negativeWords = [
    "no ",
    "none",
    "minimal",
    "not found",
    "no apparel",
    "no merch",
    "no viral",
    "no major",
    "no seasonal",
    "0 ",
    "zero",
    "low demand",
  ];
  return !negativeWords.some((word) => lower.includes(word));
}

export function normalizeTrendRiskFlags(value: any) {
  if (Array.isArray(value)) return value.filter(Boolean);
  const parsed = safeJsonParse(value, []);
  return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
}

export function getTrendSignalToken(key: string) {
  const tokens: Record<string, string> = {
    amazon: "AMZ",
    etsy: "ETSY",
    social: "BUZZ",
    google: "TREND",
    merch: "BSR",
    pinterest: "PIN",
    seasonal: "SEASON",
  };
  return tokens[key] || key.toUpperCase();
}

export function getTrendMerchBriefPresentation(state?: string) {
  if (state === "fallback_brief") {
    return {
      label: "Fallback Brief",
      chipClass: "bg-amber-500/10 border-amber-500/20 text-amber-200",
    };
  }
  if (state === "lazy_backfilled") {
    return {
      label: "Backfilled",
      chipClass: "bg-sky-500/10 border-sky-500/20 text-sky-200",
    };
  }
  if (state === "brief_ready") {
    return {
      label: "Brief Ready",
      chipClass: "bg-emerald-500/10 border-emerald-500/20 text-emerald-200",
    };
  }
  return {
    label: "Brief Missing",
    chipClass: "bg-white/5 border-white/10 text-zinc-400",
  };
}

export function getTrendPresentation(trend: any) {
  const rawProb = trend?.sell_probability ?? 0;
  const prob = rawProb > 0 && rawProb <= 1 ? rawProb * 100 : rawProb;
  const probColor = prob >= 80 ? "text-emerald-400" : prob >= 60 ? "text-yellow-400" : "text-red-400";
  const probBar = prob >= 80 ? "bg-emerald-500" : prob >= 60 ? "bg-yellow-500" : "bg-red-500";
  const merchabilityPct = normalizePercentLike(trend?.merchability_score);
  const expandabilityPct = normalizePercentLike(trend?.expandability_score);
  const topicStrengthPct = normalizePercentLike(trend?.topic_strength_score);
  const riskFlags = normalizeTrendRiskFlags(trend?.risk_flags);
  const qualification = getTrendQualification(merchabilityPct, expandabilityPct, topicStrengthPct, riskFlags);
  const merchBriefPresentation = getTrendMerchBriefPresentation(trend?.merch_brief_state);
  const signals = trend?.signal_breakdown ? safeJsonParse(trend.signal_breakdown) : null;

  const signalItems = signals
    ? [
        { key: "amazon", label: "Amazon Demand", token: getTrendSignalToken("amazon"), value: signals.amazon_clothing || signals.amazon_demand },
        { key: "etsy", label: "Etsy Presence", token: getTrendSignalToken("etsy"), value: signals.etsy_apparel || signals.etsy_presence },
        { key: "social", label: "Social Velocity", token: getTrendSignalToken("social"), value: signals.social_velocity || signals.reddit_facebook || signals.tiktok_youtube },
        { key: "google", label: "Search Intent", token: getTrendSignalToken("google"), value: signals.google_trends },
        { key: "merch", label: "Merch BSR", token: getTrendSignalToken("merch"), value: signals.merch_bsr },
        { key: "pinterest", label: "Pinterest", token: getTrendSignalToken("pinterest"), value: signals.pinterest },
        { key: "seasonal", label: "Seasonal", token: getTrendSignalToken("seasonal"), value: signals.seasonal },
      ].filter((item) => item.value)
    : [];

  const cardSignals = signalItems.map((item) => ({
    key: item.key,
    token: item.token,
    value: item.value,
    positive: isPositiveTrendSignal(item.value),
  }));

  return {
    prob,
    probColor,
    probBar,
    merchabilityPct,
    expandabilityPct,
    topicStrengthPct,
    riskFlags,
    qualification,
    merchBriefPresentation,
    merchBrief: trend?.merch_brief,
    signalItems,
    cardSignals,
    positiveSignalCount: cardSignals.filter((item) => item.positive).length,
  };
}
