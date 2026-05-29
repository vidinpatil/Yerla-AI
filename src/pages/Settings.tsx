import { motion } from 'motion/react';
import { useStore } from '../store/useStore';
import { SettingsAppearanceSection } from '../features/settings/SettingsAppearanceSection';
import { SettingsAiAccessSection } from '../features/settings/SettingsAiAccessSection';
import { SettingsApiSection } from '../features/settings/SettingsApiSection';
import { SettingsSeoModelsSection } from '../features/settings/SettingsSeoModelsSection';
import { SettingsBackupRestoreSection } from '../features/settings/SettingsBackupRestoreSection';
import { SettingsMaintenanceSection } from '../features/settings/SettingsMaintenanceSection';
import { SettingsDiagnosticsSection } from '../features/settings/SettingsDiagnosticsSection';
import { SettingsCacheDialog } from '../features/settings/SettingsCacheDialog';
import { SettingsFullResetDialog } from '../features/settings/SettingsFullResetDialog';
import { useSettingsAppearance } from '../features/settings/useSettingsAppearance';
import { useSettingsMaintenance } from '../features/settings/useSettingsMaintenance';
import { useSettingsAiAccess } from '../features/settings/useSettingsAiAccess';
import { useSettingsApiKeys } from '../features/settings/useSettingsApiKeys';
import { useSettingsDiagnostics } from '../features/settings/useSettingsDiagnostics';

