import express from "express";
import fs from "fs";
import type { Server as HttpServer } from "http";
import path from "path";
import { createHash } from "crypto";
import { pathToFileURL } from "url";
import { db, dbPath } from "./services/db.ts";
import { EventService } from "./services/eventService.ts";
import { JobQueue } from "./services/jobQueue.ts";
import { log, generateRequestId } from "./services/logger.ts";
import { appRootDir, approvedDesignsDir, distDir, uploadsDir, thumbnailsDir } from "./services/paths.ts";
import { setRuntimeBaseUrl } from "./services/runtimeContext.ts";
import { startBatchPoller } from "./services/batchPoller.ts";
import { AutomationService } from "./services/automationService.ts";
import sharp from "sharp";
import { PrintifyService } from "./services/printifyService.ts";
import { initializeDatabase } from "./services/schema.ts";
import automationRoutes from "./routes/automation.ts";
import ideasRoutes from "./routes/ideas.ts";
import inspireRoutes from "./routes/inspire.ts";
import keysRoutes from "./routes/keys.ts";
import keywordsRoutes from "./routes/keywords.ts";
import printifyRoutes from "./routes/printify.ts";
import systemRoutes from "./routes/system.ts";
import trendsRoutes from "./routes/trends.ts";
import externalApiRoutes from "./routes/externalApi.ts";
import { apiAuthMiddleware } from "./middleware/auth.ts";

let initialized = false;
let hooksRegistered = false;
let jobWorkerRegistered = false;
const THUMBNAIL_CACHE_VERSION = "v2";
const LONG_API_REQUEST_TIMEOUT_MS = 10 * 60 * 1000;

