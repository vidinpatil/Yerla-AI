/**
 * routes/externalApi.ts
 * Yerla AI - External API surface.
 *
 * Every internal /api/* route is mirrored here under /api/external/*
 * Auth is handled upstream by middleware/auth.ts (Bearer token).
 *
 * This router forwards requests to the same internal handlers by re-using
 * the existing route modules. Server-owned utility routes like events and
 * thumbnails are mounted in server.ts under the same /api/external prefix.
 */

import { Router, type Request, type Response } from "express";
import automationRoutes from "./automation.ts";
import ideasRoutes from "./ideas.ts";
import inspireRoutes from "./inspire.ts";
import keysRoutes from "./keys.ts";
import keywordsRoutes from "./keywords.ts";
import printifyRoutes from "./printify.ts";
import systemRoutes from "./system.ts";
import trendsRoutes from "./trends.ts";
import apiKeysRoutes from "./apiKeys.ts";

const router = Router();

const EXTERNAL_API_ENDPOINTS: Record<string, Record<string, string>> = {
  meta: {
    "GET /api/external/endpoints": "Lists all available external routes",
    "GET /api/external/openapi.json": "Machine-readable OpenAPI document",
    "GET /api/external/health": "Health check (public, no auth needed)",
    "GET /api/external/events": "Server-sent event stream for live updates",
    "GET /api/external/thumbnails": "Generate or fetch a thumbnail by source URL via the url query parameter",
    "GET /api/external/thumbnails/:filename": "Generate or fetch a thumbnail by filename",
  },
  api_keys: {
    "POST /api/external/access-keys/bootstrap": "Create first external API key (requires X-Master-Secret header)",
    "GET /api/external/access-keys": "List all external API keys",
    "POST /api/external/access-keys": "Create new external API key",
    "GET /api/external/access-keys/:id": "Get external API key details",
    "PATCH /api/external/access-keys/:id": "Update external API key label, scopes, or rate limit",
    "POST /api/external/access-keys/:id/revoke": "Revoke external API key",
    "DELETE /api/external/access-keys/:id": "Delete external API key",
  },
  automation: {
    "GET /api/external/automation/status": "Get current automation run status",
    "POST /api/external/automation/start": "Start automation run",
    "POST /api/external/automation/pause": "Pause automation",
    "POST /api/external/automation/resume": "Resume automation",
    "POST /api/external/automation/stop": "Stop automation",
    "POST /api/external/automation/abandon": "Abandon current run",
    "POST /api/external/automation/settings": "Update automation settings",
    "POST /api/external/automation/settings/aspect-ratio": "Update only the preferred aspect ratio for automation image generation",
    "POST /api/external/automation/use-selected-trends": "Feed specific trends into automation",
    "POST /api/external/automation/retry-step": "Retry a failed automation step",
    "POST /api/external/automation/retry-run": "Retry the full automation run",
  },
  trends: {
    "GET /api/external/trends": "List all researched trends",
    "POST /api/external/generate/trends": "Run trend research for a niche",
    "POST /api/external/trends": "Manually add a trend",
    "DELETE /api/external/trends/:id": "Delete a trend",
  },
  keywords: {
    "GET /api/external/keywords": "List keywords",
    "POST /api/external/generate/keywords": "Generate keywords for a trend",
    "POST /api/external/keywords": "Manually add a keyword",
  },
  designs: {
    "GET /api/external/designs": "List all designs (supports keyword_id, status, limit, offset query params)",
    "GET /api/external/designs/published": "List designs that have at least one successful Printify draft",
    "POST /api/external/generate/ideas": "Generate design ideas for a keyword",
    "POST /api/external/generate/image": "Generate design image for an idea",
    "POST /api/external/designs": "Save a design (idea + optional image fields)",
    "POST /api/external/designs/manual-upload": "Upload a user-provided design image as a new design row",
    "PATCH /api/external/designs/:id": "Update a design's editable fields",
    "DELETE /api/external/designs/:id": "Delete a design, its image file, related publish-job history, and cached SEO preview (refuses if an active publish job exists)",
    "POST /api/external/designs/:id/approve": "Approve a design for publishing (moves the image into the approved folder)",
    "POST /api/external/designs/:id/reject": "Reject a design",
    "GET /api/external/designs/:id/final-image-prompt": "Get the rendered image-generation prompt for a design",
    "POST /api/external/designs/:id/upload-image": "Replace the image for an existing design",
    "POST /api/external/designs/variant": "Generate a design variant from a parent design",
    "POST /api/external/designs/:id/safer-variant": "Generate a safer-style variant of a design",
    "POST /api/external/designs/check-trademark": "Check trademark risk on a slogan",
  },
  inspire: {
    "POST /api/external/inspire/analyze": "Analyze a competitor design image",
    "POST /api/external/inspire/generate-image": "Generate image from Inspire Lab brief",
    "POST /api/external/inspire/approve": "Approve an Inspire Lab design",
    "POST /api/external/inspire/refine-upload": "Refine an uploaded design",
  },
  printify: {
    "GET /api/external/printify/config": "Get Printify config (connected stores, masked API keys, templates)",
    "POST /api/external/printify/config": "Update Printify config — add or update a store (name, marketplace, api key, shop id)",
    "POST /api/external/printify/stores/:id/toggle": "Enable or disable a saved Printify store",
    "POST /api/external/printify/stores/:id/default": "Mark a Printify store as the default for new templates",
    "DELETE /api/external/printify/stores/:id": "Delete a saved Printify store (does not affect drafts already pushed to Printify itself)",
    "GET /api/external/printify/test": "Test Printify connection for the configured store",
    "GET /api/external/printify/blueprints": "List Printify blueprints",
    "GET /api/external/printify/blueprints/:blueprintId/providers": "List providers for blueprint",
    "GET /api/external/printify/blueprints/:blueprintId/providers/:providerId/variants": "List provider variants",
    "GET /api/external/printify/blueprints/:blueprintId/providers/:providerId/mockups": "List provider mockups",
    "GET /api/external/printify/templates": "List saved templates",
    "POST /api/external/printify/templates": "Add a template",
    "PUT /api/external/printify/templates/:id": "Update a template",
    "POST /api/external/printify/templates/:id/toggle": "Enable or disable a template",
    "DELETE /api/external/printify/templates/:id": "Delete template",
    "GET /api/external/printify/preflight/:designId": "Run preflight check before publishing",
    "GET /api/external/printify/seo-preview/:designId": "Preview SEO content",
    "GET /api/external/printify/diagnostics": "Get Printify diagnostics",
    "POST /api/external/printify/publish/:designId": "Publish design to Printify",
    "GET /api/external/printify/jobs": "List publishing jobs",
    "GET /api/external/printify/jobs/:jobId": "Get publishing job status",
    "POST /api/external/printify/jobs/:jobId/retry": "Retry a failed publishing job",
    "POST /api/external/printify/safe-mode": "Toggle Printify safe mode",
  },
  gemini_keys: {
    "GET /api/external/keys": "List Gemini API keys",
    "POST /api/external/keys": "Add Gemini API key",
    "DELETE /api/external/keys": "Remove all Gemini API keys",
    "DELETE /api/external/keys/:id": "Remove Gemini API key",
    "POST /api/external/keys/test/:id": "Test a Gemini key",
    "POST /api/external/keys/verify/:id": "Verify a Gemini key",
    "POST /api/external/keys/reset": "Reset all key quotas",
    "POST /api/external/keys/clear-invalid": "Remove all invalid Gemini keys",
  },
  system: {
    "GET /api/external/health": "Health check (status, db, quota usage today, active key count) — public, no auth needed",
    "GET /api/external/stats": "Dashboard stats: trends, keywords, designs, generated images, approved count, quota used, telemetry",
    "GET /api/external/logs": "Get recent log entries",
    "DELETE /api/external/logs": "Clear logs",
    "GET /api/external/diagnostics/gemini": "Gemini API key + model diagnostics",
    "POST /api/external/quota/increment": "Increment quota usage counter",
    "GET /api/external/backup": "Download a database backup JSON",
    "POST /api/external/restore": "Restore database from a backup payload",
    "GET /api/external/system/full-reset/preview": "Preview the impact of a full system reset (counts rows that would be cleared)",
    "POST /api/external/system/full-reset": "Run full system reset (requires confirmation phrase)",
    "POST /api/external/system/reset": "Run Power Refresh: clears trends, keywords, designs, batch + publish jobs, research cache, generated image files, thumbnail cache, and the in-memory log buffer. Preserves Gemini keys, AI access keys, Printify API key, Printify shop ID, Printify product templates, and app settings (speed/safe mode). Returns { cleared: [...], preserved: [...] }.",
    "POST /api/external/cache/media/clear": "Clear the thumbnail/media cache",
    "GET /api/external/download": "Download a generated or approved file by url query param",
  },
  settings: {
    "GET /api/external/settings/mode": "Get speed mode (free / batch / paid)",
    "POST /api/external/settings/mode": "Set speed mode",
    "GET /api/external/settings/prompt-mode": "Get image-prompt mode (full / compact)",
    "POST /api/external/settings/prompt-mode": "Set image-prompt mode",
    "GET /api/external/settings/image-model": "Get the selected Gemini image-generation model",
    "POST /api/external/settings/image-model": "Set the Gemini image-generation model",
    "GET /api/external/settings/seo-models": "Get the SEO model lists for text + vision (position 0 is the default)",
    "POST /api/external/settings/seo-models": "Update SEO model lists. Body: { text?: string[], vision?: string[] }",
    "GET /api/external/settings/ai-access": "Get AI-access overview: local origins, public base URL, master-secret status",
    "POST /api/external/settings/ai-access": "Update the public base URL for online AI access (paste a tunnel/domain)",
    "POST /api/external/settings/ai-access/keys": "Mint a new AI-access key (alias of /access-keys POST)",
    "POST /api/external/settings/ai-access/keys/:id/revoke": "Revoke an AI-access key (alias of /access-keys/:id/revoke)",
    "DELETE /api/external/settings/ai-access/keys/:id": "Delete an AI-access key (alias of /access-keys/:id)",
  },
};

