import type { Context } from 'hono';
import {
  CreateListSchema,
  CustomColumnMappingSchema,
  CompleteListImportSchema,
  FailListImportSchema,
  ImportItemsBatchSchema,
  ImportBatchPayloadSchema,
  MAX_PRODUCT_PAGE_SIZE,
  PriceDateSchema,
  parseGoogleDriveUrl,
  StartListImportSchema,
  UpdateListNameSchema,
  type CustomColumnMapping,
} from '@ferresur/shared';
import type { Env } from '../types';
import { listAvailableParsers, parseExcelBuffer } from '../parsers/index';
import { ListsRepository } from '../repositories/lists.repository';
import { SuppliersRepository } from '../repositories/suppliers.repository';
import { downloadExcelFromGoogleDrive } from '../services/googleDrive.service';
import { archiveOriginalExcelInR2, deleteArchivedExcelFromR2 } from '../services/r2Storage.service';
import { getD1QuotaErrorMessage } from '../utils/d1Errors';
import { jsonError, jsonOk } from '../utils/httpResponse';

const DEFAULT_MAX_BYTES = 10 * 1024 * 1024; // 10 MB

function getMaxFileSizeBytes(env: Env): number {
  const parsed = Number(env.MAX_FILE_SIZE_BYTES);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_BYTES;
}

function validateExcelFilename(filename: string): boolean {
  const lower = filename.toLowerCase().trim();
  return lower.endsWith('.xlsx') || lower.endsWith('.xls');
}

export async function getParsersHandler(c: Context<{ Bindings: Env }>) {
  return jsonOk(c, listAvailableParsers());
}

export async function getListsHandler(c: Context<{ Bindings: Env }>) {
  const q = c.req.query('q');
  const repo = new ListsRepository(c.env.DB);
  const lists = await repo.findAll(q);
  return jsonOk(c, lists);
}

export async function getListCatalogHandler(c: Context<{ Bindings: Env }>) {
  const repo = new ListsRepository(c.env.DB);
  return jsonOk(c, await repo.findCatalog());
}

export async function getListByIdHandler(c: Context<{ Bindings: Env }>) {
  const id = c.req.param('id');
  if (!id) {
    return jsonError(c, 'Falta el identificador de la lista.', 400);
  }

  const repo = new ListsRepository(c.env.DB);
  const list = await repo.findById(id);
  if (!list) {
    return jsonError(c, 'La lista de precios solicitada no existe.', 404);
  }
  return jsonOk(c, list);
}

export async function updateListNameHandler(c: Context<{ Bindings: Env }>) {
  const id = c.req.param('id');
  if (!id) {
    return jsonError(c, 'Falta el identificador de la lista.', 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 'Cuerpo JSON inválido.', 400);
  }

  const parsed = UpdateListNameSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(c, parsed.error.issues[0]?.message || 'Nombre de lista inválido.', 400);
  }

  const repo = new ListsRepository(c.env.DB);
  const existing = await repo.findById(id);
  if (!existing) {
    return jsonError(c, 'La lista de precios solicitada no existe.', 404);
  }

  const updated = await repo.updateName(id, parsed.data.name);
  if (!updated && existing.name !== parsed.data.name) {
    return jsonError(c, 'La lista de precios solicitada no existe.', 404);
  }
  return jsonOk(c, { ...existing, name: parsed.data.name });
}

