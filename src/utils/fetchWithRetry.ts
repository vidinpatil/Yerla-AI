const HTML_RESPONSE_PREFIX = /^\s*(<!doctype html|<html|<head|<body)/i;
const AI_STUDIO_BOOT_MARKER = /starting server/i;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 15000;
const DEFAULT_FETCH_RETRY_DELAY_MS = 1000;
const BOOT_RETRY_DELAY_MS = 1500;
const BOOT_RETRY_TOTAL_BUDGET_MS = 20000;
const inflightGetRequests = new Map<string, Promise<Response>>();
const rateLimitedUntil = new Map<string, number>();

class ApiRateLimitError extends Error {
  retryAfterMs: number;

  constructor(message: string, retryAfterMs: number) {
    super(message);
    this.name = "ApiRateLimitError";
    this.retryAfterMs = retryAfterMs;
  }
}

class ApiBootingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiBootingError";
  }
}

function isApiRequest(url: string): boolean {
  return url.startsWith("/api/");
}

function getRequestMethod(options: RequestInit): string {
  return String(options.method || "GET").toUpperCase();
}

function getInflightKey(url: string, options: RequestInit): string | null {
  return getRequestMethod(options) === "GET" ? `${getRequestMethod(options)}:${url}` : null;
}

function withApiHeaders(url: string, options: RequestInit): RequestInit {
  if (!isApiRequest(url)) return options;

  const headers = new Headers(options.headers);
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json, text/plain;q=0.9, */*;q=0.8");
  }

  return { ...options, headers };
}

function formatPreview(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length > 160 ? `${normalized.slice(0, 157)}...` : normalized;
}

function getRetryAfterMs(response: Response): number {
  const retryAfterHeader = response.headers.get("retry-after");
  if (retryAfterHeader) {
    const numeric = Number(retryAfterHeader);
    if (Number.isFinite(numeric) && numeric > 0) {
      return numeric * 1000;
    }

    const dateValue = Date.parse(retryAfterHeader);
    if (Number.isFinite(dateValue)) {
      return Math.max(1000, dateValue - Date.now());
    }
  }

  return DEFAULT_RATE_LIMIT_COOLDOWN_MS;
}

async function inspectApiResponse(url: string, response: Response): Promise<Response> {
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  let preview = "";

  try {
    preview = formatPreview(await response.clone().text());
  } catch {
    preview = "";
  }

  const looksHtml = contentType.includes("text/html") || HTML_RESPONSE_PREFIX.test(preview);
  if (looksHtml) {
    const message = `API returned HTML instead of JSON for ${url} (status ${response.status}). ${preview || "This usually means a missing API route or a server-side crash."}`;
    if (response.status === 429 || /rate exceeded/i.test(preview)) {
      throw new ApiRateLimitError(message, getRetryAfterMs(response));
    }
    // AI Studio serves a temporary "Starting Server..." HTML placeholder while
    // the backend container boots. Retry only that exact placeholder path so
    // local crashes and real HTML errors still fail fast.
    if (isApiRequest(url) && AI_STUDIO_BOOT_MARKER.test(preview)) {
      throw new ApiBootingError(message);
    }
    throw new Error(message);
  }

  const apiResponse = response as Response & { json: () => Promise<unknown> };
  apiResponse.json = async () => {
    const bodyText = await response.text();
    if (!bodyText.trim()) return null;

    try {
      return JSON.parse(bodyText);
    } catch {
      const bodyPreview = formatPreview(bodyText);
      throw new Error(
        `API returned invalid JSON for ${url} (status ${response.status}). ${bodyPreview || "The response body was empty or unreadable."}`
      );
    }
  };

  return response;
}

export async function fetchWithRetry(url: string, options: RequestInit = {}, retries = 3, delay = DEFAULT_FETCH_RETRY_DELAY_MS): Promise<Response> {
  const requestOptions = withApiHeaders(url, options);
  const inflightKey = getInflightKey(url, requestOptions);
  const activeCooldownUntil = rateLimitedUntil.get(url) || 0;

  if (activeCooldownUntil > Date.now()) {
    const waitMs = activeCooldownUntil - Date.now();
    throw new ApiRateLimitError(
      `API request for ${url} is cooling down after rate limiting. Retry in ${Math.ceil(waitMs / 1000)}s.`,
      waitMs,
    );
  }

  if (inflightKey && inflightGetRequests.has(inflightKey)) {
    return inflightGetRequests.get(inflightKey)!.then((response) => response.clone());
  }

  const runRequest = async (): Promise<Response> => {
    let lastResponse: Response | null = null;
    let lastError: unknown = null;
    let bootWaitStartedAt = 0;

    for (let i = 0; i < retries; i++) {
      try {
        const rawResponse = await fetch(url, requestOptions);
        const response = isApiRequest(url) ? await inspectApiResponse(url, rawResponse) : rawResponse;

        if (response.ok) return response;

        // Don't retry on 4xx errors except 429.
        if (response.status >= 400 && response.status < 500 && response.status !== 429) {
          return response;
        }

        if (response.status === 429) {
          const cooldownMs = getRetryAfterMs(response);
          rateLimitedUntil.set(url, Date.now() + cooldownMs);
        }

        lastResponse = response;
        lastError = new Error(`Fetch failed for ${url} (attempt ${i + 1}/${retries}): ${response.status} ${response.statusText}`);
      } catch (error) {
        lastError = error;
        if (error instanceof ApiRateLimitError) {
          rateLimitedUntil.set(url, Date.now() + error.retryAfterMs);
        }
        if (error instanceof ApiBootingError) {
          if (bootWaitStartedAt === 0) bootWaitStartedAt = Date.now();
          if (Date.now() - bootWaitStartedAt < BOOT_RETRY_TOTAL_BUDGET_MS) {
            await new Promise((resolve) => setTimeout(resolve, BOOT_RETRY_DELAY_MS));
            i--;
            continue;
          }
        }
        if (i === retries - 1) break;
      }

      if (i < retries - 1) {
        const cooldownUntil = rateLimitedUntil.get(url) || 0;
        const cooldownDelay = cooldownUntil > Date.now() ? cooldownUntil - Date.now() : 0;
        await new Promise((resolve) => setTimeout(resolve, Math.max(delay * Math.pow(2, i), cooldownDelay)));
      }
    }

    if (lastResponse) return lastResponse;
    throw lastError instanceof Error ? lastError : new Error(`Fetch failed for ${url}`);
  };

  if (!inflightKey) {
    return runRequest();
  }

  const sharedRequest = runRequest()
    .then((response) => response.clone())
    .finally(() => {
      inflightGetRequests.delete(inflightKey);
    });

  inflightGetRequests.set(inflightKey, sharedRequest);
  return sharedRequest.then((response) => response.clone());
}
