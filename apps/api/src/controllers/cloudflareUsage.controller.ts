import type { Context } from 'hono';
import type { Env } from '../types';
import { getCloudflareUsage } from '../services/cloudflareUsage.service';
import { jsonError, jsonOk } from '../utils/httpResponse';

export async function getCloudflareUsageHandler(c: Context<{ Bindings: Env }>) {
  try {
    return jsonOk(c, await getCloudflareUsage(c.env));
  } catch (error) {
    console.error('[Cloudflare Usage Analytics Error]:', error);
    return jsonError(c, 'No se pudieron consultar las métricas de Cloudflare Analytics.', 502);
  }
}
