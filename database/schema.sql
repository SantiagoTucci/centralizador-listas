-- ============================================================================
-- FERRESUR - ESQUEMA DE BASE DE DATOS CLOUDFLARE D1 (SQLite)
-- ============================================================================
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS suppliers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    default_parser_id TEXT NOT NULL DEFAULT 'auto-configurable',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS price_lists (
    id TEXT PRIMARY KEY,
    supplier_id TEXT NOT NULL,
    name TEXT NOT NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('upload', 'gdrive')),
    drive_url TEXT,
    drive_file_id TEXT,
    r2_object_key TEXT,
    parser_id TEXT NOT NULL DEFAULT 'auto-configurable',
    parser_config_json TEXT,
    imported_at TEXT,
    active_import_id TEXT,
    pending_import_id TEXT,
    pending_item_count INTEGER NOT NULL DEFAULT 0,
    item_count INTEGER NOT NULL DEFAULT 0,
    last_import_status TEXT NOT NULL DEFAULT 'pending' CHECK (last_import_status IN ('pending', 'success', 'error')),
    last_import_error TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE
);

-- Cada lista mantiene sus propios productos y precios de manera independiente (MVP)
CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    list_id TEXT NOT NULL,
    code TEXT,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (list_id) REFERENCES price_lists(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS price_items (
    id TEXT PRIMARY KEY,
    list_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    price REAL NOT NULL,
    normal_price REAL,
    price_date TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d', 'now')),
    import_id TEXT NOT NULL DEFAULT 'legacy',
    currency TEXT NOT NULL DEFAULT 'ARS',
    unit TEXT,
    row_number INTEGER,
    FOREIGN KEY (list_id) REFERENCES price_lists(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

-- Índices para búsquedas rápidas y ordenamiento en cada lista
CREATE INDEX IF NOT EXISTS idx_price_lists_supplier ON price_lists(supplier_id);
CREATE INDEX IF NOT EXISTS idx_price_items_product_id ON price_items(product_id);
CREATE INDEX IF NOT EXISTS idx_price_items_list_import_row
    ON price_items(list_id, import_id, row_number);
CREATE INDEX IF NOT EXISTS idx_price_items_list_import_price
    ON price_items(list_id, import_id, price);
CREATE INDEX IF NOT EXISTS idx_price_items_list_import_date
    ON price_items(list_id, import_id, price_date);
CREATE INDEX IF NOT EXISTS idx_price_items_date_list_import
    ON price_items(price_date, list_id, import_id);
CREATE INDEX IF NOT EXISTS idx_products_list_name_nocase
    ON products(list_id, name COLLATE NOCASE);

CREATE VIRTUAL TABLE IF NOT EXISTS product_search USING fts5(
    product_id UNINDEXED,
    name,
    code,
    list_name,
    supplier_name,
    tokenize = 'unicode61 remove_diacritics 2'
);

CREATE TRIGGER IF NOT EXISTS products_search_insert
AFTER INSERT ON products
BEGIN
    INSERT INTO product_search (product_id, name, code, list_name, supplier_name)
    SELECT NEW.id, NEW.name, COALESCE(NEW.code, ''), pl.name, s.name
    FROM price_lists pl
    INNER JOIN suppliers s ON s.id = pl.supplier_id
    WHERE pl.id = NEW.list_id;
END;

CREATE TRIGGER IF NOT EXISTS products_search_update
AFTER UPDATE OF list_id, code, name ON products
BEGIN
    DELETE FROM product_search WHERE product_id = OLD.id;
    INSERT INTO product_search (product_id, name, code, list_name, supplier_name)
    SELECT NEW.id, NEW.name, COALESCE(NEW.code, ''), pl.name, s.name
    FROM price_lists pl
    INNER JOIN suppliers s ON s.id = pl.supplier_id
    WHERE pl.id = NEW.list_id;
END;

CREATE TRIGGER IF NOT EXISTS products_search_delete
AFTER DELETE ON products
BEGIN
    DELETE FROM product_search WHERE product_id = OLD.id;
END;

CREATE TRIGGER IF NOT EXISTS price_lists_search_name_update
AFTER UPDATE OF name ON price_lists
BEGIN
    DELETE FROM product_search
    WHERE product_id IN (SELECT id FROM products WHERE list_id = NEW.id);
    INSERT INTO product_search (product_id, name, code, list_name, supplier_name)
    SELECT p.id, p.name, COALESCE(p.code, ''), NEW.name, s.name
    FROM products p
    INNER JOIN suppliers s ON s.id = NEW.supplier_id
    WHERE p.list_id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS suppliers_search_name_update
AFTER UPDATE OF name ON suppliers
BEGIN
    DELETE FROM product_search
    WHERE product_id IN (
        SELECT p.id
        FROM products p
        INNER JOIN price_lists pl ON pl.id = p.list_id
        WHERE pl.supplier_id = NEW.id
    );
    INSERT INTO product_search (product_id, name, code, list_name, supplier_name)
    SELECT p.id, p.name, COALESCE(p.code, ''), pl.name, NEW.name
    FROM products p
    INNER JOIN price_lists pl ON pl.id = p.list_id
    WHERE pl.supplier_id = NEW.id;
END;
