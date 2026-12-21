import type {
  CustomColumnMapping,
  CloudflareUsage,
  GlobalProductPriceRow,
  PaginatedResult,
  ParsedProductItem,
  ParserDefinition,
  PriceListCatalogItem,
  PriceListSummary,
  ProductPriceRow,
  SourceType,
  Supplier,
} from '../types';
import { MAX_IMPORT_BATCH_SIZE, MAX_PRODUCT_PAGE_SIZE } from '@ferresur/shared';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || '/api';
const ADMIN_TOKEN_STORAGE_KEY = 'ferresur_admin_session_token';
const GET_CACHE_TTL_MS = 45_000;
const GET_CACHE_MAX_ENTRIES = 24;
const getResponseCache = new Map<string, { expiresAt: number; value: unknown }>();
const inFlightGetRequests = new Map<string, Promise<unknown>>();
let getCacheGeneration = 0;

export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export function getStoredAdminToken(): string {
  return sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) || '';
}

export function setStoredAdminToken(token: string): void {
  if (token.trim()) {
    sessionStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token.trim());
  } else {
    sessionStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();
  const cacheable = method === 'GET' && !init?.signal && init?.cache !== 'no-store';
  if (method !== 'GET') {
    getCacheGeneration += 1;
    getResponseCache.clear();
    inFlightGetRequests.clear();
  }

  if (cacheable) {
    const cached = getResponseCache.get(path);
    if (cached && cached.expiresAt > Date.now()) return cached.value as T;
    if (cached) getResponseCache.delete(path);
    const pending = inFlightGetRequests.get(path);
    if (pending) return (await pending) as T;
  }

  const generation = getCacheGeneration;
  const request = performJsonRequest<T>(path, init);
  if (!cacheable) return request;

  inFlightGetRequests.set(path, request);
  try {
    const data = await request;
    if (generation === getCacheGeneration) {
      getResponseCache.set(path, {
        expiresAt: Date.now() + GET_CACHE_TTL_MS,
        value: data,
      });
      if (getResponseCache.size > GET_CACHE_MAX_ENTRIES) {
        const oldestKey = getResponseCache.keys().next().value;
        if (oldestKey) getResponseCache.delete(oldestKey);
      }
    }
    return data;
  } finally {
    if (inFlightGetRequests.get(path) === request) inFlightGetRequests.delete(path);
  }
}

