import { StateCreator } from 'zustand';
import { ThemeSlice, AppState, SPRING_CONFIG } from './types';

export const createThemeSlice: StateCreator<
  AppState,
  [['zustand/persist', unknown]],
  [],
  ThemeSlice
> = (set) => ({
  themeConfig: { 
    mode: 'dark', 
    primaryColor: '#10b981', 
    recentColors: ['#6366f1', '#f43f5e', '#f59e0b', '#0ea5e9'] 
  },
  activeModals: 0,
  SPRING_CONFIG,
  
  setThemeConfig: (config) => set((state) => ({ 
    themeConfig: typeof config === 'function' ? config(state.themeConfig) : config 
  })),
  
  resetThemeToDefault: () => set({ 
    themeConfig: { 
      mode: 'dark', 
      primaryColor: '#10b981', 
      recentColors: ['#6366f1', '#f43f5e', '#f59e0b', '#0ea5e9'] 
    } 
  }),
  
  incrementActiveModals: () => set((state) => ({ activeModals: state.activeModals + 1 })),
  decrementActiveModals: () => set((state) => ({ activeModals: Math.max(0, state.activeModals - 1) })),
});
