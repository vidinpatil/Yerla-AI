export type RgbColor = { r: number; g: number; b: number };

function clampChannel(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function rgbToHex(color: RgbColor) {
  const toHex = (value: number) => clampChannel(value).toString(16).padStart(2, "0").toUpperCase();
  return `#${toHex(color.r)}${toHex(color.g)}${toHex(color.b)}`;
}

export function hexToRgb(hex: string): RgbColor {
  const normalized = String(hex || "").trim().replace(/^#/, "");
  const value = normalized.length === 3
    ? normalized.split("").map((part) => part + part).join("")
    : normalized.padEnd(6, "0").slice(0, 6);

  return {
    r: parseInt(value.slice(0, 2), 16) || 0,
    g: parseInt(value.slice(2, 4), 16) || 0,
    b: parseInt(value.slice(4, 6), 16) || 0,
  };
}

export function dataUrlToBase64Payload(dataUrl: string) {
  const normalized = String(dataUrl || "").trim();
  const match = normalized.match(/^data:([^;,]+)?(?:;charset=[^;,]+)?;base64,(.+)$/i);
  if (!match) {
    throw new Error("Invalid image data URL");
  }

  return {
    mimeType: match[1] || "image/png",
    base64: match[2] || "",
  };
}

export function buildEditedPngName(fileName: string) {
  const raw = String(fileName || "").trim();
  const baseName = raw ? raw.replace(/\.[^.]+$/, "") : "yerla-image";
  return `${baseName}-edited.png`;
}
