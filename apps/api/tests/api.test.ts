import { describe, expect, it } from 'vitest';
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
  it('responde correctamente en GET /api/health', async () => {
    const res = await app.request('/api/health', {}, createMockEnv());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { service: string } };
    expect(body.ok).toBe(true);
    expect(body.data.service).toBe('ferresur-api');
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

  it('expone públicamente el catálogo de parsers disponibles en GET /api/lists/parsers', async () => {
    const res = await app.request('/api/lists/parsers', {}, createMockEnv());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: Array<{ id: string }> };
    expect(body.ok).toBe(true);
    expect(body.data.some((p) => p.id === 'auto-configurable')).toBe(true);
  });

  it('devuelve productos globales con lista asociada y búsqueda paginada', async () => {
    let preparedSql = '';
    let boundValues: unknown[] = [];
    const statement = {
      bind: (...values: unknown[]) => {
        boundValues = values;
        return statement;
      },
      all: async () => ({
        results: [
          {
            id: 'price-1',
            product_id: 'product-1',
            list_id: 'list-1',
            code: 'CL-01',
            name: 'Clavo',
            price: 125.5,
            currency: 'ARS',
            unit: 'kg',
            row_number: 4,
            list_name: 'Lista diciembre',
            supplier_name: 'Ferretería Central',
          },
        ],
      }),
    };
    const db = {
      prepare: (sql: string) => {
        preparedSql = sql;
        return statement;
      },
    } as unknown as D1Database;
    const env = createMockEnv();
    env.DB = db;

    const res = await app.request('/api/products?q=clavo&limit=2&offset=10', {}, env);

    expect(res.status).toBe(200);
    expect(preparedSql).toContain('INNER JOIN price_lists pl ON pl.id = pi.list_id');
    expect(preparedSql).toContain('INNER JOIN suppliers s ON s.id = pl.supplier_id');
    expect(boundValues).toEqual(['%clavo%', '%clavo%', '%clavo%', '%clavo%', 2, 10]);

    const body = (await res.json()) as {
      ok: boolean;
      data: Array<{ listName: string; supplierName: string }>;
    };
    expect(body.ok).toBe(true);
    expect(body.data[0]).toMatchObject({
      listName: 'Lista diciembre',
      supplierName: 'Ferretería Central',
    });
  });
});
