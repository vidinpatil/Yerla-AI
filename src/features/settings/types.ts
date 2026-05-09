export type CacheAction = 'ui' | 'media';

export type CacheDialogState = {
  type: CacheAction;
  phase: 'confirm' | 'running' | 'success' | 'error';
  message?: string;
  detail?: string;
  filesRemoved?: number;
  directoriesRemoved?: number;
  durationMs?: number;
};

export type FullResetPreview = {
  tableCounts: Record<string, number>;
  activePublishJobs: number;
  runtimeFiles: number;
  runtimeFolders: number;
  canRunNow: boolean;
  confirmationText: string;
  willClear: string[];
  willKeep: string[];
  baselineAfterReset: string[];
};

export type FullResetResult = {
  durationMs?: number;
  filesRemoved?: number;
  directoriesRemoved?: number;
  tableCounts?: Record<string, number>;
  baselineRestored?: string[];
  message?: string;
};

export type FullResetDialogState = {
  step: 1 | 2 | 3;
  phase: 'loading' | 'confirm' | 'running' | 'success' | 'error';
  preview: FullResetPreview | null;
  confirmationInput: string;
  backupHandled: boolean;
  message?: string;
  detail?: string;
  result?: FullResetResult;
};
