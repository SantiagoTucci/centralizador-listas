import { Hono } from 'hono';
import type { Env } from '../types';
import {
  createListHandler,
  deleteListHandler,
  appendListImportBatchHandler,
  completeListImportHandler,
  failListImportHandler,
  fetchGoogleDrivePreviewHandler,
  getListCatalogHandler,
  getListByIdHandler,
  getListProductsHandler,
  getListsHandler,
  getParsersHandler,
  reimportListHandler,
  startListImportHandler,
  updateListNameHandler,
  uploadListFileHandler,
} from '../controllers/lists.controller';
import { requireAdminAuth } from '../middleware/adminAuth';

export const listsRoutes = new Hono<{ Bindings: Env }>();

// Consulta pública
listsRoutes.get('/parsers', getParsersHandler);
listsRoutes.get('/catalog', getListCatalogHandler);
listsRoutes.get('/', getListsHandler);
listsRoutes.get('/:id', getListByIdHandler);
listsRoutes.get('/:id/products', getListProductsHandler);

// Operaciones administrativas protegidas
listsRoutes.patch('/:id', requireAdminAuth, updateListNameHandler);
listsRoutes.post('/gdrive/fetch', requireAdminAuth, fetchGoogleDrivePreviewHandler);
listsRoutes.post('/upload', requireAdminAuth, uploadListFileHandler);
listsRoutes.post('/', requireAdminAuth, createListHandler);
listsRoutes.post('/:id/import/start', requireAdminAuth, startListImportHandler);
listsRoutes.post('/:id/import/batch', requireAdminAuth, appendListImportBatchHandler);
listsRoutes.post('/:id/import/complete', requireAdminAuth, completeListImportHandler);
listsRoutes.post('/:id/import/fail', requireAdminAuth, failListImportHandler);
listsRoutes.post('/:id/import', requireAdminAuth, reimportListHandler);
listsRoutes.delete('/:id', requireAdminAuth, deleteListHandler);
