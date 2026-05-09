import { getDesktopBridge } from "./bridge";

function shouldHandleExternalLink(anchor: HTMLAnchorElement, href: URL) {
  if (href.protocol !== "http:" && href.protocol !== "https:") {
    return false;
  }

  if (anchor.target === "_blank") {
    return true;
  }

  return href.origin !== window.location.origin;
}

export function installDesktopExternalLinkBridge() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  const desktopBridge = getDesktopBridge();
  if (!desktopBridge) {
    return () => {};
  }

  const handleDocumentClick = (event: MouseEvent) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const anchor = target.closest("a[href]");
    if (!(anchor instanceof HTMLAnchorElement)) {
      return;
    }

    try {
      const href = new URL(anchor.href, window.location.href);
      if (!shouldHandleExternalLink(anchor, href)) {
        return;
      }

      event.preventDefault();
      void desktopBridge.openExternal(href.toString());
    } catch {
      // Ignore malformed href values and let the browser/runtime handle them.
    }
  };

  document.addEventListener("click", handleDocumentClick);
  return () => {
    document.removeEventListener("click", handleDocumentClick);
  };
}
