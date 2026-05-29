import type { ComponentType } from "react";

export type SelectionBox = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type EditorTool =
  | "pan"
  | "select_area"
  | "pick_color"
  | "protect_draw"
  | "protect_erase"
  | "protect_fill";

export type PreviewBackground = "checker" | "black" | "white";

export type BackgroundEditorAiEngine = "browser" | "local";

export type BackgroundEditorToolDefinition = {
  key: EditorTool;
  title: string;
  copy: string;
  icon: ComponentType<{ size?: number; className?: string }>;
  activeClassName: string;
};
