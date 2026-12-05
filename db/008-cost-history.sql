CREATE TABLE product_cost_history (
 entry_id INTEGER PRIMARY KEY, store_id TEXT NOT NULL REFERENCES stores ON DELETE CASCADE,
 product_id TEXT NOT NULL, effective_at TEXT NOT NULL, unit_cost NUMERIC
);
CREATE INDEX product_cost_at_sale ON product_cost_history(store_id,product_id,effective_at,entry_id);
INSERT INTO product_cost_history(store_id,product_id,effective_at,unit_cost)
 SELECT store_id,product_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),cost FROM products;
CREATE TRIGGER cost_history_on_insert AFTER INSERT ON products BEGIN
 INSERT INTO product_cost_history(store_id,product_id,effective_at,unit_cost)
 VALUES(NEW.store_id,NEW.product_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),NEW.cost);
END;
CREATE TRIGGER cost_history_on_change AFTER UPDATE OF cost ON products WHEN OLD.cost IS NOT NEW.cost BEGIN
 INSERT INTO product_cost_history(store_id,product_id,effective_at,unit_cost)
 VALUES(NEW.store_id,NEW.product_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),NEW.cost);
END;
