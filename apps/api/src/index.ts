import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env } from './types';
import { listsRoutes } from './routes/lists.routes';
import { productsRoutes } from './routes/products.routes';
import { suppliersRoutes } from './routes/suppliers.routes';
import { getCloudflareUsageHandler } from './controllers/cloudflareUsage.controller';
import { requireAdminAuth } from './middleware/adminAuth';
import { D1_QUOTA_ERROR_MESSAGE, getD1QuotaErrorMessage } from './utils/d1Errors';
import { jsonError, jsonOk } from './utils/httpResponse';

const app = new Hono<{ Bindings: Env }>();
const allowedOrigins = new Set([
  'https://ferresur-web.pages.dev',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);
const cloudflarePagesPreviewOrigin = /^https:\/\/([a-z0-9-]+\.)?ferresur-web\.pages\.dev$/;

app.use(
  '/api/*',
  cors({
    origin: (origin) =>
      allowedOrigins.has(origin) || cloudflarePagesPreviewOrigin.test(origin) ? origin : undefined,
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Admin-Token'],
    exposeHeaders: ['X-Drive-File-Id', 'X-Drive-Canonical-Url'],
  })
);

app.get('/api/health', (c) =>
  jsonOk(c, {
    service: 'ferresur-api',
    status: 'healthy',
    timestamp: new Date().toISOString(),
  })
);

// Endpoint liviano para verificar credenciales administrativas desde la UI
app.post('/api/auth/verify', (c) => {
  const configured = c.env.ADMIN_TOKEN?.trim();
  if (!configured) {
    return jsonError(c, 'ADMIN_TOKEN no está configurado en el servidor.', 500);
  }
  const provided =
    c.req.header('X-Admin-Token')?.trim() ||
    (c.req.header('Authorization') || '').replace(/^Bearer\s+/i, '').trim();

  if (!provided || provided !== configured) {
    return jsonError(c, 'Clave administrativa incorrecta.', 401);
  }
  return jsonOk(c, { authenticated: true });
});

app.route('/api/suppliers', suppliersRoutes);
app.route('/api/lists', listsRoutes);
app.route('/api/products', productsRoutes);
app.get('/api/admin/cloudflare-usage', requireAdminAuth, getCloudflareUsageHandler);

app.notFound((c) => jsonError(c, `Ruta no encontrada: ${c.req.path}`, 404));

app.onError((err, c) => {
  console.error('[Ferresur API Error]:', err);
  if (getD1QuotaErrorMessage(err)) {
    return jsonError(c, D1_QUOTA_ERROR_MESSAGE, 503);
  }
  return jsonError(c, 'Ocurrió un error interno procesando la solicitud.', 500);
});

export default app;