export async function getListProductsHandler(c: Context<{ Bindings: Env }>) {
  const id = c.req.param('id');
  if (!id) {
    return jsonError(c, 'Falta el identificador de la lista.', 400);
  }

  const search = c.req.query('q');
  const sortByRaw = c.req.query('sortBy');
  const sortDirRaw = c.req.query('sortDir');
  const limitRaw = Number(c.req.query('limit') ?? MAX_PRODUCT_PAGE_SIZE);
  const offsetRaw = Number(c.req.query('offset') ?? 0);
  const dateFromRaw = c.req.query('dateFrom');
  const dateToRaw = c.req.query('dateTo');
  const dateFrom = dateFromRaw === undefined ? null : PriceDateSchema.safeParse(dateFromRaw);
  const dateTo = dateToRaw === undefined ? null : PriceDateSchema.safeParse(dateToRaw);
  if ((dateFrom && !dateFrom.success) || (dateTo && !dateTo.success)) {
    return jsonError(c, 'Las fechas deben tener el formato AAAA-MM-DD.', 400);
  }
  if (dateFrom?.success && dateTo?.success && dateFrom.data > dateTo.data) {
    return jsonError(c, 'La fecha inicial no puede ser posterior a la fecha final.', 400);
  }

  const sortBy =
    sortByRaw === 'name' || sortByRaw === 'price' || sortByRaw === 'date'
      ? sortByRaw
      : 'row';
  const sortDir = sortDirRaw === 'desc' ? 'desc' : 'asc';

  const repo = new ListsRepository(c.env.DB);
  const list = await repo.findById(id);
  if (!list) {
    return jsonError(c, 'La lista de precios solicitada no existe.', 404);
  }

  const items = await repo.findProductsByList({
    listId: id,
    search,
    dateFrom: dateFrom?.success ? dateFrom.data : undefined,
    dateTo: dateTo?.success ? dateTo.data : undefined,
    sortBy,
    sortDir,
    limit: Number.isSafeInteger(limitRaw) ? limitRaw : MAX_PRODUCT_PAGE_SIZE,
    offset: Number.isSafeInteger(offsetRaw) ? offsetRaw : 0,
  });

  return jsonOk(c, {
    list,
    items: items.items,
    hasMore: items.hasMore,
  });
}

/**
 * Descarga un archivo Excel desde Google Drive de forma segura en el backend (evita CORS y nunca expone tokens),
 * y devuelve el binario al administrador o su vista previa procesada.
 */
export async function fetchGoogleDrivePreviewHandler(c: Context<{ Bindings: Env }>) {
  let body: { url?: string; parserId?: string; parserConfig?: unknown; returnBinary?: boolean };
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 'Solicitud JSON inválida.', 400);
  }

  if (!body.url || typeof body.url !== 'string') {
    return jsonError(c, 'Debés proporcionar una URL de Google Drive.', 400);
  }

  const maxBytes = getMaxFileSizeBytes(c.env);

  try {
    const downloaded = await downloadExcelFromGoogleDrive(body.url, maxBytes, {
      apiKey: c.env.GOOGLE_DRIVE_API_KEY,
    });

    // Modo binario para que el frontend pueda inspeccionar hojas/columnas interactivamente con SheetJS en memoria local
    if (body.returnBinary) {
      return new Response(downloaded.buffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'X-Drive-File-Id': downloaded.parsedUrl.fileId,
          'X-Drive-Canonical-Url': downloaded.parsedUrl.canonicalUrl,
        },
      });
    }

    let validatedConfig: CustomColumnMapping | null = null;
    if (body.parserConfig) {
      const cfg = CustomColumnMappingSchema.safeParse(body.parserConfig);
      if (cfg.success) validatedConfig = cfg.data;
    }

    const preview = parseExcelBuffer(
      downloaded.buffer,
      body.parserId || 'auto-configurable',
      validatedConfig
    );

    return jsonOk(c, {
      driveFileId: downloaded.parsedUrl.fileId,
      canonicalUrl: downloaded.parsedUrl.canonicalUrl,
      preview: {
        ...preview,
        sampleItems: preview.items.slice(0, 25),
        totalDetectedItems: preview.items.length,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al obtener el archivo de Google Drive.';
    return jsonError(c, msg, 422);
  }
}

/**
 * POST /api/lists
 * Crea una lista (desde URL de Google Drive o con ítems ya validados tras la vista previa) y persiste sus productos.
 */
export async function createListHandler(c: Context<{ Bindings: Env }>) {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 'Cuerpo JSON inválido.', 400);
  }

  const parsed = CreateListSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(c, parsed.error.issues[0]?.message || 'Datos de lista inválidos.', 400, parsed.error.flatten());
  }

  const suppliersRepo = new SuppliersRepository(c.env.DB);
  const supplier = await suppliersRepo.findById(parsed.data.supplierId);
  if (!supplier) {
    return jsonError(c, 'El proveedor seleccionado no existe.', 404);
  }

  let driveFileId: string | null = null;
  let canonicalDriveUrl: string | null = null;

  if (parsed.data.sourceType === 'gdrive') {
    if (!parsed.data.driveUrl) {
      return jsonError(c, 'Debés ingresar la URL de Google Drive para este origen.', 400);
    }
    try {
      const driveInfo = parseGoogleDriveUrl(parsed.data.driveUrl);
      driveFileId = driveInfo.fileId;
      canonicalDriveUrl = driveInfo.canonicalUrl;
    } catch (err) {
      return jsonError(c, err instanceof Error ? err.message : 'URL de Google Drive inválida.', 400);
    }
  }

  const listsRepo = new ListsRepository(c.env.DB);
  const listId = await listsRepo.createMetadata({
    supplierId: parsed.data.supplierId,
    name: parsed.data.name,
    sourceType: parsed.data.sourceType,
    driveUrl: canonicalDriveUrl,
    driveFileId,
    parserId: parsed.data.parserId,
    parserConfig: parsed.data.parserConfig ?? null,
  });

  // Si ya vienen los ítems verificados en la vista previa, los guardamos de forma atómica
  if (parsed.data.items && parsed.data.items.length > 0) {
    await listsRepo.replaceListItemsAtomically({
      listId,
      items: parsed.data.items,
      parserId: parsed.data.parserId,
      parserConfig: parsed.data.parserConfig ?? null,
      driveUrl: canonicalDriveUrl,
      driveFileId,
    });
  }

  const created = await listsRepo.findById(listId);
  return jsonOk(c, created, 201);
}

