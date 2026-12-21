import type {
  CustomColumnMapping,
  GlobalProductPriceRow,
  ImportStatus,
  PaginatedResult,
  ParsedProductItem,
  PriceListCatalogItem,
  PriceListSummary,
  ProductPriceRow,
  SourceType,
} from '@ferresur/shared';
import { MAX_IMPORT_BATCH_SIZE, MAX_PRODUCT_PAGE_SIZE } from '@ferresur/shared';
import { buildProductSearchQuery } from '../search/productSearch';

const PRODUCT_INSERT_CHUNK_SIZE = 18;
const PRICE_ITEM_INSERT_CHUNK_SIZE = 9;
const DELETE_CHUNK_SIZE = 500;
const MAX_D1_BATCH_STATEMENTS = 100;

interface PriceListJoinedRow {
  id: string;
  supplier_id: string;
  supplier_name: string;
  name: string;
  source_type: SourceType;
  drive_url: string | null;
  drive_file_id?: string | null;
  r2_object_key?: string | null;
  parser_id: string;
  parser_config_json: string | null;
  imported_at: string | null;
  latest_price_date: string | null;
  item_count: number;
  last_import_status: ImportStatus;
  last_import_error: string | null;
  created_at: string;
}

interface ProductJoinedRow {
  id: string;
  product_id: string;
  list_id: string;
  code: string | null;
  name: string;
  price: number;
  normal_price: number | null;
  price_date: string;
  currency: string;
  unit: string | null;
  row_number: number | null;
}

interface GlobalProductJoinedRow extends ProductJoinedRow {
  list_name: string;
  supplier_name: string;
}

type GlobalProductQueryRow = Omit<GlobalProductJoinedRow, 'id'> & {
  id: string | null;
  total_count: number;
};

function mapPriceList(row: PriceListJoinedRow): PriceListSummary {
  let parsedConfig: CustomColumnMapping | null = null;
  if (row.parser_config_json) {
    try {
      parsedConfig = JSON.parse(row.parser_config_json) as CustomColumnMapping;
    } catch {
      parsedConfig = null;
    }
  }

  return {
    id: row.id,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name,
    name: row.name,
    sourceType: row.source_type,
    driveUrl: row.drive_url,
    parserId: row.parser_id,
    parserConfig: parsedConfig,
    importedAt: row.imported_at,
    latestPriceDate: row.latest_price_date,
    itemCount: Number(row.item_count ?? 0),
    lastImportStatus: row.last_import_status,
    lastImportError: row.last_import_error,
    createdAt: row.created_at,
  };
}

export class ListsRepository {
  constructor(private readonly db: D1Database) {}

  async findAll(search?: string): Promise<PriceListSummary[]> {
    const baseSql = `
      SELECT
        pl.id,
        pl.supplier_id,
        s.name AS supplier_name,
        pl.name,
        pl.source_type,
        pl.drive_url,
        pl.parser_id,
        pl.parser_config_json,
        pl.imported_at,
        COALESCE(
          (
            SELECT MAX(pi.price_date)
            FROM price_items pi
            WHERE pi.list_id = pl.id
              AND pi.import_id = COALESCE(pl.active_import_id, 'legacy')
          ),
          substr(COALESCE(pl.imported_at, pl.created_at), 1, 10)
        ) AS latest_price_date,
        pl.item_count,
        pl.last_import_status,
        pl.last_import_error,
        pl.created_at
      FROM price_lists pl
      INNER JOIN suppliers s ON s.id = pl.supplier_id
    `;

    if (search && search.trim()) {
      const pattern = `%${search.trim()}%`;
      const res = await this.db
        .prepare(
          `${baseSql}
           WHERE pl.name LIKE ? OR s.name LIKE ?
           ORDER BY COALESCE(pl.imported_at, pl.created_at) DESC`
        )
        .bind(pattern, pattern)
        .all<PriceListJoinedRow>();
      return (res.results ?? []).map(mapPriceList);
    }

    const res = await this.db
      .prepare(`${baseSql} ORDER BY COALESCE(pl.imported_at, pl.created_at) DESC`)
      .all<PriceListJoinedRow>();
    return (res.results ?? []).map(mapPriceList);
  }

