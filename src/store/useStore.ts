import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { AppState, SPRING_CONFIG } from './slices/types';
import { createThemeSlice } from './slices/themeSlice';
import { createUISlice } from './slices/uiSlice';
import { createDataSlice } from './slices/dataSlice';
import { createConfigSlice } from './slices/configSlice';
import { createPrintifySlice } from './slices/printifySlice';
import { createSystemSlice } from './slices/systemSlice';
import { createInspireSlice } from './slices/inspireSlice';

export { SPRING_CONFIG };

export function parsePersistedStorageValue(value: string | null) {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch (error) {
    console.error('Failed to parse persisted app storage. Clearing corrupt state.', error);
    return null;
  }
}

export const useStore = create<AppState>()(
  persist(
    (...a) => ({
      ...createThemeSlice(...a),
      ...createUISlice(...a),
      ...createDataSlice(...a),
      ...createConfigSlice(...a),
      ...createPrintifySlice(...a),
      ...createSystemSlice(...a),
      ...createInspireSlice(...a),
    }),
    {
      name: 'app-storage',
      storage: {
        getItem: (name) => {
          if (typeof localStorage === 'undefined') return null;
          const str = localStorage.getItem(name);
          const parsed = parsePersistedStorageValue(str);
          if (str && parsed == null) {
            localStorage.removeItem(name);
          }
          return parsed;
        },
        setItem: (name, value) => {
          if (typeof localStorage === 'undefined') return;
          try {
            localStorage.setItem(name, JSON.stringify(value));
          } catch (e: any) {
            if (e.name === 'QuotaExceededError') {
              console.error('Storage quota exceeded. Clearing app-storage to recover.');
              localStorage.removeItem(name);
            }
          }
        },
        removeItem: (name) => {
          if (typeof localStorage === 'undefined') return;
          localStorage.removeItem(name);
        },
      },
      onRehydrateStorage: (state) => {
        return (state, error) => {
          if (error) {
            console.error('Rehydration error:', error);
          }
          if (state && !Array.isArray(state.apiKeys)) {
            state.setApiKeys([]);
          }
        };
      },
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<AppState> & { apiKeys?: unknown };
        return {
          ...currentState,
          ...persisted,
          apiKeys: Array.isArray(persisted.apiKeys) ? persisted.apiKeys : currentState.apiKeys,
        };
      },
      partialize: (state) => ({
        themeConfig: state.themeConfig,
        speedMode: state.speedMode,
        generationAspectRatio: state.generationAspectRatio,
        promptMode: state.promptMode,
        imageModel: state.imageModel,
        productType: state.productType,
        searchTopic: state.searchTopic,
        printifyApiKey: state.printifyApiKey,
        printifyShopId: state.printifyShopId,
        logLevel: state.logLevel,
        logsAutoRefresh: state.logsAutoRefresh,
        showSidebarHelp: state.showSidebarHelp,
        // We persist some of the inspiration state across sessions
        uploadedMime: state.uploadedMime,
        uploadedFileName: state.uploadedFileName,
        analysis: state.analysis,
        ideas: state.ideas,
        userIdea: state.userIdea,
        quantity: state.quantity,
        // Inspire Lab history: full list of past sessions (thumbnail + analysis + ideas).
        // Capped at 50 sessions in the slice; each session is a few KB so 50 fits well
        // within typical localStorage quotas (5-10MB).
        inspireSessions: state.inspireSessions,
        currentSessionId: state.currentSessionId,
      } as any),
    }
  )
);
