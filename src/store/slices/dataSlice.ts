import type { StateCreator } from 'zustand';
import type { DataSlice, AppState } from './types';
import { createDataFetchers } from '../dataSliceHelpers/fetchers';
import { createDesignActions } from '../dataSliceHelpers/designActions';
import { EMPTY_BULK_IMAGE_GENERATION_STATE } from '../dataSliceHelpers/bulkImageGeneration';
import { isSupportedAspectRatio } from '../../constants/aspectRatios';
import { normalizePromptMode } from '../../constants/promptModes';
import { DEFAULT_GEMINI_IMAGE_MODEL, normalizeGeminiImageModel } from '../../constants/geminiModels';

export { sortKeywordsByChance, sortTrendsByChance } from '../dataSliceHelpers/sorters';

export const createDataSlice: StateCreator<
  AppState,
  [['zustand/persist', unknown]],
  [],
  DataSlice
> = (set, get) => ({
  stats: {
    trendsCount: 0,
    keywordsCount: 0,
    designsCount: 0,
    generatedImagesCount: 0,
    pendingBatchJobs: 0,
    approvedCount: 0,
    quotaUsed: 0,
    textUsed: 0,
    imageUsed: 0,
    seoUsed: 0,
    userKeyCount: 0,
  },
  setStats: (stats) => set({ stats }),

  trends: [],
  setTrends: (trends) => set({ trends }),

  keywords: [],
  setKeywords: (keywords) => set({ keywords }),

  designs: [],
  setDesigns: (designs) => set({ designs }),

  publishedDesigns: [],
  setPublishedDesigns: (designs) => set({ publishedDesigns: designs }),
  publishedPage: 1,
  hasMorePublished: true,

  productType: 't-shirt',
  setProductType: (type) => set({ productType: type }),

  searchTopic: '',
  setSearchTopic: (topic) => set({ searchTopic: topic }),

  selectedNiches: [],
  setSelectedNiches: (niches) => set({ selectedNiches: niches }),

  latestTrendTopics: [],
  setLatestTrendTopics: (topics) => set({ latestTrendTopics: topics }),

  expandedTrend: null,
  setExpandedTrend: (trend) => set({ expandedTrend: trend }),

  processingIds: new Set(),
  setProcessingIds: (ids) => set((state) => ({
    processingIds: typeof ids === 'function' ? ids(state.processingIds) : ids,
  })),

  approvingIds: new Set(),
  setApprovingIds: (ids) => set((state) => ({
    approvingIds: typeof ids === 'function' ? ids(state.approvingIds) : ids,
  })),

  rejectingIds: new Set(),
  setRejectingIds: (ids) => set((state) => ({
    rejectingIds: typeof ids === 'function' ? ids(state.rejectingIds) : ids,
  })),

  publishingIds: new Set(),
  setPublishingIds: (ids) => set((state) => ({
    publishingIds: typeof ids === 'function' ? ids(state.publishingIds) : ids,
  })),

  bulkImageGeneration: EMPTY_BULK_IMAGE_GENERATION_STATE,
  setBulkImageGeneration: (bulkImageGeneration) => set((state) => ({
    bulkImageGeneration: typeof bulkImageGeneration === 'function'
      ? bulkImageGeneration(state.bulkImageGeneration)
      : bulkImageGeneration,
  })),

  generationAspectRatio: '1:1',
  setGenerationAspectRatio: (ratio) => {
    // Always update local state immediately so the UI stays responsive and
    // the picker reflects the user's click without waiting on the network.
    // Zustand's `persist` middleware (configured in useStore.ts) will mirror
    // this to localStorage so the choice survives a refresh — that's why
    // we do NOT clear or reset it here.
    set({ generationAspectRatio: ratio });

    // Mirror the choice to the server-side automation_settings row so an
    // active or future automation run picks up the same ratio without the
    // user having to set it twice. Fire-and-forget: any network failure is
    // logged but never blocks the UI; on next manual save of automation
    // settings the value will be re-sent anyway.
    //
    // We only sync recognised ratios — if a stray value somehow ends up in
    // local state (shouldn't happen, but be defensive) we skip the request
    // rather than poison the server-side value.
    if (!isSupportedAspectRatio(ratio)) return;
    void (async () => {
      try {
        const response = await fetch('/api/automation/settings/aspect-ratio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageAspectRatio: ratio }),
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload?.error || `Server returned ${response.status}`);
        }
      } catch (err) {
        // Non-fatal: the UI / persisted local state is still correct, the
        // server-side mirror just lags until the next successful settings save.
        console.warn('[aspectRatio] failed to sync to server', err);
        get().addToast?.('Aspect ratio saved locally, but automation sync failed.', 'error');
      }
    })();
  },

  promptMode: 'full',
  setPromptMode: (mode) => {
    const normalized = normalizePromptMode(mode);
    set({ promptMode: normalized });
    void (async () => {
      try {
        const response = await fetch('/api/settings/prompt-mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: normalized }),
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload?.error || `Server returned ${response.status}`);
        }
      } catch (err) {
        console.warn('[promptMode] failed to sync to server', err);
        get().addToast?.('Prompt mode saved locally, but server sync failed.', 'error');
      }
    })();
  },

  imageModel: DEFAULT_GEMINI_IMAGE_MODEL,
  setImageModel: (model) => {
    const normalized = normalizeGeminiImageModel(model);
    set({ imageModel: normalized });
    void (async () => {
      try {
        const response = await fetch('/api/settings/image-model', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: normalized }),
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload?.error || `Server returned ${response.status}`);
        }
      } catch (err) {
        console.warn('[imageModel] failed to sync to server', err);
        get().addToast?.('Image model saved locally, but server sync failed.', 'error');
      }
    })();
  },

  ...createDataFetchers(set, get),
  ...createDesignActions(set, get),
});
