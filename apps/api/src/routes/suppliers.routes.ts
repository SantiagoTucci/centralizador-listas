import { Hono } from 'hono';
import type { Env } from '../types';
import { createSupplierHandler, getSuppliersHandler } from '../controllers/suppliers.controller';
import { requireAdminAuth } from '../middleware/adminAuth';

export const suppliersRoutes = new Hono<{ Bindings: Env }>();

suppliersRoutes.get('/', getSuppliersHandler);
suppliersRoutes.post('/', requireAdminAuth, createSupplierHandler);
