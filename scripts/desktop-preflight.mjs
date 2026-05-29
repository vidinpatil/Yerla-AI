import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const requiredNodeMajor = 22;

function exists(targetPath) {
  return fs.existsSync(targetPath);
}

function fail(message) {
  throw new Error(`[desktop-preflight] ${message}`);
}

function run(command, args) {
  return spawnSync(command, args, {
    cwd: projectRoot,
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function inspectNode(nodeExe) {
  const result = run(nodeExe, [
    "-p",
    "JSON.stringify({version:process.version,platform:process.platform,arch:process.arch,modules:process.versions.modules})",
  ]);
  if (result.status !== 0) {
    fail(`Failed to inspect pinned Node runtime: ${result.error?.message || result.stderr || result.stdout || `exit ${result.status}`}`);
  }
  return JSON.parse(result.stdout.trim());
}

const nodeExe = path.join(projectRoot, "vendor", "node", "win-x64", "node.exe");
const tauriCli = path.join(projectRoot, "node_modules", "@tauri-apps", "cli", "tauri.js");
const cargoExe = path.join(process.env.USERPROFILE || "", ".cargo", "bin", "cargo.exe");
const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
const vswhereExe = path.join(programFilesX86, "Microsoft Visual Studio", "Installer", "vswhere.exe");
const vcvarsCandidates = [
  path.join(programFilesX86, "Microsoft Visual Studio", "2022", "BuildTools", "VC", "Auxiliary", "Build", "vcvars64.bat"),
  path.join(programFilesX86, "Microsoft Visual Studio", "2019", "BuildTools", "VC", "Auxiliary", "Build", "vcvars64.bat"),
];

if (exists(vswhereExe)) {
  const vswhere = run(vswhereExe, [
    "-products",
    "*",
    "-requires",
    "Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
    "Microsoft.VisualStudio.Component.Windows10SDK.19041",
    "-latest",
    "-property",
    "installationPath",
  ]);
  const installPath = String(vswhere.stdout || "").trim();
  if (vswhere.status === 0 && installPath) {
    vcvarsCandidates.unshift(path.join(installPath, "VC", "Auxiliary", "Build", "vcvars64.bat"));
  }
}

if (!exists(nodeExe)) fail(`Pinned Node runtime not found: ${nodeExe}`);
if (!exists(tauriCli)) fail(`Tauri CLI not found: ${tauriCli}`);
if (!exists(cargoExe)) fail(`Cargo not found: ${cargoExe}`);
if (!vcvarsCandidates.some(exists)) fail("MSVC vcvars64.bat not found. Install Visual Studio Build Tools with C++ build tools and Windows SDK.");

const nodeInfo = inspectNode(nodeExe);
const nodeMajor = Number(String(nodeInfo.version || "").replace(/^v/, "").split(".")[0] || 0);
if (nodeInfo.platform !== "win32" || nodeInfo.arch !== "x64" || nodeMajor !== requiredNodeMajor) {
  fail(`Pinned Node must be Windows x64 Node ${requiredNodeMajor}. Found ${nodeInfo.version} ${nodeInfo.platform}/${nodeInfo.arch}.`);
}

const cargoVersion = run(cargoExe, ["--version"]);
if (cargoVersion.status !== 0) {
  fail(`Cargo is present but not runnable: ${cargoVersion.stderr || cargoVersion.stdout || `exit ${cargoVersion.status}`}`);
}

console.log("[desktop-preflight] OK");
console.log(`[desktop-preflight] Node ${nodeInfo.version} ${nodeInfo.platform}/${nodeInfo.arch} modules ${nodeInfo.modules}`);
console.log(`[desktop-preflight] ${cargoVersion.stdout.trim()}`);
