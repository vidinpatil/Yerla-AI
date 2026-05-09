import { StateCreator } from 'zustand';
import { UISlice, AppState } from './types';

function resolveCooldownSeconds(state: AppState, key: string): number {
  if (key === 'speedMode') return state.modeCooldowns.speedMode || 15;
  if (state.speedMode === 'paid') return 0;
  if (state.speedMode === 'batch' && (key === 'generateAllImages' || key.startsWith('genImg_') || key.startsWith('variant_'))) {
    return 0;
  }

  if (key === 'scanTrends') return state.modeCooldowns.scan_trends || state.modeCooldowns.generate_ideas || 4;
  if (key === 'deepDive') return state.modeCooldowns.deep_dive_topic || 5;
  if (key === 'generateAllImages') return state.modeCooldowns.bulk_generate || 15;

  if (key.startsWith('ideas_')) return state.modeCooldowns.generate_ideas || 4;
  if (key.startsWith('expand_')) return state.modeCooldowns.expand_keywords || state.modeCooldowns.generate_ideas || 4;
  if (key.startsWith('publish_')) return state.modeCooldowns.publish_design || 4;
  if (key.startsWith('genImg_')) return state.modeCooldowns.image_generate_free || 31;
  if (key.startsWith('variant_')) return state.modeCooldowns.image_variant_free || state.modeCooldowns.image_generate_free || 31;

  return state.modeCooldowns[key] || 0;
}

export const createUISlice: StateCreator<
  AppState,
  [['zustand/persist', unknown]],
  [],
  UISlice
> = (set, get) => ({
  activeTab: 'dashboard',
  setActiveTab: (tab) => set({ activeTab: tab }),
  backgroundEditorSession: null,
  openBackgroundEditor: (session) => set({ backgroundEditorSession: session }),
  closeBackgroundEditor: () => set({ backgroundEditorSession: null }),
  galleryFocusDesignId: null,
  galleryFocusPublish: false,
    setGalleryFocus: (designId: number | null, publish?: boolean) => set({
      galleryFocusDesignId: designId,
      galleryFocusPublish: Boolean(designId) && publish,
    }),

    backgroundTasks: [],
    addBackgroundTask: (task) => set((state) => {
      const existing = state.backgroundTasks.find((t) => t.id === task.id);
      if (existing) {
        return {
          backgroundTasks: state.backgroundTasks.map((t) => (t.id === task.id ? { ...t, ...task } : t)),
        };
      }

      return { backgroundTasks: [task, ...state.backgroundTasks].slice(0, 12) };
    }),
    updateBackgroundTask: (id, updates) => set((state) => ({
      backgroundTasks: state.backgroundTasks.map((t) => (t.id === id ? { ...t, ...updates } : t)),
    })),
    removeBackgroundTask: (id) => set((state) => ({
      backgroundTasks: state.backgroundTasks.filter((t) => t.id !== id),
    })),
  
  loading: false,
  setLoading: (loading) => set({ loading }),
  
  isScanningTrends: false,
  setIsScanningTrends: (status) => set({ isScanningTrends: status }),
  scanProgress: [],
  setScanProgress: (progress) => set((state) => ({ 
    scanProgress: typeof progress === 'function' ? progress(state.scanProgress) : progress 
  })),
  
  isDeepDiving: false,
  setIsDeepDiving: (status) => set({ isDeepDiving: status }),
  deepDiveProgress: [],
  setDeepDiveProgress: (progress) => set((state) => ({ 
    deepDiveProgress: typeof progress === 'function' ? progress(state.deepDiveProgress) : progress 
  })),
  
  processingId: null,
  setProcessingId: (id) => set({ processingId: id }),
  processingKeys: new Set(),
  setProcessingKeys: (keys) => set((state) => ({
    processingKeys: typeof keys === 'function' ? keys(state.processingKeys) : keys
  })),
  
  toasts: [],
  addToast: (message, type = 'info') => {
    const id = Date.now();
    set((state) => ({ toasts: [...state.toasts, { id, message, type }] }));
    setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
    }, 4000);
  },
  removeToast: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
  
  fireWithRing: (key, action) => {
    const state = get();
    const { modeTimers, setModeTimers, setModeCooldowns } = state;
    const cooldown = resolveCooldownSeconds(state, String(key));

    if ((modeTimers[key] || 0) > 0) {
      if (cooldown > 0) {
        setModeCooldowns((prev) => ({ ...prev, [key]: cooldown }));
        setModeTimers((prev) => ({ ...prev, [key]: cooldown }));
      }
      return;
    }

    try {
      action();
    } finally {
      if (cooldown > 0) {
        setModeCooldowns((prev) => ({ ...prev, [key]: cooldown }));
        setModeTimers((prev) => ({ ...prev, [key]: cooldown }));
      }
    }
  },
});
