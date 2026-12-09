ALTER TABLE price_lists
ADD COLUMN pending_item_count INTEGER NOT NULL DEFAULT 0;

UPDATE price_lists
SET pending_item_count = (
  SELECT COUNT(*)
  FROM price_items
  WHERE price_items.list_id = price_lists.id
    AND price_items.import_id = price_lists.pending_import_id
)
WHERE pending_import_id IS NOT NULL;

DROP INDEX IF EXISTS idx_products_list_id;
DROP INDEX IF EXISTS idx_products_search;
DROP INDEX IF EXISTS idx_products_list_code;

DROP INDEX IF EXISTS idx_price_items_list_id;
DROP INDEX IF EXISTS idx_price_items_price;
DROP INDEX IF EXISTS idx_price_items_list_date;
DROP INDEX IF EXISTS idx_price_items_date_list;
DROP INDEX IF EXISTS idx_price_items_import;