  async findCatalog(): Promise<PriceListCatalogItem[]> {
    const res = await this.db
      .prepare(
        `SELECT pl.id, s.name AS supplier_name, pl.name, pl.item_count, pl.imported_at
         FROM price_lists pl
         INNER JOIN suppliers s ON s.id = pl.supplier_id`
      )
      .all<{
        id: string;
        supplier_name: string;
        name: string;
        item_count: number;
        imported_at: string | null;
      }>();

    return (res.results ?? []).map((row) => ({
      id: row.id,
      supplierName: row.supplier_name,
      name: row.name,
      itemCount: Number(row.item_count ?? 0),
      importedAt: row.imported_at,
    }));
  }

  async findById(id: string): Promise<(PriceListSummary & { r2ObjectKey: string | null }) | null> {
    const row = await this.db
      .prepare(
        `SELECT
          pl.id,
          pl.supplier_id,
          s.name AS supplier_name,
          pl.name,
          pl.source_type,
          pl.drive_url,
          pl.r2_object_key,
          pl.parser_id,
          pl.parser_config_json,
          pl.imported_at,
          COALESCE(
            (
              SELECT MAX(pi.price_date)
              FROM price_items pi
              WHERE pi.list_id = pl.id
                AND pi.import_id = COALESCE(pl.active_import_id, 'legacy')
            ),
            substr(COALESCE(pl.imported_at, pl.created_at), 1, 10)
          ) AS latest_price_date,
          pl.item_count,
          pl.last_import_status,
          pl.last_import_error,
          pl.created_at
        FROM price_lists pl
        INNER JOIN suppliers s ON s.id = pl.supplier_id
        WHERE pl.id = ?`
      )
      .bind(id)
      .first<PriceListJoinedRow>();

    if (!row) return null;
    return {
      ...mapPriceList(row),
      r2ObjectKey: row.r2_object_key ?? null,
    };
  }

  async createMetadata(params: {
    supplierId: string;
    name: string;
    sourceType: SourceType;
    driveUrl?: string | null;
    driveFileId?: string | null;
    parserId: string;
    parserConfig?: CustomColumnMapping | null;
  }): Promise<string> {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const configJson = params.parserConfig ? JSON.stringify(params.parserConfig) : null;

    await this.db
      .prepare(
        `INSERT INTO price_lists (
          id, supplier_id, name, source_type, drive_url, drive_file_id,
          parser_id, parser_config_json, item_count, last_import_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending', ?)`
      )
      .bind(
        id,
        params.supplierId,
        params.name.trim(),
        params.sourceType,
        params.driveUrl ?? null,
        params.driveFileId ?? null,
        params.parserId,
        configJson,
        createdAt
      )
      .run();

    return id;
  }

  async updateName(id: string, name: string): Promise<boolean> {
    const result = await this.db
      .prepare('UPDATE price_lists SET name = ? WHERE id = ? AND name <> ?')
      .bind(name, id, name)
      .run();
    return (result.meta?.changes ?? 0) > 0;
  }

  async markImportError(listId: string, errorMessage: string): Promise<void> {
    await this.db
      .prepare(
        `UPDATE price_lists
         SET last_import_status = 'error',
             last_import_error = ?
         WHERE id = ?`
      )
      .bind(errorMessage.slice(0, 1000), listId)
      .run();
  }

