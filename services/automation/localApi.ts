import { getRuntimeBaseUrl } from "../runtimeContext.ts";
import http from "node:http";
import https from "node:https";

const DEFAULT_LOCAL_API_TIMEOUT_MS = 300000;

function parseJson(responseText: string) {
  try {
    return JSON.parse(responseText);
  } catch {
    return null;
  }
}

function normalizeHeaders(headers?: HeadersInit) {
  if (!headers) return {} as Record<string, string>;
  if (headers instanceof Headers) {
    return Object.fromEntries(headers.entries());
  }
  if (Array.isArray(headers)) {
    return Object.fromEntries(headers.map(([key, value]) => [key, String(value)]));
  }
  return Object.fromEntries(Object.entries(headers).map(([key, value]) => [key, String(value)]));
}

function requestLocalText(url: string, init: RequestInit = {}, timeoutMs = DEFAULT_LOCAL_API_TIMEOUT_MS): Promise<{
  ok: boolean;
  status: number;
  text: string;
}> {
  const target = new URL(url);
  const client = target.protocol === "https:" ? https : http;
  const body = typeof init.body === "string" || Buffer.isBuffer(init.body) ? init.body : undefined;
  const headers = normalizeHeaders(init.headers);
  const method = String(init.method || (body ? "POST" : "GET")).toUpperCase();

  return new Promise((resolve, reject) => {
    const request = client.request(target, { method, headers }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      response.on("end", () => {
        const status = Number(response.statusCode || 0);
        resolve({
          ok: status >= 200 && status < 300,
          status,
          text: Buffer.concat(chunks).toString("utf8"),
        });
      });
    });

    request.setTimeout(Math.max(1000, Number(timeoutMs) || DEFAULT_LOCAL_API_TIMEOUT_MS), () => {
      request.destroy(new Error(`Local API request timed out after ${Math.ceil(timeoutMs / 1000)}s`));
    });
    request.on("error", reject);
    if (body) request.write(body);
    request.end();
  });
}

export async function callLocalJson(route: string, init: RequestInit = {}, timeoutMs = DEFAULT_LOCAL_API_TIMEOUT_MS) {
  const baseUrl = getRuntimeBaseUrl();
  if (!baseUrl) throw new Error("Automation runtime URL is not ready.");
  const response = await requestLocalText(`${baseUrl}${route}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...normalizeHeaders(init.headers),
    },
  }, timeoutMs);
  const data = parseJson(response.text);
  if (!response.ok) {
    throw new Error(String(data?.error || data?.message || `Request failed: ${response.status}`));
  }
  return data;
}
