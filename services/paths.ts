import fs from "fs";
import path from "path";

const resolvedAppRoot = path.resolve(process.env.YERLA_APP_ROOT || process.cwd());
const resolvedDataRoot = path.resolve(process.env.YERLA_DATA_DIR || process.cwd());

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export const appRootDir = resolvedAppRoot;
export const dataRootDir = ensureDir(resolvedDataRoot);
export const dataDir = ensureDir(path.join(dataRootDir, "data"));
export const uploadsDir = ensureDir(path.join(dataRootDir, "generated"));
export const thumbnailsDir = ensureDir(path.join(uploadsDir, "thumbnails"));
export const generatedDesignsDir = ensureDir(path.join(dataRootDir, "generated_designs"));
export const approvedDesignsDir = ensureDir(path.join(generatedDesignsDir, "approved"));
export const distDir = path.join(appRootDir, "dist");

export function resolveDataPath(...segments: string[]) {
  return path.join(dataRootDir, ...segments);
}
