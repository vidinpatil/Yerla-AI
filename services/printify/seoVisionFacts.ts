import { callTextGemini } from "../gemini.ts";
import { log } from "../logger.ts";
import { safeJsonParse } from "../utils.ts";
import { loadImageBuffer } from "./support.ts";

export type SeoVisionFacts = {
  visibleText: string;
  mainMotif: string;
  style: string;
  colors: string[];
  composition: string;
  buyerSignal: string;
  sourceModel: string;
};

type ResolveSeoVisionFactsParams = {
  designId: number;
  imageUrl?: string | null;
  imageBuffer?: Buffer | null;
  imageMimeType?: string | null;
};

const SEO_VISION_MODELS = ["gemma-4-26b-a4b-it", "gemini-2.5-flash-lite"] as const;
const DEFAULT_SEO_VISION_TIMEOUT_MS = 60000;
const MIN_SEO_VISION_TIMEOUT_MS = 15000;
const MAX_SEO_VISION_TIMEOUT_MS = 120000;
const MAX_INLINE_IMAGE_BYTES = 8 * 1024 * 1024;

function isSeoVisionEnabled() {
  const raw = String(process.env.YERLA_SEO_VISION ?? "1").trim().toLowerCase();
  return raw !== "0" && raw !== "false" && raw !== "off" && raw !== "no";
}

function getSeoVisionTimeoutMs() {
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
    sourceModel,
  };

  if (!facts.visibleText && !facts.mainMotif && !facts.style && !facts.composition && !facts.buyerSignal) {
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

function buildSeoVisionPrompt() {
  return [
    "Look at this print-on-demand artwork and return compact listing facts for SEO.",
    "Do not invent brand names, characters, copyrighted references, materials, or product features.",
    "Read only what is visibly in the image; if text is unclear, say so briefly.",
    "Return exact JSON only:",
    "{",
    '  "visible_text": "visible words, or empty string",',
    '  "main_motif": "what the artwork shows, not the product mockup",',
    '  "style": "visual style/aesthetic",',
    '  "colors": ["dominant color", "support color", "accent color"],',
    '  "composition": "layout in a short phrase",',
    '  "buyer_signal": "who this design is for or what identity/gift cue it gives"',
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

  const image = await loadSeoImage(params);
  if (!image) return null;
  if (image.buffer.length > MAX_INLINE_IMAGE_BYTES) {
    log("warn", "PRINTIFY_SEO", `SEO vision skipped image larger than ${MAX_INLINE_IMAGE_BYTES} bytes.`);
    return null;
  }

  const imageBase64 = image.buffer.toString("base64");
  const timeoutMs = getSeoVisionTimeoutMs();

  for (const model of SEO_VISION_MODELS) {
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

