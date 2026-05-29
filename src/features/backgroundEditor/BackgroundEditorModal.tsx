import React from "react";
import { motion } from "motion/react";
import {
  Eraser,
  Hand,
  LoaderCircle,
  Maximize,
  MousePointerSquareDashed,
  Paintbrush,
  Pipette,
  Scissors,
  Shield,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useStore } from "../../store/useStore";
import { fetchWithRetry } from "../../utils/fetchWithRetry";
import { buildEditedPngName, dataUrlToBase64Payload, hexToRgb, rgbToHex, type RgbColor } from "./backgroundEditorUtils";
import { BackgroundEditorSettingsMenu } from "./BackgroundEditorSettingsMenu";
import { BackgroundEditorHeader } from "./BackgroundEditorHeader";
import { BackgroundEditorStage } from "./BackgroundEditorStage";
import { BackgroundEditorSidebar } from "./BackgroundEditorSidebar";
import { getEditorSurfaceStyle, type EditorSurfaceMode } from "./backgroundEditorSurface";
import { removeBackgroundWithEngine } from "./backgroundEditorAi";
import {
  applySmartProtectionPath,
  floodFillProtectionMask,
  refineEdgePixels,
  removeHaloPixels,
} from "./backgroundEditorAlgorithms";
import { buildUpscaledPngDataUrl, type ExportResolution } from "./backgroundEditorExport";
import type {
  BackgroundEditorAiEngine,
  BackgroundEditorToolDefinition,
  EditorTool,
  PreviewBackground,
  SelectionBox,
} from "./backgroundEditorTypes";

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

type EditorHistoryEntry = {
  image: ImageData;
  mask: ImageData | null;
};

