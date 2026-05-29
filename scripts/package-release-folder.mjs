import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf-8"));
const version = String(packageJson.version || "").trim();

if (!version) {
  throw new Error("package.json version is required to package the desktop release folder.");
}

const folderName = process.argv[2] || `Yerla Version ${version}`;
const destinationRoot = process.argv[3] || path.join(os.homedir(), "Desktop");
const targetDir = path.join(destinationRoot, folderName);
const tauriReleaseDir = path.join(projectRoot, "src-tauri", "target", "release");
const tauriAppExe = path.join(tauriReleaseDir, "yerla_ai_tauri.exe");
const tauriSidecarExe = path.join(tauriReleaseDir, "node-runtime.exe");
const tauriRuntimeDir = path.join(tauriReleaseDir, "runtime");

const excludedNames = new Set([
  ".claude",
  ".codex",
  ".code-review-graph",
  ".git",
  ".sixth",
  ".vscode",
  "Yerla Version 1.0",
]);

const excludedPatterns = [
  /^\.tmp[-_]/i,
  /\.log$/i,
];

const excludedRelativePathPatterns = [
  /^canary_keywords_result\.json$/i,
  /^canary_scan_result\.json$/i,
  /^debug_synth_out2?\.txt$/i,
  /^(?:amazon|etsy)\d+\.result\.json$/i,
  /^(?:amz|etsy)\d+\.json$/i,
  /^scripts[\\/].*smoke.*\.mjs$/i,
  /^scripts[\\/]debug_keyword_synthesis\.ts$/i,
  /^scripts[\\/]idea-review-harness\.mjs$/i,
  /^scripts[\\/]print-(?:results|seo)\.mjs$/i,
  /^scripts[\\/]seo-loop\.mjs$/i,
  /^src-tauri[\\/]target(?:[\\/]|$)/i,
  /^src-tauri[\\/]binaries(?:[\\/]|$)/i,
  /^tauri-runtime(?:[\\/]|$)/i,
  /^vendor[\\/]node-v.*\.zip$/i,
  /^vendor[\\/]tools[\\/]rustup-init\.exe$/i,
];

function shouldSkip(name) {
  if (excludedNames.has(name)) return true;
  return excludedPatterns.some((pattern) => pattern.test(name));
}

function shouldSkipRelativePath(relativePath) {
  return excludedRelativePathPatterns.some((pattern) => pattern.test(relativePath));
}

function listExeCandidates(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(".exe"))
    .map((name) => {
      const fullPath = path.join(dir, name);
      return {
        name,
        fullPath,
        modifiedAt: fs.statSync(fullPath).mtimeMs,
      };
    });
}

function findLatestInstallerCandidate() {
  const candidateDirs = [
    path.join(projectRoot, "release"),
    path.join(projectRoot, "src-tauri", "target", "release", "bundle", "nsis"),
    path.join(projectRoot, "src-tauri", "target", "x86_64-pc-windows-msvc", "release", "bundle", "nsis"),
  ];

  const candidates = candidateDirs
    .flatMap(listExeCandidates)
    .sort((left, right) => right.modifiedAt - left.modifiedAt);

  return candidates[0] || null;
}

function assertPathExists(targetPath, label) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`${label} not found: ${targetPath}`);
  }
}

function newestMtime(targetPath) {
  if (!fs.existsSync(targetPath)) return 0;

  const stats = fs.statSync(targetPath);
  if (!stats.isDirectory()) return stats.mtimeMs;

  let newest = stats.mtimeMs;
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    const childPath = path.join(targetPath, entry.name);
    newest = Math.max(newest, newestMtime(childPath));
  }
  return newest;
}

function assertBuildFreshness({ tauriAppExe, tauriSidecarExe, tauriRuntimeDir }) {
  assertPathExists(tauriAppExe, "Runnable Tauri app exe");
  assertPathExists(tauriSidecarExe, "Tauri Node sidecar exe");
  assertPathExists(tauriRuntimeDir, "Tauri runtime directory");

  const runtimeManifestPath = path.join(tauriRuntimeDir, "runtime-manifest.json");
  const runtimeDistIndex = path.join(tauriRuntimeDir, "dist", "index.html");
  const runtimeBackendEntry = path.join(tauriRuntimeDir, "server-dist", "desktop-server.mjs");
  assertPathExists(runtimeManifestPath, "Tauri runtime manifest");
  assertPathExists(runtimeDistIndex, "Tauri frontend runtime");
  assertPathExists(runtimeBackendEntry, "Tauri backend runtime");

  const rustSourceMtime = newestMtime(path.join(projectRoot, "src-tauri", "src"));
  const runtimeSourceMtime = Math.max(
    newestMtime(path.join(projectRoot, "src")),
    newestMtime(path.join(projectRoot, "routes")),
    newestMtime(path.join(projectRoot, "services")),
    newestMtime(path.join(projectRoot, "desktop")),
    newestMtime(path.join(projectRoot, "server.ts")),
    newestMtime(path.join(projectRoot, "vite.config.ts")),
    newestMtime(path.join(projectRoot, "package.json")),
    newestMtime(path.join(projectRoot, "package-lock.json")),
    newestMtime(path.join(projectRoot, "scripts", "build-tauri-backend.mjs")),
    newestMtime(path.join(projectRoot, "scripts", "prepare-tauri-runtime.mjs")),
    newestMtime(path.join(projectRoot, "src-tauri", "tauri.conf.json")),
  );

  const exeMtime = newestMtime(tauriAppExe);
  const runtimeMtime = newestMtime(runtimeManifestPath);

  if (exeMtime + 1_000 < rustSourceMtime) {
    throw new Error("Tauri executable is older than the Rust desktop source. Run `npm run tauri:build` before packaging.");
  }

  if (runtimeMtime + 1_000 < runtimeSourceMtime) {
    throw new Error("Tauri runtime is older than the app source. Run `npm run tauri:build` before packaging.");
  }
}

assertBuildFreshness({ tauriAppExe, tauriSidecarExe, tauriRuntimeDir });

fs.rmSync(targetDir, { recursive: true, force: true });
fs.mkdirSync(targetDir, { recursive: true });

for (const entry of fs.readdirSync(projectRoot, { withFileTypes: true })) {
  if (shouldSkip(entry.name)) continue;
  if (entry.name === "release") continue;

  const sourcePath = path.join(projectRoot, entry.name);
  const targetPath = path.join(targetDir, entry.name);
  fs.cpSync(sourcePath, targetPath, {
    recursive: true,
    force: true,
    errorOnExist: false,
    filter: (src) => {
      const relativePath = path.relative(projectRoot, src);
      if (!relativePath || relativePath === "") return true;
      return !shouldSkipRelativePath(relativePath);
    },
  });
}

const targetReleaseDir = path.join(targetDir, "release");
fs.mkdirSync(targetReleaseDir, { recursive: true });

const portableExeName = `${folderName}.exe`;
fs.copyFileSync(tauriAppExe, path.join(targetReleaseDir, portableExeName));
fs.copyFileSync(tauriSidecarExe, path.join(targetReleaseDir, "node-runtime.exe"));
fs.cpSync(tauriRuntimeDir, path.join(targetReleaseDir, "runtime"), {
  recursive: true,
  force: true,
});

const installerCandidate = findLatestInstallerCandidate();
if (installerCandidate) {
  fs.copyFileSync(
    installerCandidate.fullPath,
    path.join(targetReleaseDir, `${folderName} Setup.exe`),
  );
}

console.log(`Desktop release folder ready: ${targetDir}`);
