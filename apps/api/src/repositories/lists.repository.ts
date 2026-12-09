import type {
  CustomColumnMapping,
  GlobalProductPriceRow,
  ImportStatus,
  ParsedProductItem,
  PriceListSummary,
  ProductPriceRow,
  SourceType,
} from '@ferresur/shared';

interface PriceListJoinedRow {
  id: string;
  supplier_id: string;
  supplier_name: string;
  name: string;
  source_type: SourceType;
  drive_url: string | null;
  drive_file_id: string | null;
  r2_object_key: string | null;
  parser_id: string;
  parser_config_json: string | null;
  imported_at: string | null;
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
  currency: string;
  unit: string | null;
  row_number: number | null;
}

interface GlobalProductJoinedRow extends ProductJoinedRow {
  list_name: string;
  supplier_name: string;
}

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
        pl.drive_file_id,
        pl.r2_object_key,
        pl.parser_id,
        pl.parser_config_json,
        pl.imported_at,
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
          pl.drive_file_id,
          pl.r2_object_key,
          pl.parser_id,
          pl.parser_config_json,
          pl.imported_at,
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
      r2ObjectKey: row.r2_object_key,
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

  /**
   * Reemplaza atómicamente los productos y precios vigentes de una lista sin afectar otras listas.
   * Respeta el límite de 100 parámetros por consulta SQL de Cloudflare D1 dividiendo los INSERT
   * en bloques seguros dentro de una única llamada transaccional `db.batch(...)`.
   */
  async replaceListItemsAtomically(params: {
    listId: string;
    items: ParsedProductItem[];
    parserId?: string;
    parserConfig?: CustomColumnMapping | null;
    driveUrl?: string | null;
    driveFileId?: string | null;
    r2ObjectKey?: string | null;
  }): Promise<void> {
    const statements: D1PreparedStatement[] = [];
    const nowIso = new Date().toISOString();

    // 1. Limpiar precios y productos previos pertenecientes únicamente a esta lista
    statements.push(this.db.prepare('DELETE FROM price_items WHERE list_id = ?').bind(params.listId));
    statements.push(this.db.prepare('DELETE FROM products WHERE list_id = ?').bind(params.listId));

    // 2. Insertar productos y precios en bloques que no superen los 100 parámetros SQL de Cloudflare D1
    // `products` usa 5 columnas -> 18 filas por sentencia = 90 parámetros (< 100)
    // `price_items` usa 7 columnas -> 12 filas por sentencia = 84 parámetros (< 100)
    const preparedRows = params.items.map((item) => ({
      productId: crypto.randomUUID(),
      priceItemId: crypto.randomUUID(),
      ...item,
    }));

    const PRODUCT_CHUNK = 18;
    for (let i = 0; i < preparedRows.length; i += PRODUCT_CHUNK) {
      const slice = preparedRows.slice(i, i + PRODUCT_CHUNK);
      const placeholders = slice.map(() => '(?, ?, ?, ?, ?)').join(', ');
      const values: (string | null)[] = [];
      for (const r of slice) {
        values.push(r.productId, params.listId, r.code, r.name, nowIso);
      }
      statements.push(
        this.db
          .prepare(`INSERT INTO products (id, list_id, code, name, created_at) VALUES ${placeholders}`)
          .bind(...values)
      );
    }

    const PRICE_CHUNK = 12;
    for (let i = 0; i < preparedRows.length; i += PRICE_CHUNK) {
      const slice = preparedRows.slice(i, i + PRICE_CHUNK);
      const placeholders = slice.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ');
      const values: (string | number | null)[] = [];
      for (const r of slice) {
        values.push(
          r.priceItemId,
          params.listId,
          r.productId,
          r.price,
          r.currency || 'ARS',
          r.unit,
          r.rowNumber
        );
      }
      statements.push(
        this.db
          .prepare(
            `INSERT INTO price_items (id, list_id, product_id, price, currency, unit, row_number) VALUES ${placeholders}`
          )
          .bind(...values)
      );
    }

    // 3. Actualizar metadatos de importación de la lista
    const existing = await this.findById(params.listId);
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

    statements.push(
      this.db
        .prepare(
          `UPDATE price_lists
           SET parser_id = ?,
               parser_config_json = ?,
               drive_url = ?,
               drive_file_id = COALESCE(?, drive_file_id),
               r2_object_key = ?,
               imported_at = ?,
               item_count = ?,
               last_import_status = 'success',
               last_import_error = NULL
           WHERE id = ?`
        )
        .bind(
          nextParserId,
          nextConfigJson,
          nextDriveUrl,
          params.driveFileId ?? null,
          nextR2Key,
          nowIso,
          preparedRows.length,
          params.listId
        )
    );

    await this.db.batch(statements);
  }

  async deleteList(id: string): Promise<boolean> {
    const statements = [
      this.db.prepare('DELETE FROM price_items WHERE list_id = ?').bind(id),
      this.db.prepare('DELETE FROM products WHERE list_id = ?').bind(id),
      this.db.prepare('DELETE FROM price_lists WHERE id = ?').bind(id),
    ];
    const results = await this.db.batch(statements);
    const listDeleteMeta = results[2]?.meta;
    return Boolean(listDeleteMeta && (listDeleteMeta.changes ?? 0) > 0);
  }

  async findProductsByList(params: {
    listId: string;
    search?: string;
    sortBy?: 'name' | 'price' | 'row';
    sortDir?: 'asc' | 'desc';
  }): Promise<ProductPriceRow[]> {
    const dir = params.sortDir === 'desc' ? 'DESC' : 'ASC';
    let orderClause = `pi.row_number ASC, p.name ASC`;
    if (params.sortBy === 'name') {
      orderClause = `p.name COLLATE NOCASE ${dir}`;
    } else if (params.sortBy === 'price') {
      orderClause = `pi.price ${dir}, p.name COLLATE NOCASE ASC`;
    }

    const baseSql = `
      SELECT
        pi.id,
        p.id AS product_id,
        pi.list_id,
        p.code,
        p.name,
        pi.price,
        pi.currency,
        pi.unit,
        pi.row_number
      FROM price_items pi
      INNER JOIN products p ON p.id = pi.product_id
      WHERE pi.list_id = ?
    `;

    let res: D1Result<ProductJoinedRow>;
    if (params.search && params.search.trim()) {
      const q = `%${params.search.trim()}%`;
      res = await this.db
        .prepare(`${baseSql} AND (p.name LIKE ? OR COALESCE(p.code, '') LIKE ?) ORDER BY ${orderClause}`)
        .bind(params.listId, q, q)
        .all<ProductJoinedRow>();
    } else {
      res = await this.db
        .prepare(`${baseSql} ORDER BY ${orderClause}`)
        .bind(params.listId)
        .all<ProductJoinedRow>();
    }

    return (res.results ?? []).map((r) => ({
      id: r.id,
      productId: r.product_id,
      listId: r.list_id,
      code: r.code,
      name: r.name,
      price: Number(r.price),
      currency: r.currency,
      unit: r.unit,
      rowNumber: r.row_number,
    }));
  }

  async findGlobalProducts(
    search?: string,
    limit = 500,
    offset = 0
  ): Promise<GlobalProductPriceRow[]> {
    const safeLimit = Math.min(Math.max(1, limit), 1000);
    const safeOffset = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
    const baseSql = `
      SELECT
        pi.id,
        p.id AS product_id,
        pi.list_id,
        p.code,
        p.name,
        pi.price,
        pi.currency,
        pi.unit,
        pi.row_number,
        pl.name AS list_name,
        s.name AS supplier_name
      FROM price_items pi
      INNER JOIN products p ON p.id = pi.product_id
      INNER JOIN price_lists pl ON pl.id = pi.list_id
      INNER JOIN suppliers s ON s.id = pl.supplier_id
    `;

    const orderAndPage = `
      ORDER BY p.name COLLATE NOCASE ASC, pl.name COLLATE NOCASE ASC, pi.id ASC
      LIMIT ? OFFSET ?
    `;
    const trimmedSearch = search?.trim();
    const res = trimmedSearch
      ? await this.db
          .prepare(
            `${baseSql}
             WHERE p.name LIKE ?
                OR COALESCE(p.code, '') LIKE ?
                OR pl.name LIKE ?
                OR s.name LIKE ?
             ${orderAndPage}`
          )
          .bind(
            `%${trimmedSearch}%`,
            `%${trimmedSearch}%`,
            `%${trimmedSearch}%`,
            `%${trimmedSearch}%`,
            safeLimit,
            safeOffset
          )
          .all<GlobalProductJoinedRow>()
      : await this.db
          .prepare(`${baseSql} ${orderAndPage}`)
          .bind(safeLimit, safeOffset)
          .all<GlobalProductJoinedRow>();

    return (res.results ?? []).map((r) => ({
      id: r.id,
      productId: r.product_id,
      listId: r.list_id,
      code: r.code,
      name: r.name,
      price: Number(r.price),
      currency: r.currency,
      unit: r.unit,
      rowNumber: r.row_number,
      listName: r.list_name,
      supplierName: r.supplier_name,
    }));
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
          pi.currency,
          pi.unit,
          pi.row_number
         FROM products p
         INNER JOIN price_items pi ON pi.product_id = p.id
         WHERE p.id = ?`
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
      price: Number(r.price),
      currency: r.currency,
      unit: r.unit,
      rowNumber: r.row_number,
    };
  }
}