export function BackgroundEditorModal() {
  const {
    backgroundEditorSession,
    closeBackgroundEditor,
    incrementActiveModals,
    decrementActiveModals,
    addToast,
    fetchDesigns,
    fetchPublishedDesigns,
    setUploadedImage,
    setAnalysis,
    setIdeas,
    setShowAnalysis,
    setApprovedIdeaIds,
    setRefineMask,
    addBackgroundTask,
    updateBackgroundTask,
    removeBackgroundTask,
  } = useStore();

  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [image, setImage] = React.useState<HTMLImageElement | null>(null);
  const [canvasSize, setCanvasSize] = React.useState({ w: 0, h: 0 });
  const [history, setHistory] = React.useState<EditorHistoryEntry[]>([]);
  const [historyIndex, setHistoryIndex] = React.useState(-1);
  const [tolerance, setTolerance] = React.useState(25);
  const [targetColor, setTargetColor] = React.useState<RgbColor>({ r: 255, g: 255, b: 255 });
  const [activeTool, setActiveTool] = React.useState<EditorTool>("select_area");
  const [lastDrawPt, setLastDrawPt] = React.useState<{ x: number; y: number } | null>(null);
  const [brushSize, setBrushSize] = React.useState(25);
  const [isSmartBrush, setIsSmartBrush] = React.useState(false);
  const [smartTolerance, setSmartTolerance] = React.useState(30);
  const [smartPath, setSmartPath] = React.useState<Array<{ x: number; y: number }>>([]);
  const [selection, setSelection] = React.useState<SelectionBox | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [dragStart, setDragStart] = React.useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = React.useState<{ x: number; y: number } | null>(null);
  const [isLoadingImage, setIsLoadingImage] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isSmartProcessing, setIsSmartProcessing] = React.useState(false);
  const [aiEngine, setAiEngine] = React.useState<BackgroundEditorAiEngine>("browser");
  const [aiProgress, setAiProgress] = React.useState("");
  const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);
  const [exportResolution, setExportResolution] = React.useState<ExportResolution>("Original");
  const [enhanceExport, setEnhanceExport] = React.useState(true);
  const [isPreviewOpen, setIsPreviewOpen] = React.useState(false);
  const [previewBg, setPreviewBg] = React.useState<PreviewBackground>("checker");
  const [previewZoom, setPreviewZoom] = React.useState(1);
  const [previewPan, setPreviewPan] = React.useState({ x: 0, y: 0 });
  const [isPreviewDragging, setIsPreviewDragging] = React.useState(false);
  const [previewDragStart, setPreviewDragStart] = React.useState({ x: 0, y: 0 });
  const [mainZoom, setMainZoom] = React.useState(1);
  const [mainPan, setMainPan] = React.useState({ x: 0, y: 0 });
  const [isMainPanning, setIsMainPanning] = React.useState(false);
  const [mainDragStart, setMainDragStart] = React.useState({ x: 0, y: 0 });
  const [editorSurfaceMode, setEditorSurfaceMode] = React.useState<EditorSurfaceMode>("dark");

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
    setIsSmartBrush(false);
    setSmartTolerance(30);
    setSmartPath([]);
    setMainZoom(1);
    setMainPan({ x: 0, y: 0 });
    setAiProgress("");
    setIsSmartProcessing(false);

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
    const maskImageData = maskCanvas?.getContext("2d", { willReadFrequently: true })?.getImageData(0, 0, maskCanvas.width, maskCanvas.height) ?? null;
    setHistory([{ image: imageData, mask: maskImageData }]);
    setHistoryIndex(0);
    setSelection(null);
    setDragStart(null);
    setDragCurrent(null);
    setLastDrawPt(null);
  }, []);

  const applyHistoryEntry = React.useCallback((entry: EditorHistoryEntry | undefined) => {
    if (!entry) return;
    const canvas = canvasRef.current;
    const maskCanvas = maskCanvasRef.current;
    const ctx = canvas?.getContext("2d", { willReadFrequently: true });
    if (!canvas || !ctx) return;
    ctx.putImageData(entry.image, 0, 0);
    if (!maskCanvas) return;
    const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
    if (!maskCtx) return;
    maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    if (entry.mask) {
      maskCtx.putImageData(entry.mask, 0, 0);
    }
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
    const maskCanvas = maskCanvasRef.current;
    const maskData = maskCanvas?.getContext("2d", { willReadFrequently: true })?.getImageData(0, 0, maskCanvas.width, maskCanvas.height) ?? null;
    setHistory((previous) => {
      const nextHistory = previous.slice(0, historyIndex + 1);
      return [...nextHistory, { image: imgData, mask: maskData }];
    });
    setHistoryIndex((previous) => previous + 1);
  }, [historyIndex]);

  const applyMaskData = React.useCallback((maskData: Uint8ClampedArray) => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
    if (!maskCtx) return;
    const imageData = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
    imageData.data.set(maskData);
    maskCtx.putImageData(imageData, 0, 0);
  }, []);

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

  const processAIAutoRemove = React.useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || isSmartProcessing) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    const taskId = `bg-editor-ai-${Date.now()}`;
    setIsSmartProcessing(true);
    setAiProgress("");
    addBackgroundTask({
      id: taskId,
      name: "Background editor AI remove",
      progress: 5,
      status: "active",
      message: "Preparing image...",
    });

    try {
      const sourceBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!sourceBlob) {
        throw new Error("Failed to prepare the current canvas for AI background removal.");
      }

      const originalImage = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const maskCtx = maskCanvasRef.current?.getContext("2d", { willReadFrequently: true });
      const protectionMask = maskCtx?.getImageData(0, 0, canvas.width, canvas.height);

      const processedBlob = await removeBackgroundWithEngine(sourceBlob, aiEngine, (message) => {
        setAiProgress(message);
        const percentMatch = message.match(/(\d+)%/);
        updateBackgroundTask(taskId, {
          message,
          progress: percentMatch ? Number(percentMatch[1]) : 55,
        });
      });

      const processedUrl = await readFileAsDataUrl(new File([processedBlob], "edited.png", { type: "image/png" }));
      const processedImage = await loadHtmlImage(processedUrl);

      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = canvas.width;
      tempCanvas.height = canvas.height;
      const tempCtx = tempCanvas.getContext("2d", { willReadFrequently: true });
      if (!tempCtx) {
        throw new Error("Failed to prepare the AI background result.");
      }

      tempCtx.drawImage(processedImage, 0, 0, canvas.width, canvas.height);
      const nextImage = tempCtx.getImageData(0, 0, canvas.width, canvas.height);

      if (protectionMask) {
        for (let index = 0; index < protectionMask.data.length; index += 4) {
          if (protectionMask.data[index + 3] > 0) {
            nextImage.data[index] = originalImage.data[index];
            nextImage.data[index + 1] = originalImage.data[index + 1];
            nextImage.data[index + 2] = originalImage.data[index + 2];
            nextImage.data[index + 3] = originalImage.data[index + 3];
          }
        }
      }

      ctx.putImageData(nextImage, 0, 0);
      saveHistoryState(canvas);
      updateBackgroundTask(taskId, {
        progress: 100,
        status: "complete",
        message: "Background removed.",
      });
    } catch (error: any) {
      updateBackgroundTask(taskId, {
        progress: 100,
        status: "error",
        message: error?.message || "AI removal failed.",
      });
      addToast(error?.message || "Failed to run AI background removal.", "error");
    } finally {
      setIsSmartProcessing(false);
      setAiProgress("");
      window.setTimeout(() => removeBackgroundTask(taskId), 3000);
    }
  }, [addBackgroundTask, addToast, aiEngine, isSmartProcessing, removeBackgroundTask, saveHistoryState, updateBackgroundTask]);

  const processEdgeRefine = React.useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || isSmartProcessing) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    setIsSmartProcessing(true);
    window.setTimeout(() => {
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      imageData.data.set(refineEdgePixels({
        width: canvas.width,
        height: canvas.height,
        data: imageData.data,
      }));
      ctx.putImageData(imageData, 0, 0);
      saveHistoryState(canvas);
      setIsSmartProcessing(false);
    }, 40);
  }, [isSmartProcessing, saveHistoryState]);

  const processRemoveHalo = React.useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || isSmartProcessing) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    setIsSmartProcessing(true);
    window.setTimeout(() => {
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      imageData.data.set(removeHaloPixels({
        width: canvas.width,
        height: canvas.height,
        data: imageData.data,
      }));
      ctx.putImageData(imageData, 0, 0);
      saveHistoryState(canvas);
      setIsSmartProcessing(false);
    }, 40);
  }, [isSmartProcessing, saveHistoryState]);

  const applyFloodFillProtection = React.useCallback((x: number, y: number, mode: "protect" | "erase") => {
    const canvas = canvasRef.current;
    const maskCanvas = maskCanvasRef.current;
    if (!canvas || !maskCanvas) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx || !maskCtx) return;

    const result = floodFillProtectionMask({
      image: { width: canvas.width, height: canvas.height, data: ctx.getImageData(0, 0, canvas.width, canvas.height).data },
      mask: { width: maskCanvas.width, height: maskCanvas.height, data: maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height).data },
      startX: x,
      startY: y,
      tolerance: smartTolerance,
      mode,
    });

    if (result.changed) {
      applyMaskData(result.data);
      if (canvasRef.current) {
        saveHistoryState(canvasRef.current);
      }
    }
  }, [applyMaskData, saveHistoryState, smartTolerance]);

  const processSmartBrushPath = React.useCallback((mode: "protect" | "erase") => {
    const canvas = canvasRef.current;
    const maskCanvas = maskCanvasRef.current;
    if (!canvas || !maskCanvas || smartPath.length === 0) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx || !maskCtx) return;

    const result = applySmartProtectionPath({
      image: { width: canvas.width, height: canvas.height, data: ctx.getImageData(0, 0, canvas.width, canvas.height).data },
      mask: { width: maskCanvas.width, height: maskCanvas.height, data: maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height).data },
      path: smartPath,
      brushSize,
      smartTolerance,
      mode,
    });

    if (result.changed) {
      applyMaskData(result.data);
      if (canvasRef.current) {
        saveHistoryState(canvasRef.current);
      }
    }
  }, [applyMaskData, brushSize, saveHistoryState, smartPath, smartTolerance]);

  const handleCanvasPointerDown = React.useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!image) return;

    if (activeTool === "pan" || event.button === 1 || event.button === 2) {
      event.preventDefault();
      setIsMainPanning(true);
      setMainDragStart({ x: event.clientX - mainPan.x, y: event.clientY - mainPan.y });
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    const coord = getRelativeCoord(event);

    if (activeTool === "pick_color") {
      getColorAtCoord(coord.x, coord.y);
      setIsDragging(true);
      return;
    }

    if (activeTool === "protect_fill") {
      applyFloodFillProtection(coord.x, coord.y, "protect");
      return;
    }

    if (activeTool === "protect_draw" || activeTool === "protect_erase") {
      if (isSmartBrush) {
        setSmartPath([coord]);
        setIsDragging(true);
        return;
      }

      const maskCtx = maskCanvasRef.current?.getContext("2d", { willReadFrequently: true });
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
  }, [activeTool, applyFloodFillProtection, brushSize, getColorAtCoord, getRelativeCoord, image, isSmartBrush, mainPan.x, mainPan.y]);

  const handleCanvasPointerMove = React.useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (isMainPanning) {
      setMainPan({
        x: event.clientX - mainDragStart.x,
        y: event.clientY - mainDragStart.y,
      });
      return;
    }

    if (!isDragging) return;
    const coord = getRelativeCoord(event);

    if (activeTool === "pick_color") {
      getColorAtCoord(coord.x, coord.y);
      return;
    }

    if (activeTool === "protect_draw" || activeTool === "protect_erase") {
      if (isSmartBrush) {
        setSmartPath((previous) => {
          const last = previous[previous.length - 1];
          if (!last || Math.hypot(coord.x - last.x, coord.y - last.y) > 2) {
            return [...previous, coord];
          }
          return previous;
        });
        return;
      }

      if (lastDrawPt) {
        const maskCtx = maskCanvasRef.current?.getContext("2d", { willReadFrequently: true });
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
      }
      return;
    }

    setDragCurrent(coord);
  }, [activeTool, brushSize, getColorAtCoord, getRelativeCoord, isDragging, isMainPanning, isSmartBrush, lastDrawPt, mainDragStart.x, mainDragStart.y]);

  const handleCanvasPointerUp = React.useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (isMainPanning) {
      setIsMainPanning(false);
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore stale pointer capture state.
      }
      return;
    }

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
      if (isSmartBrush && smartPath.length > 0) {
        processSmartBrushPath(activeTool === "protect_draw" ? "protect" : "erase");
        setSmartPath([]);
      } else if (lastDrawPt && canvasRef.current) {
        saveHistoryState(canvasRef.current);
      }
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
  }, [activeTool, dragCurrent, dragStart, isDragging, isMainPanning, isSmartBrush, lastDrawPt, processSmartBrushPath, saveHistoryState, smartPath.length]);

  const handleMainWheel = React.useCallback((event: React.WheelEvent<HTMLElement>) => {
    if (!image) return;
    if (event.ctrlKey || event.metaKey) {
      const scaleFactor = 0.005;
      const delta = -event.deltaY * scaleFactor;
      const nextZoom = Math.min(Math.max(0.1, mainZoom * Math.exp(delta)), 10);
      setMainZoom(nextZoom);
      return;
    }
    setMainPan((previous) => ({
      x: previous.x - event.deltaX / Math.max(mainZoom, 0.1),
      y: previous.y - event.deltaY / Math.max(mainZoom, 0.1),
    }));
  }, [image, mainZoom]);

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
      const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
      if (maskCtx) {
        maskData = maskCtx.getImageData(startX, startY, width, height).data;
      }
    }

    for (let py = 0; py < height; py += 1) {
      for (let px = 0; px < width; px += 1) {
        const index = (py * width + px) * 4;
        if (pixels[index + 3] === 0) continue;
        if (maskData && maskData[index + 3] > 0) continue;

        const distance = Math.sqrt(
          (targetColor.r - pixels[index]) ** 2 +
          (targetColor.g - pixels[index + 1]) ** 2 +
          (targetColor.b - pixels[index + 2]) ** 2,
        );
        if (distance <= tolerance) {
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
    if (!history[nextIndex]) return;
    setHistoryIndex(nextIndex);
    applyHistoryEntry(history[nextIndex]);
  }, [applyHistoryEntry, history, historyIndex]);

  const redo = React.useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIndex = historyIndex + 1;
    if (!history[nextIndex]) return;
    setHistoryIndex(nextIndex);
    applyHistoryEntry(history[nextIndex]);
  }, [applyHistoryEntry, history, historyIndex]);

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
    link.href = buildUpscaledPngDataUrl(canvas, exportResolution, enhanceExport);
    link.click();
  }, [backgroundEditorSession, enhanceExport, exportResolution]);

  const handleSaveBack = React.useCallback(async () => {
    const canvas = canvasRef.current;
    const session = backgroundEditorSession;
    if (!canvas || !session) return;

    setIsSaving(true);
    try {
      const dataUrl = buildUpscaledPngDataUrl(canvas, exportResolution, enhanceExport);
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
        await fetchPublishedDesigns(true);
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
    enhanceExport,
    exportResolution,
    fetchDesigns,
    fetchPublishedDesigns,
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

  const tools: BackgroundEditorToolDefinition[] = [
    {
      key: "select_area",
      title: "Area",
      copy: "Select a region before removing or erasing.",
      icon: MousePointerSquareDashed,
      activeClassName: "border-emerald-400/35 bg-emerald-500/12 text-white",
    },
    {
      key: "pick_color",
      title: "Pick Color",
      copy: "Sample the background directly from the image.",
      icon: Pipette,
      activeClassName: "border-emerald-400/35 bg-[#06261c] text-white",
    },
    {
      key: "protect_draw",
      title: "Protect",
      copy: "Paint over parts that must stay untouched.",
      icon: Shield,
      activeClassName: "border-emerald-400/35 bg-emerald-500/12 text-white",
    },
    {
      key: "protect_erase",
      title: "Protect Erase",
      copy: "Remove protection paint where needed.",
      icon: Eraser,
      activeClassName: "border-red-500/45 bg-red-500/[0.10] text-white",
    },
    {
      key: "protect_fill",
      title: "Magic Fill",
      copy: "Flood-fill protection within a tolerance.",
      icon: Paintbrush,
      activeClassName: "border-emerald-400/35 bg-[#06261c] text-white",
    },
    {
      key: "pan",
      title: "Pan",
      copy: "Drag to navigate the canvas.",
      icon: Hand,
      activeClassName: "border-white/20 bg-white/[0.07] text-white",
    },
  ];

  return (
    <div className="fixed inset-0 z-[120] flex items-stretch justify-stretch overflow-hidden">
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
        className="relative z-10 flex h-screen w-screen overflow-hidden bg-[#08090c]"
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

        <BackgroundEditorSettingsMenu
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          aiEngine={aiEngine}
          onChangeEngine={setAiEngine}
        />

        <div className="flex min-w-0 flex-1 flex-col border-r border-white/8">
          <BackgroundEditorHeader
            title={backgroundEditorSession.title}
            isSaving={isSaving}
            isSettingsOpen={isSettingsOpen}
            canPreview={Boolean(image)}
            canExport={Boolean(image)}
            canSave={Boolean(image)}
            saveButtonLabel={saveButtonLabel}
            onReplace={() => fileInputRef.current?.click()}
            onPreview={openPreview}
            onExport={handleDownload}
            onSave={() => void handleSaveBack()}
            onToggleSettings={() => setIsSettingsOpen((previous) => !previous)}
            onClose={() => !isSaving && closeBackgroundEditor()}
          />

          <BackgroundEditorStage
            surfaceStyle={getEditorSurfaceStyle(editorSurfaceMode)}
            surfaceMode={editorSurfaceMode}
            isLoadingImage={isLoadingImage}
            loadError={loadError}
            hasImage={Boolean(image)}
            currentSelectionRect={currentSelectionRect}
            smartPath={smartPath}
            brushSize={brushSize}
            canvasSize={canvasSize}
            activeTool={activeTool}
            isMainPanning={isMainPanning}
            mainZoom={mainZoom}
            mainPan={mainPan}
            historyIndex={historyIndex}
            historyLength={history.length}
            canvasRef={canvasRef}
            maskCanvasRef={maskCanvasRef}
            onWheel={handleMainWheel}
            onUpload={() => fileInputRef.current?.click()}
            onCanvasPointerDown={handleCanvasPointerDown}
            onCanvasPointerMove={handleCanvasPointerMove}
            onCanvasPointerUp={handleCanvasPointerUp}
            onZoomOut={() => setMainZoom((previous) => Math.max(0.1, previous - 0.2))}
            onZoomIn={() => setMainZoom((previous) => Math.min(10, previous + 0.2))}
            onResetZoom={() => {
              setMainZoom(1);
              setMainPan({ x: 0, y: 0 });
            }}
            onUndo={undo}
            onRedo={redo}
            onSetSurfaceMode={setEditorSurfaceMode}
          />
        </div>

        <BackgroundEditorSidebar
          imageLoaded={Boolean(image)}
          isSmartProcessing={isSmartProcessing}
          aiProgress={aiProgress}
          activeTool={activeTool}
          tools={tools}
          targetColorHex={rgbToHex(targetColor)}
          tolerance={tolerance}
          smartTolerance={smartTolerance}
          brushSize={brushSize}
          isSmartBrush={isSmartBrush}
          selectionActive={Boolean(selection)}
          historyIndex={historyIndex}
          historyLength={history.length}
          exportResolution={exportResolution}
          enhanceExport={enhanceExport}
          canvasSize={canvasSize}
          onProcessAi={() => void processAIAutoRemove()}
          onEdgeRefine={processEdgeRefine}
          onRemoveHalo={processRemoveHalo}
          onSetTool={(tool) => {
            setActiveTool(tool);
            setSelection(null);
          }}
          onSetTargetColorHex={(hex) => setTargetColor(hexToRgb(hex))}
          onSetTolerance={setTolerance}
          onClearMap={() => {
            clearProtectionMask();
            if (canvasRef.current) {
              saveHistoryState(canvasRef.current);
            }
          }}
          onSetSmartBrush={setIsSmartBrush}
          onSetSmartTolerance={setSmartTolerance}
          onSetBrushSize={setBrushSize}
          onRemoveAll={() => processColorRemoval(null)}
          onRemoveSelection={() => processColorRemoval(selection)}
          onEraseSelection={processEraseArea}
          onUndo={undo}
          onRedo={redo}
          onSetExportResolution={setExportResolution}
          onSetEnhanceExport={setEnhanceExport}
        />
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
            style={previewBg === "checker" ? getEditorSurfaceStyle("dark") : undefined}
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
