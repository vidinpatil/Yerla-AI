import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REQUIRED_NODE_MAJOR = 22;
const TARGET_TRIPLE = "x86_64-pc-windows-msvc";
const SIDECAR_NAME = "node-runtime";
const BACKEND_RUNTIME_DEPENDENCIES = [
  "@google/genai",
  "axios",
  "better-sqlite3",
  "canvas",
  "dotenv",
  "express",
  "png-chunk-text",
  "png-chunks-encode",
  "png-chunks-extract",
  "sharp",
];

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const runtimeRoot = path.join(projectRoot, "tauri-runtime");
const binariesDir = path.join(projectRoot, "src-tauri", "binaries");
const packageJsonPath = path.join(projectRoot, "package.json");
const lockfilePath = path.join(projectRoot, "package-lock.json");

const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
const lockfile = JSON.parse(fs.readFileSync(lockfilePath, "utf8"));
const packageEntries = lockfile.packages || {};
const allowUnpinnedNode = process.env.YERLA_ALLOW_UNPINNED_NODE === "1";
const runtimeDependencies = BACKEND_RUNTIME_DEPENDENCIES.filter(
  (dependencyName) => packageJson.dependencies?.[dependencyName],
);

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function cleanDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function assertExists(targetPath, label) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`${label} not found: ${targetPath}`);
  }
}

function copyDir(sourceDir, targetDir) {
  fs.cpSync(sourceDir, targetDir, {
    recursive: true,
    force: true,
  });
}

function getNodeRuntimeCandidates() {
  return [
    process.env.YERLA_NODE_RUNTIME_EXE,
    path.join(projectRoot, "vendor", "node", "win-x64", "node.exe"),
    path.join(projectRoot, ".vendor", "node", "win-x64", "node.exe"),
    path.join(projectRoot, "tools", "node", "win-x64", "node.exe"),
    process.execPath,
  ].filter(Boolean);
}

function inspectNodeRuntime(nodeExe) {
  if (path.resolve(nodeExe) === path.resolve(process.execPath)) {
    return {
      version: process.version,
      arch: process.arch,
      platform: process.platform,
      modules: process.versions.modules,
    };
  }

  const result = spawnSync(
    nodeExe,
    [
      "-p",
      "JSON.stringify({version:process.version,arch:process.arch,platform:process.platform,modules:process.versions.modules})",
    ],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  if (result.status !== 0) {
    throw new Error(
      `Failed to inspect Node runtime at ${nodeExe}: ${
        result.error?.message || result.stderr || result.stdout || `exit ${result.status}`
      }`,
    );
  }

  return JSON.parse(result.stdout.trim());
}

function resolveNodeRuntimeExe() {
  for (const candidate of getNodeRuntimeCandidates()) {
    if (candidate && fs.existsSync(candidate)) {
      return path.resolve(candidate);
    }
  }

  throw new Error(
    "No Windows Node runtime found. Set YERLA_NODE_RUNTIME_EXE or place node.exe at vendor/node/win-x64/node.exe.",
  );
}

function validateNodeRuntime(nodeExe) {
  const info = inspectNodeRuntime(nodeExe);
  const major = Number(String(info.version || "").replace(/^v/, "").split(".")[0] || 0);

  if (info.platform !== "win32") {
    throw new Error(`Pinned runtime must be Windows, found ${info.platform} at ${nodeExe}`);
  }

  if (info.arch !== "x64") {
    throw new Error(`Pinned runtime must be x64, found ${info.arch} at ${nodeExe}`);
  }

  if (major !== REQUIRED_NODE_MAJOR) {
    if (!allowUnpinnedNode) {
      throw new Error(
        `Pinned runtime must be Node ${REQUIRED_NODE_MAJOR}. Found ${info.version} at ${nodeExe}. Set YERLA_ALLOW_UNPINNED_NODE=1 only for local structural verification.`,
      );
    }

    console.warn(
      `[tauri-runtime] WARNING: using unpinned runtime ${info.version}. This is for local verification only and is not production-safe.`,
    );
  }

  return {
    ...info,
    major,
  };
}

function ascendPackagePath(packagePath) {
  if (!packagePath) return null;

  let match = packagePath.match(/^(.*)\/node_modules\/@[^/]+\/[^/]+$/);
  if (match) return match[1];

  match = packagePath.match(/^(.*)\/node_modules\/[^/]+$/);
  if (match) return match[1];

  if (/^node_modules\/@[^/]+\/[^/]+$/.test(packagePath)) return "";
  if (/^node_modules\/[^/]+$/.test(packagePath)) return "";

  throw new Error(`Unable to ascend package-lock path: ${packagePath}`);
}

function resolveInstalledPackagePath(ownerPackagePath, dependencyName) {
  let current = ownerPackagePath;

  while (current !== null) {
    const candidate = current
      ? `${current}/node_modules/${dependencyName}`
      : `node_modules/${dependencyName}`;

    if (packageEntries[candidate]) {
      return candidate;
    }

    current = ascendPackagePath(current);
  }

  return null;
}

function collectRuntimePackagePaths() {
  const queue = runtimeDependencies.map((dependencyName) => {
    const resolvedPath = resolveInstalledPackagePath("", dependencyName);
    if (!resolvedPath) {
      throw new Error(`Unable to resolve runtime dependency ${dependencyName} from package-lock.json`);
    }
    return resolvedPath;
  });

  const seen = new Set();

  while (queue.length > 0) {
    const packagePath = queue.pop();
    if (!packagePath || seen.has(packagePath)) {
      continue;
    }

    seen.add(packagePath);

    const metadata = packageEntries[packagePath];
    if (!metadata) {
      throw new Error(`Missing package-lock metadata for ${packagePath}`);
    }

    const dependencies = {
      ...(metadata.dependencies || {}),
      ...(metadata.optionalDependencies || {}),
    };

    for (const dependencyName of Object.keys(dependencies)) {
      const resolvedPath = resolveInstalledPackagePath(packagePath, dependencyName);
      if (!resolvedPath) {
        if (metadata.optionalDependencies?.[dependencyName]) {
          continue;
        }

        throw new Error(`Unable to resolve dependency ${dependencyName} required by ${packagePath}`);
      }

      queue.push(resolvedPath);
    }
  }

  return [...seen].sort();
}

function copyRuntimeDependencies(packagePaths) {
  const copiedTopLevel = new Set();

  for (const packagePath of packagePaths) {
    const sourcePath = path.join(projectRoot, packagePath);
    if (!fs.existsSync(sourcePath)) {
      continue;
    }

    const targetPath = path.join(runtimeRoot, packagePath);
    ensureDir(path.dirname(targetPath));
    copyDir(sourcePath, targetPath);

    const topLevelMatch = packagePath.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/);
    if (topLevelMatch) {
      copiedTopLevel.add(topLevelMatch[1]);
    }
  }

  return [...copiedTopLevel].sort();
}

