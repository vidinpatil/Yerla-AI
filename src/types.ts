export type Tab = 'dashboard' | 'trends' | 'keywords' | 'generation' | 'uploads' | 'gallery' | 'printify' | 'automation' | 'inspire' | 'settings';

export interface DesignAnalysis {
  visual_style: string;
  color_palette: string[];
  typography_feel: string;
  composition: string;
  composition_layout: string; // New field for structural intelligence
  humor_type: string;
  emotional_angle: string;
  buyer_persona: string;
  niche: string;
  slogan_style: string;
  sell_reason: string;
  style_match: string;
  protected_elements_to_avoid?: string;
  reference_ip_risk?: string;
  copyright_safety_notes?: string;
  confidence: number;
}

export interface InspiredIdea {
  slogan: string;
  niche_branch?: string;
  commercial_angle?: string;
  secondary_commercial_angle?: string;
  commercial_angle_reason?: string;
  buyer_hook?: string;
  visual_description: string;
  creative_direction: string;
  style: string;
  style_reason: string;
  humor_angle?: string;
  emotional_hook?: string;
  why_it_sells?: string;
  commercial_logic?: string; // New field for marketing logic
  originality_score: number;
  trademark_risk: string;
  trademark_reason?: string;
  imageUrl?: string;
  isGeneratingImage?: boolean;
  // True while the Approve & Save action is in flight. Per-idea so multiple
  // approvals can run concurrently and each shows its own spinner.
  isApproving?: boolean;
  refinementText?: string; // New field for interactive refinement
  generatedDesignId?: number;
  queuedBatchJobId?: string | null;
  batchQueued?: boolean;
  savedDesignId?: number;
}

export interface SignalBreakdown {
  amazon_clothing: string;
  etsy_apparel: string;
  merch_bsr: string;
  redbubble: string;
  google_trends: string;
  pinterest: string;
  reddit_facebook: string;
  tiktok_youtube: string;
  seasonal: string;
}

export interface TrendMerchBrief {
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
  buyerTensions?: string[];
  insiderJokes?: string[];
  giftMoments?: string[];
  purchaseTriggers?: string[];
  thumbnailHooks?: string[];
  commercialModes?: string[];
  humorModes?: string[];
  visualMetaphors?: string[];
  shirtTests?: string[];
  thumbnailTests?: string[];
  humorIntensityDefault?: 'safe' | 'strong' | 'weird';
  weirdnessCeiling?: string;
  copyGuardrails: string[];
  avoidList: string[];
  recommendedStyle?: string;
  briefScore: number;
  generatedAt: string;
  sourceMode: 'scan' | 'deep_dive' | 'lazy_backfill' | 'fallback';
}

export type TrendMerchBriefState = 'brief_ready' | 'fallback_brief' | 'lazy_backfilled' | 'brief_missing';

export interface Trend {
  id: number;
  topic: string;
  canonical_topic?: string;
  source: string;
  sell_reason?: string;
  sell_probability?: number;
  buyer_persona?: string;
  signal_breakdown?: string | SignalBreakdown;
  demand_score: number;
  competition_score: number;
  momentum_score: number;
  opportunity_score: number;
  created_at: string;
  product_type?: string;
  is_deep_dive?: number;
  deep_dive_evidence?: string;
  visual_style_guide?: string;
  winning_patterns?: string;
  confidence_score?: number;
  evidence_quality?: number;
  source_count?: number;
  merchability_score?: number;
  expandability_score?: number;
  topic_strength_score?: number;
  risk_flags?: string[] | string;
  last_researched_at?: string;
  merch_brief?: TrendMerchBrief | null;
  merch_brief_score?: number;
  merch_brief_generated_at?: string | null;
  merch_brief_state?: TrendMerchBriefState;
}

