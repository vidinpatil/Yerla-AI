import fs from "fs";
import { callTextGemini } from "../gemini.ts";
import { log } from "../logger.ts";
import type { ImageQualityReview, ImageQualityState } from "./imageQuality.ts";

// ── LLM Vision "soft second opinion" gate ──────────────────────────────
//
// Hybrid quality gate: pixel heuristics (services/design/imageQuality.ts)
// run first as the cheap fast filter; this LLM gate is only consulted as a
// tie-breaker when the pixel verdict is non-`ready`. The LLM reads the
// actual image and decides whether the pixel verdict was right or whether
// the image is genuinely fine and the heuristics false-flagged it (common
// on minimalist / vintage / typographic styles where low fill ratios are
// stylistically correct).
//
// Design properties this module guarantees:
//
//   - **Non-blocking by default.** Any timeout, parse error, quota error,
//     or unexpected response shape falls back to the pixel verdict
//     unchanged. The gate can NEVER make the system fail to produce an
//     image; it only ever upgrades or confirms an existing verdict.
//
//   - **Read-only on the image file.** It loads the PNG buffer for inline
//     transmission to Gemini, never writes to disk.
//
//   - **Cheap.** Uses gemini-2.5-flash-lite (highest free-tier RPD) and
//     only fires when the pixel gate already flagged the image —
//     ~15-25% of generations, not 100%.
//
//   - **Disable-able instantly via env flag.** Set
//     YERLA_IMAGE_VISION_GATE=0 to revert to pixel-only behaviour without
//     a code change or restart-from-scratch — the flag is read on every
//     call so a `pm2 restart` (or even just an env reload) flips it off.
//
//   - **Idempotent on already-`ready` verdicts.** The caller decides when
//     to consult the gate (via `shouldConsultVisionGate`); this module
//     never modifies a `ready` verdict.

export type VisionGateVerdict = "ready" | "weak" | "broken";

type VisionGateResult = {
  verdict: VisionGateVerdict;
  reason: string;
  raw: string;
};

const VISION_GATE_MODEL = "gemini-2.5-flash-lite";

const DEFAULT_VISION_GATE_TIMEOUT_MS = 60000;
const MIN_VISION_GATE_TIMEOUT_MS = 15000;
const MAX_VISION_GATE_TIMEOUT_MS = 120000;

// Read on every call so the operator can flip behaviour without a redeploy.
// Defaults ON. Set YERLA_IMAGE_VISION_GATE=0 (or "false" / "off") to
// disable instantly.
function isVisionGateEnabled(): boolean {
  const raw = String(process.env.YERLA_IMAGE_VISION_GATE ?? "1").trim().toLowerCase();
  return raw !== "0" && raw !== "false" && raw !== "off" && raw !== "no";
}

// Keep this separate from callTextGemini's 150s guard. The outer timeout
// includes callTextGemini's normal text throttle delay, so 12s was too
// tight in practice. Default to 60s, with an env override for operators
// who want a stricter or more patient gate.
function getVisionGateTimeoutMs(): number {
  const raw = Number(process.env.YERLA_IMAGE_VISION_GATE_TIMEOUT_MS);
  if (!Number.isFinite(raw)) return DEFAULT_VISION_GATE_TIMEOUT_MS;
  return Math.max(
    MIN_VISION_GATE_TIMEOUT_MS,
    Math.min(MAX_VISION_GATE_TIMEOUT_MS, Math.round(raw)),
  );
}

// The pixel gate already flagged the image as either weak_review or
// broken; if it's ready, we never call this gate (saves quota on the
// ~75-85% of clean designs).
export function shouldConsultVisionGate(review: ImageQualityReview | null | undefined): boolean {
  if (!review) return false;
  if (!isVisionGateEnabled()) return false;
  return review.state === "weak_review" || review.state === "broken";
}

