import { StateCreator } from 'zustand';
import {
  Tab,
  Trend,
  Keyword,
  Design,
  ApiKey,
  PrintifyJob,
  PrintifyConfigState,
  PrintifyBlueprint,
  PrintifyProvider,
  EditablePrintifyTemplate,
  PrintifyPrintArea,
  PrintifyVariant,
  PrintifyMockups,
  Stats,
  LogEntry,
  SystemHealth,
  DesignAnalysis,
  InspiredIdea,
  PrintifySeoOverrideMap
} from '../../types';
import type { PromptMode } from '../../constants/promptModes';
import type { GeminiImageModel } from '../../constants/geminiModels';
import type { BulkImageGenerationState } from '../dataSliceHelpers/bulkImageGeneration';

export const SPRING_CONFIG = { type: 'spring', stiffness: 500, damping: 40, mass: 0.5 } as const;
export type RingKey = keyof typeof SPRING_CONFIG | string;

export type BackgroundEditorSaveTarget =
  | { type: 'design'; designId: number }
  | { type: 'approved-design'; designId: number }
  | { type: 'inspire-upload' }
  | { type: 'download-only' };

export interface BackgroundEditorSession {
  title: string;
  fileName: string;
  imageUrl?: string | null;
  imageBase64?: string | null;
  mimeType?: string | null;
  saveTarget: BackgroundEditorSaveTarget;
}

export interface ThemeSlice {
  themeConfig: { mode: 'dark' | 'light'; primaryColor: string; recentColors: string[] };
  activeModals: number;
  setThemeConfig: (config: ThemeSlice['themeConfig'] | ((prev: ThemeSlice['themeConfig']) => ThemeSlice['themeConfig'])) => void;
  resetThemeToDefault: () => void;
  incrementActiveModals: () => void;
  decrementActiveModals: () => void;
  SPRING_CONFIG: typeof SPRING_CONFIG;
}

export interface UISlice {
  activeTab: Tab;
  setActiveTab: (tab: Tab) => void;
  backgroundEditorSession: BackgroundEditorSession | null;
  openBackgroundEditor: (session: BackgroundEditorSession) => void;
  closeBackgroundEditor: () => void;
  galleryFocusDesignId: number | null;
  galleryFocusPublish: boolean;
  setGalleryFocus: (designId: number | null, publish?: boolean) => void;
  loading: boolean;
  setLoading: (loading: boolean) => void;
  backgroundTasks: { id: string; name: string; progress: number; status: 'active' | 'complete' | 'error'; message?: string }[];
  addBackgroundTask: (task: { id: string; name: string; progress: number; status: 'active' | 'complete' | 'error'; message?: string }) => void;
  updateBackgroundTask: (id: string, updates: Partial<{ progress: number; status: 'active' | 'complete' | 'error'; message: string }>) => void;
  removeBackgroundTask: (id: string) => void;
  isScanningTrends: boolean;
  setIsScanningTrends: (status: boolean) => void;
  scanProgress: string[];
  setScanProgress: (progress: string[] | ((prev: string[]) => string[])) => void;
  isDeepDiving: boolean;
  setIsDeepDiving: (status: boolean) => void;
  deepDiveProgress: string[];
  setDeepDiveProgress: (progress: string[] | ((prev: string[]) => string[])) => void;
  processingId: number | string | null;
  setProcessingId: (id: number | string | null) => void;
  processingKeys: Set<string>;
  setProcessingKeys: (keys: Set<string> | ((prev: Set<string>) => Set<string>)) => void;
  toasts: { id: number; message: string; type: 'success' | 'error' | 'info' }[];
  addToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  removeToast: (id: number) => void;
  fireWithRing: (key: RingKey, action: () => void) => void;
}

export interface DataSlice {
  stats: Stats;
  setStats: (stats: Stats) => void;
  trends: Trend[];
  setTrends: (trends: Trend[]) => void;
  keywords: Keyword[];
  setKeywords: (keywords: Keyword[]) => void;
  designs: Design[];
  setDesigns: (designs: Design[]) => void;
  publishedDesigns: Design[];
  setPublishedDesigns: (designs: Design[]) => void;
  publishedPage: number;
  hasMorePublished: boolean;
  productType: string;
  setProductType: (type: string) => void;
  searchTopic: string;
  setSearchTopic: (topic: string) => void;
  selectedNiches: number[];
  setSelectedNiches: (niches: number[]) => void;
  latestTrendTopics: string[];
  setLatestTrendTopics: (topics: string[]) => void;
  expandedTrend: Trend | null;
  setExpandedTrend: (trend: Trend | null) => void;
  
  processingIds: Set<number>;
  setProcessingIds: (ids: Set<number> | ((prev: Set<number>) => Set<number>)) => void;
  approvingIds: Set<number>;
  setApprovingIds: (ids: Set<number> | ((prev: Set<number>) => Set<number>)) => void;
  rejectingIds: Set<number>;
  setRejectingIds: (ids: Set<number> | ((prev: Set<number>) => Set<number>)) => void;
  publishingIds: Set<number>;
  setPublishingIds: (ids: Set<number> | ((prev: Set<number>) => Set<number>)) => void;
  bulkImageGeneration: BulkImageGenerationState;
  setBulkImageGeneration: (state: BulkImageGenerationState | ((prev: BulkImageGenerationState) => BulkImageGenerationState)) => void;
  
