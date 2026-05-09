import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const outDir = path.join(projectRoot, "server-dist");

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: [path.join(projectRoot, "server.ts")],
  outfile: path.join(outDir, "server-bundle.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  sourcemap: true,
  target: "node22",
  logLevel: "info",
});

await build({
  entryPoints: [path.join(projectRoot, "desktop", "tauri-server-launcher.ts")],
  outfile: path.join(outDir, "desktop-server.mjs"),
  bundle: false,
  platform: "node",
  format: "esm",
  sourcemap: true,
  target: "node22",
  logLevel: "info",
});