export async function startListImportHandler(c: Context<{ Bindings: Env }>) {
  const listId = c.req.param('id');
  if (!listId) return jsonError(c, 'Falta el identificador de la lista.', 400);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 'Cuerpo JSON inválido.', 400);
  }
  const parsed = StartListImportSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(c, parsed.error.issues[0]?.message || 'Datos de importación inválidos.', 400);
  }

  const repo = new ListsRepository(c.env.DB);
  if (!(await repo.findById(listId))) {
    return jsonError(c, 'La lista que intentás actualizar no existe.', 404);
  }

  try {
    const importId = await repo.beginListImport(listId);
    return jsonOk(c, { importId }, 201);
  } catch (error) {
    return jsonError(
      c,
      error instanceof Error ? error.message : 'No se pudo iniciar la importación.',
      409
    );
  }
}

export async function appendListImportBatchHandler(c: Context<{ Bindings: Env }>) {
  const listId = c.req.param('id');
  if (!listId) return jsonError(c, 'Falta el identificador de la lista.', 400);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 'Cuerpo JSON inválido.', 400);
  }
  const parsed = ImportItemsBatchSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(c, parsed.error.issues[0]?.message || 'Lote de productos inválido.', 400);
  }

  const repo = new ListsRepository(c.env.DB);
  try {
    await repo.appendListImportItems(listId, parsed.data.importId, parsed.data.items);
    return jsonOk(c, { accepted: parsed.data.items.length });
  } catch (error) {
    return jsonError(
      c,
      error instanceof Error ? error.message : 'No se pudo guardar el lote de productos.',
      409
    );
  }
}

