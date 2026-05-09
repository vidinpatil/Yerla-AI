import axios from "axios";
import { withRetry } from "./utils.ts";
import { db } from "./db.ts";

const PRINTIFY_RETRY_BASE_DELAY_MS = 1000;
const PRINTIFY_RATE_LIMIT_FALLBACK_DELAY_MS = 60000;

const getAuth = (storeId?: string | number | null) => {
  const normalizedStoreId = Number(storeId || 0);
  const storeRow = normalizedStoreId > 0
    ? db.prepare("SELECT api_key FROM printify_stores WHERE id = ?").get(normalizedStoreId) as any
    : null;
  const defaultStoreRow = !storeRow
    ? db.prepare("SELECT api_key FROM printify_stores WHERE is_default = 1 ORDER BY id ASC LIMIT 1").get() as any
    : null;
  const legacyRow = db.prepare("SELECT value FROM settings WHERE key = ?").get("printify_api_key") as any;
  const key = storeRow?.api_key || defaultStoreRow?.api_key || legacyRow?.value || process.env.PRINTIFY_API_KEY;
  if (!key?.trim()) throw new Error("Printify API key not configured");
  return {
    proxy: false as const,
    headers: {
      Authorization: `Bearer ${key.trim()}`,
      Accept: "application/json",
    },
  };
};

const parseRetryAfterToMs = (value: unknown) => {
  if (value === undefined || value === null) return 0;

  const raw = Array.isArray(value) ? String(value[0] || "") : String(value);
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.ceil(seconds * 1000);
  }

  const timestamp = Date.parse(raw);
  if (Number.isFinite(timestamp)) {
    return Math.max(0, timestamp - Date.now());
  }

  return 0;
};

const getPrintifyRetryOptions = () => ({
  delayMs: PRINTIFY_RETRY_BASE_DELAY_MS,
  getDelayMs: (error: any, attemptIndex: number, baseDelayMs: number) => {
    if (error?.response?.status === 429) {
      const retryAfterMs = parseRetryAfterToMs(error?.response?.headers?.["retry-after"]);
      if (retryAfterMs > 0) return retryAfterMs;
      return PRINTIFY_RATE_LIMIT_FALLBACK_DELAY_MS;
    }

    return baseDelayMs * Math.pow(2, attemptIndex);
  }
});