  generationAspectRatio: string;
  setGenerationAspectRatio: (ratio: string) => void;
  promptMode: PromptMode;
  setPromptMode: (mode: PromptMode) => void;
  imageModel: GeminiImageModel;
  setImageModel: (model: GeminiImageModel) => void;

  handleGenerateIdeas: (keyword: Keyword) => Promise<void>;
  handleGenerateImage: (
    design: Design,
    options?: { refresh?: boolean; toast?: boolean; aspectRatio?: string; promptMode?: PromptMode; imageModel?: GeminiImageModel }
  ) => Promise<{
    ok: boolean;
    queued: boolean;
    imageUrl?: string | null;
    imageQualityState?: 'ready' | 'weak_review' | 'broken' | null;
    imageQualityScore?: number;
    imageQualityReasons?: string[];
    error?: string;
  }>;
  handleGenerateSaferVariant: (design: Design, styleOverride?: string) => Promise<void>;
  handleGenerateAllImages: () => Promise<void>;
  cancelGenerateAllImages: () => void;
  handleApprove: (design: Design) => Promise<void>;
  handleReject: (design: Design) => Promise<void>;
  handlePublishToPrintify: (
    design: Design,
    options?: { storeIds?: number[]; templateIds?: number[]; seoOverrides?: PrintifySeoOverrideMap }
  ) => Promise<boolean>;
  handleDownloadDesign: (design: Design) => Promise<void>;
  setDesignRefinement: (designId: number, refinement: string) => void;
  
  fetchStats: () => Promise<void>;
  fetchTrends: () => Promise<void>;
  fetchKeywords: () => Promise<void>;
  fetchDesigns: () => Promise<void>;
  fetchPublishedDesigns: (reset?: boolean) => Promise<void>;
}

export interface ConfigSlice {
  apiKeys: ApiKey[];
  setApiKeys: (keys: ApiKey[]) => void;
  speedMode: 'free' | 'batch' | 'paid';
  setSpeedMode: (mode: 'free' | 'batch' | 'paid') => void;
  modeTimers: { [key: string]: number };
  setModeTimers: (timers: { [key: string]: number } | ((prev: { [key: string]: number }) => { [key: string]: number })) => void;
  modeCooldowns: { [key: string]: number };
  setModeCooldowns: (cooldowns: { [key: string]: number } | ((prev: { [key: string]: number }) => { [key: string]: number })) => void;
  newKey: { key: string; label: string; key_type: string };
  setNewKey: (key: ConfigSlice['newKey'] | ((prev: ConfigSlice['newKey']) => ConfigSlice['newKey'])) => void;
  addingKey: 'idle' | 'adding' | 'verifying' | 'done';
  setAddingKey: (status: ConfigSlice['addingKey']) => void;
  testingKey: number | null;
  setTestingKey: (id: number | null) => void;
  resettingKeys: boolean;
  setResettingKeys: (val: boolean) => void;
  fetchApiKeys: () => Promise<void>;
  handleResetKeys: () => Promise<void>;
}

export interface PrintifySlice {
  printifyJobs: PrintifyJob[];
  setPrintifyJobs: (jobs: PrintifyJob[]) => void;
  printifyConfig: PrintifyConfigState | null;
  setPrintifyConfig: (config: PrintifyConfigState | null | ((prev: PrintifyConfigState | null) => PrintifyConfigState | null)) => void;
  selectedPrintifyStoreId: number | null;
  setSelectedPrintifyStoreId: (id: number | null) => void;
  printifyConnectError: string;
  setPrintifyConnectError: (error: string) => void;
  printifyStoreName: string;
  setPrintifyStoreName: (name: string) => void;
  printifyMarketplace: 'generic' | 'etsy' | 'amazon';
  setPrintifyMarketplace: (marketplace: 'generic' | 'etsy' | 'amazon') => void;
  printifyApiKey: string;
  setPrintifyApiKey: (key: string) => void;
  printifyShopId: string;
  setPrintifyShopId: (id: string) => void;
  savingPrintifyConfig: boolean;
  setSavingPrintifyConfig: (saving: boolean) => void;
  printifyBlueprints: PrintifyBlueprint[];
  setPrintifyBlueprints: (blueprints: PrintifyBlueprint[]) => void;
  printifyProviders: PrintifyProvider[];
  setPrintifyProviders: (providers: PrintifyProvider[]) => void;
  printifyVariants: PrintifyVariant[];
  setPrintifyVariants: (variants: PrintifyVariant[]) => void;
  printifyPrintAreas: PrintifyPrintArea[];
  setPrintifyPrintAreas: (areas: PrintifyPrintArea[]) => void;
  printifyMockups: PrintifyMockups;
  setPrintifyMockups: (mockups: PrintifyMockups) => void;
  loadingPrintify: { blueprints: boolean; providers: boolean; variants: boolean };
  setLoadingPrintify: (loading: PrintifySlice['loadingPrintify'] | ((prev: PrintifySlice['loadingPrintify']) => PrintifySlice['loadingPrintify'])) => void;
  loadingMockups: boolean;
  setLoadingMockups: (loading: boolean) => void;
  deletingTemplateId: number | null;
  setDeletingTemplateId: (id: number | null | ((prev: number | null) => number | null)) => void;
  editingTemplate: EditablePrintifyTemplate | null;
  setEditingTemplate: (template: EditablePrintifyTemplate | null | ((prev: EditablePrintifyTemplate | null) => EditablePrintifyTemplate | null)) => void;
  fetchPrintifyData: () => Promise<void>;
  fetchPrintifyBlueprints: () => Promise<void>;
  fetchPrintifyProviders: (blueprintId: string) => Promise<void>;
  fetchPrintifyVariants: (blueprintId: string, providerId: string) => Promise<void>;
  fetchPrintifyMockups: (blueprintId: string, providerId: string) => Promise<void>;
  fetchPrintifyJobs: () => Promise<void>;
  handleSaveTemplate: (template: EditablePrintifyTemplate) => Promise<void>;
}