export interface Keyword {
  id: number;
  trend_id: number;
  product_type?: string;
  phrase: string;
  niche_branch?: string;
  branch_family?: string;
  commercial_angle?: string;
  secondary_commercial_angle?: string;
  commercial_angle_reason?: string;
  buyer_hook?: string;
  competition_level: string;
  competition_reason?: string;
  demand_score: number;
  momentum_score: number;
  competition_score: number;
  opportunity_score: number;
  branch_sellability_score?: number;
  exploratory_flag?: boolean | number;
  originality_score: number;
  trademark_risk: string;
  gifting_potential?: boolean | number;
  best_design_angle?: string;
  weak_creative_seed?: boolean;
  parent_topic?: string;
  buyer_persona?: string;
  trend_merch_brief?: TrendMerchBrief | null;
  trend_merch_brief_state?: TrendMerchBriefState;
}

export interface Design {
  id: number;
  keyword_id: number | null;
  product_type?: string;
  idea: string;
  niche_branch?: string;
  branch_family?: string;
  commercial_angle?: string;
  buyer_hook?: string;
  buyer_truth_used?: string | null;
  humor_mechanism?: string | null;
  purchase_reason?: string | null;
  style: string;
  creative_direction?: string;
  style_reason?: string;
  prompt: string;
  image_url: string | null;
  aspect_ratio?: string;
  refinement_text?: string;
  composition_layout?: string;
  status: 'pending' | 'approved' | 'rejected' | 'batch_queued';
  niche: string;
  originality_score: number;
  trademark_risk: string;
  created_at: string;
  exported_path?: string;
  brief_score?: number;
  critic_score?: number | null;
  image_quality_state?: 'ready' | 'weak_review' | 'broken' | null;
  image_quality_score?: number;
  image_quality_review_json?: string | null;
  image_quality_review?: {
    overallScore: number;
    reasons: string[];
  } | null;
  image_quality_retry_count?: number;
  background_editor_applied?: number | boolean;
}

export interface ApiKey {
  id: number;
  label: string;
  key_type: 'text' | 'image' | 'all';
  status: 'active' | 'exhausted' | 'invalid';
  is_verified: number;
  verified_at?: string | null;
  used_today: number;
  text_used_today: number;
  image_used_today: number;
  seo_used_today: number;
  rate_limited_until?: string | null;
}

export interface PrintifyJob {
  id: number;
  design_id: number;
  store_filter_ids?: number[] | string;
  idea: string;
  style: string;
  niche: string;
  image_url: string;
  printify_product_id?: string;
  printify_image_id?: string;
  status: string;
  seo_title?: string;
  seo_description?: string;
  seo_tags?: string[] | string;
  seo_bullet_points?: string[] | string;
  seo_overrides_json?: PrintifySeoOverrideMap | string;
  error_message?: string;
  template_results?: PrintifyTemplateSeoResult[] | string;
  started_at?: string;
  completed_at?: string;
  updated_at?: string;
  created_at: string;
}

export interface PrintifyTemplateSeoResult {
  store_id?: number | null;
  store_name?: string;
  marketplace?: 'generic' | 'etsy' | 'amazon' | string;
  template_id: number;
  template_name: string;
  product_type?: string;
  status: string;
  product_id?: string;
  variant_count?: number;
  seo_title?: string;
  seo_description?: string;
  seo_tags?: string[] | string;
  error?: string;
}

export interface SeoContent {
  title: string;
  description: string;
  bullet_points: string[];
  tags: string[];
}

export type PrintifySeoOverrideMap = Record<string, SeoContent>;

export interface SeoIntentPack {
  primaryPhrase: string;
  secondaryPhrases: string[];
  buyerIntentPhrases: string[];
  recipientPhrases: string[];
  stylePhrases: string[];
  buyerIntentSummary: string;
  listingAngleSummary: string;
  marketSignals: string[];
  avoidPhrases: string[];
  duplicateSignals: {
    recentTitles: string[];
    recentSlogans: string[];
    titleSignatures: string[];
    tagSignatures: string[];
    overusedTags: string[];
  };
}

export interface SeoPreview {
  designId: number;
  templateId: number | null;
  templateName: string;
  storeId?: number | null;
  marketplace?: 'generic' | 'etsy' | 'amazon' | string;
  productType: string;
  seo: SeoContent;
  intentPack: SeoIntentPack;
}

export interface PrintifyPricePreviewRow {
  variantId: number;
  size: string;
  color: string;
  cost: number;
  price: number;
  profit: number;
  costSource: 'manual' | 'live' | 'base' | 'unknown';
}

