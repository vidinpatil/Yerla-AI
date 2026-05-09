import sharp from "sharp";
import fs from "fs";
import path from "path";
import { createRequire } from 'module';
import { log } from "./logger.ts";
import { computeCanvasForAspectRatio } from "../src/constants/aspectRatios.ts";
const require = createRequire(import.meta.url);
const extract = require('png-chunks-extract');
const encode = require('png-chunks-encode');
const PNGtext = require('png-chunk-text');

/**
 * Converts RGB to CIELAB color space for perceptual color distance calculation.
 */
function rgbToLab(r: number, g: number, b: number) {
  let rL = r / 255, gL = g / 255, bL = b / 255;
  rL = rL > 0.04045 ? Math.pow((rL + 0.055) / 1.055, 2.4) : rL / 12.92;
  gL = gL > 0.04045 ? Math.pow((gL + 0.055) / 1.055, 2.4) : gL / 12.92;
  bL = bL > 0.04045 ? Math.pow((bL + 0.055) / 1.055, 2.4) : bL / 12.92;

  let x = (rL * 0.4124 + gL * 0.3576 + bL * 0.1805) * 100;
  let y = (rL * 0.2126 + gL * 0.7152 + bL * 0.0722) * 100;
  let z = (rL * 0.0193 + gL * 0.1192 + bL * 0.9505) * 100;

  x /= 95.047; y /= 100.000; z /= 108.883;

  x = x > 0.008856 ? Math.pow(x, 1 / 3) : (7.787 * x) + (16 / 116);
  y = y > 0.008856 ? Math.pow(y, 1 / 3) : (7.787 * y) + (16 / 116);
  z = z > 0.008856 ? Math.pow(z, 1 / 3) : (7.787 * z) + (16 / 116);

  return [(116 * y) - 16, 500 * (x - y), 200 * (y - z)];
}

function getLabDistance(lab1: number[], lab2: number[]) {
  return Math.sqrt(
    Math.pow(lab1[0] - lab2[0], 2) +
    Math.pow(lab1[1] - lab2[1], 2) +
    Math.pow(lab1[2] - lab2[2], 2)
  );
}

/**
 * Detects small isolated "islands" of background color (holes) and clears them.
 * This is more context-aware than global clearing because it preserves large solid areas
 * that are not connected to the edges (likely part of the design).
 */
export function clearSmallIslands(
  data: Uint8Array,
  width: number,
  height: number,
  bgColors: {r: number, g: number, b: number}[],
  tolerance: number,
  maxIslandSize: number = 250, // Max pixels for an island to be considered a "hole".
  // NOTE: kept conservative on purpose. A tighter cap protects fine design detail
  // (dots, hatching, small text accents) from being mistaken for transparent holes.
  // Callers that need more aggressive cleanup must pass an explicit value.
  protectPoints?: Set<number>
) {
  const bgLabs = bgColors.map(c => rgbToLab(c.r, c.g, c.b));
  const pixelCount = width * height;
  const processed = new Uint8Array(pixelCount); 

  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    // Skip already transparent, already processed, or PROTECTED pixels
    if (data[idx + 3] === 0 || processed[i] || (protectPoints && protectPoints.has(i))) continue;

    const currentLab = rgbToLab(data[idx], data[idx + 1], data[idx + 2]);
    
    let isBg = false;
    for (const bgLab of bgLabs) {
      if (getLabDistance(bgLab, currentLab) <= tolerance) {
        isBg = true;
        break;
      }
    }

    if (!isBg) continue;

    // Found a potential island, let's see how big it is using BFS
    const island: number[] = [];
    const queue: number[] = [i];
    processed[i] = 1;
    let head = 0;
    let isEdgeConnected = false;

    while (head < queue.length) {
      const curr = queue[head++];
      island.push(curr);

      // If we hit a very large number of pixels, it's not a small island
      if (island.length > maxIslandSize) break;

      const x = curr % width;
      const y = Math.floor(curr / width);

      if (x === 0 || x === width - 1 || y === 0 || y === height - 1) {
        isEdgeConnected = true;
      }

      const neighbors = [
        y > 0 ? curr - width : -1,
        y < height - 1 ? curr + width : -1,
        x > 0 ? curr - 1 : -1,
        x < width - 1 ? curr + 1 : -1
      ];

      for (const n of neighbors) {
        if (n !== -1 && !processed[n]) {
          const nIdx = n * 4;
          if (data[nIdx + 3] > 0) {
            const nLab = rgbToLab(data[nIdx], data[nIdx + 1], data[nIdx + 2]);
            
            let isNBg = false;
            for (const bgLab of bgLabs) {
              if (getLabDistance(bgLab, nLab) <= tolerance) {
                isNBg = true;
                break;
              }
            }

            if (isNBg) {
              processed[n] = 1;
              queue.push(n);
            }
          }
        }
      }
    }

    // If it's a small island and NOT connected to the edge (it's a hole), clear it
    if (island.length <= maxIslandSize && !isEdgeConnected) {
      for (const p of island) {
        data[p * 4 + 3] = 0;
      }
    }
  }
}

