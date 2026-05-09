import React from "react";
import { useStore } from "../../store/useStore";
import { fetchWithRetry } from "../../utils/fetchWithRetry";
import { assessTrendBatchUi, getBatchStatePresentation } from "../../utils/marketUi";
import { getProductProfile, normalizeProductType } from "../../constants/productProfiles";

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
const SLOW_KEYWORD_RESEARCH_TOAST_DELAY_MS = 12000;

export function useTrendsPageController() {
  const {
    trends,
    keywords,
    stats,
    fetchStats,
    fetchTrends,
    fetchKeywords,
    selectedNiches,
    setSelectedNiches,
    latestTrendTopics,
    setLatestTrendTopics,
    isDeepDiving,
    setIsDeepDiving,
    deepDiveProgress,
    setDeepDiveProgress,
    isScanningTrends,
    setIsScanningTrends,
    scanProgress,
    setScanProgress,
    processingKeys,
    setProcessingKeys,
    modeTimers,
    productType,
    setProductType,
    searchTopic,
    setSearchTopic,
    fireWithRing,
    setActiveTab,
    expandedTrend,
    setExpandedTrend,
    addToast,
    setLoading,
    incrementActiveModals,
    decrementActiveModals,
  } = useStore();

  const normalizeTopicKey = React.useCallback(
    (value: string) => value.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim(),
    [],
  );

  const latestTrendSet = React.useMemo(
    () => new Set(latestTrendTopics.map(normalizeTopicKey)),
    [latestTrendTopics, normalizeTopicKey],
  );

  const latestScanTrends = React.useMemo(
    () => trends.filter((trend) => latestTrendSet.has(normalizeTopicKey(trend.canonical_topic || trend.topic))),
    [trends, latestTrendSet, normalizeTopicKey],
  );

  const earlierTrends = React.useMemo(
    () => trends.filter((trend) => !latestTrendSet.has(normalizeTopicKey(trend.canonical_topic || trend.topic))),
    [trends, latestTrendSet, normalizeTopicKey],
  );

  const trendDisplayItems = React.useMemo(() => {
    if (latestScanTrends.length === 0) return trends;
    if (earlierTrends.length === 0) return latestScanTrends;
    return [
      ...latestScanTrends,
      { id: "__earlier-divider__", __divider: true, label: "Earlier Finds" } as any,
      ...earlierTrends,
    ];
  }, [earlierTrends, latestScanTrends, trends]);

  const activeTrendBatch = latestScanTrends.length > 0 ? latestScanTrends : trends;
  const activeTrendBatchLabel = latestScanTrends.length > 0 ? "Latest Scan Review" : "Trend Library Review";

  const trendBatchAssessment = React.useMemo(
    () => assessTrendBatchUi(activeTrendBatch),
    [activeTrendBatch],
  );

  const trendBatchPresentation = React.useMemo(
    () => getBatchStatePresentation(trendBatchAssessment.state, "trend"),
    [trendBatchAssessment.state],
  );

  const resolvedProductType = React.useMemo(
    () => normalizeProductType(productType),
    [productType],
  );

  const resolvedProductProfile = React.useMemo(
    () => getProductProfile(resolvedProductType),
    [resolvedProductType],
  );

  const productTypeLabel = React.useMemo(
    () => resolvedProductProfile.label,
    [resolvedProductProfile],
  );

  const searchPlaceholder = React.useMemo(
    () => `Search topic (e.g. '${resolvedProductProfile.searchExample}')`,
    [resolvedProductProfile],
  );

  React.useEffect(() => {
    if (expandedTrend) {
      incrementActiveModals();
      return () => decrementActiveModals();
    }
  }, [expandedTrend, decrementActiveModals, incrementActiveModals]);

  const quotaLimit = (stats.userKeyCount || 0) > 0 ? stats.userKeyCount * 1000 : 1000;

  const handleScanTrends = async () => {
    if (stats.quotaUsed >= quotaLimit) {
      addToast("Daily quota reached. Please wait until tomorrow.", "error");
      return;
    }

    setIsScanningTrends(true);
    setScanProgress([]);
    try {
      const normalizedSearchTopic = searchTopic.trim();
      setScanProgress((prev) => [...prev, "Initializing Market Intelligence System..."]);
      await sleep(800);

      setScanProgress((prev) => [...prev, `Searching ${resolvedProductType} trends in the US market...`]);

      const res = await fetchWithRetry("/api/generate/trends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: normalizedSearchTopic, productType: resolvedProductType, mode: "broad", force: true }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to scan trends");
      }

      const payload = await res.json();
      const niches = payload?.data || [];
      const assessment = payload?.assessment || null;

      if (niches.length > 0) {
        setScanProgress((prev) => [...prev, `Done: Found ${niches.length} high-probability niches.`]);
        setScanProgress((prev) => [...prev, "Saving intelligence to database..."]);
        setLatestTrendTopics(niches.map((item: any) => item.canonical_topic || item.topic).filter(Boolean));
        await fetchTrends();
        await fetchStats();
        setSearchTopic("");
        const scanMessage = assessment?.state === "thin"
          ? `Saved ${niches.length} trends, but this scan is still thinner than ideal. Try a broader topic or run another scan for more options.`
          : assessment?.state === "workable"
            ? `Saved ${niches.length} trends. This scan is workable, with a few softer niches still worth reviewing carefully.`
            : `Successfully scanned and saved ${niches.length} trends!`;
        addToast(scanMessage, "success");
      } else {
        setLatestTrendTopics([]);
        addToast("No high-probability niches found for this topic. Try a broader search.", "info");
      }
    } catch (error: any) {
      addToast(error.message, "error");
      console.error(error);
    } finally {
      setIsScanningTrends(false);
    }
  };

  const handleDeepDive = async () => {
    if (selectedNiches.length === 0) {
      addToast("Please select at least one niche for deep dive.", "info");
      return;
    }

    if (stats.quotaUsed + selectedNiches.length > quotaLimit) {
      addToast("Not enough quota for deep dive on all selected niches.", "error");
      return;
    }

    setIsDeepDiving(true);
    setDeepDiveProgress([]);

    try {
      for (const trendId of selectedNiches) {
        const trend = trends.find((item) => item.id === trendId);
        if (!trend) continue;

        setDeepDiveProgress((prev) => [...prev, `Starting deep dive for: ${trend.topic}...`]);
        setDeepDiveProgress((prev) => [...prev, "Searching Amazon US for BSR and sales data..."]);
        await sleep(1000);
        setDeepDiveProgress((prev) => [...prev, `Analyzing Etsy US for "In Cart" signals...`]);
        await sleep(1000);
        setDeepDiveProgress((prev) => [...prev, "Scanning Social Media for viral velocity..."]);

        const res = await fetchWithRetry("/api/generate/trends", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ topic: trend.topic, productType: resolvedProductType, mode: "deep", trendId }),
        });

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || `Failed deep dive for ${trend.topic}`);
        }

        setDeepDiveProgress((prev) => [...prev, `Done: Deep dive complete for: ${trend.topic}`]);
      }

      setSelectedNiches([]);
      await fetchTrends();
      await fetchStats();
      addToast("Deep dive analysis complete!", "success");
    } catch (error: any) {
      addToast(error.message, "error");
      console.error(error);
    } finally {
      setIsDeepDiving(false);
    }
  };

  const handleBulkExpandTrends = async () => {
    if (stats.quotaUsed >= quotaLimit) {
      addToast("Daily quota reached.", "error");
      return;
    }

    const trendIdsWithKeywords = new Set(keywords.map((keyword) => keyword.trend_id));
    const trendsToExpand = selectedNiches.length > 0
      ? trends.filter((trend) => selectedNiches.includes(trend.id) && !trendIdsWithKeywords.has(trend.id))
      : trends.filter((trend) => !trendIdsWithKeywords.has(trend.id)).slice(0, 10);

    if (trendsToExpand.length === 0) {
      addToast(
        selectedNiches.length > 0
          ? "Selected trends already have keywords."
          : "All trends already have keywords. Run a new broad scan first.",
        "info",
      );
      return;
    }

    setLoading(true);
    let successCount = 0;
    try {
      for (const trend of trendsToExpand) {
        try {
          await sleep(250);

          const res = await fetchWithRetry("/api/generate/keywords", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ topics: [trend.topic], trendId: trend.id }),
          });

          if (!res.ok) {
            const error = await res.json();
            console.error(`Failed to expand trend ${trend.topic}:`, error.error);
            continue;
          }

          const keywordPayload = await res.json();
          const phrases = Array.isArray(keywordPayload) ? keywordPayload : (keywordPayload?.phrases || []);
          if (phrases.length > 0) {
            const saveResponse = await fetchWithRetry("/api/keywords", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ trendId: trend.id, phrases }),
            });
            if (!saveResponse.ok) {
              const error = await saveResponse.json().catch(() => ({}));
              console.error(`Failed to save keywords for trend ${trend.topic}:`, error?.error || "Unknown error");
              continue;
            }
            successCount += 1;
          }
        } catch (trendError: any) {
          console.error(`Error expanding trend ${trend.topic}:`, trendError.message);
        }
      }

      await fetchKeywords();
      await fetchStats();
      if (successCount > 0) {
        addToast(`Successfully expanded ${successCount} trends!`, "success");
      } else {
        addToast("No trends were expanded. Check your API keys in Settings.", "error");
      }
    } catch (error: any) {
      addToast(error.message, "error");
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const armTrendsForAutomation = async (trendItems: any[]) => {
    const selectedTopics = Array.from(
      new Set(
        trendItems
          .map((trend) => String(trend?.topic || "").trim())
          .filter(Boolean),
      ),
    );

    if (selectedTopics.length === 0) {
      addToast("Select at least one trend before sending it to automation.", "info");
      return;
    }

    try {
      const res = await fetchWithRetry("/api/automation/use-selected-trends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productType: resolvedProductType,
          selectedTrendTopics: selectedTopics,
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to arm automation with selected trends.");
      }

      setActiveTab("automation");
      addToast(
        payload?.usedHybridFill
          ? `Automation armed with ${selectedTopics.length} selected trend${selectedTopics.length === 1 ? "" : "s"} in hybrid mode.`
          : `Automation armed with ${selectedTopics.length} selected trend${selectedTopics.length === 1 ? "" : "s"}.`,
        "success",
      );
    } catch (error: any) {
      addToast(error.message || "Failed to arm automation.", "error");
      console.error(error);
    }
  };

  const handleUseSelectedForAutomation = async () => {
    const selectedTrendRows = trends.filter((trend) => selectedNiches.includes(trend.id));
    await armTrendsForAutomation(selectedTrendRows);
  };

  const handleUseSingleTrendForAutomation = async (trend: any) => {
    await armTrendsForAutomation([trend]);
  };

  const handleExpandKeywords = async (trend: any) => {
    if (stats.quotaUsed >= quotaLimit) {
      addToast("Daily quota reached.", "error");
      return;
    }

    const processingKey = `expand-${trend.id}`;
    setProcessingKeys((prev) => new Set(prev).add(processingKey));
    const slowKeywordToast = window.setTimeout(() => {
      addToast(
        `Keyword research for "${trend.topic}" is still running. Gemini looks busy, but Yerla will save the branches as soon as they return.`,
        "info",
      );
    }, SLOW_KEYWORD_RESEARCH_TOAST_DELAY_MS);

    try {
      const res = await fetchWithRetry("/api/generate/keywords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topics: [trend.topic], trendId: trend.id }),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to expand keywords");
      }

      const keywordPayload = await res.json();
      const phrases = Array.isArray(keywordPayload) ? keywordPayload : (keywordPayload?.phrases || []);
      const assessment = Array.isArray(keywordPayload) ? null : keywordPayload?.assessment;
      const usedRecoveryPlanner = !Array.isArray(keywordPayload) && keywordPayload?.mode === "recovery_planner";

      if (!Array.isArray(phrases) || phrases.length === 0) {
        addToast(`No keyword branches were generated for "${trend.topic}". Try a broader topic or run a Deep Dive first.`, "error");
        return;
      }

      const saveResponse = await fetchWithRetry("/api/keywords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trendId: trend.id, phrases }),
      });
      if (!saveResponse.ok) {
        const error = await saveResponse.json().catch(() => ({}));
        throw new Error(error?.error || "Failed to save generated keywords");
      }

      await fetchKeywords();
      await fetchStats();
      const keywordMessage = usedRecoveryPlanner
        ? `${phrases.length} keyword${phrases.length > 1 ? "s" : ""} added for "${trend.topic}". Gemini was busy, so Yerla used its recovery planner to keep your branch list moving.`
        : assessment?.state === "thin"
          ? `${phrases.length} keyword${phrases.length > 1 ? "s" : ""} added for "${trend.topic}". This batch is still exploratory, so review the top branches carefully.`
          : assessment?.state === "workable"
            ? `${phrases.length} keyword${phrases.length > 1 ? "s" : ""} added for "${trend.topic}". This batch is usable, but not fully top-tier yet.`
            : `${phrases.length} keyword${phrases.length > 1 ? "s" : ""} added for "${trend.topic}"`;
      addToast(keywordMessage, "success");
    } catch (error: any) {
      addToast(error.message, "error");
      console.error(error);
    } finally {
      window.clearTimeout(slowKeywordToast);
      setProcessingKeys((prev) => {
        const next = new Set(prev);
        next.delete(processingKey);
        return next;
      });
    }
  };

  return {
    trends,
    stats,
    selectedNiches,
    setSelectedNiches,
    latestScanTrends,
    trendDisplayItems,
    trendBatchAssessment,
    trendBatchPresentation,
    activeTrendBatchLabel,
    isDeepDiving,
    deepDiveProgress,
    isScanningTrends,
    scanProgress,
    processingKeys,
    modeTimers,
    productType,
    setProductType,
    searchTopic,
    setSearchTopic,
    fireWithRing,
    expandedTrend,
    setExpandedTrend,
    resolvedProductType,
    productTypeLabel,
    searchPlaceholder,
    handleScanTrends,
    handleDeepDive,
    handleBulkExpandTrends,
    handleUseSelectedForAutomation,
    handleUseSingleTrendForAutomation,
    handleExpandKeywords,
  };
}
