/**
 * routes/apiKeys.ts
 * External API key management endpoints.
 * Mounted at /api/external/access-keys
 *
 * POST   /api/external/access-keys/bootstrap  - create first key (master secret required)
 * GET    /api/external/access-keys            - list all keys [auth required]
 * POST   /api/external/access-keys            - create new key [auth required]
 * GET    /api/external/access-keys/:id        - get key details [auth required]
 * PATCH  /api/external/access-keys/:id        - update label/scopes [auth required]
 * DELETE /api/external/access-keys/:id        - delete key [auth required]
 * POST   /api/external/access-keys/:id/revoke - revoke key [auth required]
 */

import { Router } from "express";
import {
  createApiKey,
  listApiKeys,
  getApiKeyById,
  revokeApiKey,
  deleteApiKey,
  updateApiKey,
} from "../services/apiKeyAuth.ts";

const router = Router();

// Bootstrap: create the first external API key using the master secret.
router.post("/access-keys/bootstrap", (req: any, res) => {
  const masterSecret = process.env.YERLA_API_MASTER_SECRET;
  if (!masterSecret) {
    return res.status(503).json({ error: "YERLA_API_MASTER_SECRET is not configured on this server." });
  }
  const provided = req.headers["x-master-secret"] as string | undefined;
  if (provided !== masterSecret) {
    return res.status(401).json({ error: "Invalid master secret." });
  }

  const label = String(req.body?.label || "Bootstrap Admin Key").trim();
  const scopes = String(req.body?.scopes || "*").trim();
  const rate = Number(req.body?.rate_limit_per_min) || 120;

  const result = createApiKey({ label, scopes, rate_limit_per_min: rate });
  return res.status(201).json({
    message: "API key created. Store the key - it will not be shown again.",
    ...result,
  });
});

router.get("/access-keys", (_req: any, res) => {
  const keys = listApiKeys();
  return res.json({ keys });
});

router.post("/access-keys", (req: any, res) => {
  const label = String(req.body?.label || "").trim();
  if (!label) return res.status(400).json({ error: "label is required." });

  const scopes = String(req.body?.scopes || "*").trim();
  const rate = Number(req.body?.rate_limit_per_min) || 120;

  const result = createApiKey({ label, scopes, rate_limit_per_min: rate });
  return res.status(201).json({
    message: "API key created. Store the key - it will not be shown again.",
    ...result,
  });
});

router.get("/access-keys/:id", (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "Invalid id." });
  const key = getApiKeyById(id);
  if (!key) return res.status(404).json({ error: "Key not found." });
  return res.json(key);
});

router.patch("/access-keys/:id", (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "Invalid id." });
  const ok = updateApiKey(id, {
    label: req.body?.label,
    scopes: req.body?.scopes,
    is_active: req.body?.is_active,
    rate_limit_per_min: req.body?.rate_limit_per_min,
  });
  if (!ok) return res.status(404).json({ error: "Key not found." });
  return res.json({ success: true, key: getApiKeyById(id) });
});

router.post("/access-keys/:id/revoke", (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "Invalid id." });
  const ok = revokeApiKey(id);
  if (!ok) return res.status(404).json({ error: "Key not found." });
  return res.json({ success: true, message: `Key ${id} revoked.` });
});

router.delete("/access-keys/:id", (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "Invalid id." });
  const ok = deleteApiKey(id);
  if (!ok) return res.status(404).json({ error: "Key not found." });
  return res.json({ success: true, message: `Key ${id} deleted.` });
});

export default router;
