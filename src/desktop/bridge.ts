export type DesktopRuntime = "tauri";

export type DesktopShellState = {
  isFullscreen: boolean;
  isMaximized: boolean;
};

export type DesktopBridge = {
  runtime: DesktopRuntime;
  isDesktopApp: true;
  getShellState: () => Promise<DesktopShellState>;
  toggleTaskbarVisibility: () => Promise<DesktopShellState>;
  setTitlebarColor: (color: string) => Promise<void>;
  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<void>;
  closeWindow: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  onShellStateChange: (listener: (state: DesktopShellState) => void) => () => void;
};

function createTauriBridge(): DesktopBridge | null {
  if (typeof window === "undefined" || !window.__TAURI__?.core?.invoke) {
    return null;
  }

  const invoke = window.__TAURI__.core.invoke;
  const eventApi = window.__TAURI__.event;

  return {
    runtime: "tauri",
    isDesktopApp: true,
    getShellState: () => invoke<DesktopShellState>("desktop_get_shell_state"),
    toggleTaskbarVisibility: () => invoke<DesktopShellState>("desktop_toggle_taskbar"),
    setTitlebarColor: async (color) => {
      await invoke("desktop_set_titlebar_color", { color });
    },
    minimizeWindow: async () => {
      await invoke("desktop_minimize_window");
    },
    toggleMaximizeWindow: async () => {
      await invoke("desktop_toggle_maximize_window");
    },
    closeWindow: async () => {
      await invoke("desktop_close_window");
    },
    openExternal: async (url) => {
      await invoke("desktop_open_external", { url });
    },
    onShellStateChange: (listener) => {
      if (!eventApi?.listen) {
        return () => {};
      }

      let disposed = false;
      let unlisten: null | (() => void) = null;
      const pending = eventApi.listen<DesktopShellState>("desktop:shell-state", (event) => {
        listener(event.payload);
      }).then((nextUnlisten) => {
        if (disposed) {
          nextUnlisten();
          return;
        }
        unlisten = nextUnlisten;
      }).catch((error) => {
        console.error("[DesktopBridge] Failed to subscribe to shell state", error);
      });

      return () => {
        disposed = true;
        if (unlisten) {
          unlisten();
          return;
        }
        void pending;
      };
    },
  };
}

export function getDesktopBridge(): DesktopBridge | null {
  return createTauriBridge();
}
