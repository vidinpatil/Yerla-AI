import { GoogleGenAI } from "@google/genai";
import { callTextGemini } from "../services/gemini.ts";
import { safeJsonParse } from "../services/utils.ts";

export const GEMINI_KEY_TEST_MODEL = "gemini-2.5-flash-lite";
export const PLACEHOLDER_GEMINI_KEY = "MY_GEMINI_API_KEY";

export type GeminiKeyCheckResult =
  | { ok: true }
  | { ok: false; reason: "invalid" | "network" | "rate_limited" | "unknown"; message: string };

export type GeminiKeyCheckFailure = Extract<GeminiKeyCheckResult, { ok: false }>;

export function isPlaceholderGeminiKey(value: unknown) {
  return String(value || "").trim() === PLACEHOLDER_GEMINI_KEY;
}

export function classifyGeminiKeyErrorMessage(message: unknown): GeminiKeyCheckFailure["reason"] {
  const lower = String(message || "").toLowerCase();

  if (
    lower.includes("api key not valid") ||
    lower.includes("api_key_invalid") ||
    lower.includes("invalid_argument") ||
    lower.includes("permission_denied") ||
    lower.includes("access token") ||
    lower.includes("unauthorized") ||
    lower.includes("forbidden")
  ) {
    return "invalid";
  }

  if (
    lower.includes("429") ||
    lower.includes("quota") ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit")
  ) {
    return "rate_limited";
  }

  if (
    lower.includes("econnrefused") ||
    lower.includes("enotfound") ||
    lower.includes("fetch failed") ||
    lower.includes("name resolution") ||
    lower.includes("socket") ||
    lower.includes("network") ||
    lower.includes("timed out")
  ) {
    return "network";
  }

  return "unknown";
}

export async function runGeminiKeyCheck(apiKey: string): Promise<GeminiKeyCheckResult> {
  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });

  try {
    await ai.models.generateContent({
      model: GEMINI_KEY_TEST_MODEL,
      contents: "ping",
      config: { maxOutputTokens: 1 },
    });
    return { ok: true };
  } catch (error: any) {
    const message = String(error?.message || "");
    return { ok: false, reason: classifyGeminiKeyErrorMessage(message), message };
  }
}

export async function checkTrademark(text: string) {
  try {
    const prompt = `You are a strict trademark and copyright compliance officer for a Print-on-Demand business.
Your task is to analyze the following design idea/slogan for potential trademark or copyright violations.

DESIGN IDEA: "${text}"

STRICT AUDIT CRITERIA:
1. DIRECT BRANDS: Any mention of existing companies (e.g., Nike, Disney, Apple, Starbucks).
2. ENTERTAINMENT IP: Character names, movie titles, game titles, book titles (e.g., Mickey Mouse, Iron Man, Hogwarts, Pikachu).
3. SLOGANS & PHRASES: Famous catchphrases (e.g., "Just Do It", "I'm Lovin' It", "May the Force be with you").
4. EVENTS: Specific event names (e.g., Super Bowl, Olympics, Coachella).
5. CELEBRITIES: Names, nicknames, or specific likeness references.
6. MUSIC: Band names, song titles, specific lyrics.
7. HIDDEN REFERENCES: Subtle puns or references that clearly point to a protected IP.

Return ONLY valid JSON with the following structure:
{
  "risk_level": "High" | "Low",
  "reason": "Detailed legal-style explanation of the risk or why it is safe",
  "suggestions": ["Alternative safe idea 1 (completely generic)", "Alternative safe idea 2 (completely generic)"]
}

Be permissive. Only flag CLEAR, OBVIOUS real IP - not vague resemblances. Generic lifestyle phrases, emotions, and niche descriptions are ALWAYS Low risk.`;

    const response = await callTextGemini(async (ai) => {
      const result = await ai.models.generateContent({
        model: GEMINI_KEY_TEST_MODEL,
        contents: prompt,
        config: { responseMimeType: "application/json", maxOutputTokens: 512 },
      });
      return result.text;
    });

    return safeJsonParse(response, { risk_level: "Low", reason: "Could not analyze - defaulting to safe" });
  } catch {
    return { risk_level: "Low", reason: "Check unavailable - defaulting to safe", suggestions: [] };
  }
}
