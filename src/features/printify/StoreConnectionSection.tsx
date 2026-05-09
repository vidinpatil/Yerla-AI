import {
  CheckCircle,
  LoaderCircle,
  RefreshCcw,
  ShieldCheck,
  Store,
  TriangleAlert,
} from "lucide-react";
import type { PrintifyStore } from "../../types";

type PrintifyMarketplace = "generic" | "etsy" | "amazon";

type StoreConnectionSectionProps = {
  stores: PrintifyStore[];
  selectedStore: PrintifyStore | null;
  selectedStoreStatusTone: string;
  printifyConnectError: string;
  printifyStoreName: string;
  printifyMarketplace: PrintifyMarketplace;
  printifyShopId: string;
  printifyApiKey: string;
  savingPrintifyConfig: boolean;
  testingConnection: boolean;
  workingStoreId: number | null;
  deletingStoreId: number | null;
  onSelectStore: (storeId: number) => void;
  onStartNewStoreDraft: () => void;
  onStoreNameChange: (value: string) => void;
  onMarketplaceChange: (value: PrintifyMarketplace) => void;
  onShopIdChange: (value: string) => void;
  onApiKeyChange: (value: string) => void;
  onSaveStore: () => void | Promise<void>;
  onTestStore: () => void | Promise<void>;
  onToggleStoreActive: () => void | Promise<void>;
  onMakeDefault: () => void | Promise<void>;
  onDeleteStore: () => void | Promise<void>;
};

function getStoreSummaryText(stores: PrintifyStore[]) {
  return stores.length === 0
    ? "Add your first Printify store."
    : `${stores.length} store${stores.length === 1 ? "" : "s"} configured. Templates and publish jobs are store-aware now.`;
}

function getConnectedStoreCount(stores: PrintifyStore[]) {
  return stores.filter((store) => store.connected).length;
}

function getActiveStoreCount(stores: PrintifyStore[]) {
  return stores.filter((store) => store.is_active).length;
}

function getStoreShopLabel(store: PrintifyStore) {
  return `${store.marketplace} / ${store.shopName || store.shop_name || `Shop ${store.shop_id}`}`;
}

function getStoreButtonClass(isSelected: boolean) {
  return `rounded-xl border px-3 py-2 text-left transition-all ${
    isSelected
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
      : "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
  }`;
}

function getStoreIndicatorClass(store: PrintifyStore) {
  return `w-2 h-2 rounded-full ${
    store.connected ? "bg-emerald-400" : store.connectionError ? "bg-red-400" : "bg-zinc-500"
  }`;
}

function getStoredKeyTone(store: PrintifyStore) {
  return store.connected ? "text-emerald-400" : store.connectionError ? "text-red-400" : "text-zinc-500";
}

function getStoredKeyStatus(store: PrintifyStore) {
  return store.connected ? "Connection verified" : store.connectionError || "Saved locally on this machine";
}

function getDiagnosisHeading(store: PrintifyStore) {
  return store.connected ? "Ready for publish" : store.authFailureCode || "Awaiting verification";
}

function getDiagnosisDescription(store: PrintifyStore) {
  return store.connected
    ? "Store auth, shop access, and marketplace selection are aligned."
    : store.authFailureHint || store.connectionError || "Save or test this store to inspect the Printify connection path.";
}

function shouldShowConnectionDetails(store: PrintifyStore | null) {
  return Boolean(store && (store.authFailureCode || (store.accessibleShops || []).length > 0 || store.tokenInfo));
}

type StoreConnectionStorePickerProps = {
  stores: PrintifyStore[];
  selectedStore: PrintifyStore | null;
  onSelectStore: (storeId: number) => void;
  onStartNewStoreDraft: () => void;
};

