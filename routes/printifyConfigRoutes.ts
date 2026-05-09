import type { Router } from "express";
import { db } from "../services/db.ts";
import { PrintifyService } from "../services/printifyService.ts";
import { log } from "../services/logger.ts";
import { emitDataUpdate } from "../services/dataEvents.ts";
import {
  buildConfigResponse,
  getDefaultStoreId,
  loadStores,
} from "./printifySupport.ts";

export function registerPrintifyConfigRoutes(router: Router) {
  router.get("/printify/config", async (_req, res) => {
    try {
      const config = await buildConfigResponse();
      res.json(config);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post("/printify/config", async (req, res) => {
    try {
      const storeId = Number(req.body?.id || 0);
      const existingStore = storeId > 0 ? PrintifyService.getStoreById(storeId) : null;
      const nextName = String(req.body?.name || existingStore?.name || "").trim() || `Store ${Date.now()}`;
      const nextMarketplace = String(req.body?.marketplace || existingStore?.marketplace || "generic").trim().toLowerCase() || "generic";
      const nextApiKey = String(req.body?.apiKey || existingStore?.api_key || "").trim();
      const nextShopId = String(req.body?.shopId || existingStore?.shop_id || "").trim();
      const nextIsActive = req.body?.isActive !== false;
      const nextIsDefault = req.body?.isDefault === true || (!existingStore && loadStores().length === 0);

      if (!nextApiKey) {
        return res.status(400).json({ connected: false, connectionError: "Printify API key is required." });
      }
      if (!nextShopId) {
        return res.status(400).json({ connected: false, connectionError: "Printify Shop ID is required." });
      }

      const status = await PrintifyService.validateConnection(nextApiKey, nextShopId);
      if (!status.connected) {
        log("warn", "PRINTIFY", "Connection attempt failed", {
          shopId: nextShopId,
          error: status.connectionError || "unknown",
          authFailureCode: status.authFailureCode || "",
          failureStage: status.failureStage || "",
        });
        emitDataUpdate({ printify: true, reason: "printify_config_connection_failed" });
        return res.status(400).json({
          connected: false,
          keyValid: Boolean(status.keyValid),
          shopId: nextShopId,
          shopName: status.shopName || "",
          connectionError: status.connectionError || "Failed to connect this Printify store.",
          authFailureCode: status.authFailureCode || "",
          authFailureHint: status.authFailureHint || "",
          failureStage: status.failureStage || "",
          accessibleShops: Array.isArray(status.accessibleShops) ? status.accessibleShops : [],
          tokenInfo: status.tokenInfo || null,
        });
      }

      if (existingStore) {
        db.prepare(`
          UPDATE printify_stores
          SET name = ?, api_key = ?, shop_id = ?, shop_name = ?, marketplace = ?, is_active = ?, is_default = ?,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(
          nextName,
          nextApiKey,
          nextShopId,
          status.shopName || existingStore.shop_name || "",
          nextMarketplace,
          nextIsActive ? 1 : 0,
          nextIsDefault ? 1 : 0,
          existingStore.id,
        );
      } else {
        db.prepare(`
          INSERT INTO printify_stores (name, api_key, shop_id, shop_name, marketplace, is_active, is_default, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        `).run(
          nextName,
          nextApiKey,
          nextShopId,
          status.shopName || "",
          nextMarketplace,
          nextIsActive ? 1 : 0,
          nextIsDefault ? 1 : 0,
        );
      }

      if (nextIsDefault) {
        const savedStoreId = existingStore?.id || Number((db.prepare("SELECT last_insert_rowid() as id").get() as any)?.id || 0);
        if (savedStoreId > 0) {
          db.prepare("UPDATE printify_stores SET is_default = CASE WHEN id = ? THEN 1 ELSE 0 END, updated_at = CURRENT_TIMESTAMP").run(savedStoreId);
        }
      }

      const config = await buildConfigResponse();

      log("info", "PRINTIFY", `Connected store ${nextName} to Printify shop ${status.shopName || nextShopId}`);
      emitDataUpdate({ printify: true, reason: "printify_config_saved" });
      res.json(config);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post("/printify/stores/:id/toggle", (req, res) => {
    try {
      const storeId = Number(req.params.id);
      db.prepare(`
        UPDATE printify_stores
        SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(storeId);
      emitDataUpdate({ printify: true, reason: "printify_store_toggled" });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post("/printify/stores/:id/default", (req, res) => {
    try {
      const storeId = Number(req.params.id);
      db.prepare(`
        UPDATE printify_stores
        SET is_default = CASE WHEN id = ? THEN 1 ELSE 0 END,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(storeId);
      emitDataUpdate({ printify: true, reason: "printify_store_default_changed" });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete("/printify/stores/:id", (req, res) => {
    try {
      const storeId = Number(req.params.id);
      const templateCount = (db.prepare("SELECT COUNT(*) as c FROM printify_templates WHERE store_id = ?").get(storeId) as any)?.c || 0;
      if (templateCount > 0) {
        return res.status(400).json({ error: "Delete or move this store's templates before removing the store." });
      }
      db.prepare("DELETE FROM printify_stores WHERE id = ?").run(storeId);
      const nextDefaultId = getDefaultStoreId();
      if (!nextDefaultId) {
        const fallbackStore = PrintifyService.getDefaultStore();
        if (fallbackStore) {
          db.prepare("UPDATE printify_stores SET is_default = CASE WHEN id = ? THEN 1 ELSE 0 END, updated_at = CURRENT_TIMESTAMP").run(fallbackStore.id);
        }
      }
      emitDataUpdate({ printify: true, reason: "printify_store_deleted" });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post("/printify/safe-mode", (req, res) => {
    try {
      const enabled = req.body?.enabled !== false;
      db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('printify_safe_mode', ?)").run(enabled ? "1" : "0");
      log("info", "PRINTIFY", `Safe publish mode ${enabled ? "enabled" : "disabled"}`);
      emitDataUpdate({ printify: true, reason: "printify_safe_mode_changed" });
      res.json({ success: true, enabled });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get("/printify/test", async (_req, res) => {
    try {
      const storeId = Number((_req.query as any)?.storeId || 0) || null;
      const store = PrintifyService.getStoreById(storeId);
      const apiKey = String(store?.api_key || "").trim();
      const shopId = String(store?.shop_id || "").trim();
      const status = await PrintifyService.validateConnection(apiKey, shopId);

      if (!status.connected) {
        return res.status(400).json({
          success: false,
          connected: false,
          shopId,
          shopName: status.shopName || "",
          connectionError: status.connectionError || "Printify connection test failed.",
          authFailureCode: status.authFailureCode || "",
          authFailureHint: status.authFailureHint || "",
          failureStage: status.failureStage || "",
          accessibleShops: Array.isArray(status.accessibleShops) ? status.accessibleShops : [],
          tokenInfo: status.tokenInfo || null,
        });
      }

      res.json({
        success: true,
        connected: true,
        storeId: store?.id || null,
        storeName: store?.name || "",
        shopId,
        shopName: status.shopName || "",
        accessibleShops: Array.isArray(status.accessibleShops) ? status.accessibleShops : [],
        tokenInfo: status.tokenInfo || null,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get("/printify/diagnostics", async (req, res) => {
    try {
      const preferredBlueprintId = Number(req.query.blueprintId || 12);
      const preferredProviderId = Number(req.query.providerId || 39);
      const storeId = Number(req.query.storeId || 0) || null;
      const diagnostics = await PrintifyService.runDiagnostics(preferredBlueprintId, preferredProviderId, storeId);
      log("info", "DIAGNOSTICS", "Printify diagnostics refreshed", {
        connected: diagnostics.printify.connected,
        shop: diagnostics.printify.shopName || diagnostics.printify.shopId,
        blueprintCount: diagnostics.printify.blueprintCount,
        providerCount: diagnostics.printify.providerCount,
      });
      res.json(diagnostics);
    } catch (err: any) {
      log("error", "DIAGNOSTICS", "Printify diagnostics failed", err.message);
      res.status(500).json({ error: err.message });
    }
  });
}