function buildVisionGatePrompt(params: {
  productType: string;
  style: string;
  slogan: string;
  pixelState: ImageQualityState;
  pixelReasons: string[];
}): string {
  const reasonLine = params.pixelReasons.length > 0
    ? `Pixel-heuristic flags: ${params.pixelReasons.slice(0, 3).join("; ")}`
    : "Pixel-heuristic flags: (no specific reasons recorded)";
  const sloganHint = params.slogan
    ? `Expected slogan in the design: "${params.slogan}".`
    : "No specific slogan was required.";
  // The prompt is deliberately small + asks for a strict JSON shape so
  // parsing is robust. We tell the model exactly what each verdict means
  // in MERCH terms — a low fill ratio on a clean minimalist tee is fine,
  // garbled letters are not.
  return [
    "You are a print-on-demand merch quality reviewer. Look at the attached image.",
    `Product: ${params.productType}. Style direction: ${params.style || "unspecified"}.`,
    sloganHint,
    `Automated heuristics flagged this image as "${params.pixelState}".`,
    reasonLine,
    "",
    "Decide independently from the heuristics whether this image is genuinely shippable as merch artwork:",
    "- 'ready' = clean artwork, slogan readable, no garbled letters, screen-print or merch-appropriate finish, no AI gloss / faux 3D. Minimalist or airy designs are fine if they look intentional.",
    "- 'weak'  = looks slightly off (dim, faint, awkward layout, mid-tone heavy) but the slogan is still readable and a buyer would still consider it.",
    "- 'broken' = unusable: garbled / misspelled letters, fully blank, looks like a product mockup / mannequin / shirt photo, severe AI gloss, missing the subject entirely.",
    "",
    "Respond with EXACT JSON only, no extra text: {\"verdict\":\"ready|weak|broken\",\"reason\":\"<one short sentence>\"}",
  ].join("\n");
}

function extractFirstJsonObject(raw: string): string | null {
  const source = String(raw || "");
  const start = source.indexOf("{");
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === "\\") {
        escaped = true;
        continue;
      }
      if (char === "\"") {
        inString = false;
      }
      continue;
    }

    if (char === "\"") {
      inString = true;
      continue;
    }

    if (char === "{") {
      depth += 1;
      continue;
    }

    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return source.slice(start, index + 1);
      }
    }
  }

  return null;
}

