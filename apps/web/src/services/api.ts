import type {
  CustomColumnMapping,
  GlobalProductPriceRow,
  ParsedProductItem,
  ParserDefinition,
  PriceListSummary,
  ProductPriceRow,
  SourceType,
  Supplier,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || '/api';
const ADMIN_TOKEN_STORAGE_KEY = 'ferresur_admin_session_token';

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
    throw new Error(message);
  }

  return payload.data;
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

  getGlobalProducts: async (
    search?: string,
    signal?: AbortSignal
  ): Promise<GlobalProductPriceRow[]> => {
    const pageSize = 500;
    const products: GlobalProductPriceRow[] = [];
    const query = search?.trim();

    for (let offset = 0; ; offset += pageSize) {
      const params = new URLSearchParams({
        limit: String(pageSize),
        offset: String(offset),
      });
      if (query) params.set('q', query);

      const page = await requestJson<GlobalProductPriceRow[]>(`/products?${params}`, { signal });
      products.push(...page);
      if (page.length < pageSize) return products;
    }
  },

  getListWithProducts: (
    listId: string,
    params?: { search?: string; sortBy?: 'name' | 'price' | 'row'; sortDir?: 'asc' | 'desc' }
  ) => {
    const sp = new URLSearchParams();
    if (params?.search?.trim()) sp.set('q', params.search.trim());
    if (params?.sortBy) sp.set('sortBy', params.sortBy);
    if (params?.sortDir) sp.set('sortDir', params.sortDir);
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return requestJson<{ list: PriceListSummary; items: ProductPriceRow[] }>(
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
  }) =>
    requestJson<PriceListSummary>('/lists', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  reimportListFromDriveOrItems: (
    listId: string,
    payload?: {
      items?: ParsedProductItem[];
      parserId?: string;
      parserConfig?: CustomColumnMapping | null;
      driveUrl?: string | null;
    }
  ) =>
    requestJson<PriceListSummary>(`/lists/${encodeURIComponent(listId)}/import`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),

  deleteList: (listId: string) =>
    requestJson<{ deletedId: string }>(`/lists/${encodeURIComponent(listId)}`, {
      method: 'DELETE',
    }),
};
