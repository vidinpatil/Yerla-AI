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

  // Sessions: list of past upload+analyze runs, latest first. Capped at 50.
  inspireSessions: [],
  currentSessionId: null,
  addInspireSession: (session) => set((state) => {
    const next = [session, ...state.inspireSessions.filter((s) => s.id !== session.id)];
    return {
      inspireSessions: next.slice(0, 50),
      currentSessionId: session.id,
    };
  }),
  selectInspireSession: (id) => set((state) => {
    if (id === null) return { currentSessionId: null };
    const session = state.inspireSessions.find((s) => s.id === id);
    if (!session) return {};
    // Load this session's analysis + ideas into the live editing state so the grid
    // and analysis panel show its content. Reference base64 is NOT restored (too big
    // for persistence) — user can re-upload if they want fresh image variations.
    return {
      currentSessionId: id,
      analysis: session.analysis,
      ideas: session.ideas,
      userIdea: session.userIdea,
    };
  }),
  removeInspireSession: (id) => set((state) => {
    const filtered = state.inspireSessions.filter((s) => s.id !== id);
    return {
      inspireSessions: filtered,
      currentSessionId: state.currentSessionId === id ? null : state.currentSessionId,
    };
  }),
  // Mirror ide changes into the current session so generated images, refinements,
  // and approvals don't get lost if the user later clicks back to this session.
  updateCurrentSessionIdeas: (ideas) => set((state) => {
    if (!state.currentSessionId) return {};
    return {
      inspireSessions: state.inspireSessions.map((s) =>
        s.id === state.currentSessionId ? { ...s, ideas } : s,
      ),
    };
  }),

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
});
