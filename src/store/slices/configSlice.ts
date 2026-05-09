import { StateCreator } from 'zustand';
import { ConfigSlice, AppState } from './types';
import { getApiKeys } from '../../services/api';
import { fetchWithRetry } from '../../utils/fetchWithRetry';

function normalizeApiKeys(keys: unknown) {
  return Array.isArray(keys) ? keys : [];
}

export const createConfigSlice: StateCreator<
  AppState,
  [['zustand/persist', unknown]],
  [],
  ConfigSlice
> = (set, get) => ({
  apiKeys: [],
  setApiKeys: (keys) => set({ apiKeys: normalizeApiKeys(keys) }),
  
  speedMode: 'free',
  setSpeedMode: (mode) => set({ speedMode: mode }),
  
  modeTimers: {},
  setModeTimers: (timers) => set((state) => ({ 
    modeTimers: typeof timers === 'function' ? timers(state.modeTimers) : timers 
  })),
  
  modeCooldowns: {
    generate_ideas: 4,
    expand_keywords: 4,
    publish_design: 4,
    scan_trends: 4,
    deep_dive_topic: 5,
    bulk_generate: 15,
    image_generate_free: 31,
    image_variant_free: 31,
    speedMode: 15
  },
  setModeCooldowns: (cooldowns) => set((state) => ({ 
    modeCooldowns: typeof cooldowns === 'function' ? cooldowns(state.modeCooldowns) : cooldowns 
  })),
  
  newKey: { key: '', label: '', key_type: 'all' },
  setNewKey: (key) => set((state) => ({ 
    newKey: typeof key === 'function' ? key(state.newKey) : key 
  })),
  
  addingKey: 'idle',
  setAddingKey: (status) => set({ addingKey: status }),
  
  testingKey: null,
  setTestingKey: (id) => set({ testingKey: id }),
  
  resettingKeys: false,
  setResettingKeys: (val) => set({ resettingKeys: val }),
  
  fetchApiKeys: async () => {
    try {
      const data = await getApiKeys();
      set({ apiKeys: normalizeApiKeys(data) });
    } catch (e) {
      console.error('Failed to fetch API keys', e);
      set({ apiKeys: [] });
    }
  },
  
  handleResetKeys: async () => {
    const { addToast, fetchApiKeys, setResettingKeys, fetchStats } = get();
    setResettingKeys(true);
    try {
      const res = await fetchWithRetry('/api/keys/reset', { method: 'POST' });
      if (res.ok) {
        addToast('All API keys reset successfully', 'success');
        await fetchApiKeys();
        await fetchStats();
      } else {
        addToast('Failed to reset keys', 'error');
      }
    } catch (e) {
      addToast('Error resetting keys', 'error');
    } finally {
      setResettingKeys(false);
    }
  },
});