export interface PrintifyPreflightTemplate {
  id: number;
  name: string;
  storeId?: number | null;
  storeName?: string;
  marketplace?: 'generic' | 'etsy' | 'amazon' | string;
  blueprintId: number;
  providerId: number;
  variantCount: number;
  mockupCount: number;
  previewSourceSummary?: 'none' | 'catalog_only' | 'fallback_only' | 'mixed';
  placement: string;
  pricePreview: PrintifyPricePreviewRow[];
  warnings: string[];
  errors: string[];
  status: 'ok' | 'warn' | 'error';
  alreadyPublished?: boolean;
  publishedProductId?: string;
  publishable?: boolean;
}

export interface PrintifyPreflight {
  ready: boolean;
  safeMode: boolean;
  design: {
    id: number;
    idea: string;
    imageUrl: string;
    style: string;
  } | null;
  summary: {
    activeTemplates: number;
    readyTemplates: number;
    warningTemplates: number;
    errorTemplates: number;
    pendingJobs: number;
  };
  checks: Array<{
    key: string;
    label: string;
    status: 'ok' | 'warn' | 'error';
    message: string;
  }>;
  templates: PrintifyPreflightTemplate[];
}

export interface PrintifyDesignSettings {
  scale?: number;
  x?: number;
  y?: number;
  angle?: number;
}

export interface PrintifyTemplate {
  id: number;
  store_id: number | null;
  store_name?: string;
  store_shop_id?: string;
  store_shop_name?: string;
  marketplace?: 'generic' | 'etsy' | 'amazon' | string;
  name: string;
  blueprint_id: number;
  print_provider_id: number;
  variant_ids: number[];
  price_markup: { type: string; value: number };
  design_settings: PrintifyDesignSettings;
  placement: string;
  placement_preset: string;
  manual_costs: Record<string, number>;
  mockup_ids: string[];
  base_cost: number;
  is_active: boolean;
  aspect_ratio: string;
}

export interface EditablePrintifyTemplate extends Omit<PrintifyTemplate, 'id'> {
  id?: number;
}

export interface PrintifyStore {
  id: number;
  name: string;
  shop_id: string;
  shop_name?: string;
  shopName?: string;
  maskedKey?: string;
  marketplace: 'generic' | 'etsy' | 'amazon' | string;
  is_active: boolean;
  is_default: boolean;
  connected?: boolean;
  keyValid?: boolean;
  connectionError?: string;
  authFailureCode?: string;
  authFailureHint?: string;
  failureStage?: string;
  accessibleShops?: Array<{ id: string; title: string }>;
  tokenInfo?: {
    format: 'jwt' | 'opaque' | 'unknown';
    expired: boolean;
    expiresAt?: string;
    scopeCount: number;
    hasShopsReadScope: boolean;
    hasCatalogReadScope: boolean;
    missingCoreScopes: string[];
    subjectSuffix?: string;
  };
}

export interface PrintifyConfig {
  connected: boolean;
  keyValid?: boolean;
  shopId: string;
  shopName?: string;
  maskedKey?: string;
  connectionError?: string;
  authFailureCode?: string;
  authFailureHint?: string;
  safeMode?: boolean;
  stores: PrintifyStore[];
  selectedStoreId?: number | null;
  templates: PrintifyTemplate[];
}

export interface PrintifyBlueprint {
  id: number;
  title: string;
  description: string;
  brand: string;
  model: string;
  images: string[];
}

export interface PrintifyProvider {
  id: number;
  title: string;
}

export interface PrintifyVariant {
  id: number;
  title: string;
  options: {
    color?: string;
    size?: string;
    color_code?: string;
  };
  cost: number;
}

export interface PrintifyPrintArea {
  title: string;
  position: string;
}

export interface PrintifyMockupImage {
  id: string;
  label: string;
  position: string;
  src: string;
  variant_ids?: number[];
  is_default?: boolean;
  available_variant_count?: number;
  source?: 'catalog_view' | 'blueprint_image_fallback';
}

export interface PrintifyMockups {
  images: PrintifyMockupImage[];
}

