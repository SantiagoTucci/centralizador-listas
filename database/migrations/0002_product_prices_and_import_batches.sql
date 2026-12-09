ALTER TABLE price_lists ADD COLUMN active_import_id TEXT;
ALTER TABLE price_lists ADD COLUMN pending_import_id TEXT;

ALTER TABLE price_items ADD COLUMN normal_price REAL;
ALTER TABLE price_items ADD COLUMN price_date TEXT;
ALTER TABLE price_items ADD COLUMN import_id TEXT NOT NULL DEFAULT 'legacy';

UPDATE price_items
SET normal_price = price,
    price_date = COALESCE(
      (
        SELECT substr(COALESCE(price_lists.imported_at, price_lists.created_at), 1, 10)
        FROM price_lists
        WHERE price_lists.id = price_items.list_id
      ),
      strftime('%Y-%m-%d', 'now')
    );

CREATE INDEX IF NOT EXISTS idx_price_items_list_date
    ON price_items(list_id, price_date);
CREATE INDEX IF NOT EXISTS idx_price_items_date_list
    ON price_items(price_date, list_id);
CREATE INDEX IF NOT EXISTS idx_price_items_import
    ON price_items(list_id, import_id);