// ─── Color code lookup ────────────────────────────────────────────────────────
const COLOR_MAP: Record<string, string> = {
  "White": "#FFFFFF", "Black": "#000000", "Navy": "#000080", "Red": "#FF0000",
  "Royal": "#4169E1", "Grey": "#808080", "Gray": "#808080", "Sport Grey": "#A9A9A9",
  "Dark Heather": "#555555", "Forest Green": "#228B22", "Maroon": "#800000",
  "Orange": "#FFA500", "Purple": "#800080", "Yellow": "#FFFF00", "Pink": "#FFC0CB",
  "Light Blue": "#ADD8E6", "Charcoal": "#36454F", "Gold": "#FFD700", "Irish Green": "#009E60",
  "Light Pink": "#FFB6C1", "Sand": "#C2B280", "Ash": "#B2BEB5", "Heliconia": "#DA3287",
  "Sapphire": "#0F52BA", "Cardinal Red": "#C41E3A", "Carolina Blue": "#4B9CD3",
  "Dark Chocolate": "#3D2B1F", "Military Green": "#4B5320", "Natural": "#F5F5DC",
  "Antique Cherry Red": "#900020", "Antique Irish Green": "#008000", "Antique Royal": "#002366",
  "Azalea": "#F75394", "Daisy": "#FFF200", "Indigo Blue": "#4B0082", "Kelly Green": "#4CBB17",
  "Sky": "#87CEEB", "Tan": "#D2B48C", "Violet": "#EE82EE", "Aqua": "#00FFFF",
  "Army": "#4B5320", "Asphalt": "#4E5152", "Athletic Heather": "#9EA2A2",
  "Cream": "#FFFDD0", "Ivory": "#FFFFF0", "Beige": "#F5F5DC", "Khaki": "#F0E68C",
  "Camel": "#C19A6B", "Taupe": "#483C32", "Slate": "#708090", "Steel": "#4682B4",
  "Silver": "#C0C0C0", "Pewter": "#898176", "Gunmetal": "#2A3439", "Coal": "#222222",
  "Stone": "#877F6C", "Pebble": "#A2A2A2", "Cement": "#C5C5C5", "Concrete": "#A5A5A5",
  "Mint": "#98FF98", "Leaf": "#32CD32", "Kelly": "#4CBB17", "Forest": "#228B22",
  "Evergreen": "#05472A", "Emerald": "#50C878", "Sage": "#BCB88A", "Olive": "#808000",
  "Jade": "#00A86B", "Teal": "#008080", "Turquoise": "#40E0D0", "Cyan": "#00FFFF",
  "Baby Blue": "#89CFF0", "Sky Blue": "#87CEEB", "Ocean": "#0077BE", "Midnight": "#191970",
  "Indigo": "#4B0082", "Cobalt": "#0047AB", "Deep Teal": "#004B49", "Seafoam": "#93E9BE",
  "Dusty Sage": "#A3B18A", "Light Green": "#90EE90", "Dark Green": "#006400",
  "Lime": "#32CD32", "Olive Drab": "#6B8E23", "Berry": "#D22B2B", "Cherry": "#D2042D",
  "Crimson": "#DC143C", "Ruby": "#E0115F", "Wine": "#722F37", "Burgundy": "#800020",
  "Bordeaux": "#4C1C24", "Plum": "#8E4585", "Eggplant": "#614051", "Lavender": "#E6E6FA",
  "Lilac": "#C8A2C8", "Orchid": "#DA70D6", "Magenta": "#FF00FF", "Fuchsia": "#FF00FF",
  "Coral": "#FF7F50", "Salmon": "#FA8072", "Peach": "#FFDAB9", "Apricot": "#FBCEB1",
  "Mauve": "#E0B0FF", "Rose": "#FF007F", "Dusty Rose": "#C08081", "Terracotta": "#E2725B",
  "Rust": "#B7410E", "Clay": "#B66A50", "Canyon": "#B66A50", "Brick": "#B22222",
  "Scarlet": "#FF2400", "Hot Pink": "#FF69B4", "Lemon": "#FFF700", "Sunflower": "#FFDA00",
  "Mustard": "#E1AD01", "Tangerine": "#F28500", "Copper": "#B87333", "Bronze": "#CD7F32",
  "Brown": "#A52A2A", "Chocolate": "#7B3F00", "Espresso": "#3D2B1F", "Coffee": "#6F4E37",
  "Caramel": "#AF6E4D", "Honey": "#EB9605", "Amber": "#FFBF00", "Citron": "#9FA91F",
  "Ochre": "#CC7722", "Sienna": "#A0522D",
  "Heather Navy": "#3B444B", "Heather True Royal": "#002366", "Heather Team Purple": "#4B0082",
  "Heather Deep Teal": "#004B49", "Heather Raspberry": "#872657", "Heather Orange": "#FF7F50",
  "Heather Red": "#CD5C5C", "Heather Kelly": "#228B22", "Heather Grass Green": "#32CD32",
  "Heather Yellow Gold": "#FFD700", "Heather Mint": "#98FF98", "Heather Prism Mint": "#98FF98",
  "Heather Prism Blue": "#ADD8E6", "Heather Prism Ice Blue": "#F0F8FF", "Heather Prism Lilac": "#E6E6FA",
  "Heather Prism Peach": "#FFDAB9", "Heather Prism Sunset": "#FF4500", "Heather Prism Dusty Blue": "#B0C4DE",
  "Heather Midnight Navy": "#191970", "Heather Forest": "#228B22", "Heather Cardinal": "#C41E3A",
  "Heather Clay": "#B66A50", "Heather Military Green": "#4B5320", "Heather Mauve": "#E0B0FF",
  "Heather Dusty Sage": "#A3B18A", "Heather Olive": "#556B2F", "Heather Slate": "#708090",
  "Heather Storm": "#708090", "Heather Tan": "#D2B48C", "Heather Brown": "#5D4037",
  "Heather Peach": "#FFDAB9", "Heather Sunset": "#FF4500", "Heather Seafoam": "#93E9BE",
  "Heather Aqua": "#00FFFF", "Heather Blue": "#0000FF", "Heather Green": "#008000",
  "Heather Purple": "#800080", "Heather Pink": "#FFC0CB", "Heather Maroon": "#800000",
  "Heather Stone": "#877F6C", "Heather Dust": "#D2B48C", "Heather Silver": "#C0C0C0",
  "Chalky Mint": "#98FF98", "Comfort Colors Crimson": "#990000", "Comfort Colors Denim": "#1560BD",
  "Comfort Colors Flo Blue": "#6495ED", "Comfort Colors Island Reef": "#00FFFF",
  "Comfort Colors Lagoon Blue": "#00CED1", "Comfort Colors Orchid": "#DA70D6",
  "Comfort Colors Pepper": "#36454F", "Comfort Colors Seafoam": "#93E9BE",
  "Comfort Colors Terracotta": "#E2725B", "Comfort Colors True Navy": "#000080",
  "Comfort Colors Watermelon": "#FC6C85", "Comfort Colors Yam": "#E2725B",
  "Comfort Colors Mustard": "#FFDB58"
};

function getColorCode(name: string): string {
  if (!name || name === 'Default') return '#888';
  const lower = name.toLowerCase();
  if (COLOR_MAP[name]) return COLOR_MAP[name];
  const exact = Object.keys(COLOR_MAP).find(k => k.toLowerCase() === lower);
  if (exact) return COLOR_MAP[exact];
  // Longest-match substring (most specific first)
  const fuzzy = Object.keys(COLOR_MAP).sort((a, b) => b.length - a.length)
    .find(k => lower.includes(k.toLowerCase()));
  if (fuzzy) return COLOR_MAP[fuzzy];
  if (lower.includes('heather')) return '#9EA2A2';
  return '#888';
}

