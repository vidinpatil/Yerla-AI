export type PixelBuffer = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

type Point = { x: number; y: number };

function cloneBuffer(buffer: PixelBuffer) {
  return new Uint8ClampedArray(buffer.data);
}

export function refineEdgePixels(buffer: PixelBuffer) {
  const { width, height, data } = buffer;
  const output = cloneBuffer(buffer);

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = (y * width + x) * 4;
      const alpha = data[index + 3];

      if (alpha > 0 && alpha < 255) {
        let sumAlpha = 0;
        let count = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const neighbor = ((y + dy) * width + (x + dx)) * 4;
            sumAlpha += data[neighbor + 3];
            count += 1;
          }
        }

        let nextAlpha = sumAlpha / count;
        if (nextAlpha < 80) nextAlpha = 0;
        else if (nextAlpha > 180) nextAlpha = 255;
        output[index + 3] = nextAlpha;
      } else if (alpha === 0) {
        let opaqueCount = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            if (dx === 0 && dy === 0) continue;
            const neighbor = ((y + dy) * width + (x + dx)) * 4;
            if (data[neighbor + 3] > 200) opaqueCount += 1;
          }
        }
        if (opaqueCount >= 5) {
          output[index + 3] = 255;
        }
      }
    }
  }

  return output;
}

export function removeHaloPixels(buffer: PixelBuffer) {
  const { width, height, data } = buffer;
  const output = cloneBuffer(buffer);

  for (let y = 2; y < height - 2; y += 1) {
    for (let x = 2; x < width - 2; x += 1) {
      const index = (y * width + x) * 4;
      const alpha = data[index + 3];

      if (alpha > 0 && alpha < 250) {
        let foundR = data[index];
        let foundG = data[index + 1];
        let foundB = data[index + 2];
        let minDistance = Number.POSITIVE_INFINITY;

        for (let dy = -3; dy <= 3; dy += 1) {
          for (let dx = -3; dx <= 3; dx += 1) {
            const ny = y + dy;
            const nx = x + dx;
            if (ny < 0 || ny >= height || nx < 0 || nx >= width) continue;
            const neighbor = (ny * width + nx) * 4;
            if (data[neighbor + 3] === 255) {
              const distance = dy * dy + dx * dx;
              if (distance < minDistance) {
                minDistance = distance;
                foundR = data[neighbor];
                foundG = data[neighbor + 1];
                foundB = data[neighbor + 2];
              }
            }
          }
        }

        if (minDistance !== Number.POSITIVE_INFINITY) {
          output[index] = foundR * 0.8 + data[index] * 0.2;
          output[index + 1] = foundG * 0.8 + data[index + 1] * 0.2;
          output[index + 2] = foundB * 0.8 + data[index + 2] * 0.2;
        }
      }
    }
  }

  return output;
}

export function floodFillProtectionMask(params: {
  image: PixelBuffer;
  mask: PixelBuffer;
  startX: number;
  startY: number;
  tolerance: number;
  mode: "protect" | "erase";
}) {
  const { image, mask, tolerance, mode } = params;
  const width = image.width;
  const height = image.height;
  const startX = Math.floor(params.startX);
  const startY = Math.floor(params.startY);

  if (startX < 0 || startX >= width || startY < 0 || startY >= height) {
    return { changed: false, data: cloneBuffer(mask) };
  }

  const imageData = image.data;
  const nextMask = cloneBuffer(mask);
  const startIndex = (startY * width + startX) * 4;
  const startR = imageData[startIndex];
  const startG = imageData[startIndex + 1];
  const startB = imageData[startIndex + 2];
  const startA = imageData[startIndex + 3];

  if (startA === 0) {
    return { changed: false, data: nextMask };
  }

  const visited = new Uint8Array(width * height);
  const queue: Point[] = [{ x: startX, y: startY }];
  visited[startY * width + startX] = 1;

  const alphaSet = mode === "protect" ? 128 : 0;
  let changed = false;
  let head = 0;

  while (head < queue.length) {
    const { x, y } = queue[head++];
    const index = (y * width + x) * 4;

    if (mode === "protect" && nextMask[index + 3] === 0) {
      nextMask[index] = 239;
      nextMask[index + 1] = 68;
      nextMask[index + 2] = 68;
      nextMask[index + 3] = alphaSet;
      changed = true;
    } else if (mode === "erase" && nextMask[index + 3] > 0) {
      nextMask[index + 3] = 0;
      changed = true;
    }

    const neighbors = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
    for (const [dx, dy] of neighbors) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const visitedIndex = ny * width + nx;
      if (visited[visitedIndex]) continue;
      visited[visitedIndex] = 1;

      const neighbor = visitedIndex * 4;
      if (imageData[neighbor + 3] === 0) continue;

      const distance = Math.sqrt(
        (imageData[neighbor] - startR) ** 2 +
        (imageData[neighbor + 1] - startG) ** 2 +
        (imageData[neighbor + 2] - startB) ** 2,
      );
      if (distance <= tolerance) {
        queue.push({ x: nx, y: ny });
      }
    }
  }

  return { changed, data: nextMask };
}

