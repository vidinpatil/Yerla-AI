import React from "react";
import type { DesignAnalysis, InspiredIdea } from "../../types";

type UseInspireCanvasControllerArgs = {
  uploadedImage: string | null;
  uploadedMime: string;
  analysis: DesignAnalysis | null;
  ideasLength: number;
  refineMask: string | null;
  addToast: (message: string, type?: "success" | "error" | "info") => void;
  setUploadedImage: (image: string | null, mime?: string, fileName?: string) => void;
  setAnalysis: (analysis: DesignAnalysis | null) => void;
  setIdeas: (ideas: InspiredIdea[] | ((prev: InspiredIdea[]) => InspiredIdea[])) => void;
  setApprovedIdeaIds: (ids: Set<number> | ((prev: Set<number>) => Set<number>)) => void;
  setRefineMask: (mask: string | null) => void;
  setShowAnalysis: (show: boolean) => void;
};

export function useInspireCanvasController({
  uploadedImage,
  uploadedMime,
  analysis,
  ideasLength,
  refineMask,
  addToast,
  setUploadedImage,
  setAnalysis,
  setIdeas,
  setApprovedIdeaIds,
  setRefineMask,
  setShowAnalysis,
}: UseInspireCanvasControllerArgs) {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const hasSanitizedRestoredState = React.useRef(false);

  const [isDragging, setIsDragging] = React.useState(false);
  const [activeTool, setActiveTool] = React.useState<"clean" | "protect">("clean");
  const [drawMode, setDrawMode] = React.useState<"pencil" | "dot">("pencil");
  const [brushSize, setBrushSize] = React.useState(20);
  const [isDrawing, setIsDrawing] = React.useState(false);

  const stopCanvasGesture = (event: React.MouseEvent | React.TouchEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const handleFile = React.useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/")) {
        addToast("Please upload an image file (PNG, JPG, WEBP)", "error");
        return;
      }
      if (file.size > 20 * 1024 * 1024) {
        addToast("Image must be under 20MB", "error");
        return;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        const result = event.target?.result as string;
        const base64 = result.split(",")[1];
        setUploadedImage(base64, file.type, file.name);
        setAnalysis(null);
        setIdeas([]);
        setApprovedIdeaIds(new Set());
        setRefineMask(null);
      };
      reader.readAsDataURL(file);
    },
    [addToast, setAnalysis, setApprovedIdeaIds, setIdeas, setRefineMask, setUploadedImage],
  );

  const handleDrop = React.useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      setIsDragging(false);
      const file = event.dataTransfer.files[0];
      if (file) {
        handleFile(file);
      }
    },
    [handleFile],
  );

  const handleFileInput = React.useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (file) {
        handleFile(file);
      }
    },
    [handleFile],
  );

  const drawDot = React.useCallback(
    (event: React.MouseEvent | React.TouchEvent) => {
      stopCanvasGesture(event);
      if (!canvasRef.current) return;

      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const rect = canvas.getBoundingClientRect();
      const clientX = "touches" in event ? event.touches[0].clientX : (event as React.MouseEvent).clientX;
      const clientY = "touches" in event ? event.touches[0].clientY : (event as React.MouseEvent).clientY;
      const x = (clientX - rect.left) * (canvas.width / rect.width);
      const y = (clientY - rect.top) * (canvas.height / rect.height);

      ctx.save();
      ctx.fillStyle = activeTool === "clean" ? "#ef4444" : "#22c55e";
      ctx.beginPath();
      ctx.arc(x, y, brushSize / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      setRefineMask(canvas.toDataURL());
    },
    [activeTool, brushSize, setRefineMask],
  );

  const startDrawing = React.useCallback(
    (event: React.MouseEvent | React.TouchEvent) => {
      stopCanvasGesture(event);
      if ("button" in event && event.button !== 0) return;

      if (drawMode === "dot") {
        drawDot(event);
        return;
      }

      setIsDrawing(true);
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const rect = canvas.getBoundingClientRect();
      const clientX = "touches" in event ? event.touches[0].clientX : event.clientX;
      const clientY = "touches" in event ? event.touches[0].clientY : event.clientY;
      const x = (clientX - rect.left) * (canvas.width / rect.width);
      const y = (clientY - rect.top) * (canvas.height / rect.height);

      ctx.save();
      ctx.fillStyle = activeTool === "clean" ? "#ef4444" : "#22c55e";
      ctx.beginPath();
      ctx.arc(x, y, brushSize / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.moveTo(x, y);
    },
    [activeTool, brushSize, drawDot, drawMode],
  );

  const stopDrawing = React.useCallback(
    (event?: React.MouseEvent | React.TouchEvent) => {
      if (event) {
        stopCanvasGesture(event);
      }
      if (drawMode === "pencil") {
        setIsDrawing(false);
      }
      if (canvasRef.current) {
        setRefineMask(canvasRef.current.toDataURL());
      }
    },
    [drawMode, setRefineMask],
  );

  const draw = React.useCallback(
    (event: React.MouseEvent | React.TouchEvent) => {
      stopCanvasGesture(event);
      if (!isDrawing || drawMode !== "pencil" || !canvasRef.current) return;

      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const rect = canvas.getBoundingClientRect();
      const clientX = "touches" in event ? event.touches[0].clientX : event.clientX;
      const clientY = "touches" in event ? event.touches[0].clientY : event.clientY;
      const x = (clientX - rect.left) * (canvas.width / rect.width);
      const y = (clientY - rect.top) * (canvas.height / rect.height);

      ctx.lineWidth = brushSize;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = activeTool === "clean" ? "#ef4444" : "#22c55e";
      ctx.lineTo(x, y);
      ctx.stroke();
    },
    [activeTool, brushSize, drawMode, isDrawing],
  );

  const clearCanvas = React.useCallback(() => {
    if (!canvasRef.current) return;

    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    setRefineMask(null);
  }, [setRefineMask]);

  const openFileDialog = React.useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  React.useEffect(() => {
    if (uploadedImage && canvasRef.current) {
      const canvas = canvasRef.current;
      const img = new Image();
      img.onload = () => {
        canvas.width = img.width;
        canvas.height = img.height;
        if (refineMask) {
          const maskImg = new Image();
          maskImg.onload = () => canvas.getContext("2d")?.drawImage(maskImg, 0, 0);
          maskImg.src = refineMask;
        }
      };
      img.src = `data:${uploadedMime};base64,${uploadedImage}`;
    }
  }, [uploadedImage, uploadedMime]);

  React.useEffect(() => {
    if (!isDrawing) return;

    const previousOverflow = document.body.style.overflow;
    const previousTouchAction = document.body.style.touchAction;
    document.body.style.overflow = "hidden";
    document.body.style.touchAction = "none";
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.touchAction = previousTouchAction;
    };
  }, [isDrawing]);

  React.useEffect(() => {
    if (hasSanitizedRestoredState.current) return;
    if (uploadedImage || (!analysis && ideasLength === 0)) return;

    hasSanitizedRestoredState.current = true;
    setAnalysis(null);
    setIdeas([]);
    setShowAnalysis(false);
    setApprovedIdeaIds(new Set());
    setRefineMask(null);
    addToast(
      "Inspire reference image was not restored after reload, so the old analysis was cleared to avoid mismatched generation.",
      "info",
    );
  }, [
    addToast,
    analysis,
    ideasLength,
    setAnalysis,
    setApprovedIdeaIds,
    setIdeas,
    setRefineMask,
    setShowAnalysis,
    uploadedImage,
  ]);

  return {
    activeTool,
    brushSize,
    canvasRef,
    clearCanvas,
    draw,
    drawMode,
    fileInputRef,
    handleDrop,
    handleFileInput,
    isDragging,
    openFileDialog,
    setActiveTool,
    setBrushSize,
    setDrawMode,
    setIsDragging,
    startDrawing,
    stopDrawing,
  };
}

export type InspireCanvasController = ReturnType<typeof useInspireCanvasController>;
