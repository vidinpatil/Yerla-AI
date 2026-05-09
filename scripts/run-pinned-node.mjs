import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const REQUIRED_NODE_MAJOR = 22;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const bundledNodeExe = path.join(projectRoot, "vendor", "node", "win-x64", "node.exe");
const cargoBinDir = process.env.USERPROFILE
  ? path.join(process.env.USERPROFILE, ".cargo", "bin")
  : null;

function parseNodeMajor(version) {
  return Number(String(version || "").replace(/^v/, "").split(".")[0] || 0);
}

function resolvePinnedNodeExe() {
  if (fs.existsSync(bundledNodeExe)) {
    return bundledNodeExe;
  }

  if (parseNodeMajor(process.version) === REQUIRED_NODE_MAJOR) {
    return process.execPath;
  }

  // Cloud / non-Windows hosts (e.g. AI Studio Cloud Run) won't ship the
  // vendored Windows binary and may run a different Node major. Native
  // modules were just compiled by `npm install` against this same host
  // Node, so falling back to it keeps the ABI consistent. We only warn —
  // refusing to boot here is what produces the persistent "Please wait
  // while your application starts..." placeholder in AI Studio.
  console.warn(
    `[PinnedNode] Pinned Node ${REQUIRED_NODE_MAJOR} runtime not found ` +
    `(bundled: ${bundledNodeExe} missing, host: ${process.version}). ` +
    `Falling back to host runtime at ${process.execPath}.`,
  );
  return process.execPath;
}

function resolveEntryArg(rawArg) {
  if (!rawArg) {
    return rawArg;
  }

  if (path.isAbsolute(rawArg)) {
    return rawArg;
  }

  const candidate = path.resolve(projectRoot, rawArg);
  return fs.existsSync(candidate) ? candidate : rawArg;
}

const nodeExe = resolvePinnedNodeExe();
const [, , rawEntryArg, ...rawArgs] = process.argv;

if (!rawEntryArg) {
  throw new Error("Usage: node scripts/run-pinned-node.mjs <entry> [args...]");
}

const child = spawn(nodeExe, [resolveEntryArg(rawEntryArg), ...rawArgs], {
  cwd: projectRoot,
  stdio: "inherit",
  env: {
    ...process.env,
    PATH: [
      path.dirname(nodeExe),
      cargoBinDir,
      process.env.PATH || "",
    ].filter(Boolean).join(path.delimiter),
    YERLA_PINNED_NODE_EXE: nodeExe,
  },
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 1);
});

child.on("error", (error) => {
  console.error("[PinnedNode]", error);
  process.exit(1);
});
