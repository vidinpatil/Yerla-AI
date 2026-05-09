import type { AppState } from "../slices/types";

export type SliceSet = (
  partial: Partial<AppState> | ((state: AppState) => Partial<AppState>)
) => void;

export type SliceGet = () => AppState;