  async beginListImport(listId: string): Promise<string> {
    const list = await this.db
      .prepare('SELECT pending_import_id FROM price_lists WHERE id = ?')
      .bind(listId)
      .first<{ pending_import_id: string | null }>();
    if (!list) throw new Error('La lista de precios no existe.');

    const importId = crypto.randomUUID();
    const statements: D1PreparedStatement[] = [];
    if (list.pending_import_id) {
      statements.push(
        this.db
          .prepare('DELETE FROM price_items WHERE list_id = ? AND import_id = ?')
          .bind(listId, list.pending_import_id),
        this.db
          .prepare(
            `DELETE FROM products
             WHERE list_id = ?
               AND NOT EXISTS (
                 SELECT 1 FROM price_items WHERE price_items.product_id = products.id
               )`
          )
          .bind(listId)
      );
    }

    statements.push(
      this.db
        .prepare(
          `UPDATE price_lists
           SET pending_import_id = ?,
               pending_item_count = 0,
               last_import_status = 'pending',
               last_import_error = NULL
           WHERE id = ?`
        )
        .bind(importId, listId)
    );
    const results = await this.db.batch(statements);
    if ((results[results.length - 1]?.meta?.changes ?? 0) === 0) {
      throw new Error('No se pudo iniciar la importación de la lista.');
    }
    return importId;
  }

  async appendListImportItems(
    listId: string,
    importId: string,
    items: ParsedProductItem[]
  ): Promise<void> {
    if (items.length === 0 || items.length > MAX_IMPORT_BATCH_SIZE) {
      throw new Error(
        `Cada lote de importación debe contener entre 1 y ${MAX_IMPORT_BATCH_SIZE} productos.`
      );
    }

    const list = await this.db
      .prepare('SELECT pending_import_id FROM price_lists WHERE id = ?')
      .bind(listId)
      .first<{ pending_import_id: string | null }>();
    if (!list || list.pending_import_id !== importId) {
      throw new Error('El lote de importación ya no está activo para esta lista.');
    }

    const nowIso = new Date().toISOString();
    const fallbackDate = nowIso.slice(0, 10);
    const preparedRows = items.map((item) => ({
      productId: crypto.randomUUID(),
      priceItemId: crypto.randomUUID(),
      ...item,
      normalPrice: item.normalPrice === undefined ? item.price : item.normalPrice,
      priceDate: item.priceDate ?? fallbackDate,
    }));
    const statements: D1PreparedStatement[] = [];

    for (let i = 0; i < preparedRows.length; i += PRODUCT_INSERT_CHUNK_SIZE) {
      const slice = preparedRows.slice(i, i + PRODUCT_INSERT_CHUNK_SIZE);
      const placeholders = slice.map(() => '(?, ?, ?, ?, ?)').join(', ');
      const values: (string | null)[] = [];
      for (const row of slice) {
        values.push(row.productId, listId, row.code, row.name, nowIso);
      }
      statements.push(
        this.db
          .prepare(`INSERT INTO products (id, list_id, code, name, created_at) VALUES ${placeholders}`)
          .bind(...values)
      );
    }

    for (let i = 0; i < preparedRows.length; i += PRICE_ITEM_INSERT_CHUNK_SIZE) {
      const slice = preparedRows.slice(i, i + PRICE_ITEM_INSERT_CHUNK_SIZE);
      const placeholders = slice.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
      const values: (string | number | null)[] = [];
      for (const row of slice) {
        values.push(
          row.priceItemId,
          listId,
          row.productId,
          row.price,
          row.normalPrice,
          row.priceDate,
          importId,
          row.currency || 'ARS',
          row.unit,
          row.rowNumber
        );
      }
      statements.push(
        this.db
          .prepare(
            `INSERT INTO price_items (
              id, list_id, product_id, price, normal_price, price_date,
              import_id, currency, unit, row_number
            ) VALUES ${placeholders}`
          )
          .bind(...values)
      );
    }

    statements.push(
      this.db
        .prepare(
          `UPDATE price_lists
           SET pending_item_count = pending_item_count + ?
           WHERE id = ? AND pending_import_id = ?`
        )
        .bind(items.length, listId, importId)
    );

    const results = await this.db.batch(statements);
    if ((results[results.length - 1]?.meta?.changes ?? 0) === 0) {
      throw new Error('El lote de importación dejó de estar activo para esta lista.');
    }
  }

