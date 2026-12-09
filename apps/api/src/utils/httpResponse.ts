import type { Context } from 'hono';
import { getD1QuotaErrorMessage } from './d1Errors';

export function jsonOk<T>(c: Context, data: T, status: 200 | 201 = 200) {
  return c.json({ ok: true, data }, status);
}

export function jsonError(
  c: Context,
  message: string,
  status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 500 | 502 | 503 = 400,
  details?: unknown
) {
  const quotaMessage = getD1QuotaErrorMessage(message);
  if (quotaMessage) {
    message = quotaMessage;
    status = 503;
  }

  return c.json(
    {
      ok: false,
      error: {
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    status
  );
}
