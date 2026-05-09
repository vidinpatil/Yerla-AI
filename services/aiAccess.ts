import { db } from "./db.ts";
import { type CreateApiKeyResult, listApiKeys } from "./apiKeyAuth.ts";
import { getRuntimeBaseUrl } from "./runtimeContext.ts";

const PUBLIC_BASE_URL_SETTING_KEY = "ai_access_public_base_url";

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, "");
}

function normalizeAppBaseUrl(value: any): string | null {
  const raw = String(value || "").trim();
  if (!raw) return null;

  try {
    const parsed = new URL(raw);
    if (!["http:", "https:"].includes(parsed.protocol)) return null;

    parsed.hash = "";
    parsed.search = "";

    let pathname = trimTrailingSlash(parsed.pathname || "");
    if (pathname.endsWith("/api/external/openapi.json")) {
      pathname = pathname.slice(0, -"/api/external/openapi.json".length);
    } else if (pathname.endsWith("/api/external/endpoints")) {
      pathname = pathname.slice(0, -"/api/external/endpoints".length);
    } else if (pathname.endsWith("/api/external")) {
      pathname = pathname.slice(0, -"/api/external".length);
    }

    parsed.pathname = pathname || "/";
    return trimTrailingSlash(parsed.toString());
  } catch {
    return null;
  }
}

function getStoredPublicBaseUrl() {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(PUBLIC_BASE_URL_SETTING_KEY) as { value?: string } | undefined;
  return normalizeAppBaseUrl(row?.value);
}

export function setStoredPublicBaseUrl(value: any) {
  const normalized = normalizeAppBaseUrl(value);
  if (!normalized) {
    db.prepare("DELETE FROM settings WHERE key = ?").run(PUBLIC_BASE_URL_SETTING_KEY);
    return null;
  }

  db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(PUBLIC_BASE_URL_SETTING_KEY, normalized);
  return normalized;
}

function getLoopbackBaseUrls() {
  const runtimeBase = normalizeAppBaseUrl(getRuntimeBaseUrl()) || "http://127.0.0.1:3000";

  try {
    const runtimeUrl = new URL(runtimeBase);
    const loopbackBaseUrl = trimTrailingSlash(runtimeUrl.toString());
    const localhostUrl = new URL(loopbackBaseUrl);
    if (localhostUrl.hostname === "127.0.0.1" || localhostUrl.hostname === "[::1]") {
      localhostUrl.hostname = "localhost";
    }

    return {
      preferredBaseUrl: trimTrailingSlash(localhostUrl.toString()),
      alternateBaseUrl: loopbackBaseUrl,
    };
  } catch {
    return {
      preferredBaseUrl: "http://localhost:3000",
      alternateBaseUrl: "http://127.0.0.1:3000",
    };
  }
}

function splitConfiguredCorsOrigins() {
  return String(process.env.YERLA_API_CORS_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function buildAccessBundle(baseUrl: string, keyValue?: string) {
  const safeBaseUrl = trimTrailingSlash(baseUrl);
  const apiBaseUrl = `${safeBaseUrl}/api/external`;
  const schemaUrl = `${apiBaseUrl}/openapi.json`;
  const endpointsUrl = `${apiBaseUrl}/endpoints`;
  const authValue = keyValue ? `Bearer ${keyValue}` : "Bearer yerla_<your-key>";

  const configText = [
    `Base URL: ${safeBaseUrl}`,
    `External API Base: ${apiBaseUrl}`,
    `OpenAPI Schema: ${schemaUrl}`,
    `Endpoint Index: ${endpointsUrl}`,
    `Authorization: ${authValue}`,
  ].join("\n");

  const promptText = [
    "You can control my Yerla app directly over HTTP.",
    `Base URL: ${safeBaseUrl}`,
    `External API Base: ${apiBaseUrl}`,
    `OpenAPI Schema: ${schemaUrl}`,
    `Authorization header: ${authValue}`,
    "Read the OpenAPI schema first, then operate through /api/external/* routes.",
  ].join("\n");

  return {
    baseUrl: safeBaseUrl,
    apiBaseUrl,
    schemaUrl,
    endpointsUrl,
    authHeaderName: "Authorization",
    authHeaderValue: authValue,
    configText,
    promptText,
    configJson: {
      appName: "Yerla AI",
      baseUrl: safeBaseUrl,
      externalApiBaseUrl: apiBaseUrl,
      openApiSchemaUrl: schemaUrl,
      endpointIndexUrl: endpointsUrl,
      auth: {
        header: "Authorization",
        value: authValue,
      },
    },
  };
}

export function buildAiAccessOverview() {
  const localUrls = getLoopbackBaseUrls();
  const publicBaseUrl = getStoredPublicBaseUrl();

  const local = {
    preferred: buildAccessBundle(localUrls.preferredBaseUrl),
    alternate: buildAccessBundle(localUrls.alternateBaseUrl),
  };

  const publicAccess = publicBaseUrl ? buildAccessBundle(publicBaseUrl) : null;

  return {
    local,
    public: publicAccess,
    configuredPublicBaseUrl: publicBaseUrl,
    masterSecretConfigured: Boolean(String(process.env.YERLA_API_MASTER_SECRET || "").trim()),
    configuredCorsOrigins: splitConfiguredCorsOrigins(),
    loopbackOrigins: [
      "http://localhost:*",
      "http://127.0.0.1:*",
      "null",
    ],
    keyVisibilityNote: "Full external API keys are shown only once at creation time. Existing keys are stored as hashes and cannot be re-shown.",
    externalApiKeys: listApiKeys(),
  };
}

export function buildAiAccessPacksForKey(keyResult: CreateApiKeyResult) {
  const overview = buildAiAccessOverview();
  const local = buildAccessBundle(overview.local.preferred.baseUrl, keyResult.key);
  const publicPack = overview.public ? buildAccessBundle(overview.public.baseUrl, keyResult.key) : null;

  const combinedPrompt = [
    local.promptText,
    publicPack ? "" : "No public URL is configured yet. Use the local URL above from the same PC.",
    publicPack ? `\nPublic access:\n${publicPack.promptText}` : "",
  ].join("\n");

  return {
    local,
    public: publicPack,
    combinedPrompt,
  };
}
