import { StateCreator } from 'zustand';
import { PrintifySlice, AppState } from './types';
import {
  getPrintifyConfig,
  getPrintifyJobs,
  getPrintifyBlueprints,
  getPrintifyProviders,
  getPrintifyVariants,
  getPrintifyMockups
} from '../../services/api';
import { fetchWithRetry } from '../../utils/fetchWithRetry';

export const createPrintifySlice: StateCreator<
  AppState,
  [['zustand/persist', unknown]],
  [],
  PrintifySlice
> = (set, get) => ({
  printifyJobs: [],
  setPrintifyJobs: (jobs) => set({ printifyJobs: jobs }),
  
  printifyConfig: null,
  setPrintifyConfig: (config) => set((state) => ({ 
    printifyConfig: typeof config === 'function' ? config(state.printifyConfig) : config 
  })),

  selectedPrintifyStoreId: null,
  setSelectedPrintifyStoreId: (id) => set({ selectedPrintifyStoreId: id }),
  
  printifyConnectError: '',
  setPrintifyConnectError: (error) => set({ printifyConnectError: error }),

  printifyStoreName: '',
  setPrintifyStoreName: (name) => set({ printifyStoreName: name }),

  printifyMarketplace: 'generic',
  setPrintifyMarketplace: (marketplace) => set({ printifyMarketplace: marketplace }),
  
  printifyApiKey: '',
  setPrintifyApiKey: (key) => set({ printifyApiKey: key }),
  
  printifyShopId: '',
  setPrintifyShopId: (id) => set({ printifyShopId: id }),
  
  savingPrintifyConfig: false,
  setSavingPrintifyConfig: (saving) => set({ savingPrintifyConfig: saving }),
  
  printifyBlueprints: [],
  setPrintifyBlueprints: (blueprints) => set({ printifyBlueprints: blueprints }),
  
  printifyProviders: [],
  setPrintifyProviders: (providers) => set({ printifyProviders: providers }),
  
  printifyVariants: [],
  setPrintifyVariants: (variants) => set({ printifyVariants: variants }),
  
  printifyPrintAreas: [],
  setPrintifyPrintAreas: (areas) => set({ printifyPrintAreas: areas }),
  
  printifyMockups: { images: [] },
  setPrintifyMockups: (mockups) => set({ printifyMockups: mockups }),
  
  loadingPrintify: { blueprints: false, providers: false, variants: false },
  setLoadingPrintify: (loading) => set((state) => ({ 
    loadingPrintify: typeof loading === 'function' ? loading(state.loadingPrintify) : loading 
  })),
  
  loadingMockups: false,
  setLoadingMockups: (loading) => set({ loadingMockups: loading }),
  
  deletingTemplateId: null,
  setDeletingTemplateId: (id) => set((state) => ({ 
    deletingTemplateId: typeof id === 'function' ? id(state.deletingTemplateId) : id 
  })),
  
  editingTemplate: null,
  setEditingTemplate: (template) => set((state) => ({ 
    editingTemplate: typeof template === 'function' ? template(state.editingTemplate) : template 
  })),
  
  fetchPrintifyData: async () => {
    const currentSelectedStoreId = get().selectedPrintifyStoreId;
    const [configResult, jobsResult] = await Promise.allSettled([
      getPrintifyConfig(),
      getPrintifyJobs(),
    ]);

    if (configResult.status === 'fulfilled') {
      const config = configResult.value;
      const selectedStore =
        config.stores?.find((store) => store.id === currentSelectedStoreId)
        || config.stores?.find((store) => store.id === config.selectedStoreId)
        || config.stores?.[0]
        || null;
      set((state) => ({
        printifyConfig: config,
        selectedPrintifyStoreId: selectedStore?.id || null,
        printifyStoreName: selectedStore?.name || '',
        printifyMarketplace: (selectedStore?.marketplace as any) || 'generic',
        printifyApiKey: state.printifyApiKey,
        printifyShopId: selectedStore?.shop_id || config.shopId || ''
      }));
    } else {
      console.error('Failed to fetch Printify config', configResult.reason);
    }

    if (jobsResult.status === 'fulfilled') {
      set({ printifyJobs: jobsResult.value });
    } else {
      console.error('Failed to fetch Printify jobs', jobsResult.reason);
    }
  },
  
  fetchPrintifyBlueprints: async () => {
    const { selectedPrintifyStoreId } = get();
    set((state) => ({ loadingPrintify: { ...state.loadingPrintify, blueprints: true } }));
    try {
      const data = await getPrintifyBlueprints(selectedPrintifyStoreId);
      set({ printifyBlueprints: data });
    } catch (e) {
      console.error('Failed to fetch blueprints', e);
    } finally {
      set((state) => ({ loadingPrintify: { ...state.loadingPrintify, blueprints: false } }));
    }
  },
  
  fetchPrintifyProviders: async (blueprintId) => {
    const { selectedPrintifyStoreId } = get();
    set((state) => ({
      loadingPrintify: { ...state.loadingPrintify, providers: true },
      printifyProviders: [],
      printifyVariants: [],
      printifyPrintAreas: [],
      printifyMockups: { images: [] }
    }));
    try {
      const data = await getPrintifyProviders(blueprintId, selectedPrintifyStoreId);
      set({
        printifyProviders: data,
        printifyVariants: [],
        printifyPrintAreas: [],
        printifyMockups: { images: [] }
      });
    } catch (e) {
      console.error('Failed to fetch providers', e);
      set({
        printifyProviders: [],
        printifyVariants: [],
        printifyPrintAreas: [],
        printifyMockups: { images: [] }
      });
    } finally {
      set((state) => ({ loadingPrintify: { ...state.loadingPrintify, providers: false } }));
    }
  },
  
  fetchPrintifyVariants: async (blueprintId, providerId) => {
    const { selectedPrintifyStoreId } = get();
    set((state) => ({
      loadingPrintify: { ...state.loadingPrintify, variants: true },
      printifyVariants: [],
      printifyPrintAreas: [],
      printifyMockups: { images: [] }
    }));
    try {
      const data = await getPrintifyVariants(blueprintId, providerId, selectedPrintifyStoreId);
      set({
        printifyVariants: data.variants,
        printifyPrintAreas: data.printAreas
      });
    } catch (e) {
      console.error('Failed to fetch variants', e);
      set({
        printifyVariants: [],
        printifyPrintAreas: [],
        printifyMockups: { images: [] }
      });
    } finally {
      set((state) => ({ loadingPrintify: { ...state.loadingPrintify, variants: false } }));
    }
  },
  
  fetchPrintifyMockups: async (blueprintId, providerId) => {
    const { selectedPrintifyStoreId } = get();
    set({ loadingMockups: true, printifyMockups: { images: [] } });
    try {
      const data = await getPrintifyMockups(blueprintId, providerId, selectedPrintifyStoreId);
      set({ printifyMockups: data });
    } catch (e) {
      console.error('Failed to fetch mockups', e);
      set({ printifyMockups: { images: [] } });
    } finally {
      set({ loadingMockups: false });
    }
  },
  
  fetchPrintifyJobs: async () => {
    try {
      const data = await getPrintifyJobs();
      set({ printifyJobs: data });
    } catch (e) {
      console.error('Failed to fetch printify jobs', e);
    }
  },
  
  handleSaveTemplate: async (template) => {
    const { addToast, fetchPrintifyData } = get();
    try {
      const res = await fetchWithRetry('/api/printify/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(template)
      });
      if (res.ok) {
        addToast('Template saved successfully', 'success');
        await fetchPrintifyData();
      } else {
        const err = await res.json();
        addToast(err.error || 'Failed to save template', 'error');
      }
    } catch (e) {
      addToast('Error saving template', 'error');
    }
  },
});
