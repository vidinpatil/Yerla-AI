import type { EditablePrintifyTemplate, PrintifyStore, PrintifyTemplate } from "../../types";

export function getSelectedStore(stores: PrintifyStore[], selectedStoreId: number | null) {
  return stores.find((store) => store.id === selectedStoreId) || null;
}

export function getVisibleTemplates(templates: PrintifyTemplate[], selectedStore: PrintifyStore | null) {
  return selectedStore
    ? templates.filter((template) => Number(template.store_id || 0) === selectedStore.id)
    : templates;
}

export function getSelectedStoreStatusTone(selectedStore: PrintifyStore | null) {
  return selectedStore?.connected
    ? "text-emerald-400"
    : selectedStore?.authFailureCode
      ? "text-red-400"
      : "text-zinc-500";
}

export function buildTemplateDraft(selectedStore: PrintifyStore): EditablePrintifyTemplate {
  return {
    store_id: selectedStore.id,
    store_name: selectedStore.name,
    marketplace: selectedStore.marketplace,
    name: "",
    blueprint_id: 0,
    print_provider_id: 0,
    variant_ids: [],
    price_markup: { type: "margin", value: 40 },
    design_settings: {},
    placement: "front",
    placement_preset: "large_front",
    manual_costs: {},
    mockup_ids: [],
    base_cost: 1500,
    is_active: true,
    aspect_ratio: "1:1",
  };
}

export function resolveSavedStore(
  stores: PrintifyStore[],
  selectedStoreId: number | undefined,
  shopId: string,
  storeName: string,
) {
  return (
    stores.find((store) => selectedStoreId && store.id === selectedStoreId)
    || stores.find((store) => store.shop_id === shopId)
    || stores.find((store) => store.name === storeName)
    || null
  );
}