export async function completeListImportHandler(c: Context<{ Bindings: Env }>) {
  const listId = c.req.param('id');
  if (!listId) return jsonError(c, 'Falta el identificador de la lista.', 400);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 'Cuerpo JSON inválido.', 400);
  }
  const parsed = CompleteListImportSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(c, parsed.error.issues[0]?.message || 'Datos de importación inválidos.', 400);
  }

  const repo = new ListsRepository(c.env.DB);
  const existing = await repo.findById(listId);
  if (!existing) return jsonError(c, 'La lista que intentás actualizar no existe.', 404);

  let driveFileId: string | undefined;
  const sourceType = parsed.data.sourceType ?? existing.sourceType;
  let canonicalUrl: string | null = null;
  if (sourceType === 'gdrive') {
    const driveUrl = parsed.data.driveUrl ?? existing.driveUrl;
    if (!driveUrl) {
      return jsonError(c, 'Debés ingresar la URL de Google Drive para este origen.', 400);
    }
    try {
      const driveInfo = parseGoogleDriveUrl(driveUrl);
      driveFileId = driveInfo.fileId;
      canonicalUrl = driveInfo.canonicalUrl;
    } catch (error) {
      return jsonError(
        c,
        error instanceof Error ? error.message : 'URL de Google Drive inválida.',
        400
      );
    }
  }

  try {
    await repo.completeListImport({
      listId,
      importId: parsed.data.importId,
      itemCount: parsed.data.itemCount,
      sourceType,
      parserId: parsed.data.parserId,
      parserConfig: parsed.data.parserConfig,
      driveUrl: canonicalUrl,
      driveFileId,
    });
  } catch (error) {
    return jsonError(
      c,
      error instanceof Error ? error.message : 'No se pudo finalizar la importación.',
      409
    );
  }

  return jsonOk(c, await repo.findById(listId));
}

export async function failListImportHandler(c: Context<{ Bindings: Env }>) {
  const listId = c.req.param('id');
  if (!listId) return jsonError(c, 'Falta el identificador de la lista.', 400);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 'Cuerpo JSON inválido.', 400);
  }
  const parsed = FailListImportSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(c, parsed.error.issues[0]?.message || 'Datos de importación inválidos.', 400);
  }

  const repo = new ListsRepository(c.env.DB);
  try {
    await repo.failListImport(listId, parsed.data.importId, parsed.data.message);
    return jsonOk(c, { failed: true });
  } catch (error) {
    return jsonError(
      c,
      error instanceof Error ? error.message : 'No se pudo cerrar el lote de importación.',
      409
    );
  }
}

/**
 * POST /api/lists/upload
 * Permite subir un archivo Excel multipart/form-data directamente al backend,
 * validarlo, respaldarlo opcionalmente en Cloudflare R2 y guardar la lista en D1.
 */