const distDir = path.join(projectRoot, "dist");
const serverDistDir = path.join(projectRoot, "server-dist");
assertExists(distDir, "Frontend build output");
assertExists(serverDistDir, "Bundled desktop server output");

const nodeRuntimeExe = resolveNodeRuntimeExe();
const nodeRuntimeInfo = validateNodeRuntime(nodeRuntimeExe);

cleanDir(runtimeRoot);
ensureDir(binariesDir);

copyDir(distDir, path.join(runtimeRoot, "dist"));
copyDir(serverDistDir, path.join(runtimeRoot, "server-dist"));

const copiedRuntimePackages = copyRuntimeDependencies(collectRuntimePackagePaths());

const runtimePackageJson = {
  name: packageJson.name,
  version: packageJson.version,
  private: true,
  type: packageJson.type || "module",
};
fs.writeFileSync(
  path.join(runtimeRoot, "package.json"),
  `${JSON.stringify(runtimePackageJson, null, 2)}\n`,
  "utf8",
);

const sidecarPath = path.join(binariesDir, `${SIDECAR_NAME}-${TARGET_TRIPLE}.exe`);
fs.copyFileSync(nodeRuntimeExe, sidecarPath);

const runtimeManifest = {
  createdAt: new Date().toISOString(),
  nodeRuntime: {
    source: path.relative(projectRoot, nodeRuntimeExe),
    version: nodeRuntimeInfo.version,
    arch: nodeRuntimeInfo.arch,
    platform: nodeRuntimeInfo.platform,
    modules: nodeRuntimeInfo.modules,
    pinned: nodeRuntimeInfo.major === REQUIRED_NODE_MAJOR,
  },
  backendRuntimeDependencies: runtimeDependencies,
  copiedRuntimePackages,
};

fs.writeFileSync(
  path.join(runtimeRoot, "runtime-manifest.json"),
  `${JSON.stringify(runtimeManifest, null, 2)}\n`,
  "utf8",
);

console.log(`Tauri runtime prepared in ${runtimeRoot}`);
console.log(`Node sidecar staged at ${sidecarPath}`);
console.log(`Runtime packages copied: ${copiedRuntimePackages.length}`);
