/**
 * middleware/auth.ts
 * Express middleware that validates Yerla API keys on all /api/* routes.
 *
 * Usage:
 *   Authorization: Bearer yerla_<key>
 *
 * Skipped for:
 *   - /api/external/health                    (public health check)
 *   - /api/external/openapi.json              (public API schema)
 *   - /api/external/endpoints                 (public human-readable API index)
 *   - /api/external/access-keys/bootstrap     (master-secret bootstrap)
 */

import type { Request, Response, NextFunction } from "express";
import { hasScope, validateApiKey } from "../services/apiKeyAuth.ts";
import { checkRateLimit } from "../services/apiRateLimiter.ts";
import { log } from "../services/logger.ts";

// Routes that are always public (no auth required). The OpenAPI schema and human
// index are kept public so a fresh LLM client can discover the API surface BEFORE
// the user hands it a bearer token. Every other endpoint still enforces auth +
// scope checks below.
const PUBLIC_PATHS = new Set([
  "/api/external/health",
  "/api/external/openapi.json",
  "/api/external/endpoints",
]);

// Routes only accessible with the master secret (admin bootstrap)
const MASTER_SECRET_PATHS = new Set([
  "/api/external/access-keys/bootstrap",
]);

const ADMIN_PATH_PREFIXES = [
  "/api/external/access-keys",
] as const;

function requiresAdminScope(requestPath: string) {
  return ADMIN_PATH_PREFIXES.some((prefix) => requestPath.startsWith(prefix));
}

export function apiAuthMiddleware(req: Request, res: Response, next: NextFunction) {
  const originalUrl = req.originalUrl || "";
  const requestPath = originalUrl.split("?")[0];

  // Only applies to /api/external/* routes
  // All other /api/* routes (used by the desktop UI) are NOT gated
  if (!originalUrl.startsWith("/api/external")) {
    return next();
  }

  if (req.method.toUpperCase() === "OPTIONS") {
    return next();
  }

  // Public paths
  if (PUBLIC_PATHS.has(requestPath)) {
    return next();
  }

  // Master-secret bootstrap
  if (MASTER_SECRET_PATHS.has(requestPath)) {
    const masterSecret = process.env.YERLA_API_MASTER_SECRET;
    const provided = req.headers["x-master-secret"] as string | undefined;
    if (masterSecret && provided === masterSecret) return next();
    return res.status(401).json({ error: "Invalid or missing master secret." });
  }

  // Standard Bearer token validation
  const authHeader = req.headers["authorization"] as string | undefined;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Missing Authorization header. Use: Authorization: Bearer yerla_<key>",
    });
  }

  const plaintext = authHeader.slice(7).trim();
  const validKey = validateApiKey(plaintext);

  if (!validKey) {
    log("warn", "API_AUTH", `Rejected invalid key attempt from ${req.ip} on ${originalUrl}`);
    return res.status(401).json({ error: "Invalid or revoked API key." });
  }

  // Rate limit check
  const { allowed, remaining, resetInMs } = checkRateLimit(validKey.id, validKey.rate_limit_per_min);
  res.setHeader("X-RateLimit-Limit", validKey.rate_limit_per_min);
  res.setHeader("X-RateLimit-Remaining", remaining);
  res.setHeader("X-RateLimit-Reset", Math.ceil(resetInMs / 1000));

  if (!allowed) {
    return res.status(429).json({
      error: "Rate limit exceeded.",
      retry_after_seconds: Math.ceil(resetInMs / 1000),
    });
  }

  const method = req.method.toUpperCase();
  const canRead = hasScope(validKey, "read") || hasScope(validKey, "write") || hasScope(validKey, "admin");
  const canWrite = hasScope(validKey, "write") || hasScope(validKey, "admin");

  if (requiresAdminScope(requestPath) && !hasScope(validKey, "admin")) {
    return res.status(403).json({ error: "Admin scope is required for this endpoint." });
  }

  if (["GET", "HEAD", "OPTIONS"].includes(method)) {
    if (!canRead) {
      return res.status(403).json({ error: "Read scope is required for this endpoint." });
    }
  } else if (!canWrite) {
    return res.status(403).json({ error: "Write scope is required for this endpoint." });
  }

  // Attach to request for downstream use
  (req as any).yerlaApiKey = validKey;
  next();
}