  async completeListImport(params: {
    listId: string;
    importId: string;
    itemCount: number;
    sourceType?: SourceType;
    parserId?: string;
    parserConfig?: CustomColumnMapping | null;
    driveUrl?: string | null;
    driveFileId?: string | null;
    r2ObjectKey?: string | null;
  }): Promise<void> {
    const pending = await this.db
      .prepare(
        `SELECT pending_item_count
         FROM price_lists
         WHERE id = ? AND pending_import_id = ?`
      )
      .bind(params.listId, params.importId)
      .first<{ pending_item_count: number }>();
    if (Number(pending?.pending_item_count ?? 0) !== params.itemCount) {
      throw new Error('La cantidad de productos recibidos no coincide con la importación.');
    }

    const existing = await this.findById(params.listId);
    if (!existing) throw new Error('La lista de precios no existe.');
    const nowIso = new Date().toISOString();
    const nextSourceType = params.sourceType ?? existing.sourceType;
    const nextParserId = params.parserId ?? existing?.parserId ?? 'auto-configurable';
    const nextConfigJson =
      params.parserConfig !== undefined
        ? params.parserConfig
          ? JSON.stringify(params.parserConfig)
          : null
        : existing?.parserConfig
          ? JSON.stringify(existing.parserConfig)
          : null;
    const nextDriveUrl = params.driveUrl !== undefined ? params.driveUrl : existing?.driveUrl ?? null;
    const nextR2Key = params.r2ObjectKey !== undefined ? params.r2ObjectKey : existing?.r2ObjectKey ?? null;

    const results = await this.db.batch([
      this.db
        .prepare(
          `UPDATE price_lists
           SET source_type = ?,
               parser_id = ?,
               parser_config_json = ?,
               drive_url = ?,
               drive_file_id = CASE
                 WHEN ? = 'upload' THEN NULL
                 ELSE COALESCE(?, drive_file_id)
               END,
               r2_object_key = ?,
               active_import_id = ?,
               pending_import_id = NULL,
               pending_item_count = 0,
               imported_at = ?,
               item_count = ?,
               last_import_status = 'success',
               last_import_error = NULL
           WHERE id = ? AND pending_import_id = ?`
        )
        .bind(
          nextSourceType,
          nextParserId,
          nextConfigJson,
          nextDriveUrl,
          nextSourceType,
          params.driveFileId ?? null,
          nextR2Key,
          params.importId,
          nowIso,
          params.itemCount,
          params.listId,
          params.importId
        ),
      this.db
        .prepare(
          `DELETE FROM price_items
           WHERE list_id = ?
             AND import_id <> ?
             AND EXISTS (
               SELECT 1 FROM price_lists
               WHERE id = ? AND active_import_id = ? AND pending_import_id IS NULL
             )`
        )
        .bind(params.listId, params.importId, params.listId, params.importId),
      this.db
        .prepare(
          `DELETE FROM products
           WHERE list_id = ?
             AND NOT EXISTS (
               SELECT 1 FROM price_items WHERE price_items.product_id = products.id
             )
             AND EXISTS (
               SELECT 1 FROM price_lists
               WHERE id = ? AND active_import_id = ? AND pending_import_id IS NULL
             )`
        )
        .bind(params.listId, params.listId, params.importId),
    ]);

    if ((results[0]?.meta?.changes ?? 0) === 0) {
      throw new Error('La importación dejó de estar activa antes de finalizar.');
    }
  }

