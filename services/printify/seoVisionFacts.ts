import { callTextGemini } from "../gemini.ts";
import { log } from "../logger.ts";
import { safeJsonParse } from "../utils.ts";
import { loadImageBuffer } from "./support.ts";
import { getStoredSeoVisionModels } from "../seoModels.ts";
import sharp from "sharp";

export type SeoVisionFacts = {
  visibleText: string;
  mainMotif: string;
  style: string;
  colors: string[];
  composition: string;
  buyerSignal: string;
  audience: string;
  giftRecipient: string;
  toneHook: string;
  searchPhrases: string[];
  sourceModel: string;
};

type ResolveSeoVisionFactsParams = {
  designId: number;
  imageUrl?: string | null;
  imageBuffer?: Buffer | null;
  imageMimeType?: string | null;
  timeoutMs?: number;
};

// Vision model order = priority. Position 0 is the "default" the user picked
// in the UI (or the shared shortlist if none picked yet). The rest are tried in
// order on actual failure (timeout, overload, rate-limit). Same quality gate runs
// on every attempt, so fallback never compromises output.
const DEFAULT_SEO_VISION_TIMEOUT_MS = 60000;
const MIN_SEO_VISION_TIMEOUT_MS = 15000;
const MAX_SEO_VISION_TIMEOUT_MS = 120000;
const MAX_INLINE_IMAGE_BYTES = 8 * 1024 * 1024;
const SEO_VISION_MAX_DIMENSION_STEPS = [1800, 1600, 1400, 1200, 1024, 896] as const;

function isSeoVisionEnabled() {
  const raw = String(process.env.YERLA_SEO_VISION ?? "1").trim().toLowerCase();
  return raw !== "0" && raw !== "false" && raw !== "off" && raw !== "no";
}

function getSeoVisionTimeoutMs(overrideTimeoutMs?: number) {
  const override = Number(overrideTimeoutMs);
  if (Number.isFinite(override) && override > 0) {
    return Math.max(MIN_SEO_VISION_TIMEOUT_MS, Math.min(MAX_SEO_VISION_TIMEOUT_MS, Math.round(override)));
  }
  const raw = Number(process.env.YERLA_SEO_VISION_TIMEOUT_MS);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_SEO_VISION_TIMEOUT_MS;
  return Math.max(MIN_SEO_VISION_TIMEOUT_MS, Math.min(MAX_SEO_VISION_TIMEOUT_MS, Math.round(raw)));
}

function normalizeText(value: unknown, maxLength = 180) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length <= maxLength) return text;
  const clipped = text.slice(0, maxLength);
  const lastSpace = clipped.lastIndexOf(" ");
  return (lastSpace > 24 ? clipped.slice(0, lastSpace) : clipped).trim();
}

function normalizeColorList(value: unknown) {
  const source = Array.isArray(value) ? value : String(value || "").split(/[,;|]/);
  const seen = new Set<string>();
  const colors: string[] = [];
  for (const rawColor of source) {
    const color = normalizeText(rawColor, 32).toLowerCase();
    if (!color || seen.has(color)) continue;
    seen.add(color);
    colors.push(color);
    if (colors.length >= 4) break;
  }
  return colors;
}

function normalizePhraseList(value: unknown, limit = 5) {
  const source = Array.isArray(value) ? value : String(value || "").split(/[,;|]/);
  const seen = new Set<string>();
  const phrases: string[] = [];
  for (const rawPhrase of source) {
    const phrase = normalizeText(rawPhrase, 56).toLowerCase();
    if (!phrase || seen.has(phrase)) continue;
    seen.add(phrase);
    phrases.push(phrase);
    if (phrases.length >= limit) break;
  }
  return phrases;
}

