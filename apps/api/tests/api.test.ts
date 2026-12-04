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
});