export default function Settings() {
  const {
    speedMode,
    setSpeedMode,
    modeTimers,
    modeCooldowns,
    newKey,
    setNewKey,
    addingKey,
    setAddingKey,
    apiKeys,
    resettingKeys,
    backupStatus,
    setBackupStatus,
    restoring,
    setRestoring,
    logLevel,
    setLogLevel,
    logsAutoRefresh,
    setLogsAutoRefresh,
    logs,
    addToast,
    fireWithRing,
    fetchApiKeys,
    fetchStats,
    systemHealth,
    setSystemHealth,
    printifyConfig,
    setPrintifyConfig,
    fetchPrintifyData,
    fetchLogs,
    clearLogs,
    handleResetKeys,
    themeConfig, setThemeConfig, resetThemeToDefault,
    addBackgroundTask,
    updateBackgroundTask,
    incrementActiveModals,
    decrementActiveModals,
    setTrends,
    setKeywords,
    setDesigns,
    setPublishedDesigns,
    setPrintifyJobs,
    resetInspire,
    setActiveTab,
    setProductType,
    setSearchTopic,
    setSelectedNiches,
    setLatestTrendTopics,
    setExpandedTrend,
    setPrintifyApiKey,
    setPrintifyShopId,
    setLogs
  } = useStore();

  const {
    testingKeyIds,
    handleAddKey,
    handleDeleteKey,
    handleClearInvalidKeys,
    handleTestKey,
    clearInvalidConfirmOpen,
    clearingInvalid,
    dismissClearInvalidKeys,
    confirmClearInvalidKeys,
  } = useSettingsApiKeys({
    addToast,
    newKey,
    setNewKey,
    setAddingKey,
    fetchApiKeys,
  });

  const {
    aiAccess,
    loadingAiAccess,
    savingPublicBaseUrl,
    publicBaseUrlDraft,
    setPublicBaseUrlDraft,
    newAiClient,
    setNewAiClient,
    creatingAiClient,
    latestCreatedAiKey,
    workingAiKeyIds,
    loadAiAccess,
    copyText,
    handleSaveAiAccessConfig,
    handleCreateAiAccessKey,
    handleRevokeAiAccessKey,
    handleDeleteAiAccessKey,
    pendingAction: pendingAiKeyAction,
    confirmPendingAction: confirmAiKeyAction,
    dismissPendingAction: dismissAiKeyAction,
  } = useSettingsAiAccess(addToast);

  const {
    geminiDiagnostics,
    setGeminiDiagnostics,
    printifyDiagnostics,
    setPrintifyDiagnostics,
    diagnosticsLoading,
    selectedPrintifyDiagnosticStoreId,
    setSelectedPrintifyDiagnosticStoreId,
    runHealthDiagnostic,
    runGeminiDiagnostic,
    runPrintifyDiagnostic,
  } = useSettingsDiagnostics({
    addToast,
    printifyConfig,
    setSystemHealth,
  });

  const {
    previewCustomColor,
    setPreviewCustomColor,
    syncServerSpeedMode,
    handleSetMode,
  } = useSettingsAppearance({
    themePrimaryColor: themeConfig.primaryColor,
    setSpeedMode,
    addToast,
    fireWithRing,
  });

  const {
    cacheDialog,
    fullResetDialog,
    setFullResetDialog,
    handleBackup,
    handleRestore,
    toggleSafeMode,
    openCacheDialog,
    closeCacheDialog,
    runCacheAction,
    handleReloadAfterUiClear,
    openFullResetDialog,
    closeFullResetDialog,
    goToFullResetStep,
    markFullResetBackupHandled,
    skipFullResetBackup,
    handleReloadAfterFullReset,
    runFullReset,
  } = useSettingsMaintenance({
    addToast,
    setBackupStatus,
    setRestoring,
    fetchApiKeys,
    fetchPrintifyData,
    fetchStats,
    fetchLogs,
    loadAiAccess,
    syncServerSpeedMode,
    printifyConfig,
    setPrintifyConfig,
    addBackgroundTask,
    updateBackgroundTask,
    incrementActiveModals,
    decrementActiveModals,
    resetThemeToDefault,
    setTrends,
    setKeywords,
    setDesigns,
    setPublishedDesigns,
    setPrintifyJobs,
    setLogs,
    resetInspire,
    setActiveTab,
    setProductType,
    setSearchTopic,
    setSelectedNiches,
    setLatestTrendTopics,
    setExpandedTrend,
    setPrintifyApiKey,
    setPrintifyShopId,
    setLogLevel,
    setLogsAutoRefresh,
    setSystemHealth,
    setGeminiDiagnostics,
    setPrintifyDiagnostics,
  });

  return (
    <>
    <motion.div 
      key="settings"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-8"
    >
      <header>
        <h2 className="text-3xl font-display font-bold">Settings</h2>
        <p className="text-zinc-400 mt-1">Manage your API keys and configuration.</p>
      </header>

      <SettingsAppearanceSection
        previewCustomColor={previewCustomColor}
        setPreviewCustomColor={setPreviewCustomColor}
        themeConfig={themeConfig}
        setThemeConfig={setThemeConfig}
        resetThemeToDefault={resetThemeToDefault}
        speedMode={speedMode}
        modeTimers={modeTimers}
        modeCooldowns={modeCooldowns}
        handleSetMode={handleSetMode}
      />

      <SettingsApiSection
        newKey={newKey}
        setNewKey={setNewKey}
        addingKey={addingKey}
        handleAddKey={handleAddKey}
        apiKeys={apiKeys}
        resettingKeys={resettingKeys}
        handleResetKeys={handleResetKeys}
        handleClearInvalidKeys={handleClearInvalidKeys}
        testingKeyIds={testingKeyIds}
        handleTestKey={handleTestKey}
        handleDeleteKey={handleDeleteKey}
        clearInvalidConfirmOpen={clearInvalidConfirmOpen}
        clearingInvalid={clearingInvalid}
        onDismissClearInvalid={dismissClearInvalidKeys}
        onConfirmClearInvalid={confirmClearInvalidKeys}
      />

      <SettingsSeoModelsSection />

      <SettingsAiAccessSection
        aiAccess={aiAccess}
        loadingAiAccess={loadingAiAccess}
        publicBaseUrlDraft={publicBaseUrlDraft}
        setPublicBaseUrlDraft={setPublicBaseUrlDraft}
        savingPublicBaseUrl={savingPublicBaseUrl}
        handleSavePublicBaseUrl={handleSaveAiAccessConfig}
        newAiClient={newAiClient}
        setNewAiClient={setNewAiClient}
        creatingAiClient={creatingAiClient}
        latestCreatedAiKey={latestCreatedAiKey}
        workingAiKeyIds={workingAiKeyIds}
        handleCreateAiAccessKey={handleCreateAiAccessKey}
        handleRevokeAiAccessKey={handleRevokeAiAccessKey}
        handleDeleteAiAccessKey={handleDeleteAiAccessKey}
        handleCopyText={copyText}
        pendingAction={pendingAiKeyAction}
        onConfirmPendingAction={confirmAiKeyAction}
        onDismissPendingAction={dismissAiKeyAction}
      />

      <SettingsBackupRestoreSection
        handleBackup={handleBackup}
        backupStatus={backupStatus}
        restoring={restoring}
        handleRestore={handleRestore}
      />

      <SettingsMaintenanceSection
        openCacheDialog={openCacheDialog}
        openFullResetDialog={openFullResetDialog}
        printifyConfig={printifyConfig}
        toggleSafeMode={toggleSafeMode}
      />

      <SettingsDiagnosticsSection
        diagnosticsLoading={diagnosticsLoading}
        runHealthDiagnostic={runHealthDiagnostic}
        runGeminiDiagnostic={runGeminiDiagnostic}
        runPrintifyDiagnostic={runPrintifyDiagnostic}
        printifyStores={Array.isArray(printifyConfig?.stores) ? printifyConfig.stores : []}
        selectedPrintifyDiagnosticStoreId={selectedPrintifyDiagnosticStoreId}
        setSelectedPrintifyDiagnosticStoreId={setSelectedPrintifyDiagnosticStoreId}
        logLevel={logLevel}
        setLogLevel={setLogLevel}
        fetchLogs={fetchLogs}
        logsAutoRefresh={logsAutoRefresh}
        setLogsAutoRefresh={setLogsAutoRefresh}
        clearLogs={clearLogs}
        systemHealth={systemHealth}
        geminiDiagnostics={geminiDiagnostics}
        printifyDiagnostics={printifyDiagnostics}
        logs={logs}
      />

    </motion.div>

    <SettingsCacheDialog
      cacheDialog={cacheDialog}
      closeCacheDialog={closeCacheDialog}
      runCacheAction={runCacheAction}
      handleReloadAfterUiClear={handleReloadAfterUiClear}
    />

    <SettingsFullResetDialog
      fullResetDialog={fullResetDialog}
      closeFullResetDialog={closeFullResetDialog}
      goToFullResetStep={goToFullResetStep}
      markFullResetBackupHandled={markFullResetBackupHandled}
      skipFullResetBackup={skipFullResetBackup}
      setFullResetDialog={setFullResetDialog}
      runFullReset={runFullReset}
      handleReloadAfterFullReset={handleReloadAfterFullReset}
    />
    </>
  );
}

