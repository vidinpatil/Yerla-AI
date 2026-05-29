import type { CSSProperties } from "react";

export type EditorSurfaceMode = "light" | "grey" | "dark" | "white" | "black";

export function getEditorSurfaceStyle(mode: EditorSurfaceMode = "dark"): CSSProperties {
  if (mode === "white") {
    return { backgroundColor: "#ffffff" };
  }
  if (mode === "black") {
    return { backgroundColor: "#000000" };
  }
  if (mode === "light") {
    return {
      backgroundColor: "#d9dde3",
      backgroundImage:
        "linear-gradient(45deg, rgba(255,255,255,0.22) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.22) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.22) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.22) 75%)",
      backgroundSize: "22px 22px",
      backgroundPosition: "0 0, 0 11px, 11px -11px, -11px 0px",
    };
  }
  if (mode === "grey") {
    return {
      backgroundColor: "#2b2f35",
      backgroundImage:
        "linear-gradient(45deg, rgba(255,255,255,0.06) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.06) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.06) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.06) 75%)",
      backgroundSize: "22px 22px",
      backgroundPosition: "0 0, 0 11px, 11px -11px, -11px 0px",
    };
  }
  return {
    backgroundColor: "#14151a",
    backgroundImage:
      "linear-gradient(45deg, rgba(255,255,255,0.055) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.055) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.055) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.055) 75%)",
    backgroundSize: "18px 18px",
    backgroundPosition: "0 0, 0 9px, 9px -9px, -9px 0",
  };
}