async function performJsonRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const adminToken = getStoredAdminToken();
  const headers = new Headers(init?.headers || {});
  if (!headers.has('Content-Type') && !(init?.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (adminToken) {
    headers.set('X-Admin-Token', adminToken);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  const payload = (await res.json().catch(() => null)) as
    | { ok: true; data: T }
    | { ok: false; error?: { message?: string } }
    | null;

  if (!res.ok || !payload || !payload.ok) {
    const message =
      (payload && !payload.ok && payload.error?.message) ||
      `Error de comunicación con la API (${res.status})`;
    throw new ApiRequestError(message, res.status);
  }

  return payload.data;
}

async function uploadProductBatches(
  listId: string,
  items: ParsedProductItem[],
  metadata: {
    sourceType?: SourceType;
    parserId?: string;
    parserConfig?: CustomColumnMapping | null;
    driveUrl?: string | null;
  }
): Promise<PriceListSummary> {
  const { importId } = await requestJson<{ importId: string }>(
    `/lists/${encodeURIComponent(listId)}/import/start`,
    {
      method: 'POST',
      body: JSON.stringify(metadata),
    }
  );

  try {
    for (let offset = 0; offset < items.length; offset += MAX_IMPORT_BATCH_SIZE) {
      const batch = items.slice(offset, offset + MAX_IMPORT_BATCH_SIZE);
      await requestJson<{ accepted: number }>(
        `/lists/${encodeURIComponent(listId)}/import/batch`,
        {
          method: 'POST',
          body: JSON.stringify({ importId, items: batch }),
        }
      );
    }

    return await requestJson<PriceListSummary>(
      `/lists/${encodeURIComponent(listId)}/import/complete`,
      {
        method: 'POST',
        body: JSON.stringify({
          ...metadata,
          importId,
          itemCount: items.length,
        }),
      }
    );
  } catch (error) {
    try {
      await requestJson<{ failed: boolean }>(
        `/lists/${encodeURIComponent(listId)}/import/fail`,
        {
          method: 'POST',
          body: JSON.stringify({
            importId,
            message: error instanceof Error ? error.message : 'Falló la carga de productos.',
          }),
        }
      );
    } catch (cleanupError) {
      const primaryMessage =
        error instanceof Error ? error.message : 'Falló la carga de productos.';
      const cleanupMessage =
        cleanupError instanceof Error ? cleanupError.message : 'No se pudo cerrar el lote.';
      throw new Error(`${primaryMessage} Además, no se pudo cerrar la importación: ${cleanupMessage}`);
    }
    throw error;
  }
}

export const apiService = {
  verifyAdminToken: (token: string) =>
    fetch(`${API_BASE}/auth/verify`, {
      method: 'POST',
      headers: { 'X-Admin-Token': token.trim() },
    }).then(async (r) => {
      if (!r.ok) {
        const body = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message || 'Clave administrativa inválida.');
      }
      return true;
    }),

  getLists: (search?: string) => {
    const qs = search?.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
    return requestJson<PriceListSummary[]>(`/lists${qs}`);
  },

  getListCatalog: () => requestJson<PriceListCatalogItem[]>('/lists/catalog'),

  getGlobalProducts: (
    search?: string,
    filters?: {
      limit?: number;
      offset?: number;
    }
  ): Promise<PaginatedResult<GlobalProductPriceRow>> => {
    const params = new URLSearchParams({
      limit: String(filters?.limit ?? MAX_PRODUCT_PAGE_SIZE),
      offset: String(filters?.offset ?? 0),
    });
    if (search?.trim()) params.set('q', search.trim());
    return requestJson<PaginatedResult<GlobalProductPriceRow>>(`/products?${params}`);
  },

  getCloudflareUsage: () =>
    requestJson<CloudflareUsage>('/admin/cloudflare-usage', { cache: 'no-store' }),

  getListWithProducts: (
    listId: string,
    params?: {
      search?: string;
      sortBy?: 'name' | 'price' | 'row';
      sortDir?: 'asc' | 'desc';
      limit?: number;
      offset?: number;
    }
  ) => {
    const sp = new URLSearchParams();
    if (params?.search?.trim()) sp.set('q', params.search.trim());
    if (params?.sortBy) sp.set('sortBy', params.sortBy);
    if (params?.sortDir) sp.set('sortDir', params.sortDir);
    if (params?.limit) sp.set('limit', String(params.limit));
    if (params?.offset !== undefined) sp.set('offset', String(params.offset));
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return requestJson<{ list: PriceListSummary; items: ProductPriceRow[]; hasMore: boolean }>(
      `/lists/${encodeURIComponent(listId)}/products${qs}`
    );
  },

  getSuppliers: () => requestJson<Supplier[]>('/suppliers'),

  createSupplier: (name: string, defaultParserId = 'auto-configurable') =>
    requestJson<Supplier>('/suppliers', {
      method: 'POST',
      body: JSON.stringify({ name, defaultParserId }),
    }),

  getParsers: () => requestJson<ParserDefinition[]>('/lists/parsers'),

  downloadGoogleDriveWorkbookBinary: async (url: string): Promise<{
    buffer: ArrayBuffer;
    canonicalUrl: string;
  }> => {
    const adminToken = getStoredAdminToken();
    const res = await fetch(`${API_BASE}/lists/gdrive/fetch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { 'X-Admin-Token': adminToken } : {}),
      },
      body: JSON.stringify({ url, returnBinary: true }),
    });

    if (!res.ok) {
      const errJson = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      throw new Error(errJson?.error?.message || 'No se pudo obtener el archivo desde Google Drive.');
    }

    const buffer = await res.arrayBuffer();
    const canonicalUrl = res.headers.get('X-Drive-Canonical-Url') || url;
    return { buffer, canonicalUrl };
  },

  createListWithItems: (payload: {
    supplierId: string;
    name: string;
    sourceType: SourceType;
    driveUrl?: string | null;
    parserId: string;
    parserConfig?: CustomColumnMapping | null;
    items: ParsedProductItem[];
  }) => {
    const { items, ...metadata } = payload;
    return requestJson<PriceListSummary>('/lists', {
      method: 'POST',
      body: JSON.stringify(metadata),
    }).then((list) => uploadProductBatches(list.id, items, metadata));
  },

  reimportListFromDriveOrItems: (
    listId: string,
    payload?: {
      items?: ParsedProductItem[];
      sourceType?: SourceType;
      parserId?: string;
      parserConfig?: CustomColumnMapping | null;
      driveUrl?: string | null;
    }
  ) => {
    if (payload?.items) {
      const { items, ...metadata } = payload;
      return uploadProductBatches(listId, items, metadata);
    }
    return requestJson<PriceListSummary>(`/lists/${encodeURIComponent(listId)}/import`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    });
  },

  updateListName: (listId: string, name: string) =>
    requestJson<PriceListSummary>(`/lists/${encodeURIComponent(listId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),

  deleteList: (listId: string) =>
    requestJson<{ deleted: boolean; remaining: number }>(
      `/lists/${encodeURIComponent(listId)}`,
      {
        method: 'DELETE',
      }
    ),
};