export interface SystemSlice {
  logs: LogEntry[];
  setLogs: (logs: LogEntry[]) => void;
  networkStatus: 'online' | 'offline';
  setNetworkStatus: (status: 'online' | 'offline') => void;
  logLevel: 'all' | 'info' | 'warn' | 'error';
  setLogLevel: (level: SystemSlice['logLevel']) => void;
  logsAutoRefresh: boolean;
  setLogsAutoRefresh: (refresh: boolean) => void;
  showResetConfirm: boolean;
  setShowResetConfirm: (show: boolean) => void;
  resetting: boolean;
  setResetting: (resetting: boolean) => void;
  restoring: boolean;
  setRestoring: (restoring: boolean) => void;
  backupStatus: 'idle' | 'success' | 'error';
  setBackupStatus: (status: SystemSlice['backupStatus']) => void;
  showHelpModal: boolean;
  setShowHelpModal: (show: boolean) => void;
  showSidebarHelp: boolean;
  setShowSidebarHelp: (show: boolean) => void;
  systemHealth: SystemHealth | null;
  setSystemHealth: (health: SystemHealth | null) => void;
  fetchLogs: (level?: string) => Promise<void>;
  clearLogs: () => Promise<void>;
  handleSystemReset: () => Promise<void>;
  setupSSE: () => () => void;
}

export interface InspireSlice {
  // Upload state
  uploadedImage: string | null;
  uploadedMime: string;
  uploadedFileName: string;
  setUploadedImage: (image: string | null, mime?: string, fileName?: string) => void;
  
  // Analysis & Ideas
  userIdea: string;
  setUserIdea: (idea: string) => void;
  quantity: number;
  setQuantity: (n: number) => void;
  isAnalyzing: boolean;
  setIsAnalyzing: (status: boolean) => void;
  isRefining: boolean;
  setIsRefining: (status: boolean) => void;
  analysis: DesignAnalysis | null;
  setAnalysis: (analysis: DesignAnalysis | null) => void;
  ideas: InspiredIdea[];
  setIdeas: (ideas: InspiredIdea[] | ((prev: InspiredIdea[]) => InspiredIdea[])) => void;
  setIdeaRefinement: (index: number, text: string) => void;
  showAnalysis: boolean;
  setShowAnalysis: (show: boolean) => void;
  
  // Track approved designs in current session
  approvedIdeaIds: Set<number>;
  setApprovedIdeaIds: (ids: Set<number> | ((prev: Set<number>) => Set<number>)) => void;
  
  // Interactive background removal mask (base64)
  refineMask: string | null;
  setRefineMask: (mask: string | null) => void;

  // Inspire session history: each upload+analyze creates one session that persists
  // across reload. Lets users see "previous generations" alongside the current batch
  // without losing context when they upload a new reference image.
  inspireSessions: InspireSession[];
  currentSessionId: string | null;
  addInspireSession: (session: InspireSession) => void;
  selectInspireSession: (id: string | null) => void;
  removeInspireSession: (id: string) => void;
  updateCurrentSessionIdeas: (ideas: InspiredIdea[]) => void;

  resetInspire: () => void;
  handleRefineUpload: () => Promise<void>;
}

// One Inspire Lab "session" = one upload + one analyze run.
// Stored data is intentionally small: text + a 240px thumbnail so localStorage
// can hold ~50 sessions comfortably. Full uploaded base64 is NOT kept (too big
// and not needed — generated images live on the server at `imageUrl`).
export interface InspireSession {
  id: string;
  createdAt: number;
  uploadedFileName: string;
  uploadedThumbnail: string;
  userIdea: string;
  analysis: DesignAnalysis | null;
  ideas: InspiredIdea[];
}

// Combined AppState
export type AppState = ThemeSlice & UISlice & DataSlice & ConfigSlice & PrintifySlice & SystemSlice & InspireSlice;
