import type { Context } from 'hono';
import { MAX_PRODUCT_PAGE_SIZE, PriceDateSchema } from '@ferresur/shared';
import type { Env } from '../types';
import { ListsRepository } from '../repositories/lists.repository';
import { jsonError, jsonOk } from '../utils/httpResponse';

export async function getGlobalProductsHandler(c: Context<{ Bindings: Env }>) {
  const q = c.req.query('q');
  const limitRaw = Number(c.req.query('limit') ?? MAX_PRODUCT_PAGE_SIZE);
  const offsetRaw = Number(c.req.query('offset') ?? 0);
  const dateFromRaw = c.req.query('dateFrom');
  const dateToRaw = c.req.query('dateTo');
  const dateFrom = dateFromRaw ? PriceDateSchema.safeParse(dateFromRaw) : null;
  const dateTo = dateToRaw ? PriceDateSchema.safeParse(dateToRaw) : null;
  if ((dateFrom && !dateFrom.success) || (dateTo && !dateTo.success)) {
    return jsonError(c, 'Las fechas deben tener el formato AAAA-MM-DD.', 400);
  }
  if (dateFrom?.success && dateTo?.success && dateFrom.data > dateTo.data) {
    return jsonError(c, 'La fecha inicial no puede ser posterior a la fecha final.', 400);
  }

  const repo = new ListsRepository(c.env.DB);
  const products = await repo.findGlobalProducts({
    search: q,
    limit: Number.isSafeInteger(limitRaw) ? limitRaw : MAX_PRODUCT_PAGE_SIZE,
    offset: Number.isSafeInteger(offsetRaw) ? offsetRaw : 0,
    dateFrom: dateFrom?.success ? dateFrom.data : undefined,
    dateTo: dateTo?.success ? dateTo.data : undefined,
    sortDir: c.req.query('sortDir') === 'asc' ? 'asc' : 'desc',
  });
  return jsonOk(c, products);
}

export async function getProductByIdHandler(c: Context<{ Bindings: Env }>) {
  const id = c.req.param('id');
  if (!id) {
    return jsonError(c, 'Falta el identificador del producto.', 400);
  }

  const repo = new ListsRepository(c.env.DB);
  const product = await repo.findProductById(id);
  if (!product) {
    return jsonError(c, 'Producto no encontrado.', 404);
  }
  return jsonOk(c, product);
}
