import React from "react";
import { motion } from "motion/react";
import {
  Check,
  Download,
  Eraser,
  Eye,
  Image as ImageIcon,
  LoaderCircle,
  Maximize,
  MousePointerSquareDashed,
  Paintbrush,
  Pipette,
  Redo,
  Shield,
  Undo,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useStore } from "../../store/useStore";
import { fetchWithRetry } from "../../utils/fetchWithRetry";
import { buildEditedPngName, dataUrlToBase64Payload, hexToRgb, rgbToHex, type RgbColor } from "./backgroundEditorUtils";

type SelectionBox = {
  x: number;
  y: number;
  w: number;
  h: number;
};

type EditorTool = "select_area" | "pick_color" | "protect_draw" | "protect_erase";
type PreviewBackground = "checker" | "black" | "white";

function loadHtmlImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Failed to load image into the editor."));
    image.src = src;
  });
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read the selected image."));
    reader.readAsDataURL(file);
  });
}

function canvasToPngDataUrl(canvas: HTMLCanvasElement) {
  return canvas.toDataURL("image/png", 1);
}

const checkerboardStyle: React.CSSProperties = {
  backgroundColor: "#14151a",
  backgroundImage:
    "linear-gradient(45deg, rgba(255,255,255,0.055) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.055) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.055) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.055) 75%)",
  backgroundSize: "18px 18px",
  backgroundPosition: "0 0, 0 9px, 9px -9px, -9px 0",
};

