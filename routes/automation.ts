import { Router } from "express";
import { AutomationService } from "../services/automationService.ts";

const router = Router();

router.get("/automation/status", (_req, res) => {
  res.json(AutomationService.getStatus());
});

router.post("/automation/settings", (req, res) => {
  try {
    const settings = AutomationService.saveSettings(req.body || {});
    res.json({ success: true, settings });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Light-weight endpoint that updates ONLY the aspect-ratio field on the
// persisted automation settings. Used by the generation-page picker so a
// quick ratio toggle doesn't have to re-send the entire settings object
// (and risk overwriting other in-flight edits in the automation panel).
router.post("/automation/settings/aspect-ratio", (req, res) => {
  try {
    const settings = AutomationService.updateImageAspectRatio(req.body?.imageAspectRatio);
    res.json({ success: true, settings });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

router.post("/automation/use-selected-trends", (req, res) => {
  try {
    const payload = AutomationService.armSelectedTrends(req.body || {});
    res.json({ success: true, ...payload });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

router.post("/automation/start", async (_req, res) => {
  try {
    const status = await AutomationService.start();
    res.json({ success: true, ...status });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

router.post("/automation/pause", (_req, res) => {
  try {
    const status = AutomationService.pause();
    res.json({ success: true, ...status });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

router.post("/automation/resume", async (_req, res) => {
  try {
    const status = await AutomationService.resume();
    res.json({ success: true, ...status });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

router.post("/automation/retry-step", async (_req, res) => {
  try {
    const status = await AutomationService.retryStep();
    res.json({ success: true, ...status });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

router.post("/automation/retry-run", async (_req, res) => {
  try {
    const status = await AutomationService.retryRun();
    res.json({ success: true, ...status });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

router.post("/automation/abandon", (_req, res) => {
  try {
    const status = AutomationService.abandon();
    res.json({ success: true, ...status });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

router.post("/automation/stop", (_req, res) => {
  try {
    const status = AutomationService.stop();
    res.json({ success: true, ...status });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

export default router;