/**
 * Enhanced background removal that detects the background color (white, black, or any)
 * based on corner analysis and clears pixels connected to the edges.
 * Uses Lab color space for perceptual distance.
 */
export function clearEdgeConnectedBackground(
  data: Uint8Array,
  width: number,
  height: number,
  bgColors: {r: number, g: number, b: number}[],
  tolerance: number,
  seedPoints?: { x: number; y: number }[],
  protectPoints?: Set<number>
) {
  const bgLabs = bgColors.map(c => rgbToLab(c.r, c.g, c.b));
  const pixelCount = width * height;
  const visited = new Uint8Array(pixelCount);
  const queue = new Uint32Array(pixelCount);
  let head = 0;
  let tail = 0;

  const isBackgroundCandidate = (pixelIndex: number) => {
    const idx = pixelIndex * 4;
    const r = data[idx], g = data[idx + 1], b = data[idx + 2], a = data[idx + 3];

    if (a === 0) return false;
    
    // If this pixel is protected, it's NEVER a background candidate
    if (protectPoints && protectPoints.has(pixelIndex)) return false;

    const currentLab = rgbToLab(r, g, b);
    
    // Check against all provided background colors
    for (const bgLab of bgLabs) {
      if (getLabDistance(bgLab, currentLab) <= tolerance) return true;
    }
    return false;
  };

  const enqueuePixel = (pixelIndex: number) => {
    if (pixelIndex < 0 || pixelIndex >= pixelCount || visited[pixelIndex] || !isBackgroundCandidate(pixelIndex)) {
      return;
    }
    visited[pixelIndex] = 1;
    queue[tail++] = pixelIndex;
  };

  for (let x = 0; x < width; x++) {
    enqueuePixel(x);
    enqueuePixel((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    enqueuePixel(y * width);
    enqueuePixel(y * width + (width - 1));
  }

  if (seedPoints && seedPoints.length > 0) {
    for (const point of seedPoints) {
      const px = Math.max(0, Math.min(width - 1, Math.floor(point.x * width)));
      const py = Math.max(0, Math.min(height - 1, Math.floor(point.y * height)));
      enqueuePixel(py * width + px);
    }
  }

  // BFS to clear all connected background pixels
  while (head < tail) {
    const pixelIndex = queue[head++];
    const idx = pixelIndex * 4;
    data[idx + 3] = 0; // Make transparent

    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);

    if (x > 0) enqueuePixel(pixelIndex - 1);
    if (x < width - 1) enqueuePixel(pixelIndex + 1);
    if (y > 0) enqueuePixel(pixelIndex - width);
    if (y < height - 1) enqueuePixel(pixelIndex + width);
  }

  return data;
}

/**
 * Multi-pass edge refiner that smooths the alpha channel of pixels near the transparency boundary.
 * This helps eliminate "jaggies" and ensures a professional-grade edge.
 */
export function refineEdges(data: Uint8Array, width: number, height: number, passes: number = 2) {
  const pixelCount = width * height;
  
  for (let p = 0; p < passes; p++) {
    const nextAlpha = new Uint8Array(pixelCount);
    
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = (y * width + x) * 4;
        const currentAlpha = data[idx + 3];
        
        if (currentAlpha > 0 && currentAlpha < 255) {
          // Average alpha of 8 neighbors
          let sum = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              sum += data[((y + dy) * width + (x + dx)) * 4 + 3];
            }
          }
          nextAlpha[y * width + x] = Math.round((currentAlpha * 2 + (sum / 8) * 6) / 8);
        } else {
          nextAlpha[y * width + x] = currentAlpha;
        }
      }
    }
    
    // Apply refined alpha
    for (let i = 0; i < pixelCount; i++) {
      data[i * 4 + 3] = nextAlpha[i];
    }
  }
  
  return data;
}

