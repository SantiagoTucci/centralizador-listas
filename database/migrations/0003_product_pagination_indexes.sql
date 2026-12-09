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

CREATE INDEX IF NOT EXISTS idx_products_list_code
    ON products(list_id, code);
