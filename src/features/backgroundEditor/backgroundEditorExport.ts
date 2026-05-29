export type ExportResolution = "Original" | "1080p" | "2K" | "4K";

export function resolveExportScale(width: number, height: number, resolution: ExportResolution) {
  const maxDim = Math.max(width, height, 1);
  if (resolution === "1080p") return Math.max(1, 1920 / maxDim);
  if (resolution === "2K") return Math.max(1, 2560 / maxDim);
  if (resolution === "4K") return Math.max(1, 3840 / maxDim);
  return 1;
}

export function buildUpscaledPngDataUrl(
  sourceCanvas: HTMLCanvasElement,
  resolution: ExportResolution,
  enhanceExport: boolean,
) {
  const exportScale = resolveExportScale(sourceCanvas.width, sourceCanvas.height, resolution);
  const targetWidth = Math.floor(sourceCanvas.width * exportScale);
  const targetHeight = Math.floor(sourceCanvas.height * exportScale);

  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = targetWidth;
  exportCanvas.height = targetHeight;
  const ctx = exportCanvas.getContext("2d");

  if (!ctx) {
    return sourceCanvas.toDataURL("image/png", 1);
  }

  if (exportScale > 1 && enhanceExport) {
    let tempCanvas = sourceCanvas;
    let tempWidth = sourceCanvas.width;
    let tempHeight = sourceCanvas.height;

    while (tempWidth < targetWidth || tempHeight < targetHeight) {
      const nextWidth = Math.min(targetWidth, Math.floor(tempWidth * 1.5));
      const nextHeight = Math.min(targetHeight, Math.floor(tempHeight * 1.5));
      const stepCanvas = document.createElement("canvas");
      stepCanvas.width = nextWidth;
      stepCanvas.height = nextHeight;
      const stepCtx = stepCanvas.getContext("2d");
      if (!stepCtx) break;
      stepCtx.imageSmoothingEnabled = true;
      stepCtx.imageSmoothingQuality = "high";
      stepCtx.drawImage(tempCanvas, 0, 0, nextWidth, nextHeight);
      tempCanvas = stepCanvas;
      tempWidth = nextWidth;
      tempHeight = nextHeight;
    }

    ctx.drawImage(tempCanvas, 0, 0);
  } else {
    if (exportScale > 1) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
    }
    ctx.drawImage(sourceCanvas, 0, 0, targetWidth, targetHeight);
  }

  if (enhanceExport) {
    const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
    const data = imageData.data;
    const output = new Uint8ClampedArray(data.length);
    const amount = 1.8;

    for (let y = 0; y < targetHeight; y += 1) {
      for (let x = 0; x < targetWidth; x += 1) {
        const index = (y * targetWidth + x) * 4;
        if (x === 0 || x === targetWidth - 1 || y === 0 || y === targetHeight - 1) {
          output[index] = data[index];
          output[index + 1] = data[index + 1];
          output[index + 2] = data[index + 2];
          output[index + 3] = data[index + 3];
          continue;
        }

        const up = ((y - 1) * targetWidth + x) * 4;
        const down = ((y + 1) * targetWidth + x) * 4;
        const left = (y * targetWidth + (x - 1)) * 4;
        const right = (y * targetWidth + (x + 1)) * 4;
        const ul = ((y - 1) * targetWidth + (x - 1)) * 4;
        const ur = ((y - 1) * targetWidth + (x + 1)) * 4;
        const dl = ((y + 1) * targetWidth + (x - 1)) * 4;
        const dr = ((y + 1) * targetWidth + (x + 1)) * 4;

        for (let channel = 0; channel < 4; channel += 1) {
          if (channel === 3) {
            const alpha = data[index + channel];
            if (alpha > 0 && alpha < 255) {
              const centered = alpha / 255 - 0.5;
              output[index + channel] = (Math.sin(centered * Math.PI) * 0.5 + 0.5) * 255;
            } else {
              output[index + channel] = alpha;
            }
            continue;
          }

          const blur = (
            data[ul + channel] + 2 * data[up + channel] + data[ur + channel] +
            2 * data[left + channel] + 4 * data[index + channel] + 2 * data[right + channel] +
            data[dl + channel] + 2 * data[down + channel] + data[dr + channel]
          ) / 16;
          output[index + channel] = data[index + channel] + (data[index + channel] - blur) * amount;
        }
      }
    }

    ctx.putImageData(new ImageData(output, targetWidth, targetHeight), 0, 0);
  }

  return exportCanvas.toDataURL("image/png", 1);
}
