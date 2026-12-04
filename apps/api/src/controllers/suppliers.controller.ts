import type { Context } from 'hono';
import { CreateSupplierSchema } from '@ferresur/shared';
import type { Env } from '../types';
import { SuppliersRepository } from '../repositories/suppliers.repository';
import { jsonError, jsonOk } from '../utils/httpResponse';

export async function getSuppliersHandler(c: Context<{ Bindings: Env }>) {
  const repo = new SuppliersRepository(c.env.DB);
  const suppliers = await repo.findAll();
  return jsonOk(c, suppliers);
}

export async function createSupplierHandler(c: Context<{ Bindings: Env }>) {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 'El cuerpo de la solicitud debe ser JSON válido.', 400);
  }

  const parsed = CreateSupplierSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(c, parsed.error.issues[0]?.message || 'Datos inválidos.', 400, parsed.error.flatten());
  }

  const repo = new SuppliersRepository(c.env.DB);
  const existing = await repo.findByName(parsed.data.name);
  if (existing) {
    return jsonError(c, `Ya existe un proveedor registrado con el nombre "${existing.name}".`, 400);
  }

  const supplier = await repo.create(parsed.data.name, parsed.data.defaultParserId || 'auto-configurable');
  return jsonOk(c, supplier, 201);
}
