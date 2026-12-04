import type { Context } from 'hono';
import type { Env } from '../types';
import { ListsRepository } from '../repositories/lists.repository';
import { jsonError, jsonOk } from '../utils/httpResponse';

export async function getGlobalProductsHandler(c: Context<{ Bindings: Env }>) {
  const q = c.req.query('q');
  const limitRaw = Number(c.req.query('limit') ?? 200);
  const repo = new ListsRepository(c.env.DB);
  const products = await repo.findGlobalProducts(q, Number.isFinite(limitRaw) ? limitRaw : 200);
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