function parseSeoVisionResponse(raw: string, sourceModel: string): SeoVisionFacts | null {
  const cleaned = String(raw || "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const parsed = safeJsonParse(cleaned, null) || safeJsonParse(cleaned.match(/\{[\s\S]*\}/)?.[0] || "", null);
  if (!parsed || typeof parsed !== "object") return null;

  const facts: SeoVisionFacts = {
    visibleText: normalizeText((parsed as any).visible_text ?? (parsed as any).visibleText, 120),
    mainMotif: normalizeText((parsed as any).main_motif ?? (parsed as any).mainMotif, 180),
    style: normalizeText((parsed as any).style, 100),
    colors: normalizeColorList((parsed as any).colors),
    composition: normalizeText((parsed as any).composition, 140),
    buyerSignal: normalizeText((parsed as any).buyer_signal ?? (parsed as any).buyerSignal, 160),
    audience: normalizeText((parsed as any).audience, 120),
    giftRecipient: normalizeText((parsed as any).gift_recipient ?? (parsed as any).giftRecipient, 120),
    toneHook: normalizeText((parsed as any).tone_hook ?? (parsed as any).toneHook, 120),
    searchPhrases: normalizePhraseList((parsed as any).search_phrases ?? (parsed as any).searchPhrases),
    sourceModel,
  };

  if (
    !facts.visibleText &&
    !facts.mainMotif &&
    !facts.style &&
    !facts.composition &&
    !facts.buyerSignal &&
    !facts.audience &&
    !facts.giftRecipient &&
    !facts.toneHook &&
    facts.searchPhrases.length === 0
  ) {
    return null;
  }

  return facts;
}

async function loadSeoImage(params: ResolveSeoVisionFactsParams): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (params.imageBuffer && params.imageBuffer.length > 0) {
    return {
      buffer: params.imageBuffer,
      mimeType: params.imageMimeType || "image/png",
    };
  }

  const imageUrl = String(params.imageUrl || "").trim();
  if (!imageUrl) return null;

  if (/^https?:\/\//i.test(imageUrl)) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(imageUrl, { signal: controller.signal });
      if (!response.ok) return null;
      const arrayBuffer = await response.arrayBuffer();
      return {
        buffer: Buffer.from(arrayBuffer),
        mimeType: response.headers.get("content-type") || "image/png",
      };
    } catch (error: any) {
      log("warn", "PRINTIFY_SEO", `SEO vision could not fetch remote image: ${String(error?.message || error)}`);
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  const loaded = loadImageBuffer(imageUrl, params.designId);
  if (!loaded.imageBuffer || loaded.imageBuffer.length === 0) return null;
  const lowerName = loaded.fileName.toLowerCase();
  const mimeType = lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg") ? "image/jpeg" : "image/png";
  return { buffer: loaded.imageBuffer, mimeType };
}

async function shrinkSeoImageForVision(
  buffer: Buffer,
  mimeType: string,
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  try {
    const pipeline = sharp(buffer, { animated: false, limitInputPixels: false }).rotate();
    const metadata = await pipeline.metadata();
    const hasAlpha = Boolean(metadata.hasAlpha) || String(mimeType).toLowerCase() === "image/png";

    for (const maxDimension of SEO_VISION_MAX_DIMENSION_STEPS) {
      let candidate = pipeline.resize({
        width: maxDimension,
        height: maxDimension,
        fit: "inside",
        withoutEnlargement: true,
      });

      if (hasAlpha) {
        const pngBuffer = await candidate.png({
          compressionLevel: 9,
          adaptiveFiltering: true,
          effort: 10,
          palette: true,
        }).toBuffer();
        if (pngBuffer.length <= MAX_INLINE_IMAGE_BYTES) {
          return { buffer: pngBuffer, mimeType: "image/png" };
        }

        const webpBuffer = await candidate.webp({
          quality: 90,
          effort: 6,
          alphaQuality: 95,
        }).toBuffer();
        if (webpBuffer.length <= MAX_INLINE_IMAGE_BYTES) {
          return { buffer: webpBuffer, mimeType: "image/webp" };
        }
      } else {
        const jpegBuffer = await candidate.jpeg({
          quality: 88,
          mozjpeg: true,
          chromaSubsampling: "4:4:4",
        }).toBuffer();
        if (jpegBuffer.length <= MAX_INLINE_IMAGE_BYTES) {
          return { buffer: jpegBuffer, mimeType: "image/jpeg" };
        }
      }
    }
  } catch (error: any) {
    log("warn", "PRINTIFY_SEO", `SEO vision image preprocessing failed: ${String(error?.message || error)}`);
  }

  return null;
}

function buildSeoVisionPrompt() {
  return [
    "Look at this print-on-demand artwork and return compact listing facts for SEO.",
    "Do not invent brand names, characters, copyrighted references, materials, or product features.",
    "Read only what is visibly in the image; if text is unclear, say so briefly.",
    "visible_text should be the readable slogan or message exactly as shown.",
    "main_motif should be a short merch-search description of the scene or subject in 3-8 words, not a full sentence.",
    "buyer_signal should be a short buyer/search phrase in 2-6 words that sounds like a real search angle, not a vague audience label.",
    "audience should describe the likely shopper or wearer in 2-5 words.",
    "gift_recipient should only be filled when the image clearly suggests a giftable recipient phrase; otherwise return an empty string.",
    "tone_hook should be a short phrase for the humor or emotional hook, not a sentence.",
    "search_phrases should be 3-5 short shopper search phrases pulled only from what is visible in the artwork.",
    "Prefer concrete buyer queries like 'funny skunk aromatherapy shirt', 'retired librarian humor mug', 'cottagecore tea party graphic tee', or 'essential oil joke shirt'.",
    "Do not return vague buckets like 'enthusiasts', 'lovers', 'gift idea', 'unique apparel', or generic scene inventory as search phrases.",
    "Return exact JSON only:",
    "{",
    '  "visible_text": "visible words, or empty string",',
    '  "main_motif": "short scene/motif phrase, not the product mockup",',
    '  "style": "visual style/aesthetic",',
    '  "colors": ["dominant color", "support color", "accent color"],',
    '  "composition": "layout in a short phrase",',
    '  "buyer_signal": "short buyer/search phrase, not a sentence",',
    '  "audience": "likely wearer/shopper phrase",',
    '  "gift_recipient": "gift recipient phrase or empty string",',
    '  "tone_hook": "humor or emotional hook phrase",',
    '  "search_phrases": ["search phrase 1", "search phrase 2", "search phrase 3"]',
    "}",
  ].join("\n");
}

async function askSeoVisionModel(model: string, imageBase64: string, mimeType: string, timeoutMs: number) {
  return callTextGemini(async (ai) => {
    const response = await ai.models.generateContent({
      model,
      contents: [{
        role: "user",
        parts: [
          { inlineData: { mimeType, data: imageBase64 } },
          { text: buildSeoVisionPrompt() },
        ],
      }],
      config: {
        responseMimeType: "application/json",
        httpOptions: { timeout: timeoutMs },
        abortSignal: AbortSignal.timeout(timeoutMs),
      },
    });
    return String(response?.text || "");
  }, 0, { timeoutMs });
}

export async function resolveSeoVisionFacts(params: ResolveSeoVisionFactsParams): Promise<SeoVisionFacts | null> {
  if (!isSeoVisionEnabled()) return null;

  let image = await loadSeoImage(params);
  if (!image) return null;
  if (image.buffer.length > MAX_INLINE_IMAGE_BYTES) {
    const reduced = await shrinkSeoImageForVision(image.buffer, image.mimeType);
    if (!reduced) {
      log("warn", "PRINTIFY_SEO", `SEO vision skipped image larger than ${MAX_INLINE_IMAGE_BYTES} bytes.`);
      return null;
    }
    log("info", "PRINTIFY_SEO", `SEO vision reduced oversized image from ${image.buffer.length} to ${reduced.buffer.length} bytes.`);
    image = reduced;
  }

  const imageBase64 = image.buffer.toString("base64");
  const timeoutMs = getSeoVisionTimeoutMs(params.timeoutMs);

  const visionModels = getStoredSeoVisionModels();
  for (const model of visionModels) {
    try {
      const raw = await askSeoVisionModel(model, imageBase64, image.mimeType, timeoutMs);
      const parsed = parseSeoVisionResponse(raw, model);
      if (parsed) return parsed;
      log("warn", "PRINTIFY_SEO", `SEO vision response from ${model} was not usable.`);
    } catch (error: any) {
      log("warn", "PRINTIFY_SEO", `SEO vision ${model} failed: ${String(error?.message || error)}`);
    }
  }

  return null;
}
