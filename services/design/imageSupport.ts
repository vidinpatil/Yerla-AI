import fs from "fs";
import path from "path";
import sharp from "sharp";
import { log } from "../logger.ts";
import { approvedDesignsDir, uploadsDir } from "../paths.ts";

function getImageSignature(buffer: Buffer) {
  return buffer.slice(0, 4).toString("hex");
}

function isPngBuffer(buffer: Buffer) {
  return buffer.length > 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
}

export async function normalizeGeneratedImageToPng(buffer: Buffer, sourceLabel = "Generated image") {
  if (!buffer || buffer.length === 0) {
    throw new Error(`${sourceLabel} returned empty image data`);
  }
  if (isPngBuffer(buffer)) {
    return buffer;
  }

  try {
    const metadata = await sharp(buffer).metadata();
    if (!metadata.format) {
      throw new Error("unknown image format");
    }
    const pngBuffer = await sharp(buffer)
      .png({
        compressionLevel: 9,
        adaptiveFiltering: true,
        palette: false,
      })
      .toBuffer();
    log("info", "IMAGE", `${sourceLabel} returned ${metadata.format.toUpperCase()} data; converted to PNG`);
    return pngBuffer;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log("error", "IMAGE", `${sourceLabel} returned unsupported image data (${getImageSignature(buffer)}): ${message}`);
    throw new Error(`${sourceLabel} returned data that is not a supported image file`);
  }
}

export function loadImageBufferFromUrl(imageUrl: string): Buffer | null {
  if (!imageUrl) return null;

  if (imageUrl.startsWith("data:")) {
    const base64Data = imageUrl.split("base64,")[1] || imageUrl.replace(/^data:image\/\w+;base64,/, "");
    return base64Data ? Buffer.from(base64Data, "base64") : null;
  }

  if (imageUrl.startsWith("/generated/")) {
    const filePath = path.join(uploadsDir, imageUrl.replace("/generated/", ""));
    return fs.existsSync(filePath) ? fs.readFileSync(filePath) : null;
  }

  if (imageUrl.startsWith("/approved/")) {
    const filePath = path.join(approvedDesignsDir, imageUrl.replace("/approved/", ""));
    return fs.existsSync(filePath) ? fs.readFileSync(filePath) : null;
  }

  return null;
}

// Resolves the on-disk path for the unprocessed Gemini PNG that sits next to
// a processed image. Returns null for data: URLs or unsupported prefixes.
export function resolveOriginalImagePath(imageUrl: string): string | null {
  if (!imageUrl || imageUrl.startsWith("data:")) return null;

  const toOriginalName = (fileName: string) => {
    const ext = path.extname(fileName);
    const base = ext ? fileName.slice(0, -ext.length) : fileName;
    if (base.endsWith("_original")) return fileName;
    return `${base}_original${ext || ".png"}`;
  };

  if (imageUrl.startsWith("/generated/")) {
    return path.join(uploadsDir, toOriginalName(imageUrl.replace("/generated/", "")));
  }
  if (imageUrl.startsWith("/approved/")) {
    return path.join(approvedDesignsDir, toOriginalName(imageUrl.replace("/approved/", "")));
  }
  return null;
}

// Returns the raw, unprocessed Gemini PNG buffer if a sibling *_original.png
// is on disk. Returns null when the design predates original-preservation or
// when the original was lost.
export function loadOriginalImageBufferFromUrl(imageUrl: string): Buffer | null {
  const originalPath = resolveOriginalImagePath(imageUrl);
  if (!originalPath) return null;
  if (!fs.existsSync(originalPath)) return null;
  try {
    const buffer = fs.readFileSync(originalPath);
    return buffer.length > 0 ? buffer : null;
  } catch {
    return null;
  }
}

// Saves the raw Gemini PNG to a sibling *_original.png so the export path
// and the Yerla Background Removal Tool can re-process from the pristine source
// instead of compounding damage on an already-processed file. Failures are
// non-fatal — they only disable the original-recovery path for that design.
export function saveOriginalImageNextTo(processedFilePath: string, rawBuffer: Buffer): string | null {
  if (!processedFilePath || !rawBuffer || rawBuffer.length === 0) return null;
  try {
    const dir = path.dirname(processedFilePath);
    const ext = path.extname(processedFilePath) || ".png";
    const base = path.basename(processedFilePath, ext);
    if (base.endsWith("_original")) return processedFilePath;
    const originalPath = path.join(dir, `${base}_original${ext}`);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(originalPath, rawBuffer);
    return originalPath;
  } catch {
    return null;
  }
}

// Deletes the *_original.png companion file. Used by removeFileIfExists call
// sites so a discarded retry attempt does not leak originals onto disk.
export function removeOriginalImageNextTo(processedFilePath: string): void {
  if (!processedFilePath) return;
  try {
    const ext = path.extname(processedFilePath) || ".png";
    const base = path.basename(processedFilePath, ext);
    if (base.endsWith("_original")) return;
    const dir = path.dirname(processedFilePath);
    const originalPath = path.join(dir, `${base}_original${ext}`);
    if (fs.existsSync(originalPath)) fs.unlinkSync(originalPath);
  } catch {
    // best-effort cleanup
  }
}