function buildExternalApiIndex() {
  return {
    version: "1.2",
    base_url: "/api/external",
    auth: "Authorization: Bearer yerla_<key>",
    machine_schema: "/api/external/openapi.json",
    rate_limit: "Configurable per key (default 120 req/min). See X-RateLimit-* response headers.",
    scopes: {
      "*": "Full access",
      "read": "GET endpoints only",
      "write": "GET + POST/PUT/PATCH/DELETE",
      "admin": "Includes key management",
    },
    notes: {
      discovery: "GET /api/external/endpoints and /api/external/openapi.json are public — read these first to learn the surface area before sending authenticated requests.",
      bootstrap: "Create the first API key by POSTing to /api/external/access-keys/bootstrap with the X-Master-Secret header (master secret is shown in Settings > AI Access on first run).",
      local_vs_remote: "Local AI calls hit http://localhost:3000/api/external/* directly. Remote AI (Claude.ai, etc.) needs a public URL — set it under Settings > AI Access > Public Base URL.",
    },
    endpoints: EXTERNAL_API_ENDPOINTS,
  };
}

function buildOperationParameters(pathSignature: string) {
  const parameters: Array<Record<string, unknown>> = [];
  const pathParamRegex = /:([A-Za-z0-9_]+)/g;
  let match: RegExpExecArray | null;
  while ((match = pathParamRegex.exec(pathSignature)) !== null) {
    parameters.push({
      name: match[1],
      in: "path",
      required: true,
      schema: { type: "string" },
    });
  }

  if (pathSignature === "/api/external/thumbnails") {
    parameters.push({
      name: "url",
      in: "query",
      required: false,
      schema: { type: "string" },
      description: "Source image path such as /generated/file.png or /approved/file.png",
    });
  }

  if (pathSignature === "/api/external/download") {
    parameters.push({
      name: "url",
      in: "query",
      required: true,
      schema: { type: "string" },
      description: "Generated or approved file path to download",
    });
    parameters.push({
      name: "filename",
      in: "query",
      required: false,
      schema: { type: "string" },
      description: "Optional downloaded filename override",
    });
  }

  if (pathSignature === "/api/external/access-keys/bootstrap") {
    parameters.push({
      name: "X-Master-Secret",
      in: "header",
      required: true,
      schema: { type: "string" },
    });
  }

  return parameters;
}

