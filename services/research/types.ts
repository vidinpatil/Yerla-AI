import type { TrendMerchBrief } from "../merchBrief.ts";

export type TrendRecord = {
  topic: string;
  canonical_topic: string;
  source: string;
  sell_reason: string;
  buyer_persona: string;
  sell_probability: number;
  demand_score: number;
  competition_score: number;
  momentum_score: number;
  opportunity_score: number;
  signal_breakdown: Record<string, string>;
  evidence_quality: number;
  source_count: number;
  merchability_score: number;
  expandability_score: number;
  topic_strength_score: number;
  humor_potential: number;
  // Commercial-evidence signals — measure WHO is buying and WHY, not just
  // "is it funny?". buyer_intent_score: real recent buyer-intent signals
  // (people publicly asking for this merch). gift_score: strength of the
  // gift-purchase angle (gift buyers convert 3-4x). identity_score: how
  // strongly the buyer self-identifies ("I'm a plant dad" >>> "cool plant").
  // All three default to 0.5 when missing — neutral, neither penalty nor boost.
  buyer_intent_score: number;
  gift_score: number;
  identity_score: number;
  risk_flags: string[];
  merch_brief?: TrendMerchBrief | null;
  merch_brief_json?: string | null;
  merch_brief_score?: number;
  merch_brief_generated_at?: string | null;
};

export type DeepDiveRecord = {
  deep_dive_evidence: {
    amazon: string;
    etsy: string;
    social: string;
    google_trends: string;
  };
  source_proof: string;
  visual_style_guide: {
    typography: string;
    colors: string[];
    composition: string;
    graphics: string;
    overall_vibe: string;
  };
  winning_patterns: {
    pattern_name: string;
    description: string;
    evidence: string;
  }[];
  confidence_score: number;
  source_count: number;
  evidence_quality: number;
};