export interface SystemHealth {
  status: 'ok' | 'warning' | 'error';
  timestamp?: string;
  database?: string;
  printify?: string;
  gemini?: string;
  queue?: string;
  activeApiKeys?: number;
  quotaUsedToday?: number;
  pendingPrintifyJobs?: number;
  pendingBatchJobs?: number;
  failedPrintifyJobs?: number;
  envGeminiKey?: string;
  runtime?: {
    mode: 'development' | 'production' | 'tauri' | string;
    appRoot: string;
    dataRoot: string;
    distDir: string;
    backgroundRemoval?: {
      browserEngine: string;
      browserAssets: string;
      localServerUrl: string;
      localServerTimeoutMs: number;
    };
  };
  error?: string;
}

export interface PrintifyConfigState {
  connected: boolean;
  keyValid?: boolean;
  shopId: string;
  shopName?: string;
  maskedKey?: string;
  connectionError?: string;
  authFailureCode?: string;
  authFailureHint?: string;
  safeMode?: boolean;
  stores: PrintifyStore[];
  selectedStoreId?: number | null;
  templates: PrintifyTemplate[];
}

export interface GeminiDiagnostics {
  timestamp: string;
  speedMode: string;
  textReady: boolean;
  imageReady: boolean;
  textReadyCount: number;
  imageReadyCount: number;
  invalidCount: number;
  rateLimitedCount: number;
  envGeminiKey: boolean;
  pendingBatchJobs?: number;
  pipelineTelemetry?: PipelineTelemetrySummary;
}

export interface PipelineTelemetrySummary {
  merchBriefAttemptCount: number;
  merchBriefAiSuccessCount: number;
  merchBriefFallbackCount: number;
  merchBriefFallbackTimeoutCount: number;
  merchBriefFallbackErrorCount: number;
  merchBriefFallbackNormalizedCount: number;
  merchBriefFallbackRate: number;
}

export interface PrintifyDiagnostics {
  timestamp: string;
  safeMode: boolean;
  gemini: {
    textReady: boolean;
    imageReady: boolean;
    textKeyCount: number;
    imageKeyCount: number;
  };
  printify: {
    configured: boolean;
    connected: boolean;
    shopId: string;
    shopName: string;
    storeId?: number | null;
    storeName?: string;
    marketplace?: string;
    error: string;
    authFailureCode?: string;
    authFailureHint?: string;
    failureStage?: string;
    baseUrl?: string;
    authHeaderFormat?: string;
    requestTimeoutMs?: number;
    accessibleShops?: Array<{ id: string; title: string }>;
    tokenInfo?: {
      format: 'jwt' | 'opaque' | 'unknown';
      expired: boolean;
      expiresAt?: string;
      scopeCount: number;
      hasShopsReadScope: boolean;
      hasCatalogReadScope: boolean;
      missingCoreScopes: string[];
      subjectSuffix?: string;
    };
    blueprintCount: number;
    providerCount: number;
    variantCount: number;
    mockupCount: number;
    preferredBlueprintAvailable: boolean;
    preferredProviderAvailable: boolean;
  };
}

export interface Stats {
  trendsCount: number;
  keywordsCount: number;
  designsCount: number;
  generatedImagesCount: number;
  pendingBatchJobs: number;
  approvedCount: number;
  quotaUsed: number;
  textUsed: number;
  imageUsed: number;
  seoUsed: number;
  userKeyCount: number;
  pipelineTelemetry?: PipelineTelemetrySummary;
}

export interface LogEntry {
  id: number;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  context?: string;
}

export interface AutomationSettings {
  productType: string;
  seedTopic: string;
  trendSourceMode: 'fresh' | 'selected' | 'hybrid';
  imageMode: 'auto' | 'manual';
  selectedTrendTopics: string[];
  completionMode: 'attempt_target' | 'quality_target';
  maxImages: number;
  targetReadyImages?: number;
  maxAttempts?: number;
  maxTrendsToExplore: number;
  maxKeywordsPerTrend: number;
  designsPerKeyword: number;
  imageAspectRatio?: string;
  autoPublishOnApproval: boolean;
  selectedTemplateIds: number[];
  cooldownSeconds: number;
  dailyImageCap: number;
  skipRecentTopics: boolean;
  stopOnThinKeywordBatch: boolean;
}

