import { Hono } from 'hono';
import type { Env } from '../types';
import { getGlobalProductsHandler, getProductByIdHandler } from '../controllers/products.controller';

export const productsRoutes = new Hono<{ Bindings: Env }>();

productsRoutes.get('/', getGlobalProductsHandler);
productsRoutes.get('/:id', getProductByIdHandler);