const SIZE_KEYWORDS = ['XS','S','M','L','XL','2XL','3XL','4XL','5XL','6XL','Small','Medium','Large'];
function looksLikeSize(s: string) {
  return SIZE_KEYWORDS.some(k => s === k || s.startsWith(k + ' ')) || /^\d+x\d+/i.test(s) || /^\d+"?x\d+"?/.test(s);
}

// ─── Main export ──────────────────────────────────────────────────────────────
export const getEnrichedVariants = async (blueprintId: string | number, providerId: string | number, storeId?: string | number | null) => {
  const bid = Number(blueprintId);
  const pid = Number(providerId);
  if (isNaN(bid) || isNaN(pid)) throw new Error("Invalid Blueprint ID or Provider ID");

  const auth = getAuth(storeId);

  // ── STEP 1: Fetch variant list WITH costs ────────────────────────────────
  // Per official Printify docs: /variants.json returns variant objects
  // Each variant has a "cost" field: "cost READ-ONLY: Product variant's fulfillment cost in cents"
  // This is the ONLY documented way to get costs via catalog API
  let rawVariants: any[] = [];
  for (const url of [
    `https://api.printify.com/v1/catalog/blueprints/${bid}/print_providers/${pid}/variants.json`,
    `https://api.printify.com/v1/catalog/blueprints/${bid}/print_providers/${pid}/variants`,
    `https://api.printify.com/v1/blueprints/${bid}/print_providers/${pid}/variants.json`,
  ]) {
    try {
      const r = await withRetry(() => axios.get(url, auth), 3, `getEnrichedVariants_raw:${bid}:${pid}`, getPrintifyRetryOptions());
      const d = r.data;
      const arr = Array.isArray(d) ? d : (d.variants || d.data || []);
      if (arr.length > 0) { rawVariants = arr; break; }
    } catch (e: any) { if (e.response?.status !== 404) break; }
  }

  // ── STEP 2: Build cost map from variants directly ─────────────────────────
  // The /print_providers/{pid}.json endpoint does NOT exist in Printify's API
  // Costs come directly from the variants response above
  const costMap = new Map<number, number>();
  for (const v of rawVariants) {
    const id = Number(v.id);
    const cost = Number(v.cost ?? v.price ?? 0);
    if (cost > 0) costMap.set(id, cost);
  }

  console.log(`[variantService] Blueprint ${bid} Provider ${pid}: fetched ${rawVariants.length} variants, ${costMap.size} with costs`);

  // ── STEP 3: Color codes from blueprint options ────────────────────────────
  const optionMap = new Map<string, { name: string; type: string; color_code: string | null }>();
  try {
    const r = await withRetry(() => axios.get(`https://api.printify.com/v1/catalog/blueprints/${bid}.json`, auth), 3, `getEnrichedVariants_options:${bid}`, getPrintifyRetryOptions());
    const bp = r.data?.blueprint || r.data?.data || r.data || {};
    for (const opt of (bp.options || [])) {
      const type = String(opt.type || opt.id || '').toLowerCase();
      for (const val of (opt.values || [])) {
        let cc: string | null = null;
        if (val.colors?.length > 0) cc = val.colors[0];
        else if (val.attributes?.color) cc = val.attributes.color;
        else if (String(val.value || '').startsWith('#')) cc = val.value;
        optionMap.set(String(val.id), { name: val.title, type, color_code: cc });
      }
    }
  } catch (e) { /* optional */ }

  // ── STEP 4: Enrich and return ─────────────────────────────────────────────
  return rawVariants.map((v: any) => {
    // Cost in cents - 0 means truly unknown (we never fake it as $15)
    const cost = costMap.get(Number(v.id)) ?? 0;

    // Parse color/size from title ("Color / Size" or "Size / Color")
    const parts = (v.title || '').split(' / ').map((p: string) => p.trim());
    const opts: any = { color: 'Default', size: 'Unknown', color_code: '#888' };

    if (parts.length >= 2) {
      if (looksLikeSize(parts[0])) { opts.size = parts[0]; opts.color = parts[1]; }
      else { opts.color = parts[0]; opts.size = parts[1]; }
    } else if (parts.length === 1) {
      opts.size = parts[0];
    }

    // Override with blueprint option data if richer
    if (Array.isArray(v.options)) {
      for (const optId of v.options) {
        const o = optionMap.get(String(optId));
        if (!o) continue;
        const isColor = o.type.includes('color') || !!o.color_code || o.name.toLowerCase().includes('color');
        if (isColor) { opts.color = o.name; if (o.color_code) opts.color_code = o.color_code; }
        else if (o.type.includes('size')) opts.size = o.name;
      }
    }

    // Resolve color code from name
    if (opts.color_code === '#888' || !opts.color_code) {
      opts.color_code = getColorCode(opts.color);
    }

    return { id: Number(v.id), title: v.title, options: opts, cost };
  });
};
