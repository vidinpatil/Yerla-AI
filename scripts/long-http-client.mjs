import http from "node:http";
import https from "node:https";

function normalizeHeaders(headers = {}) {
  if (!headers) return {};
  if (typeof Headers !== "undefined" && headers instanceof Headers) {
    return Object.fromEntries(headers.entries());
  }
  if (Array.isArray(headers)) {
    return Object.fromEntries(headers);
  }
  return { ...headers };
}

export function requestBuffer(url, init = {}, timeoutMs = 30000) {
  const target = new URL(url);
  const client = target.protocol === "https:" ? https : http;
  const body = init.body;
  const headers = normalizeHeaders(init.headers);
  const method = String(init.method || (body ? "POST" : "GET")).toUpperCase();

  return new Promise((resolve, reject) => {
    const request = client.request(target, { method, headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      response.on("end", () => {
        const status = Number(response.statusCode || 0);
        resolve({
          ok: status >= 200 && status < 300,
          status,
          headers: response.headers,
          buffer: Buffer.concat(chunks),
        });
      });
    });

    request.setTimeout(Math.max(1000, Number(timeoutMs) || 30000), () => {
      request.destroy(new Error(`Request timed out after ${Math.ceil(timeoutMs / 1000)}s`));
    });
    request.on("error", reject);
    if (body) request.write(body);
    request.end();
  });
}