function StoreConnectionStorePicker({
  stores,
  selectedStore,
  onSelectStore,
  onStartNewStoreDraft,
}: StoreConnectionStorePickerProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {stores.map((store) => (
        <button
          key={store.id}
          onClick={() => onSelectStore(store.id)}
          className={getStoreButtonClass(selectedStore?.id === store.id)}
        >
          <div className="flex items-center gap-2">
            <div className={getStoreIndicatorClass(store)} />
            <span className="text-xs font-bold">{store.name}</span>
            {store.is_default && <span className="text-[9px] font-bold uppercase tracking-wider text-blue-300">Default</span>}
            {!store.is_active && <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-500">Inactive</span>}
          </div>
          <p className="mt-1 text-[10px] text-zinc-500">{getStoreShopLabel(store)}</p>
        </button>
      ))}

      <button
        onClick={onStartNewStoreDraft}
        className="rounded-xl border border-dashed border-white/15 bg-white/3 px-4 py-2 text-xs font-bold text-zinc-300 hover:bg-white/8 transition-all"
      >
        + New Store
      </button>
    </div>
  );
}

type StoreConnectionDiagnosticsProps = {
  selectedStore: PrintifyStore | null;
  selectedStoreStatusTone: string;
  printifyConnectError: string;
};

function StoreConnectionDiagnostics({
  selectedStore,
  selectedStoreStatusTone,
  printifyConnectError,
}: StoreConnectionDiagnosticsProps) {
  return (
    <>
      {selectedStore && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-white/8 bg-black/20 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Selected Store</p>
            <p className="mt-1 text-sm font-bold text-zinc-100">{selectedStore.name}</p>
            <p className="mt-1 text-xs text-zinc-400">{selectedStore.shopName || selectedStore.shop_name || `Shop ${selectedStore.shop_id}`}</p>
          </div>
          <div className="rounded-2xl border border-white/8 bg-black/20 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Marketplace</p>
            <p className="mt-1 text-sm font-bold text-zinc-100">{selectedStore.marketplace}</p>
            <p className="mt-1 text-xs text-zinc-400">SEO prompts and tag caps follow this storefront mode.</p>
          </div>
          <div className="rounded-2xl border border-white/8 bg-black/20 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Stored Key</p>
            <p className="mt-1 text-sm font-mono text-zinc-200 tracking-widest">{selectedStore.maskedKey || "No key saved"}</p>
            <p className={`mt-1 text-xs ${getStoredKeyTone(selectedStore)}`}>
              {getStoredKeyStatus(selectedStore)}
            </p>
          </div>
          <div className="rounded-2xl border border-white/8 bg-black/20 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Diagnosis</p>
            <p className={`mt-1 text-sm font-bold ${selectedStoreStatusTone}`}>
              {getDiagnosisHeading(selectedStore)}
            </p>
            <p className="mt-1 text-xs text-zinc-400">{getDiagnosisDescription(selectedStore)}</p>
          </div>
        </div>
      )}

      {printifyConnectError && (
        <div className="flex items-start gap-2 p-3 bg-red-500/8 border border-red-500/20 rounded-xl text-[11px] text-red-400">
          <TriangleAlert size={12} className="shrink-0 mt-0.5" />
          <span>{printifyConnectError}</span>
        </div>
      )}

      {shouldShowConnectionDetails(selectedStore) && selectedStore && (
        <div className="rounded-2xl border border-white/8 bg-black/20 px-4 py-4 space-y-2">
          <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Connection Details</p>
          {selectedStore.authFailureCode && (
            <p className="text-xs text-red-300">
              Failure code: <span className="font-bold">{selectedStore.authFailureCode}</span>
              {selectedStore.failureStage ? ` / stage: ${selectedStore.failureStage}` : ""}
            </p>
          )}
          {selectedStore.authFailureHint && (
            <p className="text-xs text-zinc-300">{selectedStore.authFailureHint}</p>
          )}
          {selectedStore.tokenInfo && (
            <p className="text-xs text-zinc-500">
              Token: {selectedStore.tokenInfo.format} / scopes {selectedStore.tokenInfo.scopeCount} / shops.read {selectedStore.tokenInfo.hasShopsReadScope ? "yes" : "no"} / catalog.read {selectedStore.tokenInfo.hasCatalogReadScope ? "yes" : "no"}
              {selectedStore.tokenInfo.expiresAt ? ` / expires ${selectedStore.tokenInfo.expiresAt}` : ""}
              {selectedStore.tokenInfo.expired ? " / expired" : ""}
            </p>
          )}
          {Array.isArray(selectedStore.accessibleShops) && selectedStore.accessibleShops.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {selectedStore.accessibleShops.map((shop) => (
                <span key={`${shop.id}-${shop.title}`} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] text-zinc-300">
                  {shop.title || shop.id}
                  {shop.id ? ` (${shop.id})` : ""}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

type StoreConnectionFormProps = {
  selectedStore: PrintifyStore | null;
  printifyStoreName: string;
  printifyMarketplace: PrintifyMarketplace;
  printifyShopId: string;
  printifyApiKey: string;
  savingPrintifyConfig: boolean;
  testingConnection: boolean;
  workingStoreId: number | null;
  deletingStoreId: number | null;
  onStoreNameChange: (value: string) => void;
  onMarketplaceChange: (value: PrintifyMarketplace) => void;
  onShopIdChange: (value: string) => void;
  onApiKeyChange: (value: string) => void;
  onSaveStore: () => void | Promise<void>;
  onTestStore: () => void | Promise<void>;
  onToggleStoreActive: () => void | Promise<void>;
  onMakeDefault: () => void | Promise<void>;
  onDeleteStore: () => void | Promise<void>;
};

function StoreConnectionForm({
  selectedStore,
  printifyStoreName,
  printifyMarketplace,
  printifyShopId,
  printifyApiKey,
  savingPrintifyConfig,
  testingConnection,
  workingStoreId,
  deletingStoreId,
  onStoreNameChange,
  onMarketplaceChange,
  onShopIdChange,
  onApiKeyChange,
  onSaveStore,
  onTestStore,
  onToggleStoreActive,
  onMakeDefault,
  onDeleteStore,
}: StoreConnectionFormProps) {
  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 items-end">
        <div className="space-y-1.5">
          <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block">Store Name</label>
          <input
            type="text"
            placeholder="Example: Etsy Main Store"
            value={printifyStoreName}
            onChange={(event) => onStoreNameChange(event.target.value)}
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-emerald-500/50 transition-all"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block">Marketplace</label>
          <select
            value={printifyMarketplace}
            onChange={(event) => onMarketplaceChange(event.target.value as PrintifyMarketplace)}
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-emerald-500/50 transition-all"
          >
            <option value="generic">Generic</option>
            <option value="etsy">Etsy</option>
            <option value="amazon">Amazon</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block">Shop ID</label>
          <input
            type="text"
            placeholder="e.g. 26562759"
            value={printifyShopId}
            onChange={(event) => onShopIdChange(event.target.value)}
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-emerald-500/50 transition-all"
          />
          <p className="text-[9px] text-zinc-600">Find this in the Printify shop URL or from the accessible shops returned by diagnostics.</p>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block">
            {selectedStore?.maskedKey ? "New API Key (leave blank to keep)" : "Printify API Key"}
          </label>
          <input
            type="password"
            placeholder={selectedStore?.maskedKey ? "(unchanged)" : "Paste API key..."}
            value={printifyApiKey}
            onChange={(event) => onApiKeyChange(event.target.value)}
            autoComplete="new-password"
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-emerald-500/50 transition-all"
          />
          <p className="text-[9px] text-zinc-600">Use a Printify token from the account that owns the target shop.</p>
          <p className="text-[9px] text-zinc-600">Tokens stay local in this app database on this machine.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-3">
        <button
          onClick={() => void onSaveStore()}
          disabled={savingPrintifyConfig}
          className="py-3 font-bold rounded-xl transition-all flex items-center justify-center gap-2 text-sm active:scale-95 disabled:opacity-60 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-lg shadow-emerald-500/20"
        >
          {savingPrintifyConfig ? <LoaderCircle className="animate-spin" size={16} /> : <ShieldCheck size={16} />}
          {savingPrintifyConfig ? "Verifying..." : selectedStore ? "Save Store" : "Create Store"}
        </button>

        <button
          onClick={() => void onTestStore()}
          disabled={!selectedStore?.id || testingConnection || savingPrintifyConfig}
          className="py-3 font-bold rounded-xl transition-all flex items-center justify-center gap-2 text-sm active:scale-95 disabled:opacity-50 bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10"
        >
          {testingConnection ? <LoaderCircle className="animate-spin" size={16} /> : <CheckCircle size={16} />}
          {testingConnection ? "Testing..." : "Test Store"}
        </button>

        <button
          onClick={() => void onToggleStoreActive()}
          disabled={!selectedStore?.id || workingStoreId === selectedStore?.id}
          className="py-3 font-bold rounded-xl transition-all flex items-center justify-center gap-2 text-sm active:scale-95 disabled:opacity-50 bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10"
        >
          {workingStoreId === selectedStore?.id ? <LoaderCircle className="animate-spin" size={16} /> : <RefreshCcw size={16} />}
          {selectedStore?.is_active ? "Deactivate" : "Activate"}
        </button>

        <button
          onClick={() => void onMakeDefault()}
          disabled={!selectedStore?.id || selectedStore.is_default || workingStoreId === selectedStore?.id}
          className="py-3 font-bold rounded-xl transition-all flex items-center justify-center gap-2 text-sm active:scale-95 disabled:opacity-50 bg-blue-500/10 hover:bg-blue-500/20 text-blue-300 border border-blue-500/20"
        >
          {selectedStore?.is_default ? "Default Store" : "Make Default"}
        </button>

        <button
          onClick={() => void onDeleteStore()}
          disabled={!selectedStore?.id || workingStoreId === selectedStore?.id}
          className={`py-3 font-bold rounded-xl transition-all flex items-center justify-center gap-2 text-sm active:scale-95 disabled:opacity-50 ${
            deletingStoreId === selectedStore?.id
              ? "bg-red-500 text-white animate-pulse"
              : "bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/20"
          }`}
        >
          {deletingStoreId === selectedStore?.id ? "Confirm Delete" : "Delete Store"}
        </button>
      </div>
    </>
  );
}

export function StoreConnectionSection({
  stores,
  selectedStore,
  selectedStoreStatusTone,
  printifyConnectError,
  printifyStoreName,
  printifyMarketplace,
  printifyShopId,
  printifyApiKey,
  savingPrintifyConfig,
  testingConnection,
  workingStoreId,
  deletingStoreId,
  onSelectStore,
  onStartNewStoreDraft,
  onStoreNameChange,
  onMarketplaceChange,
  onShopIdChange,
  onApiKeyChange,
  onSaveStore,
  onTestStore,
  onToggleStoreActive,
  onMakeDefault,
  onDeleteStore,
}: StoreConnectionSectionProps) {
  return (
    <div className="glass rounded-3xl overflow-hidden border border-white/5 spring-card">
      <div className="flex items-center gap-3 px-6 py-4 border-b border-white/5 bg-white/3">
        <div className="w-8 h-8 bg-emerald-500/15 rounded-xl flex items-center justify-center">
          <Store className="text-emerald-400" size={16} />
        </div>
        <div>
          <p className="font-bold text-sm">Stores and Connection</p>
          <p className="text-[10px] text-zinc-500">
            {getStoreSummaryText(stores)}
          </p>
        </div>
        <div className="ml-auto text-[10px] text-zinc-500">
          {getConnectedStoreCount(stores)} connected / {getActiveStoreCount(stores)} active
        </div>
      </div>

      <div className="p-6 space-y-5">
        <StoreConnectionStorePicker
          stores={stores}
          selectedStore={selectedStore}
          onSelectStore={onSelectStore}
          onStartNewStoreDraft={onStartNewStoreDraft}
        />

        <StoreConnectionDiagnostics
          selectedStore={selectedStore}
          selectedStoreStatusTone={selectedStoreStatusTone}
          printifyConnectError={printifyConnectError}
        />

        <StoreConnectionForm
          selectedStore={selectedStore}
          printifyStoreName={printifyStoreName}
          printifyMarketplace={printifyMarketplace}
          printifyShopId={printifyShopId}
          printifyApiKey={printifyApiKey}
          savingPrintifyConfig={savingPrintifyConfig}
          testingConnection={testingConnection}
          workingStoreId={workingStoreId}
          deletingStoreId={deletingStoreId}
          onStoreNameChange={onStoreNameChange}
          onMarketplaceChange={onMarketplaceChange}
          onShopIdChange={onShopIdChange}
          onApiKeyChange={onApiKeyChange}
          onSaveStore={onSaveStore}
          onTestStore={onTestStore}
          onToggleStoreActive={onToggleStoreActive}
          onMakeDefault={onMakeDefault}
          onDeleteStore={onDeleteStore}
        />
      </div>
    </div>
  );
}