  async failListImport(listId: string, importId: string, errorMessage: string): Promise<void> {
    const list = await this.db
      .prepare('SELECT pending_import_id FROM price_lists WHERE id = ?')
      .bind(listId)
      .first<{ pending_import_id: string | null }>();
    if (!list || list.pending_import_id !== importId) return;

    const results = await this.db.batch([
      this.db
        .prepare(
          `DELETE FROM price_items
           WHERE list_id = ? AND import_id = ?
             AND EXISTS (
               SELECT 1 FROM price_lists WHERE id = ? AND pending_import_id = ?
             )`
        )
        .bind(listId, importId, listId, importId),
      this.db
        .prepare(
          `DELETE FROM products
           WHERE list_id = ?
             AND NOT EXISTS (
               SELECT 1 FROM price_items WHERE price_items.product_id = products.id
             )`
        )
        .bind(listId),
      this.db
        .prepare(
          `UPDATE price_lists
           SET pending_import_id = NULL,
               pending_item_count = 0,
               last_import_status = 'error',
               last_import_error = ?
           WHERE id = ? AND pending_import_id = ?`
        )
        .bind(errorMessage.slice(0, 1000), listId, importId),
    ]);
    if ((results[2]?.meta?.changes ?? 0) === 0) {
      throw new Error('No se pudo cerrar el lote de importación fallido.');
    }
  }

