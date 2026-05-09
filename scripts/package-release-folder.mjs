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
  /^scripts[\\/].*smoke.*\.mjs$/i,
  /^scripts[\\/]debug_keyword_synthesis\.ts$/i,
  /^scripts[\\/]idea-review-harness\.mjs$/i,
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

const tauriReleaseDir = path.join(projectRoot, "src-tauri", "target", "release");
const tauriAppExe = path.join(tauriReleaseDir, "yerla_ai_tauri.exe");
const tauriSidecarExe = path.join(tauriReleaseDir, "node-runtime.exe");
const tauriRuntimeDir = path.join(tauriReleaseDir, "runtime");

if (!fs.existsSync(tauriAppExe)) {
  throw new Error(`Runnable Tauri app exe not found: ${tauriAppExe}`);
}

const portableExeName = `${folderName}.exe`;
fs.copyFileSync(tauriAppExe, path.join(targetReleaseDir, portableExeName));

if (fs.existsSync(tauriSidecarExe)) {
  fs.copyFileSync(tauriSidecarExe, path.join(targetReleaseDir, "node-runtime.exe"));
}

if (fs.existsSync(tauriRuntimeDir)) {
  fs.cpSync(tauriRuntimeDir, path.join(targetReleaseDir, "runtime"), {
    recursive: true,
    force: true,
  });
}

const installerCandidate = findLatestInstallerCandidate();
if (installerCandidate) {
  fs.copyFileSync(
    installerCandidate.fullPath,
    path.join(targetReleaseDir, `${folderName} Setup.exe`),
  );
}

console.log(`Desktop release folder ready: ${targetDir}`);