function buildExternalOpenApiSpec() {
  const index = buildExternalApiIndex();
  const paths: Record<string, Record<string, unknown>> = {};

  for (const [tag, entries] of Object.entries(index.endpoints)) {
    for (const [signature, summary] of Object.entries(entries)) {
      const [method, ...pathParts] = signature.split(" ");
      const rawPath = pathParts.join(" ");
      const openApiPath = rawPath.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
      const operation: Record<string, unknown> = {
        summary,
        tags: [tag],
        responses: {
          "200": { description: "Successful response" },
        },
      };

      const parameters = buildOperationParameters(rawPath);
      if (parameters.length > 0) {
        operation.parameters = parameters;
      }

      const isPublic = rawPath === "/api/external/health" || rawPath === "/api/external/openapi.json";
      const isBootstrap = rawPath === "/api/external/access-keys/bootstrap";
      if (!isPublic && !isBootstrap) {
        operation.security = [{ bearerAuth: [] }];
      }

      if (["POST", "PUT", "PATCH"].includes(method)) {
        operation.requestBody = {
          required: false,
          content: {
            "application/json": {
              schema: {
                type: "object",
                additionalProperties: true,
              },
            },
          },
        };
      }

      if (!paths[openApiPath]) {
        paths[openApiPath] = {};
      }
      paths[openApiPath][method.toLowerCase()] = operation;
    }
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "Yerla AI External API",
      version: index.version,
      description: "Machine-readable schema for local AI clients driving Yerla through /api/external/* routes.",
    },
    servers: [
      { url: "/" },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "YERLA API key",
        },
      },
    },
    paths,
  };
}

router.get("/openapi.json", (_req: Request, res: Response) => {
  res.json(buildExternalOpenApiSpec());
});

router.get("/endpoints", (_req: Request, res: Response) => {
  res.json(buildExternalApiIndex());
});

// API key management
router.use("/", apiKeysRoutes);

// Mirror all internal route modules.
router.use("/", automationRoutes);
router.use("/", ideasRoutes);
router.use("/", inspireRoutes);
router.use("/", keysRoutes);
router.use("/", keywordsRoutes);
router.use("/", printifyRoutes);
router.use("/", systemRoutes);
router.use("/", trendsRoutes);

export default router;