/**
 * De-fringing: Recovers the original color of semi-transparent edge pixels
 * by pulling color from the nearest solid neighbor. This removes the "halo".
 */
export function deFringeEdges(data: Uint8Array, width: number, height: number) {
  const pixelCount = width * height;
  const resultData = new Uint8Array(data);

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (y * width + x) * 4;
      const a = data[idx + 3];

      // If semi-transparent, it's a fringe candidate
      if (a > 0 && a < 255) {
        // Look for the nearest solid neighbor to "steal" its color
        let bestR = data[idx], bestG = data[idx + 1], bestB = data[idx + 2];
        let foundSolid = false;

        for (let dy = -1; dy <= 1 && !foundSolid; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nIdx = ((y + dy) * width + (x + dx)) * 4;
            if (data[nIdx + 3] === 255) {
              bestR = data[nIdx];
              bestG = data[nIdx + 1];
              bestB = data[nIdx + 2];
              foundSolid = true;
              break;
            }
          }
        }

        if (foundSolid) {
          resultData[idx] = bestR;
          resultData[idx + 1] = bestG;
          resultData[idx + 2] = bestB;
        }
      }
    }
  }
  
  data.set(resultData);
  return data;
}

export function clearBrightBackgroundThreshold(data: Uint8Array, threshold: number) {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] > threshold && data[i + 1] > threshold && data[i + 2] > threshold) {
      data[i + 3] = 0;
    }
  }

  return data;
}

function clearGenerationWhiteBackground(
  data: Uint8Array,
  width: number,
  height: number,
  bgColor: { r: number; g: number; b: number },
  brightness: number,
  baseTolerance: number,
) {
  const generationTolerance = brightness > 220 ? Math.min(baseTolerance, 12) : Math.min(baseTolerance, 10);
  const targetBgColors = [{ r: bgColor.r, g: bgColor.g, b: bgColor.b }];
  if (Math.abs(bgColor.r - 255) + Math.abs(bgColor.g - 255) + Math.abs(bgColor.b - 255) > 9) {
    targetBgColors.push({ r: 255, g: 255, b: 255 });
  }

  clearEdgeConnectedBackground(data, width, height, targetBgColors, generationTolerance);
  deFringeEdges(data, width, height);
  return data;
}

