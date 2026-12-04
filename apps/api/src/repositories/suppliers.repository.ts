import type { Supplier } from '@ferresur/shared';

interface SupplierRow {
  id: string;
  name: string;
  default_parser_id: string;
  created_at: string;
}

function mapSupplier(row: SupplierRow): Supplier {
  return {
    id: row.id,
    name: row.name,
    defaultParserId: row.default_parser_id,
    createdAt: row.created_at,
  };
}

export class SuppliersRepository {
  constructor(private readonly db: D1Database) {}

  async findAll(): Promise<Supplier[]> {
    const res = await this.db
      .prepare('SELECT id, name, default_parser_id, created_at FROM suppliers ORDER BY name ASC')
      .all<SupplierRow>();
    return (res.results ?? []).map(mapSupplier);
  }

  async findById(id: string): Promise<Supplier | null> {
    const row = await this.db
      .prepare('SELECT id, name, default_parser_id, created_at FROM suppliers WHERE id = ?')
      .bind(id)
      .first<SupplierRow>();
    return row ? mapSupplier(row) : null;
  }

  async findByName(name: string): Promise<Supplier | null> {
    const row = await this.db
      .prepare('SELECT id, name, default_parser_id, created_at FROM suppliers WHERE LOWER(name) = LOWER(?)')
      .bind(name.trim())
      .first<SupplierRow>();
    return row ? mapSupplier(row) : null;
  }

  async create(name: string, defaultParserId = 'auto-configurable'): Promise<Supplier> {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    await this.db
      .prepare(
        'INSERT INTO suppliers (id, name, default_parser_id, created_at) VALUES (?, ?, ?, ?)'
      )
      .bind(id, name.trim(), defaultParserId, createdAt)
      .run();

    return {
      id,
      name: name.trim(),
      defaultParserId,
      createdAt,
    };
  }
}