export function applySmartProtectionPath(params: {
  image: PixelBuffer;
  mask: PixelBuffer;
  path: Point[];
  brushSize: number;
  smartTolerance: number;
  mode: "protect" | "erase";
}) {
  const { image, mask, path, brushSize, smartTolerance, mode } = params;
  if (path.length === 0) {
    return { changed: false, data: cloneBuffer(mask) };
  }

  const width = image.width;
  const height = image.height;
  const nextMask = cloneBuffer(mask);

  const seed = new Uint8Array(width * height);
  const halfBrush = Math.max(1, Math.floor(brushSize / 2));

  const stampPoint = (point: Point) => {
    const startX = Math.max(0, Math.floor(point.x) - halfBrush);
    const endX = Math.min(width - 1, Math.floor(point.x) + halfBrush);
    const startY = Math.max(0, Math.floor(point.y) - halfBrush);
    const endY = Math.min(height - 1, Math.floor(point.y) + halfBrush);
    for (let y = startY; y <= endY; y += 1) {
      for (let x = startX; x <= endX; x += 1) {
        const dx = x - point.x;
        const dy = y - point.y;
        if (dx * dx + dy * dy <= halfBrush * halfBrush) {
          seed[y * width + x] = 1;
        }
      }
    }
  };

  for (const point of path) {
    stampPoint(point);
  }

  const first = path[0];
  const last = path[path.length - 1];
  if (path.length > 5 && Math.hypot(first.x - last.x, first.y - last.y) < brushSize * 3) {
    const minX = Math.max(0, Math.floor(Math.min(...path.map((point) => point.x))));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(...path.map((point) => point.x))));
    const minY = Math.max(0, Math.floor(Math.min(...path.map((point) => point.y))));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(...path.map((point) => point.y))));
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if (pointInPolygon(x, y, path)) {
          seed[y * width + x] = 1;
        }
      }
    }
  }

  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height * 5);
  let head = 0;
  let tail = 0;
  let changed = false;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      if (!seed[index]) continue;
      const pixel = index * 4;
      if (image.data[pixel + 3] === 0) continue;

      visited[index] = 1;
      changed = applyProtectionPixel(nextMask, pixel, mode) || changed;
      queue[tail++] = x;
      queue[tail++] = y;
      queue[tail++] = image.data[pixel];
      queue[tail++] = image.data[pixel + 1];
      queue[tail++] = image.data[pixel + 2];
    }
  }

  const neighbors = [-1, 0, 1, 0, 0, -1, 0, 1, 1, 1, -1, -1, -1, 1, 1, -1] as const;
  const toleranceSquared = smartTolerance * smartTolerance;

  while (head < tail) {
    const x = queue[head++];
    const y = queue[head++];
    const refR = queue[head++];
    const refG = queue[head++];
    const refB = queue[head++];

    const currentPixel = (y * width + x) * 4;
    const curR = image.data[currentPixel];
    const curG = image.data[currentPixel + 1];
    const curB = image.data[currentPixel + 2];

    for (let i = 0; i < neighbors.length; i += 2) {
      const nx = x + neighbors[i];
      const ny = y + neighbors[i + 1];
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;

      const index = ny * width + nx;
      if (visited[index]) continue;
      visited[index] = 1;

      const pixel = index * 4;
      if (image.data[pixel + 3] === 0) continue;

      const adjDistance =
        (image.data[pixel] - curR) ** 2 +
        (image.data[pixel + 1] - curG) ** 2 +
        (image.data[pixel + 2] - curB) ** 2;
      const originDistance =
        (image.data[pixel] - refR) ** 2 +
        (image.data[pixel + 1] - refG) ** 2 +
        (image.data[pixel + 2] - refB) ** 2;

      if (adjDistance <= toleranceSquared * 0.64 && originDistance <= toleranceSquared * 4) {
        changed = applyProtectionPixel(nextMask, pixel, mode) || changed;
        queue[tail++] = nx;
        queue[tail++] = ny;
        queue[tail++] = refR;
        queue[tail++] = refG;
        queue[tail++] = refB;
      }
    }
  }

  return { changed, data: nextMask };
}

function applyProtectionPixel(mask: Uint8ClampedArray, index: number, mode: "protect" | "erase") {
  if (mode === "protect" && mask[index + 3] === 0) {
    mask[index] = 239;
    mask[index + 1] = 68;
    mask[index + 2] = 68;
    mask[index + 3] = 128;
    return true;
  }
  if (mode === "erase" && mask[index + 3] > 0) {
    mask[index + 3] = 0;
    return true;
  }
  return false;
}

function pointInPolygon(x: number, y: number, polygon: Point[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersects = ((yi > y) !== (yj > y))
      && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-9) + xi);
    if (intersects) inside = !inside;
  }
  return inside;
}
