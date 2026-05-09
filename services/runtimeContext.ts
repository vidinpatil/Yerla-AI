let runtimeBaseUrl = "";

export function setRuntimeBaseUrl(baseUrl: string) {
  runtimeBaseUrl = String(baseUrl || "").trim();
}

export function getRuntimeBaseUrl() {
  return runtimeBaseUrl;
}
