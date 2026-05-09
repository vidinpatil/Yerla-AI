import { StateCreator } from 'zustand';
import { InspireSlice, AppState } from './types';
import { fetchWithRetry } from '../../utils/fetchWithRetry';

export const createInspireSlice: StateCreator<
  AppState,
  [['zustand/persist', unknown]],
  [],
  InspireSlice
> = (set, get) => ({
  // Upload state
  uploadedImage: null,
  uploadedMime: 'image/png',
  uploadedFileName: '',
  setUploadedImage: (image, mime = 'image/png', fileName = '') => 
    set({ uploadedImage: image, uploadedMime: mime, uploadedFileName: fileName }),

  // Analysis & Ideas
  userIdea: '',
  setUserIdea: (idea) => set({ userIdea: idea }),
  quantity: 5,
  setQuantity: (n) => set({ quantity: n }),
  isAnalyzing: false,
  setIsAnalyzing: (status) => set({ isAnalyzing: status }),
  isRefining: false,
  setIsRefining: (status) => set({ isRefining: status }),
  analysis: null,
  setAnalysis: (analysis) => set({ analysis }),
  ideas: [],
  setIdeas: (ideas) => set((state) => ({ 
    ideas: typeof ideas === 'function' ? ideas(state.ideas) : ideas 
  })),
  setIdeaRefinement: (index, text) => set((state) => ({
    ideas: state.ideas.map((idea, i) => i === index ? { ...idea, refinementText: text } : idea)
  })),
  showAnalysis: false,
  setShowAnalysis: (show) => set({ showAnalysis: show }),

  // Track approved designs in current session
  approvedIdeaIds: new Set(),
  setApprovedIdeaIds: (ids) => set((state) => ({ 
    approvedIdeaIds: typeof ids === 'function' ? ids(state.approvedIdeaIds) : ids 
  })),
  
  refineMask: null,
  setRefineMask: (mask) => set({ refineMask: mask }),
  
  resetInspire: () => set({
    uploadedImage: null,
    uploadedMime: 'image/png',
    uploadedFileName: '',
    userIdea: '',
    analysis: null,
    ideas: [],
    showAnalysis: false,
    isAnalyzing: false,
    isRefining: false,
    approvedIdeaIds: new Set(),
    refineMask: null
  }),
  
  handleRefineUpload: async () => {
    const { uploadedImage, uploadedMime, refineMask, addToast, setIdeas, setIsRefining, setApprovedIdeaIds } = get();
    if (!uploadedImage) return;

    setIsRefining(true);
    try {
      const res = await fetchWithRetry('/api/inspire/refine-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          imageBase64: uploadedImage,
          mimeType: uploadedMime,
          refineMask
        })
      });
      
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || err.message || 'Failed to refine upload');
      }
      
      const data = await res.json();
      
      // Add the refined version as a special idea at the top
      const refinedIdea = {
        ...data.idea,
        imageUrl: data.imageUrl,
        isGeneratingImage: false
      };
      
      setIdeas(prev => [refinedIdea, ...prev]);
      setApprovedIdeaIds((prev) => new Set(Array.from(prev).map((index) => index + 1)));
      addToast('Image refined and upscaled successfully! Added to ideas.', 'success');
    } catch (error: any) {
      addToast(error.message, 'error');
    } finally {
      setIsRefining(false);
    }
  },
  
  handleDeepCleanIdea: async (index) => {
    const { addToast, setIdeas } = get();
    const idea = get().ideas[index];
    if (!idea || !idea.imageUrl) return;

    setIdeas(prev => prev.map((item, i) => i === index ? { ...item, isGeneratingImage: true } : item));
    
    try {
      const res = await fetchWithRetry('/api/inspire/deep-clean', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: idea.imageUrl })
      });
      
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || err.message || 'Failed to deep clean image');
      }
      
      const data = await res.json();
      setIdeas(prev => prev.map((item, i) => 
        i === index ? { ...item, imageUrl: data.imageUrl, isGeneratingImage: false } : item
      ));
      addToast('Image deep cleaned successfully!', 'success');
    } catch (error: any) {
      setIdeas(prev => prev.map((item, i) => i === index ? { ...item, isGeneratingImage: false } : item));
      addToast(error.message, 'error');
    }
  },
});