function parseVerdict(raw: string): VisionGateResult | null {
  if (!raw) return null;
  // Gemini sometimes wraps JSON in ```json fences; strip those defensively.
  const stripped = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  let parsed: any;
  try {
    parsed = JSON.parse(stripped);
  } catch {
    const jsonBlock = extractFirstJsonObject(stripped);
    if (!jsonBlock) return null;
    try {
      parsed = JSON.parse(jsonBlock);
    } catch {
      return null;
    }
  }
  const rawVerdict = String(parsed?.verdict || "").trim().toLowerCase();
  const verdict: VisionGateVerdict | null =
    rawVerdict === "ready" ? "ready" :
    rawVerdict === "weak" || rawVerdict === "weak_review" ? "weak" :
    rawVerdict === "broken" ? "broken" :
    null;
  if (!verdict) return null;
  const reason = String(parsed?.reason || "").trim().slice(0, 240);
  return { verdict, reason, raw: stripped };
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

// Asks Gemini Flash-Lite to look at the image and return its own verdict.
// Returns null when the gate is disabled, the image cannot be read, the
// model errored, the response was malformed, or the call timed out — every
// failure path means "no vision opinion, keep the pixel verdict as-is".
export async function consultVisionGate(params: {
  imagePath: string;
  productType: string;
  style: string;
  slogan: string;
  pixelReview: ImageQualityReview;
}): Promise<VisionGateResult | null> {
  if (!isVisionGateEnabled()) return null;
  if (!params.imagePath) return null;

  let imageBase64: string;
  try {
    const buffer = await fs.promises.readFile(params.imagePath);
    if (!buffer || buffer.length === 0) return null;
    imageBase64 = buffer.toString("base64");
  } catch (error: any) {
    log("warn", "VISION_GATE", `Could not read image for vision review: ${String(error?.message || error)}`);
    return null;
  }

  const prompt = buildVisionGatePrompt({
    productType: params.productType,
    style: params.style,
    slogan: params.slogan,
    pixelState: params.pixelReview.state,
    pixelReasons: params.pixelReview.reasons,
  });

  try {
    const timeoutMs = getVisionGateTimeoutMs();
    // callTextGemini is typed as Promise<any>; explicit generic on
    // withTimeout keeps the value typed as string for parseVerdict.
    const responseText = await withTimeout<string>(
      callTextGemini(async (ai) => {
        const result = await ai.models.generateContent({
          model: VISION_GATE_MODEL,
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType: "image/png",
                    data: imageBase64,
                  },
                },
                { text: prompt },
              ],
            },
          ],
          config: {
            responseMimeType: "application/json",
            httpOptions: { timeout: timeoutMs },
            abortSignal: AbortSignal.timeout(timeoutMs),
          },
        });
        return String(result?.text || "");
      }) as Promise<string>,
      timeoutMs,
      "vision gate",
    );

    const parsed = parseVerdict(responseText);
    if (!parsed) {
      log("warn", "VISION_GATE", `Could not parse vision-gate response: ${String(responseText || "").slice(0, 160)}`);
      return null;
    }
    return parsed;
  } catch (error: any) {
    // Any error (timeout, quota, network, key invalid) → silently fall
    // back to the pixel verdict. The pixel gate's reasons are still in
    // place; the user just doesn't get the LLM rescue this time.
    log("warn", "VISION_GATE", `Vision gate call failed, falling back to pixel verdict: ${String(error?.message || error)}`);
    return null;
  }
}

// Consumes a pixel review + (optional) vision verdict and decides the
// final review the rest of the pipeline should treat as authoritative.
// Pure function — no side effects, easy to unit-test.
//
// Rules:
//   - No vision verdict (gate disabled, errored, parse-failed) → return
//     the pixel review unchanged. Zero behaviour change vs today.
//   - Vision says 'ready' → upgrade to 'ready', score boosted to a
//     just-passing 0.7 (above the 0.67 ready cutoff in imageQuality.ts),
//     reasons annotated so the operator can see the LLM rescued it.
//   - Vision says 'weak' or 'broken' → keep the pixel review unchanged
//     (both votes agree the design is weak; the existing repair flow
//     still gets to fire). Annotate reasons so the operator sees both
//     verdicts agreed.
export function applyVisionVerdict(
  pixelReview: ImageQualityReview,
  visionResult: VisionGateResult | null,
): ImageQualityReview {
  if (!visionResult) return pixelReview;

  if (visionResult.verdict === "ready" && pixelReview.state !== "ready") {
    const annotation = visionResult.reason
      ? `LLM vision rescue: ${visionResult.reason}`
      : "LLM vision rescue: image judged shippable on visual inspection.";
    return {
      ...pixelReview,
      state: "ready",
      // Promote the score above the ready cutoff (0.67 in
      // imageQuality.ts) but only marginally — we want the operator to
      // still see this was a rescued-not-pristine result if they ever
      // sort by score.
      overallScore: Math.max(pixelReview.overallScore, 0.7),
      reasons: [annotation, ...pixelReview.reasons].slice(0, 5),
    };
  }

  // Vision agreed (or downgraded). Keep the pixel review's score + state
  // exactly so existing thresholds (auto-publish skip, repair retry
  // logic) stay intact. Just annotate that both votes concurred.
  const concurAnnotation = `LLM vision concurred: ${visionResult.verdict}${visionResult.reason ? ` — ${visionResult.reason}` : ""}`;
  return {
    ...pixelReview,
    reasons: [concurAnnotation, ...pixelReview.reasons].slice(0, 5),
  };
}
