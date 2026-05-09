import type {
  ApiKey,
  Design,
  GeminiDiagnostics,
  Keyword,
  LogEntry,
  PrintifyBlueprint,
  PrintifyConfigState,
  PrintifyDiagnostics,
  PrintifyJob,
  PrintifyMockups,
  PrintifyPreflight,
  PrintifyPrintArea,
  PrintifyProvider,
  SeoPreview,
  PrintifyVariant,
  Stats,
  Trend,
} from '../types';
import { fetchWithRetry } from '../utils/fetchWithRetry';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetchWithRetry(url, init);
  if (!response.ok) {
    let message = `Request failed for ${url}`;
    try {
      const errorBody = await response.json() as any;
      message = errorBody?.error || errorBody?.message || message;
    } catch {
      message = `${message} (${response.status} ${response.statusText})`;
    }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

function withQuery(url: string, params: Record<string, string | number | null | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `${url}?${query}` : url;
}

export async function getStats(): Promise<Stats> {
  return fetchJson<Stats>('/api/stats');
}

export async function getTrends(): Promise<Trend[]> {
  const data = await fetchJson<unknown>('/api/trends');
  return Array.isArray(data) ? (data as Trend[]) : [];
}

export async function getKeywords(): Promise<Keyword[]> {
  const data = await fetchJson<unknown>('/api/keywords');
  return Array.isArray(data) ? (data as Keyword[]) : [];
}

export async function getDesigns(): Promise<Design[]> {
  const data = await fetchJson<unknown>('/api/designs');
  return Array.isArray(data) ? (data as Design[]) : [];
}

export async function getPublishedDesigns(page: number = 1): Promise<{ designs: Design[], total: number, page: number, hasMore: boolean }> {
  const data = await fetchJson<any>(`/api/designs/published?page=${page}&limit=50`);
  if (!data || !Array.isArray(data.designs)) {
    return { designs: [], total: 0, page, hasMore: false };
  }
  return data;
}

export async function getApiKeys(): Promise<ApiKey[]> {
  const data = await fetchJson<unknown>('/api/keys');
  return Array.isArray(data) ? (data as ApiKey[]) : [];
}

export async function getPrintifyConfig(): Promise<PrintifyConfigState & { apiKey?: string }> {
  return fetchJson<PrintifyConfigState & { apiKey?: string }>('/api/printify/config');
}

export async function getPrintifyJobs(): Promise<PrintifyJob[]> {
  const data = await fetchJson<unknown>('/api/printify/jobs');
  return Array.isArray(data) ? (data as PrintifyJob[]) : [];
}

export async function getPrintifyPreflight(designId: number, options?: { storeIds?: number[]; templateIds?: number[] }): Promise<PrintifyPreflight> {
  return fetchJson<PrintifyPreflight>(withQuery(`/api/printify/preflight/${designId}`, {
    storeIds: options?.storeIds?.join(',') || "",
    templateIds: options?.templateIds?.join(',') || "",
  }));
}

export async function getPrintifySeoPreview(designId: number, options?: { storeId?: number | null; templateId?: number | null }): Promise<SeoPreview> {
  return fetchJson<SeoPreview>(withQuery(`/api/printify/seo-preview/${designId}`, {
    storeId: options?.storeId || "",
    templateId: options?.templateId || "",
  }));
}

export async function retryPrintifyJob(jobId: number): Promise<{ success: boolean; retryJobId: number }> {
  return fetchJson<{ success: boolean; retryJobId: number }>(`/api/printify/jobs/${jobId}/retry`, {
    method: 'POST',
  });
}

export async function getPrintifyBlueprints(storeId?: number | null): Promise<PrintifyBlueprint[]> {
  const data = await fetchJson<unknown>(withQuery('/api/printify/blueprints', { storeId }));
  return Array.isArray(data) ? (data as PrintifyBlueprint[]) : [];
}

export async function getPrintifyProviders(blueprintId: string, storeId?: number | null): Promise<PrintifyProvider[]> {
  const data = await fetchJson<unknown>(withQuery(`/api/printify/blueprints/${blueprintId}/providers`, { storeId }));
  return Array.isArray(data) ? (data as PrintifyProvider[]) : [];
}

export async function getPrintifyVariants(
  blueprintId: string,
  providerId: string,
  storeId?: number | null,
): Promise<{ variants: PrintifyVariant[]; printAreas: PrintifyPrintArea[] }> {
  const data = await fetchJson<unknown>(withQuery(`/api/printify/blueprints/${blueprintId}/providers/${providerId}/variants`, { storeId }));
  if (!data || typeof data !== 'object') {
    return { variants: [], printAreas: [] };
  }

  const result = data as { variants?: unknown; printAreas?: unknown };
  return {
    variants: Array.isArray(result.variants) ? (result.variants as PrintifyVariant[]) : [],
    printAreas: Array.isArray(result.printAreas) ? (result.printAreas as PrintifyPrintArea[]) : [],
  };
}

export async function getPrintifyMockups(
  blueprintId: string,
  providerId: string,
  storeId?: number | null,
): Promise<PrintifyMockups> {
  const data = await fetchJson<unknown>(withQuery(`/api/printify/blueprints/${blueprintId}/providers/${providerId}/mockups`, { storeId }));
  if (!data || typeof data !== 'object') {
    return { images: [] };
  }

  const result = data as { images?: unknown };
  return {
    images: Array.isArray(result.images) ? (result.images as PrintifyMockups['images']) : [],
  };
}

export async function getLogs(level?: string): Promise<LogEntry[]> {
  const url = level && level !== 'all' ? `/api/logs?level=${level}` : '/api/logs';
  const data = await fetchJson<unknown>(url);
  return Array.isArray(data) ? (data as LogEntry[]) : [];
}

export async function getGeminiDiagnostics(): Promise<GeminiDiagnostics> {
  return fetchJson<GeminiDiagnostics>('/api/diagnostics/gemini');
}

export async function getPrintifyDiagnostics(storeId?: number | null): Promise<PrintifyDiagnostics> {
  return fetchJson<PrintifyDiagnostics>(withQuery('/api/printify/diagnostics', { storeId }));
}
