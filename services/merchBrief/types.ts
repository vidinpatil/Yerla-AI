export type TrendMerchBriefSourceMode = "scan" | "deep_dive" | "lazy_backfill" | "fallback";
export type TrendMerchBriefState = "brief_ready" | "fallback_brief" | "lazy_backfilled" | "brief_missing";
export type TrendHumorIntensity = "safe" | "strong" | "weird";

export type TrendMerchBrief = {
  version: number;
  productType: string;
  coreBuyerWorld: string;
  buyerRoles: string[];
  emotionalHooks: string[];
  identityHooks: string[];
  phraseLanes: string[];
  visualLanes: string[];
  keywordSeeds: string[];
  giftAngles: string[];
  humorAngles: string[];
  buyerTensions: string[];
  insiderJokes: string[];
  giftMoments: string[];
  purchaseTriggers: string[];
  thumbnailHooks: string[];
  commercialModes?: string[];
  humorModes?: string[];
  visualMetaphors?: string[];
  shirtTests?: string[];
  thumbnailTests?: string[];
  humorIntensityDefault?: TrendHumorIntensity;
  weirdnessCeiling?: string;
  copyGuardrails: string[];
  avoidList: string[];
  recommendedStyle?: string;
  briefScore: number;
  generatedAt: string;
  sourceMode: TrendMerchBriefSourceMode;
};

export type TrendBriefInput = {
  id?: number | null;
  topic: string;
  sell_reason?: string | null;
  buyer_persona?: string | null;
  signal_breakdown?: any;
  product_type?: string | null;
  deep_dive_evidence?: any;
  visual_style_guide?: any;
  winning_patterns?: any;
  merch_brief_json?: any;
  merch_brief_score?: number | null;
  merch_brief_generated_at?: string | null;
};

export type TrendWithAttachedMerchBrief<T extends TrendBriefInput> = T & {
  merch_brief_json: string;
  merch_brief_score: number;
  merch_brief_generated_at: string;
  merch_brief: TrendMerchBrief;
  merch_brief_state: TrendMerchBriefState;
};
