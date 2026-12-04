import type { MiddlewareHandler } from 'hono';
import type { Env } from '../types';
import { jsonError } from '../utils/httpResponse';

/**
 * Protege todas las operaciones administrativas (alta, importación, reemplazo y eliminación).
 * Las lecturas (GET) permanecen públicas tal como requiere el MVP.
 */
export const requireAdminAuth: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  const configuredToken = c.env.ADMIN_TOKEN?.trim();

  if (!configuredToken) {
    return jsonError(
      c,
      'El servidor no tiene configurado ADMIN_TOKEN. Configuralo en .dev.vars (local) o con wrangler secret put ADMIN_TOKEN.',
      500
    );
  }

  const authHeader = c.req.header('Authorization') ?? '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerToken = c.req.header('X-Admin-Token')?.trim() ?? '';
  const provided = bearerToken || headerToken;

  if (!provided || provided !== configuredToken) {
    return jsonError(
      c,
      'No autorizado. Ingresá una clave administrativa válida para modificar listas o proveedores.',
      401
    );
  }

  await next();
};
