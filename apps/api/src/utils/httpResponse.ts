import type { Context } from 'hono';

export function jsonOk<T>(c: Context, data: T, status: 200 | 201 = 200) {
  return c.json({ ok: true, data }, status);
}

export function jsonError(
  c: Context,
  message: string,
  status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 500 | 502 = 400,
  details?: unknown
) {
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