export function BackgroundEditorModal() {
  const {
    backgroundEditorSession,
    closeBackgroundEditor,
    incrementActiveModals,
    decrementActiveModals,
    addToast,
    fetchDesigns,
    setUploadedImage,
    setAnalysis,
    setIdeas,
    setShowAnalysis,
    setApprovedIdeaIds,
    setRefineMask,
  } = useStore();

  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [image, setImage] = React.useState<HTMLImageElement | null>(null);
  const [canvasSize, setCanvasSize] = React.useState({ w: 0, h: 0 });
  const [history, setHistory] = React.useState<ImageData[]>([]);
  const [historyIndex, setHistoryIndex] = React.useState(-1);
  const [tolerance, setTolerance] = React.useState(25);
  const [targetColor, setTargetColor] = React.useState<RgbColor>({ r: 255, g: 255, b: 255 });
  const [activeTool, setActiveTool] = React.useState<EditorTool>("select_area");
  const [lastDrawPt, setLastDrawPt] = React.useState<{ x: number; y: number } | null>(null);
  const [brushSize, setBrushSize] = React.useState(25);
  const [selection, setSelection] = React.useState<SelectionBox | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [dragStart, setDragStart] = React.useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = React.useState<{ x: number; y: number } | null>(null);
  const [isLoadingImage, setIsLoadingImage] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = React.useState(false);
  const [previewBg, setPreviewBg] = React.useState<PreviewBackground>("checker");
  const [previewZoom, setPreviewZoom] = React.useState(1);
  const [previewPan, setPreviewPan] = React.useState({ x: 0, y: 0 });
  const [isPreviewDragging, setIsPreviewDragging] = React.useState(false);
  const [previewDragStart, setPreviewDragStart] = React.useState({ x: 0, y: 0 });

  React.useEffect(() => {
    if (backgroundEditorSession) {
      incrementActiveModals();
      return () => decrementActiveModals();
    }
  }, [backgroundEditorSession, decrementActiveModals, incrementActiveModals]);

  React.useEffect(() => {
    if (!backgroundEditorSession) return;

    let cancelled = false;
    const source = backgroundEditorSession.imageBase64
      ? `data:${backgroundEditorSession.mimeType || "image/png"};base64,${backgroundEditorSession.imageBase64}`
      : String(backgroundEditorSession.imageUrl || "");

    setIsLoadingImage(true);
    setLoadError(null);
    setImage(null);
    setSelection(null);
    setHistory([]);
    setHistoryIndex(-1);
    setActiveTool("select_area");

    loadHtmlImage(source)
      .then((loadedImage) => {
        if (!cancelled) {
          setImage(loadedImage);
        }
      })
      .catch((error: any) => {
        if (!cancelled) {
          setLoadError(error?.message || "Failed to load image into the editor.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingImage(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [backgroundEditorSession]);

  React.useEffect(() => {
    if (!image || !canvasRef.current) return;
    setupCanvas(image);
  }, [image]);

  React.useEffect(() => {
    if (!backgroundEditorSession) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (isPreviewOpen) {
          setIsPreviewOpen(false);
          return;
        }
        closeBackgroundEditor();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [backgroundEditorSession, closeBackgroundEditor, isPreviewOpen]);

  const setupCanvas = React.useCallback((img: HTMLImageElement) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    setCanvasSize({ w: img.naturalWidth, h: img.naturalHeight });

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);

    const maskCanvas = maskCanvasRef.current;
    if (maskCanvas) {
      maskCanvas.width = img.naturalWidth;
      maskCanvas.height = img.naturalHeight;
      const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
      if (maskCtx) {
        maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
        maskCtx.lineCap = "round";
        maskCtx.lineJoin = "round";
      }
    }

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setHistory([imageData]);
    setHistoryIndex(0);
    setSelection(null);
    setDragStart(null);
    setDragCurrent(null);
    setLastDrawPt(null);
  }, []);

  const clearProtectionMask = React.useCallback(() => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
    maskCtx?.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
  }, []);

  const saveHistoryState = React.useCallback((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setHistory((previous) => {
      const nextHistory = previous.slice(0, historyIndex + 1);
      return [...nextHistory, imgData];
    });
    setHistoryIndex((previous) => previous + 1);
  }, [historyIndex]);

  const getRelativeCoord = React.useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvasSize.w / rect.width;
    const scaleY = canvasSize.h / rect.height;
    const x = Math.max(0, Math.min(rect.width, event.clientX - rect.left)) * scaleX;
    const y = Math.max(0, Math.min(rect.height, event.clientY - rect.top)) * scaleY;
    return { x, y };
  }, [canvasSize.h, canvasSize.w]);

  const getColorAtCoord = React.useCallback((x: number, y: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return;
    const pixel = ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
    if (pixel[3] > 0) {
      setTargetColor({ r: pixel[0], g: pixel[1], b: pixel[2] });
    }
  }, []);

  const handleCanvasPointerDown = React.useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!image) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const coord = getRelativeCoord(event);

    if (activeTool === "pick_color") {
      getColorAtCoord(coord.x, coord.y);
      setIsDragging(true);
      return;
    }

    if (activeTool === "protect_draw" || activeTool === "protect_erase") {
      const maskCtx = maskCanvasRef.current?.getContext("2d");
      if (maskCtx) {
        maskCtx.globalCompositeOperation = activeTool === "protect_erase" ? "destination-out" : "source-over";
        maskCtx.strokeStyle = "rgba(239, 68, 68, 0.55)";
        maskCtx.lineWidth = brushSize;
        maskCtx.beginPath();
        maskCtx.moveTo(coord.x, coord.y);
        maskCtx.lineTo(coord.x, coord.y);
        maskCtx.stroke();
        setLastDrawPt(coord);
      }
      setIsDragging(true);
      return;
    }

    setDragStart(coord);
    setDragCurrent(coord);
    setIsDragging(true);
    setSelection(null);
  }, [activeTool, brushSize, getColorAtCoord, getRelativeCoord, image]);

  const handleCanvasPointerMove = React.useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDragging) return;
    const coord = getRelativeCoord(event);

    if (activeTool === "pick_color") {
      getColorAtCoord(coord.x, coord.y);
      return;
    }

    if ((activeTool === "protect_draw" || activeTool === "protect_erase") && lastDrawPt) {
      const maskCtx = maskCanvasRef.current?.getContext("2d");
      if (maskCtx) {
        maskCtx.globalCompositeOperation = activeTool === "protect_erase" ? "destination-out" : "source-over";
        maskCtx.strokeStyle = "rgba(239, 68, 68, 0.55)";
        maskCtx.lineWidth = brushSize;
        maskCtx.beginPath();
        maskCtx.moveTo(lastDrawPt.x, lastDrawPt.y);
        maskCtx.lineTo(coord.x, coord.y);
        maskCtx.stroke();
        setLastDrawPt(coord);
      }
      return;
    }

    setDragCurrent(coord);
  }, [activeTool, brushSize, getColorAtCoord, getRelativeCoord, isDragging, lastDrawPt]);

  const handleCanvasPointerUp = React.useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDragging) return;
    setIsDragging(false);

    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore stale pointer capture state.
    }

    if (activeTool === "pick_color") {
      return;
    }

    if (activeTool === "protect_draw" || activeTool === "protect_erase") {
      setLastDrawPt(null);
      return;
    }

    if (dragStart && dragCurrent) {
      const x = Math.min(dragStart.x, dragCurrent.x);
      const y = Math.min(dragStart.y, dragCurrent.y);
      const w = Math.abs(dragStart.x - dragCurrent.x);
      const h = Math.abs(dragStart.y - dragCurrent.y);
      setSelection(w > 5 && h > 5 ? { x, y, w, h } : null);
    }
  }, [activeTool, dragCurrent, dragStart, isDragging]);

  const processColorRemoval = React.useCallback((targetSelection?: SelectionBox | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    const startX = targetSelection ? Math.max(0, Math.floor(targetSelection.x)) : 0;
    const startY = targetSelection ? Math.max(0, Math.floor(targetSelection.y)) : 0;
    const endX = targetSelection ? Math.min(canvas.width, Math.ceil(targetSelection.x + targetSelection.w)) : canvas.width;
    const endY = targetSelection ? Math.min(canvas.height, Math.ceil(targetSelection.y + targetSelection.h)) : canvas.height;
    const width = endX - startX;
    const height = endY - startY;
    if (width <= 0 || height <= 0) return;

    const imageData = ctx.getImageData(startX, startY, width, height);
    const pixels = imageData.data;
    let maskData: Uint8ClampedArray | null = null;
    const maskCanvas = maskCanvasRef.current;
    if (maskCanvas) {
      const maskCtx = maskCanvas.getContext("2d");
      if (maskCtx) {
        maskData = maskCtx.getImageData(startX, startY, width, height).data;
      }
    }

    const isColorMatch = (r: number, g: number, b: number) => {
      const distance = Math.sqrt(
        (targetColor.r - r) ** 2 +
        (targetColor.g - g) ** 2 +
        (targetColor.b - b) ** 2,
      );
      return distance <= tolerance;
    };

    for (let py = 0; py < height; py += 1) {
      for (let px = 0; px < width; px += 1) {
        const index = (py * width + px) * 4;
        if (pixels[index + 3] === 0) continue;
        if (maskData && maskData[index + 3] > 0) continue;
        if (isColorMatch(pixels[index], pixels[index + 1], pixels[index + 2])) {
          pixels[index + 3] = 0;
        }
      }
    }

    ctx.putImageData(imageData, startX, startY);
    saveHistoryState(canvas);
  }, [saveHistoryState, targetColor, tolerance]);

  const processEraseArea = React.useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !selection) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.clearRect(selection.x, selection.y, selection.w, selection.h);
    saveHistoryState(canvas);
    setSelection(null);
  }, [saveHistoryState, selection]);

  const undo = React.useCallback(() => {
    if (historyIndex <= 0) return;
    const nextIndex = historyIndex - 1;
    const ctx = canvasRef.current?.getContext("2d", { willReadFrequently: true });
    if (!ctx || !history[nextIndex]) return;
    setHistoryIndex(nextIndex);
    ctx.putImageData(history[nextIndex], 0, 0);
  }, [history, historyIndex]);

  const redo = React.useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIndex = historyIndex + 1;
    const ctx = canvasRef.current?.getContext("2d", { willReadFrequently: true });
    if (!ctx || !history[nextIndex]) return;
    setHistoryIndex(nextIndex);
    ctx.putImageData(history[nextIndex], 0, 0);
  }, [history, historyIndex]);

  const handleReplaceImage = React.useCallback(async (file: File) => {
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const loadedImage = await loadHtmlImage(dataUrl);
      clearProtectionMask();
      setLoadError(null);
      setImage(loadedImage);
    } catch (error: any) {
      addToast(error?.message || "Failed to replace the editor image.", "error");
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }, [addToast, clearProtectionMask]);

  const openPreview = React.useCallback(() => {
    const padding = 120;
    const screenWidth = window.innerWidth - padding;
    const screenHeight = window.innerHeight - padding;
    const initialZoom = canvasSize.w > 0 && canvasSize.h > 0
      ? Math.min(1, screenWidth / canvasSize.w, screenHeight / canvasSize.h)
      : 1;
    setPreviewZoom(initialZoom);
    setPreviewPan({ x: 0, y: 0 });
    setIsPreviewOpen(true);
  }, [canvasSize.h, canvasSize.w]);

  const handlePreviewWheel = React.useCallback((event: React.WheelEvent<HTMLDivElement>) => {
    const scaleFactor = 0.005;
    const delta = -event.deltaY * scaleFactor;
    const nextZoom = Math.min(Math.max(0.05, previewZoom * Math.exp(delta)), 50);
    const rect = event.currentTarget.getBoundingClientRect();
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const localX = (event.clientX - rect.left) - centerX;
    const localY = (event.clientY - rect.top) - centerY;
    const zoomRatio = nextZoom / previewZoom;
    setPreviewPan({
      x: localX - (localX - previewPan.x) * zoomRatio,
      y: localY - (localY - previewPan.y) * zoomRatio,
    });
    setPreviewZoom(nextZoom);
  }, [previewPan.x, previewPan.y, previewZoom]);

  const handlePreviewZoomButton = React.useCallback((zoomIn: boolean) => {
    const factor = zoomIn ? 1.5 : 1 / 1.5;
    const nextZoom = Math.min(Math.max(0.05, previewZoom * factor), 50);
    const zoomRatio = nextZoom / previewZoom;
    setPreviewPan({
      x: previewPan.x * zoomRatio,
      y: previewPan.y * zoomRatio,
    });
    setPreviewZoom(nextZoom);
  }, [previewPan.x, previewPan.y, previewZoom]);

  const handlePreviewPointerDown = React.useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    setIsPreviewDragging(true);
    setPreviewDragStart({ x: event.clientX - previewPan.x, y: event.clientY - previewPan.y });
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [previewPan.x, previewPan.y]);

  const handlePreviewPointerMove = React.useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!isPreviewDragging) return;
    setPreviewPan({
      x: event.clientX - previewDragStart.x,
      y: event.clientY - previewDragStart.y,
    });
  }, [isPreviewDragging, previewDragStart.x, previewDragStart.y]);

  const handlePreviewPointerUp = React.useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    setIsPreviewDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore stale pointer capture state.
    }
  }, []);

  const handleDownload = React.useCallback(() => {
    const canvas = canvasRef.current;
    const session = backgroundEditorSession;
    if (!canvas || !session) return;
    const link = document.createElement("a");
    link.download = buildEditedPngName(session.fileName);
    link.href = canvasToPngDataUrl(canvas);
    link.click();
  }, [backgroundEditorSession]);

  const handleSaveBack = React.useCallback(async () => {
    const canvas = canvasRef.current;
    const session = backgroundEditorSession;
    if (!canvas || !session) return;

    setIsSaving(true);
    try {
      const dataUrl = canvasToPngDataUrl(canvas);
      const payload = dataUrlToBase64Payload(dataUrl);
      const editedFileName = buildEditedPngName(session.fileName);

      if (session.saveTarget.type === "design" || session.saveTarget.type === "approved-design") {
        const response = await fetchWithRetry(`/api/designs/${session.saveTarget.designId}/upload-image`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: payload.base64,
            mimeType: "image/png",
            fileName: editedFileName,
            backgroundEditorApplied: true,
            preserveApprovedStatus: session.saveTarget.type === "approved-design",
          }),
        }, 1, 0);

        const responsePayload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(responsePayload?.error || "Failed to save the edited image back to the design.");
        }

        await fetchDesigns();
        addToast("Edited image saved back to the design.", "success");
        closeBackgroundEditor();
        return;
      }

      if (session.saveTarget.type === "inspire-upload") {
        setUploadedImage(payload.base64, "image/png", editedFileName);
        setAnalysis(null);
        setIdeas([]);
        setShowAnalysis(false);
        setApprovedIdeaIds(new Set());
        setRefineMask(null);
        addToast("Edited image saved back to Inspire upload. Re-run analyze or refine on the updated image.", "success");
        closeBackgroundEditor();
      }
    } catch (error: any) {
      addToast(error?.message || "Failed to save the edited image.", "error");
    } finally {
      setIsSaving(false);
    }
  }, [
    addToast,
    backgroundEditorSession,
    closeBackgroundEditor,
    fetchDesigns,
    setAnalysis,
    setApprovedIdeaIds,
    setIdeas,
    setRefineMask,
    setShowAnalysis,
    setUploadedImage,
  ]);

  if (!backgroundEditorSession) return null;

  const currentSelectionRect = activeTool === "select_area" && isDragging && dragStart && dragCurrent
    ? {
        x: Math.min(dragStart.x, dragCurrent.x),
        y: Math.min(dragStart.y, dragCurrent.y),
        w: Math.abs(dragStart.x - dragCurrent.x),
        h: Math.abs(dragStart.y - dragCurrent.y),
      }
    : selection;

  const saveButtonLabel = backgroundEditorSession.saveTarget.type === "design"
    ? "Save Back to Design"
    : backgroundEditorSession.saveTarget.type === "approved-design"
      ? "Save Back to Gallery"
    : backgroundEditorSession.saveTarget.type === "inspire-upload"
      ? "Save Back to Inspire"
      : null;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={() => !isSaving && closeBackgroundEditor()}
        className="absolute inset-0 bg-black/85 backdrop-blur-md"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 18 }}
        transition={{ type: "spring", stiffness: 360, damping: 28, mass: 0.9 }}
        className="relative z-10 flex h-[92vh] w-full max-w-[1480px] overflow-hidden rounded-[28px] border border-white/10 bg-[#0b0d10] shadow-2xl shadow-black/40"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              void handleReplaceImage(file);
            }
          }}
        />

        <div className="flex min-w-0 flex-1 flex-col border-r border-white/8">
          <div className="flex items-center justify-between gap-4 border-b border-white/8 px-6 py-4">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-emerald-400">Yerla Background Editor</p>
              <h2 className="truncate text-lg font-bold text-white">{backgroundEditorSession.title}</h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-100 transition hover:bg-white/10"
              >
                <Upload size={14} />
                Replace
              </button>
              <button
                type="button"
                onClick={openPreview}
                disabled={!image}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-100 transition hover:bg-white/10 disabled:opacity-50"
              >
                <Eye size={14} />
                Preview
              </button>
              <button
                type="button"
                onClick={handleDownload}
                disabled={!image}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-100 transition hover:bg-white/10 disabled:opacity-50"
              >
                <Download size={14} />
                Export PNG
              </button>
              {saveButtonLabel && (
                <button
                  type="button"
                  onClick={() => void handleSaveBack()}
                  disabled={!image || isSaving}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-white transition hover:bg-emerald-400 disabled:opacity-60"
                >
                  {isSaving ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}
                  {saveButtonLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => !isSaving && closeBackgroundEditor()}
                className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-300 transition hover:bg-white/10 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="relative flex-1 overflow-auto p-5">
            <div className="flex h-full min-h-[420px] items-center justify-center rounded-[24px] border border-white/8 bg-[#111318]" style={checkerboardStyle}>
              {isLoadingImage ? (
                <div className="flex flex-col items-center gap-3 text-zinc-400">
                  <LoaderCircle size={28} className="animate-spin text-emerald-400" />
                  <span className="text-sm font-medium">Loading image…</span>
                </div>
              ) : loadError ? (
                <div className="max-w-md space-y-3 px-6 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-red-500/20 bg-red-500/10 text-red-400">
                    <ImageIcon size={24} />
                  </div>
                  <p className="text-sm font-bold text-white">The editor could not load this image.</p>
                  <p className="text-sm text-zinc-400">{loadError}</p>
                </div>
              ) : !image ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex flex-col items-center gap-3 rounded-[24px] border border-dashed border-white/12 bg-black/20 px-10 py-12 text-center transition hover:border-emerald-400/40 hover:bg-black/30"
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-400">
                    <Upload size={22} />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">Upload an image into the editor</p>
                    <p className="mt-1 text-xs text-zinc-500">PNG, JPG, or WEBP</p>
                  </div>
                </button>
              ) : (
                <div className="relative rounded-[18px] border border-white/10 bg-black/30 p-[1px] shadow-2xl shadow-black/30">
                  <canvas
                    ref={canvasRef}
                    className="block rounded-[17px]"
                    style={{
                      maxWidth: "100%",
                      maxHeight: "calc(92vh - 12rem)",
                      cursor: activeTool === "pick_color" ? "crosshair" : "crosshair",
                    }}
                    onPointerDown={handleCanvasPointerDown}
                    onPointerMove={handleCanvasPointerMove}
                    onPointerUp={handleCanvasPointerUp}
                    onPointerLeave={handleCanvasPointerUp}
                  />
                  <canvas
                    ref={maskCanvasRef}
                    className="pointer-events-none absolute inset-0 rounded-[17px]"
                    style={{
                      maxWidth: "100%",
                      maxHeight: "calc(92vh - 12rem)",
                      width: "100%",
                      height: "100%",
                      opacity: activeTool.startsWith("protect") ? 0.82 : 0,
                      transition: "opacity 0.2s ease-in-out",
                    }}
                  />
                  {currentSelectionRect && (
                    <svg
                      className="pointer-events-none absolute inset-[1px] rounded-[17px]"
                      style={{ width: "calc(100% - 2px)", height: "calc(100% - 2px)" }}
                      viewBox={`0 0 ${canvasSize.w} ${canvasSize.h}`}
                    >
                      <rect
                        x={currentSelectionRect.x}
                        y={currentSelectionRect.y}
                        width={currentSelectionRect.w}
                        height={currentSelectionRect.h}
                        fill="rgba(16, 185, 129, 0.15)"
                        stroke="#10b981"
                        strokeWidth={Math.max(1, canvasSize.w / 420)}
                        strokeDasharray={`${Math.max(2, canvasSize.w / 110)},${Math.max(2, canvasSize.w / 110)}`}
                      />
                    </svg>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <aside className="flex w-[360px] shrink-0 flex-col overflow-y-auto bg-[#0f1217]">
          <div className="space-y-5 p-5">
            <section className="rounded-[22px] border border-white/8 bg-white/[0.03] p-4">
              <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.22em] text-zinc-500">Tools</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTool("select_area")}
                  className={`rounded-2xl border px-3 py-3 text-left transition ${
                    activeTool === "select_area" ? "border-emerald-400/35 bg-emerald-500/12 text-white" : "border-white/8 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.06]"
                  }`}
                >
                  <MousePointerSquareDashed size={16} className="mb-2" />
                  <p className="text-xs font-bold">Area</p>
                  <p className="mt-1 text-[11px] text-zinc-500">Select a region before removing or erasing.</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTool("pick_color");
                    setSelection(null);
                  }}
                  className={`rounded-2xl border px-3 py-3 text-left transition ${
                    activeTool === "pick_color" ? "border-cyan-400/35 bg-cyan-500/12 text-white" : "border-white/8 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.06]"
                  }`}
                >
                  <Pipette size={16} className="mb-2" />
                  <p className="text-xs font-bold">Pick Color</p>
                  <p className="mt-1 text-[11px] text-zinc-500">Sample the background directly from the image.</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTool("protect_draw");
                    setSelection(null);
                  }}
                  className={`rounded-2xl border px-3 py-3 text-left transition ${
                    activeTool === "protect_draw" ? "border-amber-400/35 bg-amber-500/12 text-white" : "border-white/8 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.06]"
                  }`}
                >
                  <Shield size={16} className="mb-2" />
                  <p className="text-xs font-bold">Protect</p>
                  <p className="mt-1 text-[11px] text-zinc-500">Paint over parts that must stay untouched.</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTool("protect_erase");
                    setSelection(null);
                  }}
                  className={`rounded-2xl border px-3 py-3 text-left transition ${
                    activeTool === "protect_erase" ? "border-red-400/35 bg-red-500/12 text-white" : "border-white/8 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.06]"
                  }`}
                >
                  <Eraser size={16} className="mb-2" />
                  <p className="text-xs font-bold">Protect Erase</p>
                  <p className="mt-1 text-[11px] text-zinc-500">Remove protection paint where needed.</p>
                </button>
              </div>
            </section>

            <section className="rounded-[22px] border border-white/8 bg-white/[0.03] p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-zinc-500">Target Color</p>
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 px-2 py-1">
                  <span className="text-[11px] font-mono text-zinc-300">{rgbToHex(targetColor)}</span>
                  <label className="relative h-6 w-6 overflow-hidden rounded-md border border-white/10">
                    <input
                      type="color"
                      value={rgbToHex(targetColor)}
                      onChange={(event) => setTargetColor(hexToRgb(event.target.value))}
                      className="absolute -left-1 -top-1 h-8 w-8 cursor-pointer bg-transparent"
                    />
                  </label>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <label htmlFor="bg-editor-tolerance" className="font-medium">Tolerance</label>
                  <span>{tolerance}</span>
                </div>
                <input
                  id="bg-editor-tolerance"
                  type="range"
                  min="0"
                  max="200"
                  value={tolerance}
                  onChange={(event) => setTolerance(Number(event.target.value))}
                  className="w-full accent-emerald-500"
                />
              </div>
            </section>

            <section className="rounded-[22px] border border-white/8 bg-white/[0.03] p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-zinc-500">Protected Area</p>
                <button
                  type="button"
                  onClick={clearProtectionMask}
                  className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-bold text-zinc-300 transition hover:bg-white/10"
                >
                  Clear Map
                </button>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <label htmlFor="bg-editor-brush" className="font-medium">Brush Size</label>
                  <span>{brushSize}px</span>
                </div>
                <input
                  id="bg-editor-brush"
                  type="range"
                  min="5"
                  max="100"
                  value={brushSize}
                  onChange={(event) => setBrushSize(Number(event.target.value))}
                  className="w-full accent-amber-500"
                />
              </div>
            </section>

            <section className="rounded-[22px] border border-white/8 bg-white/[0.03] p-4">
              <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.22em] text-zinc-500">Actions</p>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => processColorRemoval(null)}
                  disabled={!image}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Paintbrush size={14} />
                  Remove Color Across Image
                </button>
                <button
                  type="button"
                  onClick={() => processColorRemoval(selection)}
                  disabled={!selection}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs font-bold text-zinc-100 transition hover:bg-white/10 disabled:opacity-50"
                >
                  <Check size={14} />
                  Remove Color in Selection
                </button>
                <button
                  type="button"
                  onClick={processEraseArea}
                  disabled={!selection}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2.5 text-xs font-bold text-red-300 transition hover:bg-red-500/20 disabled:opacity-50"
                >
                  <Eraser size={14} />
                  Erase Entire Selection
                </button>
              </div>
            </section>

            <section className="rounded-[22px] border border-white/8 bg-white/[0.03] p-4">
              <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.22em] text-zinc-500">History</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={undo}
                  disabled={historyIndex <= 0}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs font-bold text-zinc-100 transition hover:bg-white/10 disabled:opacity-50"
                >
                  <Undo size={14} />
                  Undo
                </button>
                <button
                  type="button"
                  onClick={redo}
                  disabled={historyIndex >= history.length - 1}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs font-bold text-zinc-100 transition hover:bg-white/10 disabled:opacity-50"
                >
                  <Redo size={14} />
                  Redo
                </button>
              </div>
            </section>
          </div>
        </aside>
      </motion.div>

      {isPreviewOpen && (
        <div className="fixed inset-0 z-[130] flex flex-col bg-black/95 p-6">
          <div className="mb-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-emerald-400">Transparency Preview</p>
              <h3 className="text-lg font-bold text-white">{backgroundEditorSession.title}</h3>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex rounded-xl border border-white/10 bg-white/5 p-1">
                {(["checker", "black", "white"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPreviewBg(mode)}
                    className={`rounded-lg px-3 py-2 text-xs font-bold uppercase tracking-wider transition ${
                      previewBg === mode ? "bg-white text-black" : "text-zinc-300 hover:bg-white/10"
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => handlePreviewZoomButton(true)} className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-300 transition hover:bg-white/10">
                <ZoomIn size={16} />
              </button>
              <button type="button" onClick={openPreview} className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-300 transition hover:bg-white/10">
                <Maximize size={16} />
              </button>
              <button type="button" onClick={() => handlePreviewZoomButton(false)} className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-300 transition hover:bg-white/10">
                <ZoomOut size={16} />
              </button>
              <button type="button" onClick={() => setIsPreviewOpen(false)} className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-300 transition hover:bg-white/10">
                <X size={16} />
              </button>
            </div>
          </div>

          <div
            className={`relative flex-1 overflow-hidden rounded-[24px] border border-white/10 ${
              previewBg === "checker" ? "" : previewBg === "black" ? "bg-black" : "bg-white"
            } ${isPreviewDragging ? "cursor-grabbing" : "cursor-grab"}`}
            style={previewBg === "checker" ? checkerboardStyle : undefined}
            onWheel={handlePreviewWheel}
            onPointerDown={handlePreviewPointerDown}
            onPointerMove={handlePreviewPointerMove}
            onPointerUp={handlePreviewPointerUp}
            onPointerLeave={handlePreviewPointerUp}
          >
            <div
              className="flex h-full w-full items-center justify-center"
              style={{
                transform: `translate(${previewPan.x}px, ${previewPan.y}px)`,
                transition: isPreviewDragging ? "none" : "transform 0.1s ease-out",
              }}
            >
              <img
                src={canvasRef.current ? canvasToPngDataUrl(canvasRef.current) : undefined}
                alt="Transparency preview"
                className="pointer-events-none max-w-none"
                style={{
                  transform: `scale(${previewZoom})`,
                  transition: isPreviewDragging ? "none" : "transform 0.1s ease-out",
                  imageRendering: previewZoom > 3 ? "pixelated" : "auto",
                }}
              />
            </div>
          </div>

          <div className="pointer-events-none absolute bottom-10 left-1/2 -translate-x-1/2 rounded-full border border-white/10 bg-black/70 px-4 py-2 text-xs font-medium text-zinc-200 backdrop-blur">
            {Math.round(previewZoom * 100)}% zoom
          </div>
        </div>
      )}
    </div>
  );
}
