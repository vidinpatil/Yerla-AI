import { AnimatePresence } from "motion/react";
import { PRODUCT_TYPE_OPTIONS } from "../constants/productProfiles";
import { TrendBatchReview } from "../features/trends/TrendBatchReview";
import { TrendCardGrid } from "../features/trends/TrendCardGrid";
import { TrendEmptyState } from "../features/trends/TrendEmptyState";
import { TrendExpandedDetailModal } from "../features/trends/TrendExpandedDetailModal";
import { TrendPageHeader } from "../features/trends/TrendPageHeader";
import { TrendProgressPanel } from "../features/trends/TrendProgressPanel";
import { useTrendsPageController } from "../features/trends/useTrendsPageController";

export default function TrendsPage() {
  const {
    trends,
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
  } = useTrendsPageController();

  return (
    <div className="space-y-8">
      <TrendPageHeader
        searchPlaceholder={searchPlaceholder}
        searchTopic={searchTopic}
        setSearchTopic={setSearchTopic}
        resolvedProductType={resolvedProductType}
        setProductType={setProductType}
        productTypeOptions={PRODUCT_TYPE_OPTIONS}
        fireScan={() => fireWithRing("scanTrends", handleScanTrends)}
        fireDeepDive={() => fireWithRing("deepDive", handleDeepDive)}
        modeTimers={modeTimers}
        trendsLength={trends.length}
      />

      <AnimatePresence>
        {isScanningTrends && (
          <TrendProgressPanel
            title="Scanning Market Intelligence"
            subtitle={`Our agents are scouring the web for high-probability ${productTypeLabel} niches.`}
            logs={scanProgress}
            totalSteps={5}
            accent="emerald"
            agents={["GoogleTrends", "EtsyPulse", "AmazonSignal", "SocialScraper"]}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isDeepDiving && (
          <TrendProgressPanel
            title="Deep Dive in Progress"
            subtitle="Our agents are scanning Amazon, Etsy, and Social Media for hard evidence."
            logs={deepDiveProgress}
            totalSteps={12}
            accent="blue"
            agents={["AmazonBot", "EtsyScraper", "SocialPulse", "TrendAnalyzer"]}
          />
        )}
      </AnimatePresence>

      <div className="relative">
        {trends.length === 0 ? (
          <TrendEmptyState />
        ) : (
          <div className="space-y-6">
            <TrendBatchReview
              trendsLength={trends.length}
              latestScanTrendsLength={latestScanTrends.length}
              selectedNichesLength={selectedNiches.length}
              onBulkExpand={handleBulkExpandTrends}
              onUseForAutomation={handleUseSelectedForAutomation}
              activeTrendBatchLabel={activeTrendBatchLabel}
              trendBatchAssessment={trendBatchAssessment}
              trendBatchPresentation={trendBatchPresentation}
            />

            <TrendExpandedDetailModal
              trend={expandedTrend}
              processingKeys={processingKeys}
              onClose={() => setExpandedTrend(null)}
              onUseForAutomation={handleUseSingleTrendForAutomation}
              onExpandKeywords={handleExpandKeywords}
            />

            <TrendCardGrid
              trendDisplayItems={trendDisplayItems}
              selectedNiches={selectedNiches}
              setSelectedNiches={setSelectedNiches}
              processingKeys={processingKeys}
              setExpandedTrend={setExpandedTrend}
              fireWithRing={fireWithRing}
              onUseForAutomation={handleUseSingleTrendForAutomation}
              onExpandKeywords={handleExpandKeywords}
            />
          </div>
        )}
      </div>
    </div>
  );
}
