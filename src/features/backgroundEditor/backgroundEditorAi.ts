import type { BackgroundEditorAiEngine } from "./backgroundEditorTypes";

const LOCAL_BACKGROUND_REMOVAL_PROXY = "/api/background/remove-local";
const BROWSER_AI_TIMEOUT_MS = 5 * 60 * 1000;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string) {
  let timeoutId: number | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timeoutId = window.setTimeout(() => reject(new Error(message)), timeoutMs);
  });

  return Promise.race([promise, timeout]).finally(() => {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
  });
}

function getBrowserRemovalConfig(onProgress: (message: string) => void) {
  const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const configuredPublicPath = String(viteEnv?.VITE_IMGLY_BACKGROUND_REMOVAL_PUBLIC_PATH || "").trim();
  const config: Record<string, unknown> = {
    progress: (_phase: string, current: number, total: number) => {
      const percent = total > 0 ? Math.round((current / total) * 100) : 0;
      onProgress(`Loading AI model: ${percent}%`);
    },
  };

  if (configuredPublicPath) {
    config.publicPath = configuredPublicPath.endsWith("/")
      ? configuredPublicPath
      : `${configuredPublicPath}/`;
  }

  return config;
}

async function removeWithBrowserEngine(blob: Blob, onProgress: (message: string) => void) {
  onProgress("Loading in-browser AI model...");
  const library = await import("@imgly/background-removal");
  return withTimeout(
    library.removeBackground(blob, getBrowserRemovalConfig(onProgress) as any),
    BROWSER_AI_TIMEOUT_MS,
    "Browser AI background removal timed out while loading or processing the model.",
  );
}

async function removeWithLocalServer(blob: Blob) {
  const formData = new FormData();
  formData.append("file", blob, "image.png");
  const response = await fetch(LOCAL_BACKGROUND_REMOVAL_PROXY, {
    method: "POST",
    body: formData,
  });
  if (!response.ok) {
    let message = "Local background removal server failed to process the image.";
    try {
      const payload = await response.json();
      message = payload?.error || message;
    } catch {
      // Keep the generic message for non-JSON failures.
    }
    throw new Error(message);
  }
  return await response.blob();
}

export async function removeBackgroundWithEngine(
  blob: Blob,
  engine: BackgroundEditorAiEngine,
  onProgress: (message: string) => void,
) {
  if (engine === "local") {
    try {
      onProgress("Connecting to local AI server...");
      return await removeWithLocalServer(blob);
    } catch {
      onProgress("Local AI server unavailable. Falling back to Browser AI...");
    }
  }

  return await removeWithBrowserEngine(blob, onProgress);
}
