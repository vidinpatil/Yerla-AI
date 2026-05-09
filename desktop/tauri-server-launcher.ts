import path from "node:path";

type ServerHandle = {
  port: number;
  close: () => Promise<void>;
};

async function main() {
  const runtimeRoot = path.resolve(process.env.YERLA_APP_ROOT || process.cwd());
  const dataRoot = path.resolve(process.env.YERLA_DATA_DIR || runtimeRoot);

  process.env.NODE_ENV = process.env.NODE_ENV || "production";
  process.env.YERLA_APP_ROOT = runtimeRoot;
  process.env.YERLA_DATA_DIR = dataRoot;
  process.env.YERLA_TAURI = "1";

  let serverHandle: ServerHandle | null = null;
  let shuttingDown = false;

  const shutdown = async (reason: string, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;

    try {
      if (serverHandle) {
        await serverHandle.close();
      }
    } catch (error) {
      console.error(`[TAURI_SERVER] Failed to shut down after ${reason}:`, error);
      exitCode = 1;
    } finally {
      process.exit(exitCode);
    }
  };

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });

  process.on("unhandledRejection", (error) => {
    console.error("[TAURI_SERVER] Unhandled rejection:", error);
  });

  process.on("uncaughtException", (error) => {
    console.error("[TAURI_SERVER] Uncaught exception:", error);
  });

  const serverBundleUrl = new URL("./server-bundle.mjs", import.meta.url).href;
  const { startYerlaServer } = (await import(serverBundleUrl)) as {
    startYerlaServer: (options: {
      port?: number;
      host?: string;
      enableProcessHooks?: boolean;
    }) => Promise<ServerHandle>;
  };
  serverHandle = await startYerlaServer({
    port: 0,
    host: "127.0.0.1",
    enableProcessHooks: false,
  });

  console.log(`READY:${serverHandle.port}`);
}

main().catch((error) => {
  console.error("[TAURI_SERVER] FATAL:", error);
  process.exit(1);
});