export async function uploadListFileHandler(c: Context<{ Bindings: Env }>) {
  let formData: FormData;
  try {
    formData = await c.req.formData();
  } catch {
    return jsonError(c, 'Se esperaba un formulario multipart/form-data con el archivo Excel.', 400);
  }

  const fileEntry = formData.get('file');
  const supplierId = String(formData.get('supplierId') ?? '').trim();
  const name = String(formData.get('name') ?? '').trim();
  const parserId = String(formData.get('parserId') ?? 'auto-configurable').trim();
  const parserConfigStr = formData.get('parserConfig');
  const dryRun = String(formData.get('dryRun') ?? 'false') === 'true';

  if (!(fileEntry instanceof File)) {
    return jsonError(c, 'Debés adjuntar un archivo Excel (.xlsx o .xls).', 400);
  }

  if (!validateExcelFilename(fileEntry.name)) {
    return jsonError(c, 'Formato de archivo no permitido. Solo se aceptan archivos .xlsx o .xls.', 400);
  }

  const maxBytes = getMaxFileSizeBytes(c.env);
  if (fileEntry.size === 0 || fileEntry.size > maxBytes) {
    return jsonError(
      c,
      `El tamaño del archivo es inválido o supera el límite de ${Math.round(maxBytes / (1024 * 1024))} MB.`,
      413
    );
  }

  let parserConfig: CustomColumnMapping | null = null;
  if (typeof parserConfigStr === 'string' && parserConfigStr.trim()) {
    try {
      const parsedCfg = CustomColumnMappingSchema.safeParse(JSON.parse(parserConfigStr));
      if (parsedCfg.success) parserConfig = parsedCfg.data;
    } catch {
      return jsonError(c, 'Configuración de columnas JSON inválida.', 400);
    }
  }

  const buffer = await fileEntry.arrayBuffer();
  let parseResult;
  try {
    parseResult = parseExcelBuffer(buffer, parserId, parserConfig);
  } catch {
    return jsonError(c, 'No se pudo leer el archivo Excel. Verificá que no esté dañado ni protegido con contraseña.', 422);
  }

  // Modo vista previa desde servidor
  if (dryRun) {
    return jsonOk(c, parseResult);
  }

  if (!supplierId || name.length < 2) {
    return jsonError(c, 'Indicá un proveedor válido y un nombre para la lista.', 400);
  }

  if (parseResult.hasCriticalErrors) {
    return jsonError(
      c,
      parseResult.issues[0]?.message || 'La importación presenta errores críticos y no puede publicarse.',
      422,
      { issues: parseResult.issues }
    );
  }

  const suppliersRepo = new SuppliersRepository(c.env.DB);
  const supplier = await suppliersRepo.findById(supplierId);
  if (!supplier) {
    return jsonError(c, 'El proveedor seleccionado no existe.', 404);
  }

  const listsRepo = new ListsRepository(c.env.DB);
  const listId = await listsRepo.createMetadata({
    supplierId,
    name,
    sourceType: 'upload',
    parserId,
    parserConfig,
  });

  const r2Key = await archiveOriginalExcelInR2(c.env.FILES_BUCKET, listId, fileEntry.name, buffer);

  await listsRepo.replaceListItemsAtomically({
    listId,
    items: parseResult.items,
    parserId,
    parserConfig,
    r2ObjectKey: r2Key,
  });

  const saved = await listsRepo.findById(listId);
  return jsonOk(c, saved, 201);
}

/**
 * POST /api/lists/:id/import
 * Re-importa / actualiza una lista existente:
 * - Si el cuerpo envía `items` ya validados desde vista previa (archivo nuevo o Google Drive), reemplaza atómicamente.
 * - Si no envía `items` y la lista tiene `driveUrl`, vuelve a descargar el archivo actualizado desde Google Drive,
 *   interpreta fórmulas y reemplaza los productos vigentes sin duplicar ni afectar otras listas.
 */
