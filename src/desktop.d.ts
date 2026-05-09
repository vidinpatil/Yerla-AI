export {};

type DesktopShellState = {
  isFullscreen: boolean;
  isMaximized: boolean;
};

declare global {
  interface Window {
    __TAURI__?: {
      core?: {
        invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
      };
      event?: {
        listen: <T = unknown>(
          event: string,
          handler: (payload: { event: string; id: number; payload: T }) => void,
        ) => Promise<() => void>;
      };
    };
  }
}
