CREATE VIRTUAL TABLE product_search USING fts5(
    product_id UNINDEXED,
    name,
    code,
    list_name,
    supplier_name,
    tokenize = 'unicode61 remove_diacritics 2'
);

INSERT INTO product_search (product_id, name, code, list_name, supplier_name)
SELECT p.id, p.name, COALESCE(p.code, ''), pl.name, s.name
FROM products p
INNER JOIN price_lists pl ON pl.id = p.list_id
INNER JOIN suppliers s ON s.id = pl.supplier_id;

CREATE TRIGGER products_search_insert
AFTER INSERT ON products
BEGIN
    INSERT INTO product_search (product_id, name, code, list_name, supplier_name)
    SELECT NEW.id, NEW.name, COALESCE(NEW.code, ''), pl.name, s.name
    FROM price_lists pl
    INNER JOIN suppliers s ON s.id = pl.supplier_id
    WHERE pl.id = NEW.list_id;
END;

CREATE TRIGGER products_search_update
AFTER UPDATE OF list_id, code, name ON products
BEGIN
    DELETE FROM product_search WHERE product_id = OLD.id;
    INSERT INTO product_search (product_id, name, code, list_name, supplier_name)
    SELECT NEW.id, NEW.name, COALESCE(NEW.code, ''), pl.name, s.name
    FROM price_lists pl
    INNER JOIN suppliers s ON s.id = pl.supplier_id
    WHERE pl.id = NEW.list_id;
END;

CREATE TRIGGER products_search_delete
AFTER DELETE ON products
BEGIN
    DELETE FROM product_search WHERE product_id = OLD.id;
END;

CREATE TRIGGER price_lists_search_name_update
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

CREATE TRIGGER suppliers_search_name_update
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