export async function reimportListHandler(c: Context<{ Bindings: Env }>) {
  const id = c.req.param('id');
  if (!id) {
    return jsonError(c, 'Falta el identificador de la lista.', 400);
  }

  const listsRepo = new ListsRepository(c.env.DB);
  const existing = await listsRepo.findById(id);

  if (!existing) {
    return jsonError(c, 'La lista que intentás actualizar no existe.', 404);
  }

  const contentType = c.req.header('content-type') || '';

  // Caso A: El cliente envía un lote JSON con productos pre-validados (o cuerpo vacío para re-sincronizar desde Google Drive)
  if (contentType.includes('application/json') || !contentType) {
    let rawBody: Record<string, unknown> = {};
    if (contentType.includes('application/json')) {
      try {
        rawBody = (await c.req.json()) as Record<string, unknown>;
      } catch {
        rawBody = {};
      }
    }

    if (Array.isArray(rawBody.items)) {
      const validated = ImportBatchPayloadSchema.safeParse(rawBody);
      if (!validated.success) {
        return jsonError(
          c,
          validated.error.issues[0]?.message || 'Lote de productos inválido.',
          400,
          validated.error.flatten()
        );
      }

      const sourceType = validated.data.sourceType ?? existing.sourceType;
      let driveFileId: string | undefined;
      let canonicalUrl: string | null = null;
      if (sourceType === 'gdrive') {
        const driveUrl = validated.data.driveUrl ?? existing.driveUrl;
        if (!driveUrl) {
          return jsonError(c, 'Debés ingresar la URL de Google Drive para este origen.', 400);
        }
        try {
          const parsedDrive = parseGoogleDriveUrl(driveUrl);
          driveFileId = parsedDrive.fileId;
          canonicalUrl = parsedDrive.canonicalUrl;
        } catch (error) {
          return jsonError(
            c,
            error instanceof Error ? error.message : 'URL de Google Drive inválida.',
            400
          );
        }
      }

      await listsRepo.replaceListItemsAtomically({
        listId: id,
        items: validated.data.items,
        sourceType,
        parserId: validated.data.parserId ?? existing.parserId,
        parserConfig:
          validated.data.parserConfig !== undefined ? validated.data.parserConfig : existing.parserConfig,
        driveUrl: canonicalUrl,
        driveFileId,
      });

      const updated = await listsRepo.findById(id);
      return jsonOk(c, updated);
    }

    // Re-importación directa desde Google Drive conservando la URL de origen de la lista
    if (existing.sourceType !== 'gdrive' || !existing.driveUrl) {
      return jsonError(
        c,
        'Esta lista fue cargada mediante subida manual. Subí un nuevo archivo Excel para actualizar sus precios.',
        400
      );
    }

    try {
      const downloaded = await downloadExcelFromGoogleDrive(
        existing.driveUrl,
        getMaxFileSizeBytes(c.env),
        { apiKey: c.env.GOOGLE_DRIVE_API_KEY }
      );

      const parseResult = parseExcelBuffer(
        downloaded.buffer,
        existing.parserId,
        existing.parserConfig
      );

      if (parseResult.hasCriticalErrors) {
        const errMsg =
          parseResult.issues[0]?.message ||
          'El archivo actualizado en Google Drive contiene errores críticos y no se publicó.';
        await listsRepo.markImportError(id, errMsg);
        return jsonError(c, errMsg, 422, { issues: parseResult.issues });
      }

      const r2Key = await archiveOriginalExcelInR2(
        c.env.FILES_BUCKET,
        id,
        `${downloaded.parsedUrl.fileId}.xlsx`,
        downloaded.buffer
      );

      await listsRepo.replaceListItemsAtomically({
        listId: id,
        items: parseResult.items,
        parserId: existing.parserId,
        parserConfig: existing.parserConfig,
        driveUrl: existing.driveUrl,
        driveFileId: downloaded.parsedUrl.fileId,
        r2ObjectKey: r2Key ?? existing.r2ObjectKey,
      });

      const updated = await listsRepo.findById(id);
      return jsonOk(c, updated);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falló la actualización desde Google Drive.';
      await listsRepo.markImportError(id, msg);
      return jsonError(c, msg, 422);
    }
  }

  return jsonError(c, 'Formato de solicitud no soportado.', 400);
}

export async function deleteListHandler(c: Context<{ Bindings: Env }>) {
  const id = c.req.param('id');
  if (!id) {
    return jsonError(c, 'Falta el identificador de la lista.', 400);
  }

  try {
    const listsRepo = new ListsRepository(c.env.DB);
    const existing = await listsRepo.findR2ObjectKeyById(id);
    if (!existing) return jsonOk(c, { deleted: true, remaining: 0 });

    const result = await listsRepo.deleteListBatch(id);
    if (result.deleted) {
      await deleteArchivedExcelFromR2(c.env.FILES_BUCKET, existing.r2ObjectKey);
    }
    return jsonOk(c, result);
  } catch (error) {
    console.error(`[DELETE /api/lists/${id}] No se pudo eliminar la lista:`, error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    const quotaMessage = getD1QuotaErrorMessage(error);
    const overloaded = /overloaded|too many resources/i.test(errorMessage);
    return jsonError(
      c,
      quotaMessage ??
        `No se pudo eliminar la lista: ${errorMessage}`,
      quotaMessage || overloaded ? 503 : 500,
      { cause: errorMessage }
    );
  }
}