export interface AutomationRunState {
  status: 'idle' | 'running' | 'waiting_batch_results' | 'waiting_manual_images' | 'waiting_approval' | 'completed' | 'stopped' | 'paused' | 'error';
  completionMode: AutomationSettings['completionMode'];
  completionReason: string | null;
  runId: number | null;
  isActive: boolean;
  stopRequested: boolean;
  pauseRequested: boolean;
  startedAt: string | null;
  updatedAt: string | null;
  productType: string;
  seedTopic: string;
  trendSourceMode: AutomationSettings['trendSourceMode'];
  stage: string;
  stageMessage: string | null;
  scannedTrends: number;
  exploredKeywords: number;
  savedIdeas: number;
  attemptedImages: number;
  generatedImages: number;
  readyImages: number;
  weakReviewImages: number;
  brokenImages: number;
  queuedBatchImages: number;
  pendingBatchJobs: number;
  approvedDesigns: number;
  queuedPublishes: number;
  duplicateSkips: number;
  nextTrendIndex: number;
  selectedTrendTopics: string[];
  trendPlan: Array<{
    topic: string;
    trendId: number | null;
    origin: 'selected_from_trends' | 'fresh_live_scan' | 'partial_live_recovery' | 'unknown';
    briefState: TrendMerchBriefState;
    status:
      | 'queued'
      | 'in_progress'
      | 'batch_queued'
      | 'manual_upload_pending'
      | 'image_generated'
      | 'no_keywords'
      | 'thin_keywords'
      | 'no_saved_keywords'
      | 'no_ideas'
      | 'design_save_failed'
      | 'skipped_duplicate'
      | 'skipped_provider'
      | 'skipped_error';
    note: string | null;
  }>;
  latestTrendTopic: string | null;
  latestKeywordPhrase: string | null;
  latestIdeaText: string | null;
  generatedDesignIds: number[];
  manualUploadQueue: number[];
  queuedDesignIds: number[];
  publishedDesignIds: number[];
  recentLogs: string[];
  lastError: string | null;
}

export interface AutomationRunHistoryEntry {
  id: number;
  status: AutomationRunState['status'];
  completionMode: AutomationSettings['completionMode'];
  completionReason: AutomationRunState['completionReason'];
  stage: string;
  productType: string;
  seedTopic: string;
  trendSourceMode: AutomationSettings['trendSourceMode'];
  scannedTrends: number;
  exploredKeywords: number;
  savedIdeas: number;
  attemptedImages: number;
  generatedImages: number;
  readyImages: number;
  weakReviewImages: number;
  brokenImages: number;
  approvedDesigns: number;
  queuedPublishes: number;
  duplicateSkips: number;
  selectedTrendTopics: string[];
  trendPlan: AutomationRunState['trendPlan'];
  latestTrendTopic: string | null;
  latestKeywordPhrase: string | null;
  latestIdeaText: string | null;
  stageMessage: string | null;
  lastError: string | null;
  startedAt: string | null;
  updatedAt: string | null;
  completedAt: string | null;
}

export interface AutomationApprovalItem {
  id: number;
  idea: string;
  prompt: string | null;
  image_url: string | null;
  status: string;
  created_at: string;
  keyword_id: number | null;
  product_type: string;
  publish_status: string;
}

export interface AutomationDailySummary {
  runsToday: number;
  imagesToday: number;
  approvalsToday: number;
  queuedPublishesToday: number;
  failuresToday: number;
}

export interface AutomationStatusResponse {
  settings: AutomationSettings;
  run: AutomationRunState;
  templates: Array<{ id: number; name: string; is_active: number }>;
  history: AutomationRunHistoryEntry[];
  approvalQueue: AutomationApprovalItem[];
  manualUploadQueue: AutomationApprovalItem[];
  dailySummary: AutomationDailySummary;
  recentTopics: string[];
  productProfile: {
    label: string;
    searchExample: string;
    copyGuidance: string;
  };
}