function isLoopbackOrigin(origin: string) {
  if (origin === "null") return true;
  try {
    const parsed = new URL(origin);
    const hostname = parsed.hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

function getAllowedExternalApiOrigin(origin?: string) {
  if (!origin) return null;
  const configuredOrigins = String(process.env.YERLA_API_CORS_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (configuredOrigins.includes(origin)) return origin;
  return isLoopbackOrigin(origin) ? origin : null;
}

function applyExternalApiCors(req: express.Request, res: express.Response) {
  const allowedOrigin = getAllowedExternalApiOrigin(req.headers.origin);
  if (!allowedOrigin) return;

  res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Master-Secret, Accept, Cache-Control");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD");
  res.setHeader("Access-Control-Expose-Headers", "X-Request-ID, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Content-Disposition");
}

export function buildThumbnailSourcePath(rawUrl?: string, fallbackFilename?: string) {
  const safeUrl = String(rawUrl || "").trim();
  if (safeUrl.startsWith("/generated/")) {
    const relativePath = safeUrl.replace(/^\/generated\//, "");
    const resolved = path.resolve(uploadsDir, relativePath);
    return resolved.startsWith(path.resolve(uploadsDir)) ? resolved : null;
  }

  if (safeUrl.startsWith("/approved/")) {
    const relativePath = safeUrl.replace(/^\/approved\//, "");
    const resolved = path.resolve(approvedDesignsDir, relativePath);
    return resolved.startsWith(path.resolve(approvedDesignsDir)) ? resolved : null;
  }

  const safeFilename = path.basename(String(fallbackFilename || ""));
  if (!safeFilename) return null;

  const generatedPath = path.join(uploadsDir, safeFilename);
  if (fs.existsSync(generatedPath)) return generatedPath;

  const approvedPath = path.join(approvedDesignsDir, safeFilename);
  if (fs.existsSync(approvedPath)) return approvedPath;

  return null;
}

export function buildThumbnailTargetPath(rawUrl?: string, fallbackFilename?: string) {
  const key = `${THUMBNAIL_CACHE_VERSION}:${String(rawUrl || fallbackFilename || "").trim()}`;
  const hashedName = `${createHash("sha1").update(key || "missing-thumbnail").digest("hex")}.webp`;
  return path.join(thumbnailsDir, hashedName);
}

function initializeAppState() {
  if (initialized) return;
  initialized = true;

  initializeDatabase();

  try {
    db.prepare("UPDATE api_keys SET is_verified = 1, verified_at = CURRENT_TIMESTAMP WHERE status = 'active' AND is_verified = 0 AND label != 'Default System Key'").run();
  } catch {
    // ignore if column not yet migrated
  }

  try {
    const modeRow = db.prepare("SELECT value FROM settings WHERE key = 'speed_mode'").get();
    if (!modeRow) {
      db.prepare("INSERT INTO settings (key, value) VALUES ('speed_mode', 'free')").run();
    }
  } catch {
    // ignore bootstrap failure here and let health checks surface it
  }

  const defaultKey = process.env.GEMINI_API_KEY;
  if (defaultKey?.trim() && defaultKey !== "MY_GEMINI_API_KEY") {
    try {
      const existingDefault = db.prepare("SELECT * FROM api_keys WHERE label = 'Default System Key'").get() as any;
      if (!existingDefault) {
        db.prepare("INSERT OR IGNORE INTO api_keys (key, label, key_type, is_verified, verified_at) VALUES (?, ?, 'all', 1, CURRENT_TIMESTAMP)").run(defaultKey.trim(), "Default System Key");
        console.log("[STARTUP] Default System Key inserted from environment");
      } else if (existingDefault.key !== defaultKey.trim()) {
        db.prepare("UPDATE api_keys SET key = ?, status = 'active', key_type = 'all', is_verified = 1, verified_at = CURRENT_TIMESTAMP WHERE label = 'Default System Key'").run(defaultKey.trim());
        console.log("[STARTUP] Default System Key updated (env key changed)");
      }
    } catch (error) {
      console.error("Failed to initialize default API key:", error);
    }
  } else if (defaultKey === "MY_GEMINI_API_KEY") {
    console.log("[STARTUP] Placeholder GEMINI_API_KEY detected - removing any existing placeholder system key");
    try {
      db.prepare("DELETE FROM api_keys WHERE label = 'Default System Key' AND key = 'MY_GEMINI_API_KEY'").run();
    } catch {
      // ignore placeholder cleanup failure
    }
  }
}

function validateStartupConfig() {
  const warnings: string[] = [];
  if (!process.env.GEMINI_API_KEY) warnings.push("GEMINI_API_KEY not set in environment - add keys via Settings UI");
  try {
    db.prepare("SELECT 1").get();
  } catch (error) {
    throw new Error(`Database is not accessible: ${error}`);
  }
  if (warnings.length > 0) console.warn("[STARTUP] Warnings:", warnings.join(" | "));
  else console.log("[STARTUP] Configuration OK");
}

function ensureRuntimeDirectories() {
  for (const dir of [uploadsDir, approvedDesignsDir]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function cleanupCorruptedImages() {
  try {
    const cleanupFolders = [uploadsDir, approvedDesignsDir];
    let removedCount = 0;

    for (const folder of cleanupFolders) {
      if (!fs.existsSync(folder)) continue;
      const files = fs.readdirSync(folder);
      for (const file of files) {
        const filePath = path.join(folder, file);
        const stats = fs.statSync(filePath);
        if (!stats.isFile() || !file.endsWith(".png")) continue;

        const buffer = fs.readFileSync(filePath);
        const isPng =
          buffer.length > 4 &&
          buffer[0] === 0x89 &&
          buffer[1] === 0x50 &&
          buffer[2] === 0x4e &&
          buffer[3] === 0x47;

        if (!isPng || stats.size < 5000) {
          const content = buffer.toString("utf8", 0, 1000).toLowerCase();
          if (
            content.includes("<html") ||
            content.includes("<!doctype") ||
            content.includes("<script") ||
            (content.includes("google") && content.includes("cookie")) ||
            buffer.slice(0, 3).toString("hex") === "efbfbd"
          ) {
            fs.unlinkSync(filePath);
            removedCount++;
          }
        }
      }
    }

    if (removedCount > 0) {
      log("info", "SERVER", `Startup cleanup: Removed ${removedCount} corrupted image files.`);
    }
  } catch (error) {
    console.error("Startup cleanup error:", error);
  }
}

function registerProcessHooks() {
  if (hooksRegistered) return;
  hooksRegistered = true;

  process.on("unhandledRejection", (reason: any) => {
    log("error", "PROCESS", `Unhandled Rejection: ${reason?.message || String(reason)}`);
  });
  process.on("uncaughtException", (error: Error) => {
    log("error", "PROCESS", `Uncaught Exception: ${error.message}`);
  });
  process.on("SIGTERM", () => {
    log("info", "PROCESS", "SIGTERM received - shutting down gracefully");
    process.exit(0);
  });
}

export async function startYerlaServer(options: {
  port?: number;
  host?: string;
  enableProcessHooks?: boolean;
} = {}) {
  initializeAppState();
  validateStartupConfig();
  ensureRuntimeDirectories();
  cleanupCorruptedImages();

  if (!jobWorkerRegistered) {
    JobQueue.registerWorker(PrintifyService.processPublishJob.bind(PrintifyService));
    JobQueue.resumeJobs();
    startBatchPoller();
    void AutomationService.resumeBatchAutomation();
    void AutomationService.resumeManualUploadAutomation();
    jobWorkerRegistered = true;
  }

  if (options.enableProcessHooks !== false) {
    registerProcessHooks();
  }

  const app = express();
  const requestedPort = options.port ?? parseInt(process.env.PORT || "3000", 10);
  const host = options.host || "0.0.0.0";

  const isApiRequest = (req: any) => {
    const requestPath = String(req?.originalUrl || req?.path || "");
    return requestPath.startsWith("/api/");
  };

  const sendApiError = (res: any, status: number, body: Record<string, unknown>) => {
    res.status(status);
    res.type("application/json");
    res.setHeader("Cache-Control", "no-store");
    return res.json(body);
  };

  app.use(express.json({ limit: "50mb" }));

  app.use((req: any, res, next) => {
    req.requestId = generateRequestId();
    res.setHeader("X-Request-ID", req.requestId);
    log("debug", "HTTP", `${req.method} ${req.path} [${req.requestId}]`);
    next();
  });

  app.use("/api/external", (req, res, next) => {
    applyExternalApiCors(req, res);
    if (req.method.toUpperCase() === "OPTIONS") {
      return res.status(204).end();
    }
    next();
  });

  // External API — auth-gated, fully exposes all internal functionality
  app.use("/api/external", apiAuthMiddleware);
  app.use("/api/external", externalApiRoutes);

  // Internal UI routes (no auth — accessed by the desktop app only)
  app.use("/api", systemRoutes);
  app.use("/api", automationRoutes);
  app.use("/api", keysRoutes);
  app.use("/api", trendsRoutes);
  app.use("/api", keywordsRoutes);
  app.use("/api", ideasRoutes);
  app.use("/api", printifyRoutes);
  app.use("/api", inspireRoutes);

  app.get("/api/events", (_req, res) => {
    const clientId = generateRequestId();
    EventService.addConnection(clientId, res);
  });

  const handleThumbnailRequest = async (req: express.Request, res: express.Response) => {
    const rawUrl = typeof req.query.url === "string" ? req.query.url : undefined;
    const fallbackFilename = req.params.filename;
    const sourcePath = buildThumbnailSourcePath(rawUrl, fallbackFilename);

    if (!sourcePath || !fs.existsSync(sourcePath)) {
      return res.status(404).send("Source image not found");
    }

    const targetPath = buildThumbnailTargetPath(rawUrl, fallbackFilename);

    if (fs.existsSync(targetPath)) {
      res.type("image/webp");
      return res.sendFile(targetPath);
    }

    try {
      await sharp(sourcePath)
        .resize(400, 400, {
          fit: "contain",
          position: "center",
          background: { r: 0, g: 0, b: 0, alpha: 0 },
          withoutEnlargement: true,
        })
        .webp({ quality: 80 })
        .toFile(targetPath);
      res.type("image/webp");
      return res.sendFile(targetPath);
    } catch (error) {
      console.error("Thumbnail generation error:", error);
      return res.status(500).send("Error generating thumbnail");
    }
  };

  app.get("/api/external/events", (_req, res) => {
    const clientId = generateRequestId();
    EventService.addConnection(clientId, res);
  });
  app.get("/api/external/thumbnails", handleThumbnailRequest);
  app.get("/api/external/thumbnails/:filename", handleThumbnailRequest);

  app.get("/api/thumbnails", handleThumbnailRequest);
  app.get("/api/thumbnails/:filename", handleThumbnailRequest);

  app.use("/generated", express.static(uploadsDir, {
    setHeaders: (res) => {
      res.set("Cache-Control", "no-cache, no-store, must-revalidate");
      res.set("Pragma", "no-cache");
      res.set("Expires", "0");
    }
  }), (_req, res) => {
    res.status(404).type("text/plain").send("Image not found");
  });

  app.use("/approved", express.static(approvedDesignsDir, {
    setHeaders: (res) => {
      res.set("Cache-Control", "no-cache, no-store, must-revalidate");
      res.set("Pragma", "no-cache");
      res.set("Expires", "0");
    }
  }), (_req, res) => {
    res.status(404).type("text/plain").send("Image not found");
  });

  app.all("/api/*", (req: any, res) => {
    return sendApiError(res, 404, {
      error: `API route not found: ${req.method} ${req.originalUrl}`,
      requestId: req.requestId,
    });
  });

  app.use((err: any, req: any, res: any, next: any) => {
    if (res.headersSent) {
      return next(err);
    }

    if (isApiRequest(req)) {
      const status = err?.status || err?.statusCode || (err instanceof SyntaxError ? 400 : 500);
      const errorMessage =
        err instanceof SyntaxError && /json/i.test(err.message || "")
          ? "Invalid JSON request body."
          : err?.message || "Internal Server Error";

      console.error("API Error:", err);
      return sendApiError(res, status, {
        error: errorMessage,
        requestId: req.requestId,
        details: process.env.NODE_ENV === "development" ? err?.stack : undefined,
      });
    }

    next(err);
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const server = await new Promise<HttpServer>((resolve, reject) => {
    const instance = app.listen(requestedPort, host, () => resolve(instance));
    instance.once("error", reject);
  });
  server.requestTimeout = LONG_API_REQUEST_TIMEOUT_MS;
  server.timeout = LONG_API_REQUEST_TIMEOUT_MS;
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const address = server.address();
  const resolvedPort = typeof address === "object" && address ? address.port : requestedPort;
  setRuntimeBaseUrl(`http://127.0.0.1:${resolvedPort}`);
  log("info", "SERVER", `YERLA AI server running on http://localhost:${resolvedPort}`);
  log("info", "SERVER", `Database: ${dbPath}`);
  log("info", "SERVER", `Environment: ${process.env.NODE_ENV || "development"}`);
  log("info", "SERVER", `App root: ${appRootDir}`);
  log("info", "SERVER", `Data root: ${path.dirname(path.dirname(dbPath))}`);

  return {
    app,
    server,
    port: resolvedPort,
    close: () => new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    }),
  };
}

function isDirectExecution() {
  const entryArg = process.argv[1];
  if (!entryArg) return false;
  return import.meta.url === pathToFileURL(path.resolve(entryArg)).href;
}

if (isDirectExecution()) {
  startYerlaServer().catch((error) => {
    console.error("[STARTUP] FATAL:", error);
    process.exit(1);
  });
}