export async function processImage(buffer: Buffer, options: {
  targetWidth?: number;
  targetHeight?: number;
  aspectRatio?: string;
  metadata?: any;
  exportPath?: string;
  refineMask?: string | null;
  cleanupMode?: 'legacy' | 'light' | 'precision' | 'preserve' | 'generation' | 'solid-white';
}) {
  const {
    targetWidth = 4096,
    targetHeight = 4096,
    aspectRatio = '1:1',
    metadata,
    exportPath,
    refineMask,
    // 'preserve' skips ALL background removal — used on approve so the
    // already-clean gallery image is exported faithfully (resized + metadata
    // only). Aggressive cleanup remains available via the gallery deep-clean
    // button which uses 'precision' on the pristine source. A refineMask still
    // forces precision mode because the mask explicitly requests new cleanup.
    cleanupMode = refineMask ? 'precision' : 'legacy'
  } = options;

  let finalWidth = targetWidth;
  let finalHeight = targetHeight;

  // Generic aspect-ratio sizing. Replaces the previous hardcoded if-chain
  // which only handled 4 ratios — every other supported ratio (4:5, 5:4,
  // 2:3, 3:2, 21:9 …) silently collapsed into a 4096² square, stretching
  // automation poster output and any non-square manual generation.
  // Source of truth for the supported list lives in
  // src/constants/aspectRatios.ts so server + client never drift.
  //
  // We only derive dimensions from the aspect ratio when the caller did
  // NOT pass explicit target dimensions. If a caller ever passes custom
  // targetWidth + targetHeight (no current call site does, but the option
  // is on the public type) we respect those exactly — the original
  // hardcoded chain ignored them for 4 ratios and respected them for 1:1
  // / others, which was inconsistent. This rule is consistent in both
  // directions and matches every actual call site today.
  const dimensionsExplicit = options.targetWidth !== undefined || options.targetHeight !== undefined;
  if (aspectRatio && !dimensionsExplicit) {
    const canvas = computeCanvasForAspectRatio(aspectRatio, Math.max(finalWidth, finalHeight));
    finalWidth = canvas.width;
    finalHeight = canvas.height;
  }

  const writePng = async (pngBuffer: Buffer) => {
    let outputBuffer = pngBuffer;
    if (metadata) {
      try {
        const chunks = extract(pngBuffer);
        const metadataStr = JSON.stringify(metadata);
        const encodedMetadata = Buffer.from(metadataStr).toString('base64');
        const textChunk = PNGtext.encode("design_metadata_b64", encodedMetadata);
        const iendIndex = chunks.findIndex((c: any) => c.name === 'IEND');
        if (iendIndex !== -1) chunks.splice(iendIndex, 0, textChunk);
        else chunks.push(textChunk);
        outputBuffer = Buffer.from(encode(chunks));
      } catch (metadataError) {
        log("warn", "IMAGE", `Metadata injection failed: ${metadataError instanceof Error ? metadataError.message : String(metadataError)}`);
      }
    }
    if (exportPath) {
      const exportDir = path.dirname(exportPath);
      if (exportDir && !fs.existsSync(exportDir)) {
        fs.mkdirSync(exportDir, { recursive: true });
      }
      fs.writeFileSync(exportPath, outputBuffer);
    }
    return outputBuffer;
  };

  if (cleanupMode === 'solid-white') {
    const solidWhiteBuffer = await sharp(buffer)
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .resize(finalWidth, finalHeight, {
        fit: 'contain',
        background: { r: 255, g: 255, b: 255 },
      })
      .png({
        compressionLevel: 9,
        adaptiveFiltering: true,
        palette: false,
      })
      .toBuffer();

    return writePng(solidWhiteBuffer);
  }

  const contentWidth = Math.floor(finalWidth * 0.9);
  const contentHeight = Math.floor(finalHeight * 0.9);
  const paddingX = Math.floor((finalWidth - contentWidth) / 2);
  const paddingY = Math.floor((finalHeight - contentHeight) / 2);

  const image = sharp(buffer);
  
  // ── Step 1: Detect Background Color ───────────────────────────────────────
  // Analyze image corners to find the dominant background color
  const { data: statsData, info: statsInfo } = await image
    .clone()
    .resize(100, 100)
    .raw()
    .toBuffer({ resolveWithObject: true });

  let rSum = 0, gSum = 0, bSum = 0;
  let cornerCount = 0;
  const checkSize = 4; // 4x4 area in each corner
  const channels = statsInfo.channels;
  
  for (let y = 0; y < checkSize; y++) {
    for (let x = 0; x < checkSize; x++) {
      const corners = [
        (y * statsInfo.width + x) * channels,
        (y * statsInfo.width + (statsInfo.width - 1 - x)) * channels,
        ((statsInfo.height - 1 - y) * statsInfo.width + x) * channels,
        ((statsInfo.height - 1 - y) * statsInfo.width + (statsInfo.width - 1 - x)) * channels
      ];
      for (const idx of corners) {
        rSum += statsData[idx];
        gSum += statsData[idx + 1];
        bSum += statsData[idx + 2];
        cornerCount++;
      }
    }
  }

  const bgR = Math.round(rSum / cornerCount);
  const bgG = Math.round(gSum / cornerCount);
  const bgB = Math.round(bSum / cornerCount);
  
  // Brightness check for tolerance (darker backgrounds need tighter tolerance).
  // Tolerance was historically 35/25, which in CIELAB perceptual space is wide enough
  // to also flag pale grays, soft shading and antialiased linework as background.
  // The Gemini-generated source images already have clean, near-uniform backgrounds,
  // so a tighter tolerance still removes the background fully while preserving design
  // detail (light grays, halftones, small text strokes).
  const brightness = (bgR + bgG + bgB) / 3;
  const tolerance = brightness > 200 ? 18 : 12;
  const legacyThreshold = brightness > 200 ? 244 : 228;

  // ── Step 2: Triple-Engine Precision Background Removal ──────────────────
  const processedBuffer = await image
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { data, info } = processedBuffer;
  const pixelCount = info.width * info.height;
  let transparentPixelCount = 0;
  let transparentEdgeCount = 0;
  let edgePixelCount = 0;

  for (let i = 0; i < pixelCount; i++) {
    if (data[i * 4 + 3] < 250) transparentPixelCount++;
  }
  for (let x = 0; x < info.width; x++) {
    const top = x;
    const bottom = (info.height - 1) * info.width + x;
    edgePixelCount += 2;
    if (data[top * 4 + 3] < 250) transparentEdgeCount++;
    if (data[bottom * 4 + 3] < 250) transparentEdgeCount++;
  }
  for (let y = 1; y < info.height - 1; y++) {
    const left = y * info.width;
    const right = y * info.width + (info.width - 1);
    edgePixelCount += 2;
    if (data[left * 4 + 3] < 250) transparentEdgeCount++;
    if (data[right * 4 + 3] < 250) transparentEdgeCount++;
  }

  const transparencyRatio = pixelCount > 0 ? transparentPixelCount / pixelCount : 0;
  const transparentEdgeRatio = edgePixelCount > 0 ? transparentEdgeCount / edgePixelCount : 0;
  const hasMeaningfulTransparency = transparencyRatio > 0.02 || transparentEdgeRatio > 0.1;

  // P27: warn if image already has significant transparency before precision removal
  if (cleanupMode === 'precision' && transparencyRatio > 0.40) {
    log("warn", "IMAGE", `Design flagged for precision cleanup already has ${Math.round(transparencyRatio * 100)}% transparency before background removal — verify source image.`);
  }

  if (cleanupMode === 'preserve') {
    // No background removal — caller is exporting an already-clean source
    // (e.g. the gallery image at approval time). Resize + metadata only.
  } else if (cleanupMode === 'generation') {
    // Gemini is prompted to render isolated artwork on pure white. Remove only
    // the edge-connected white field with a tight tolerance so pale interior
    // design details stay intact; approval/export still uses preserve.
    clearGenerationWhiteBackground(
      data,
      info.width,
      info.height,
      { r: bgR, g: bgG, b: bgB },
      brightness,
      tolerance,
    );
  } else if (cleanupMode === 'legacy') {
    if (brightness > 200) {
      // White/bright background — use threshold removal (fast)
      clearBrightBackgroundThreshold(data, legacyThreshold);
    } else {
      // Dark/black background — threshold won't work, use edge-connected removal
      clearEdgeConnectedBackground(data, info.width, info.height, [{ r: bgR, g: bgG, b: bgB }], tolerance);
      // Also clear any remaining small isolated dark islands.
      // maxIslandSize was previously 3000 — large enough to erase small interior design
      // elements (dots, comic detail, isolated strokes) that share the bg color.
      // 250 is roughly the size of a single small glyph stroke at 4K, so genuine
      // holes still get cleaned but real artwork is preserved.
      clearSmallIslands(data, info.width, info.height, [{ r: bgR, g: bgG, b: bgB }], tolerance, 250);
    }
  } else {
    // ── Step 2.5: Process Refine Mask ────────────────────────────────────────
    const seedPoints: { x: number; y: number }[] = [];
    const protectPoints = new Set<number>();
    const targetBgColors: {r: number, g: number, b: number}[] = [];
    const markNeighborhood = (target: Set<number>, centerX: number, centerY: number, radius: number) => {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if ((dx * dx) + (dy * dy) > radius * radius) continue;
          const x = centerX + dx;
          const y = centerY + dy;
          if (x < 0 || y < 0 || x >= info.width || y >= info.height) continue;
          target.add(y * info.width + x);
        }
      }
    };

    if (refineMask) {
      try {
        const maskBase64 = refineMask.split(',')[1];
        const maskBuffer = Buffer.from(maskBase64, 'base64');
        const { data: maskData } = await sharp(maskBuffer)
          .resize(info.width, info.height, { fit: 'fill' })
          .raw()
          .toBuffer({ resolveWithObject: true });

        for (let i = 0; i < maskData.length; i += 4) {
          const r = maskData[i];
          const g = maskData[i + 1];
          const b = maskData[i + 2];
          const a = maskData[i + 3];

          if (a > 0) {
            const pixelIndex = i / 4;
            const px = pixelIndex % info.width;
            const py = Math.floor(pixelIndex / info.width);
            if (r > 200 && g < 100 && b < 100) {
              if (((px + py) % 6) === 0) {
                seedPoints.push({ x: px / info.width, y: py / info.height });

                const imgIdx = pixelIndex * 4;
                targetBgColors.push({ r: data[imgIdx], g: data[imgIdx + 1], b: data[imgIdx + 2] });
              }
            } else if (g > 150 && r < 100 && b < 100) {
              markNeighborhood(protectPoints, px, py, 6);
            }
          }
        }
      } catch (maskError) {
        console.error("Failed to process refine mask:", maskError);
      }
    }
    
    if (targetBgColors.length === 0 && !hasMeaningfulTransparency) {
      targetBgColors.push({ r: bgR, g: bgG, b: bgB });
    }

    if (targetBgColors.length > 0) {
      clearEdgeConnectedBackground(data, info.width, info.height, targetBgColors, tolerance, seedPoints, protectPoints);

      if (cleanupMode === 'precision') {
        // Precision pass used to allow maxIslandSize=5000 (LARGER than legacy's 3000),
        // which actively destroyed interior design detail — the opposite of "precision".
        // 400 keeps tiny background specks cleared while preserving genuine artwork.
        clearSmallIslands(data, info.width, info.height, targetBgColors, tolerance * 0.9, 400, protectPoints);
        refineEdges(data, info.width, info.height, 2);
        deFringeEdges(data, info.width, info.height);
      }
    }

    if (protectPoints.size > 0) {
      for (const idx of protectPoints) {
        data[idx * 4 + 3] = 255;
      }
    }
  }

  // ── Step 3: Resize and Save ────────────────────────────────────────────────
  const finalImage = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .trim() 
    .resize(contentWidth, contentHeight, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    })
    .extend({
      top: paddingY, bottom: paddingY, left: paddingX, right: paddingX,
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    })
    .resize(finalWidth, finalHeight)
    .png({ 
      compressionLevel: 9, 
      adaptiveFiltering: true,
      palette: false 
    });

  const finalBuffer = await finalImage.toBuffer();
  return writePng(finalBuffer);
}