  async replaceListItemsAtomically(params: {
    listId: string;
    items: ParsedProductItem[];
    sourceType?: SourceType;
    parserId?: string;
    parserConfig?: CustomColumnMapping | null;
    driveUrl?: string | null;
    driveFileId?: string | null;
    r2ObjectKey?: string | null;
  }): Promise<void> {
    const importId = await this.beginListImport(params.listId);
    try {
      for (let i = 0; i < params.items.length; i += MAX_IMPORT_BATCH_SIZE) {
        await this.appendListImportItems(
          params.listId,
          importId,
          params.items.slice(i, i + MAX_IMPORT_BATCH_SIZE)
        );
      }
      await this.completeListImport({
        ...params,
        importId,
        itemCount: params.items.length,
      });
    } catch (error) {
      try {
        await this.failListImport(
          params.listId,
          importId,
          error instanceof Error ? error.message : 'Falló la importación de productos.'
        );
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          'Falló la importación y no se pudo cerrar el lote temporal.'
        );
      }
      throw error;
    }
  }

  async deleteList(id: string): Promise<boolean> {
    const statements = [
      ...(await this.getListDeleteStatements('price_items', id)),
      ...(await this.getListDeleteStatements('products', id)),
      this.db.prepare('DELETE FROM price_lists WHERE id = ?').bind(id),
    ];

    let listDeleteMeta: D1Meta | undefined;
    for (let offset = 0; offset < statements.length; offset += MAX_D1_BATCH_STATEMENTS) {
      const results = await this.db.batch(
        statements.slice(offset, offset + MAX_D1_BATCH_STATEMENTS)
      );
      if (offset + MAX_D1_BATCH_STATEMENTS >= statements.length) {
        listDeleteMeta = results[results.length - 1]?.meta;
      }
    }
    return Boolean(listDeleteMeta && (listDeleteMeta.changes ?? 0) > 0);
  }

  private async getListDeleteStatements(
    table: 'price_items' | 'products',
    listId: string
  ): Promise<D1PreparedStatement[]> {
    const count = await this.db
      .prepare(`SELECT COUNT(*) AS row_count FROM ${table} WHERE list_id = ?`)
      .bind(listId)
      .first<{ row_count: number }>();
    const statementCount = Math.ceil(Number(count?.row_count ?? 0) / DELETE_CHUNK_SIZE);
    const statement = `DELETE FROM ${table}
      WHERE rowid IN (
        SELECT rowid FROM ${table} WHERE list_id = ? LIMIT ?
      )`;

    return Array.from({ length: statementCount }, () =>
      this.db.prepare(statement).bind(listId, DELETE_CHUNK_SIZE)
    );
  }

  async findProductsByList(params: {
    listId: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    sortBy?: 'name' | 'price' | 'date' | 'row';
    sortDir?: 'asc' | 'desc';
    limit?: number;
    offset?: number;
  }): Promise<{ items: ProductPriceRow[]; hasMore: boolean }> {
    const dir = params.sortDir === 'desc' ? 'DESC' : 'ASC';
    const limit = Math.min(
      Math.max(1, params.limit ?? MAX_PRODUCT_PAGE_SIZE),
      MAX_PRODUCT_PAGE_SIZE
    );
    const rawOffset = params.offset ?? 0;
    const offset = Number.isSafeInteger(rawOffset) && rawOffset > 0 ? rawOffset : 0;
    let orderClause = `pi.row_number ASC, p.name ASC`;
    if (params.sortBy === 'name') {
      orderClause = `p.name COLLATE NOCASE ${dir}`;
    } else if (params.sortBy === 'price') {
      orderClause = `pi.price ${dir}, p.name COLLATE NOCASE ASC`;
    } else if (params.sortBy === 'date') {
      orderClause = `pi.price_date ${dir}, p.name COLLATE NOCASE ASC`;
    }

    const where = [
      'pi.list_id = ?',
      "pi.import_id = COALESCE(pl.active_import_id, 'legacy')",
    ];
    const values: (string | number)[] = [params.listId];
    if (params.search?.trim()) {
      where.push("(p.name LIKE ? OR COALESCE(p.code, '') LIKE ?)");
      const q = `%${params.search.trim()}%`;
      values.push(q, q);
    }
    if (params.dateFrom) {
      where.push('pi.price_date >= ?');
      values.push(params.dateFrom);
    }
    if (params.dateTo) {
      where.push('pi.price_date <= ?');
      values.push(params.dateTo);
    }

    const sql = `
      SELECT
        pi.id,
        p.id AS product_id,
        pi.list_id,
        p.code,
        p.name,
        pi.price,
        pi.normal_price,
        pi.price_date,
        pi.currency,
        pi.unit,
        pi.row_number
      FROM price_items pi
      INNER JOIN products p ON p.id = pi.product_id
      INNER JOIN price_lists pl ON pl.id = pi.list_id
      WHERE ${where.join(' AND ')}
      ORDER BY ${orderClause}
      LIMIT ? OFFSET ?
    `;

    values.push(limit + 1, offset);
    const res = await this.db.prepare(sql).bind(...values).all<ProductJoinedRow>();
    const rows = res.results ?? [];
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;

    return {
      items: pageRows.map((r) => ({
        id: r.id,
        productId: r.product_id,
        listId: r.list_id,
        code: r.code,
        name: r.name,
        normalPrice: r.normal_price === null ? null : Number(r.normal_price),
        price: Number(r.price),
        priceDate: r.price_date,
        currency: r.currency,
        unit: r.unit,
        rowNumber: r.row_number,
      })),
      hasMore,
    };
  }

  async findGlobalProducts(params: {
    search?: string;
    limit?: number;
    offset?: number;
    dateFrom?: string;
    dateTo?: string;
    sortDir?: 'asc' | 'desc';
  } = {}): Promise<PaginatedResult<GlobalProductPriceRow>> {
    const limit = params.limit ?? MAX_PRODUCT_PAGE_SIZE;
    const offset = params.offset ?? 0;
    const safeLimit = Math.min(Math.max(1, limit), MAX_PRODUCT_PAGE_SIZE);
    const safeOffset = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
    const where = ["pi.import_id = COALESCE(pl.active_import_id, 'legacy')"];
    const searchQuery = params.search?.trim()
      ? buildProductSearchQuery(params.search)
      : null;
    if (params.search?.trim() && !searchQuery) where.push('0');
    const searchJoin = searchQuery
      ? 'INNER JOIN product_search ps ON ps.product_id = p.id AND product_search MATCH ?'
      : '';
    const values: (string | number)[] = [];
    if (searchQuery) values.push(searchQuery);
    if (params.dateFrom) {
      where.push('pi.price_date >= ?');
      values.push(params.dateFrom);
    }
    if (params.dateTo) {
      where.push('pi.price_date <= ?');
      values.push(params.dateTo);
    }
    const sortDir = params.sortDir === 'asc' ? 'ASC' : 'DESC';
    const sql = `
      WITH matching_products AS (
        SELECT
          pi.id,
          p.id AS product_id,
          pi.list_id,
          p.code,
          p.name,
          pi.price,
          pi.normal_price,
          pi.price_date,
          pi.currency,
          pi.unit,
          pi.row_number,
          pl.name AS list_name,
          s.name AS supplier_name
        FROM price_items pi
        INNER JOIN products p ON p.id = pi.product_id
        ${searchJoin}
        INNER JOIN price_lists pl ON pl.id = pi.list_id
        INNER JOIN suppliers s ON s.id = pl.supplier_id
        WHERE ${where.join(' AND ')}
      ),
      page AS (
        SELECT *
        FROM matching_products
        ORDER BY price_date ${sortDir}, name COLLATE NOCASE ASC, list_name COLLATE NOCASE ASC, id ASC
        LIMIT ? OFFSET ?
      )
      SELECT
        page.id,
        page.product_id,
        page.list_id,
        page.code,
        page.name,
        page.price,
        page.normal_price,
        page.price_date,
        page.currency,
        page.unit,
        page.row_number,
        page.list_name,
        page.supplier_name,
        totals.total_count
      FROM (SELECT COUNT(*) AS total_count FROM matching_products) totals
      LEFT JOIN page ON 1 = 1
      ORDER BY page.price_date ${sortDir}, page.name COLLATE NOCASE ASC, page.list_name COLLATE NOCASE ASC, page.id ASC
    `;
    const pageResult = await this.db
      .prepare(sql)
      .bind(...values, safeLimit + 1, safeOffset)
      .all<GlobalProductQueryRow>();
    const rows = pageResult.results ?? [];
    const totalCount = Number(rows[0]?.total_count ?? 0);
    const pageRows = rows.filter((row): row is GlobalProductQueryRow & { id: string } => row.id !== null);
    const visibleRows = pageRows.slice(0, safeLimit);
    const hasMore = safeOffset + visibleRows.length < totalCount;

    return {
      items: visibleRows.map((r) => ({
        id: r.id,
        productId: r.product_id,
        listId: r.list_id,
        code: r.code,
        name: r.name,
        normalPrice: r.normal_price === null ? null : Number(r.normal_price),
        price: Number(r.price),
        priceDate: r.price_date,
        currency: r.currency,
        unit: r.unit,
        rowNumber: r.row_number,
        listName: r.list_name,
        supplierName: r.supplier_name,
      })),
      hasMore,
      totalCount,
    };
  }

  async findProductById(productId: string): Promise<ProductPriceRow | null> {
    const r = await this.db
      .prepare(
        `SELECT
          pi.id,
          p.id AS product_id,
          pi.list_id,
          p.code,
          p.name,
          pi.price,
          pi.normal_price,
          pi.price_date,
          pi.currency,
          pi.unit,
          pi.row_number
         FROM products p
         INNER JOIN price_items pi ON pi.product_id = p.id
          INNER JOIN price_lists pl ON pl.id = pi.list_id
          WHERE p.id = ?
            AND pi.import_id = COALESCE(pl.active_import_id, 'legacy')`
      )
      .bind(productId)
      .first<ProductJoinedRow>();

    if (!r) return null;
    return {
      id: r.id,
      productId: r.product_id,
      listId: r.list_id,
      code: r.code,
      name: r.name,
      normalPrice: r.normal_price === null ? null : Number(r.normal_price),
      price: Number(r.price),
      priceDate: r.price_date,
      currency: r.currency,
      unit: r.unit,
      rowNumber: r.row_number,
    };
  }
}
