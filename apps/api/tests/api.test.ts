import { describe, expect, it, vi } from 'vitest';
import app from '../src/index';
import type { Env } from '../src/types';

function createMockEnv(adminToken = 'secreto-test'): Env {
  return {
    DB: {} as D1Database,
    ADMIN_TOKEN: adminToken,
    MAX_FILE_SIZE_BYTES: '10485760',
  };
}

describe('Seguridad y rutas básicas de Ferresur API', () => {
  for (const origin of [
    'https://ferresur-web.pages.dev',
    'https://9936dcd9.ferresur-web.pages.dev',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ]) {
    it(`permite el preflight PATCH desde ${origin}`, async () => {
      const res = await app.request(
        '/api/lists/list-1',
        {
          method: 'OPTIONS',
          headers: {
            Origin: origin,
            'Access-Control-Request-Method': 'PATCH',
            'Access-Control-Request-Headers': 'content-type,x-admin-token',
          },
        },
        createMockEnv()
      );

      expect(res.status).toBe(204);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin);
      expect(res.headers.get('Access-Control-Allow-Methods')?.split(',')).toEqual([
        'GET',
        'POST',
        'PUT',
        'PATCH',
        'DELETE',
        'OPTIONS',
      ]);
      expect(res.headers.get('Access-Control-Allow-Headers')).toContain('Content-Type');
      expect(res.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
      expect(res.headers.get('Access-Control-Allow-Headers')).toContain('X-Admin-Token');
    });
  }

  it('permite el preflight DELETE desde producción y previews de Cloudflare Pages', async () => {
    for (const origin of [
      'https://ferresur-web.pages.dev',
      'https://9936dcd9.ferresur-web.pages.dev',
    ]) {
      const res = await app.request(
        '/api/lists/list-1',
        {
          method: 'OPTIONS',
          headers: {
            Origin: origin,
            'Access-Control-Request-Method': 'DELETE',
            'Access-Control-Request-Headers': 'content-type,x-admin-token',
          },
        },
        createMockEnv()
      );

      expect(res.status).toBe(204);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin);
      expect(res.headers.get('Access-Control-Allow-Methods')).toContain('DELETE');
    }
  });

  for (const origin of [
    'https://ferresur-web.pages.dev.attacker.example',
    'https://attacker-ferresur-web.pages.dev',
    'http://9936dcd9.ferresur-web.pages.dev',
    'https://attacker.pages.dev',
  ]) {
    it(`rechaza el preflight desde el origen no permitido ${origin}`, async () => {
      const res = await app.request(
        '/api/lists/list-1',
        {
          method: 'OPTIONS',
          headers: {
            Origin: origin,
            'Access-Control-Request-Method': 'PATCH',
          },
        },
        createMockEnv()
      );

      expect(res.status).toBe(204);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
    });
  }

  it('responde correctamente en GET /api/health', async () => {
    const res = await app.request('/api/health', {}, createMockEnv());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { service: string } };
    expect(body.ok).toBe(true);
    expect(body.data.service).toBe('ferresur-api');
  });

  it('protege el endpoint de consumo Cloudflare y reporta credenciales faltantes', async () => {
    const unauthorized = await app.request('/api/admin/cloudflare-usage', {}, createMockEnv());
    expect(unauthorized.status).toBe(401);

    const configured = createMockEnv();
    const response = await app.request(
      '/api/admin/cloudflare-usage',
      { headers: { 'X-Admin-Token': 'secreto-test' } },
      configured
    );
    const body = (await response.json()) as {
      ok: boolean;
      data: { configured: boolean; message: string };
    };

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.data.configured).toBe(false);
    expect(body.data.message).toContain('CF_ACCOUNT_ID');
    expect(body.data.message).toContain('CF_API_TOKEN');
  });

  it('devuelve un mensaje claro cuando D1 rechaza una consulta por cuota', async () => {
    const env = createMockEnv();
    env.DB = {
      prepare: () => {
        throw new Error('D1_ERROR: daily read quota exceeded');
      },
    } as unknown as D1Database;

    const origin = 'https://9936dcd9.ferresur-web.pages.dev';
    const res = await app.request('/api/products', { headers: { Origin: origin } }, env);
    const body = (await res.json()) as {
      ok: boolean;
      error: { message: string };
    };

    expect(res.status).toBe(503);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(body.ok).toBe(false);
    expect(body.error.message).toContain('límite de uso de la base D1');
  });

  it('bloquea con 401 las operaciones administrativas sin token válido', async () => {
    const res = await app.request(
      '/api/suppliers',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Proveedor Test' }),
      },
      createMockEnv('clave-real')
    );
    expect(res.status).toBe(401);
  });

  it('actualiza el nombre de una lista y rechaza nombres vacíos o demasiado cortos', async () => {
    const listRow = {
      id: 'list-1',
      supplier_id: 'supplier-1',
      supplier_name: 'Ferretería Central',
      name: 'Lista anterior',
      source_type: 'upload',
      drive_url: null,
      r2_object_key: null,
      parser_id: 'auto-configurable',
      parser_config_json: null,
      imported_at: '2025-01-15T00:00:00.000Z',
      latest_price_date: '2025-01-15',
      item_count: 12,
      last_import_status: 'success',
      last_import_error: null,
      created_at: '2025-01-01T00:00:00.000Z',
    };
    const db = {
      prepare: (sql: string) => {
        const statement = {
          values: [] as unknown[],
          bind(...values: unknown[]) {
            statement.values = values;
            return statement;
          },
          first: async () => listRow,
          run: async () => {
            if (sql.startsWith('UPDATE price_lists SET name')) {
              listRow.name = String(statement.values[0]);
            }
            return { meta: { changes: 1 } };
          },
        };
        return statement;
      },
    } as unknown as D1Database;
    const env = createMockEnv();
    env.DB = db;

    const res = await app.request(
      '/api/lists/list-1',
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://ferresur-web.pages.dev',
          'X-Admin-Token': 'secreto-test',
        },
        body: JSON.stringify({ name: 'Lista nueva' }),
      },
      env
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://ferresur-web.pages.dev');
    const body = (await res.json()) as { ok: boolean; data: { name: string } };
    expect(body.data.name).toBe('Lista nueva');

    const invalidRes = await app.request(
      '/api/lists/list-1',
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': 'secreto-test',
        },
        body: JSON.stringify({ name: '  ' }),
      },
      env
    );
    expect(invalidRes.status).toBe(400);
  });

  it('elimina por ID una lista entre dos con el mismo nombre', async () => {
    const listRows = [
      {
        id: 'older-list',
        supplier_id: 'supplier-1',
        supplier_name: 'San Antonio',
        name: 'San Antonio 21-12-26',
        source_type: 'upload',
        drive_url: null,
        r2_object_key: null,
        parser_id: 'auto-configurable',
        parser_config_json: null,
        imported_at: '2026-12-21T15:52:00.000Z',
        latest_price_date: '2026-12-21',
        item_count: 5505,
        last_import_status: 'success',
        last_import_error: null,
        created_at: '2026-12-21T15:52:00.000Z',
      },
      {
        id: 'newer-list',
        supplier_id: 'supplier-1',
        supplier_name: 'San Antonio',
        name: 'San Antonio 21-12-26',
        source_type: 'upload',
        drive_url: null,
        r2_object_key: null,
        parser_id: 'auto-configurable',
        parser_config_json: null,
        imported_at: '2026-12-21T16:29:00.000Z',
        latest_price_date: '2026-12-21',
        item_count: 5505,
        last_import_status: 'success',
        last_import_error: null,
        created_at: '2026-12-21T16:29:00.000Z',
      },
    ];
    const products = [
      ...Array.from({ length: 5505 }, (_, index) => ({
        id: `older-product-${index}`,
        listId: 'older-list',
      })),
      { id: 'newer-product', listId: 'newer-list' },
    ];
    const db = {
      prepare: (sql: string) => {
        const statement = {
          sql,
          values: [] as unknown[],
          bind(...values: unknown[]) {
            statement.values = values;
            return statement;
          },
          first: async () => {
            if (sql === 'SELECT r2_object_key FROM price_lists WHERE id = ?') {
              const exists = listRows.some((list) => list.id === statement.values[0]);
              return exists ? { r2_object_key: null } : null;
            }
            if (sql === 'SELECT COUNT(*) AS row_count FROM products WHERE list_id = ?') {
              return {
                row_count: products.filter((product) => product.listId === statement.values[0])
                  .length,
              };
            }
            if (sql.includes('FROM price_lists pl') && sql.includes('WHERE pl.id = ?')) {
              return listRows.find((list) => list.id === statement.values[0]) ?? null;
            }
            throw new Error(`Consulta inesperada: ${sql}`);
          },
          run: async () => {
            if (
              /^DELETE FROM products\s+WHERE rowid IN \(\s*SELECT rowid FROM products WHERE list_id = \? LIMIT 150\s*\)/.test(
                sql
              )
            ) {
              const matching = products
                .filter((product) => product.listId === statement.values[0])
                .slice(0, 150);
              const matchingIds = new Set(matching.map((product) => product.id));
              products.splice(
                0,
                products.length,
                ...products.filter((product) => !matchingIds.has(product.id))
              );
              return { meta: { changes: matching.length } };
            }
            if (sql === 'DELETE FROM price_lists WHERE id = ?') {
              const index = listRows.findIndex((list) => list.id === statement.values[0]);
              if (index === -1) return { meta: { changes: 0 } };
              listRows.splice(index, 1);
              return { meta: { changes: 1 } };
            }
            throw new Error(`Borrado inesperado: ${sql}`);
          },
        };
        return statement;
      },
    } as unknown as D1Database;
    const env = createMockEnv();
    env.DB = db;

    let remaining = 5505;
    let deleted = false;
    let requests = 0;
    while (!deleted) {
      const res = await app.request(
        '/api/lists/older-list',
        {
          method: 'DELETE',
          headers: {
            Origin: 'https://ferresur-web.pages.dev',
            'X-Admin-Token': 'secreto-test',
          },
        },
        env
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://ferresur-web.pages.dev');
      const body = (await res.json()) as {
        ok: boolean;
        data: { deleted: boolean; remaining: number };
      };
      expect(body.ok).toBe(true);
      remaining = Math.max(remaining - 150, 0);
      deleted = remaining === 0;
      expect(body.data).toEqual({ deleted, remaining });
      requests += 1;
    }

    expect(requests).toBe(37);
    expect(products).toEqual([{ id: 'newer-product', listId: 'newer-list' }]);
    expect(listRows.map((list) => list.id)).toEqual(['newer-list']);

    const retry = await app.request(
      '/api/lists/older-list',
      { method: 'DELETE', headers: { 'X-Admin-Token': 'secreto-test' } },
      env
    );
    expect(await retry.json()).toMatchObject({
      ok: true,
      data: { deleted: true, remaining: 0 },
    });
  });

  it('devuelve y registra el error real de D1 en la ruta autenticada de borrado', async () => {
    const d1Message = 'D1_ERROR: SQLITE_CORRUPT_VTAB';
    const env = createMockEnv();
    env.DB = {
      prepare: () => {
        throw new Error(d1Message);
      },
    } as unknown as D1Database;
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const res = await app.request(
        '/api/lists/list-1',
        {
          method: 'DELETE',
          headers: { 'X-Admin-Token': 'secreto-test' },
        },
        env
      );
      const body = (await res.json()) as {
        ok: boolean;
        error: { message: string; details: { cause: string } };
      };

      expect(res.status).toBe(500);
      expect(body.ok).toBe(false);
      expect(body.error.message).toContain(d1Message);
      expect(body.error.details.cause).toBe(d1Message);
      expect(errorLog).toHaveBeenCalledWith(
        '[DELETE /api/lists/list-1] No se pudo eliminar la lista:',
        expect.any(Error)
      );
    } finally {
      errorLog.mockRestore();
    }
  });

  it.each([
    'D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.',
    'D1_ERROR: Too many resources consumed',
  ])('devuelve 503 y conserva el error de D1 sobrecargado: %s', async (d1Message) => {
    const env = createMockEnv();
    env.DB = {
      prepare: () => {
        throw new Error(d1Message);
      },
    } as unknown as D1Database;
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const res = await app.request(
        '/api/lists/list-1',
        {
          method: 'DELETE',
          headers: { 'X-Admin-Token': 'secreto-test' },
        },
        env
      );
      const body = (await res.json()) as {
        ok: boolean;
        error: { message: string; details: { cause: string } };
      };

      expect(res.status).toBe(503);
      expect(body.ok).toBe(false);
      expect(body.error.message).toContain(d1Message);
      expect(body.error.details.cause).toBe(d1Message);
    } finally {
      errorLog.mockRestore();
    }
  });

  it('expone públicamente el catálogo de parsers disponibles en GET /api/lists/parsers', async () => {
    const res = await app.request('/api/lists/parsers', {}, createMockEnv());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: Array<{ id: string }> };
    expect(body.ok).toBe(true);
    expect(body.data.some((p) => p.id === 'auto-configurable')).toBe(true);
  });

  it('devuelve productos globales con lista asociada y búsqueda paginada', async () => {
    type MockStatement = {
      sql: string;
      values: unknown[];
      bind: (...values: unknown[]) => MockStatement;
      all: () => Promise<{ results: Array<Record<string, unknown>> }>;
    };
    const preparedStatements: MockStatement[] = [];
    const db = {
      prepare: (sql: string) => {
        const statement: MockStatement = {
          sql,
          values: [],
          bind(...values) {
            statement.values = values;
            return statement;
          },
          all: async () => ({
            results: products.map((product) => ({ ...product, total_count: 41 })),
          }),
        };
        preparedStatements.push(statement);
        return statement;
      },
    } as unknown as D1Database;
    const products = Array.from({ length: 31 }, (_, index) => ({
      id: `price-${index + 1}`,
      product_id: `product-${index + 1}`,
      list_id: 'list-1',
      code: `CL-${index + 1}`,
      name: 'Clavo',
      price: 125.5,
      normal_price: 110,
      price_date: '2025-01-15',
      currency: 'ARS',
      unit: 'kg',
      row_number: index + 4,
      list_name: 'Lista diciembre',
      supplier_name: 'Ferretería Central',
    }));
    const env = createMockEnv();
    env.DB = db;

    const res = await app.request(
      '/api/products?q=clavo&offset=10&dateFrom=2025-01-01&dateTo=2025-01-31',
      {},
      env
    );

    expect(res.status).toBe(200);
    expect(preparedStatements).toHaveLength(1);
    expect(preparedStatements[0].sql).toContain('INNER JOIN price_lists pl ON pl.id = pi.list_id');
    expect(preparedStatements[0].sql).toContain('INNER JOIN suppliers s ON s.id = pl.supplier_id');
    expect(preparedStatements[0].sql).toContain("pi.import_id = COALESCE(pl.active_import_id, 'legacy')");
    expect(preparedStatements[0].sql).toContain('COUNT(*) AS total_count');
    expect(preparedStatements[0].values).toEqual([
      '("clavo"* OR "punta"*)',
      '2025-01-01',
      '2025-01-31',
      26,
      10,
    ]);

    const body = (await res.json()) as {
      ok: boolean;
      data: {
        items: Array<{
          listName: string;
          supplierName: string;
          normalPrice: number | null;
          priceDate: string;
        }>;
        hasMore: boolean;
        totalCount: number;
      };
    };
    expect(body.ok).toBe(true);
    expect(body.data.hasMore).toBe(true);
    expect(body.data.totalCount).toBe(41);
    expect(body.data.items).toHaveLength(25);
    expect(body.data.items[0]).toMatchObject({
      listName: 'Lista diciembre',
      supplierName: 'Ferretería Central',
      normalPrice: 110,
      priceDate: '2025-01-15',
    });
  });

  it('devuelve metadatos de listas con su última fecha sin seleccionar productos', async () => {
    let preparedSql = '';
    const db = {
      prepare: (sql: string) => {
        preparedSql = sql;
        return {
          all: async () => ({
            results: [
              {
                id: 'list-1',
                supplier_id: 'supplier-1',
                supplier_name: 'Ferretería Central',
                name: 'Lista enero',
                source_type: 'upload',
                drive_url: null,
                parser_id: 'auto-configurable',
                parser_config_json: null,
                imported_at: '2025-01-15T00:00:00.000Z',
                latest_price_date: '2025-01-14',
                item_count: 24,
                last_import_status: 'success',
                last_import_error: null,
                created_at: '2025-01-01T00:00:00.000Z',
              },
            ],
          }),
        };
      },
    } as unknown as D1Database;
    const env = createMockEnv();
    env.DB = db;

    const res = await app.request('/api/lists', {}, env);

    expect(res.status).toBe(200);
    expect(preparedSql).toContain('pl.item_count');
    expect(preparedSql).toContain('AS latest_price_date');
    expect(preparedSql).not.toContain('FROM products');
    const body = (await res.json()) as {
      ok: boolean;
      data: Array<{ itemCount: number; latestPriceDate: string }>;
    };
    expect(body.data[0]).toMatchObject({ itemCount: 24, latestPriceDate: '2025-01-14' });
  });

  it('devuelve un catálogo liviano de listas sin configuración ni lectura de productos', async () => {
    let preparedSql = '';
    const db = {
      prepare: (sql: string) => {
        preparedSql = sql;
        return {
          all: async () => ({
            results: [
              {
                id: 'list-1',
                supplier_name: 'Ferretería Central',
                name: 'Lista enero',
                item_count: 24,
                imported_at: '2025-01-15T00:00:00.000Z',
              },
            ],
          }),
        };
      },
    } as unknown as D1Database;
    const env = createMockEnv();
    env.DB = db;

    const res = await app.request('/api/lists/catalog', {}, env);

    expect(res.status).toBe(200);
    expect(preparedSql).toContain('pl.item_count');
    expect(preparedSql).toContain('pl.imported_at');
    expect(preparedSql).not.toContain('parser_config_json');
    expect(preparedSql).not.toContain('price_items');
    const body = (await res.json()) as {
      ok: boolean;
      data: Array<{
        id: string;
        supplierName: string;
        name: string;
        itemCount: number;
        importedAt: string;
      }>;
    };
    expect(body.data[0]).toEqual({
      id: 'list-1',
      supplierName: 'Ferretería Central',
      name: 'Lista enero',
      itemCount: 24,
      importedAt: '2025-01-15T00:00:00.000Z',
    });
  });

  it('rechaza filtros de fecha inválidos', async () => {
    const res = await app.request('/api/products?dateFrom=15-01-2025', {}, createMockEnv());
    expect(res.status).toBe(400);
  });

  it('no devuelve el catálogo completo si la búsqueda solo contiene símbolos', async () => {
    let preparedSql = '';
    const db = {
      prepare: (sql: string) => {
        preparedSql = sql;
        return {
          bind: () => ({
            all: async () => ({ results: [] }),
          }),
        };
      },
    } as unknown as D1Database;
    const env = createMockEnv();
    env.DB = db;

    const res = await app.request('/api/products?q=%20-%20', {}, env);

    expect(res.status).toBe(200);
    expect(preparedSql).toContain('AND 0');
  });

  it('filtra y pagina los productos vigentes de una lista por fecha', async () => {
    let productSql = '';
    let productBindings: unknown[] = [];
    const listRow = {
      id: 'list-1',
      supplier_id: 'supplier-1',
      supplier_name: 'Ferretería Central',
      name: 'Lista enero',
      source_type: 'upload',
      drive_url: null,
      drive_file_id: null,
      r2_object_key: null,
      parser_id: 'auto-configurable',
      parser_config_json: null,
      imported_at: '2025-01-15T00:00:00.000Z',
      item_count: 21,
      last_import_status: 'success',
      last_import_error: null,
      created_at: '2025-01-15T00:00:00.000Z',
    };
    const db = {
      prepare: (sql: string) => {
        const statement = {
          bind: (...values: unknown[]) => {
            if (sql.includes('FROM price_items pi')) {
              productSql = sql;
              productBindings = values;
            }
            return statement;
          },
          first: async () => listRow,
          all: async () => ({
            results: [
              {
                id: 'price-2',
                product_id: 'product-2',
                list_id: 'list-1',
                code: 'CL-02',
                name: 'Clavo 2"',
                price: 250,
                normal_price: 200,
                price_date: '2025-01-10',
                currency: 'ARS',
                unit: 'kg',
                row_number: 5,
              },
            ],
          }),
        };
        return statement;
      },
    } as unknown as D1Database;
    const env = createMockEnv();
    env.DB = db;

    const res = await app.request(
      '/api/lists/list-1/products?dateFrom=2025-01-01&sortBy=date&sortDir=desc&limit=30&offset=10',
      {},
      env
    );

    expect(res.status).toBe(200);
    expect(productSql).not.toContain('COUNT(');
    expect(productSql).toContain("pi.import_id = COALESCE(pl.active_import_id, 'legacy')");
    expect(productBindings).toEqual(['list-1', '2025-01-01', 26, 10]);
    const body = (await res.json()) as {
      ok: boolean;
      data: { items: Array<{ normalPrice: number; priceDate: string }>; hasMore: boolean };
    };
    expect(body.data.hasMore).toBe(false);
    expect(body.data.items[0]).toMatchObject({ normalPrice: 200, priceDate: '2025-01-10' });
  });
});
