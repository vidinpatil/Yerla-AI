import type { DataSlice } from "../slices/types";
import {
  getDesigns,
  getKeywords,
  getPublishedDesigns,
  getStats,
  getTrends,
} from "../../services/api";
import { sortKeywordsByChance, sortTrendsByChance } from "./sorters";
import { SliceGet, SliceSet } from "./types";

export function createDataFetchers(
  set: SliceSet,
  get: SliceGet
): Pick<
  DataSlice,
  "fetchStats" | "fetchTrends" | "fetchKeywords" | "fetchDesigns" | "fetchPublishedDesigns"
> {
  return {
    fetchStats: async () => {
      try {
        const data = await getStats();
        set({ stats: data });
      } catch (e) {
        console.error("Failed to fetch stats", e);
      }
    },

    fetchTrends: async () => {
      try {
        const data = await getTrends();
        set({ trends: sortTrendsByChance(data) });
      } catch (e) {
        console.error("Failed to fetch trends", e);
      }
    },

    fetchKeywords: async () => {
      try {
        const data = await getKeywords();
        set({ keywords: sortKeywordsByChance(data) });
      } catch (e) {
        console.error("Failed to fetch keywords", e);
      }
    },

    fetchDesigns: async () => {
      try {
        const data = await getDesigns();
        set({ designs: data });
      } catch (e) {
        console.error("Failed to fetch designs", e);
      }
    },

    fetchPublishedDesigns: async (reset = false) => {
      try {
        const state = get();
        const page = reset ? 1 : state.publishedPage;
        const data = await getPublishedDesigns(page);
        set({
          publishedDesigns: reset ? data.designs : [...state.publishedDesigns, ...data.designs],
          publishedPage: data.hasMore ? page + 1 : page,
          hasMorePublished: data.hasMore,
        });
      } catch (e) {
        console.error("Failed to fetch published designs", e);
      }
    },
  };
}
