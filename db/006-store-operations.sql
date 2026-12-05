CREATE TABLE case_files(
 id TEXT PRIMARY KEY, store_id TEXT NOT NULL REFERENCES stores ON DELETE CASCADE,
 kind TEXT NOT NULL, source TEXT NOT NULL, title TEXT NOT NULL, evidence TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'Needs attention', assignee TEXT, seen INTEGER NOT NULL DEFAULT 1,
 opened TEXT NOT NULL, updated TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
 UNIQUE(store_id,kind,source)
);
CREATE TABLE purchase_drafts(
 id TEXT PRIMARY KEY, store_id TEXT NOT NULL REFERENCES stores ON DELETE CASCADE, supplier TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'Draft', created TEXT NOT NULL, approved_by TEXT, approved_at TEXT
);
CREATE UNIQUE INDEX one_open_supplier_draft ON purchase_drafts(store_id,supplier) WHERE state='Draft';
CREATE TABLE purchase_lines(
 draft TEXT REFERENCES purchase_drafts ON DELETE CASCADE, product_id TEXT, sku TEXT NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity>0), unit_cost NUMERIC, available INTEGER, units_30d INTEGER,
 lead_days INTEGER, suggested INTEGER, PRIMARY KEY(draft,product_id)
);
CREATE TABLE sale_costs(
 store_id TEXT REFERENCES stores ON DELETE CASCADE, order_id TEXT, sku TEXT, unit_cost NUMERIC,
 PRIMARY KEY(store_id,order_id,sku)
);
-- Existing orders lack proven historical costs. Preserve that uncertainty on future imports.
INSERT INTO sale_costs SELECT store_id,order_id,sku,NULL FROM order_items;
CREATE TRIGGER capture_local_cost AFTER INSERT ON order_items WHEN NEW.order_id NOT LIKE 'ext:%' BEGIN
 INSERT OR IGNORE INTO sale_costs VALUES(NEW.store_id,NEW.order_id,NEW.sku,
 (SELECT cost FROM products WHERE store_id=NEW.store_id AND product_id=NEW.product_id));
END;
UPDATE products SET cost=NULL WHERE cost=0;
ALTER TABLE returns ADD COLUMN sku TEXT;
ALTER TABLE returns ADD COLUMN quantity INTEGER;
ALTER TABLE returns ADD COLUMN outcome TEXT;
ALTER TABLE returns ADD COLUMN condition TEXT;
ALTER TABLE returns ADD COLUMN replacement TEXT;
ALTER TABLE returns ADD COLUMN provider_ref TEXT;
CREATE TABLE stock_rules(
 id TEXT PRIMARY KEY, store_id TEXT NOT NULL REFERENCES stores ON DELETE CASCADE, name TEXT NOT NULL,
 threshold INTEGER NOT NULL, audience TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE rule_matches(rule TEXT REFERENCES stock_rules ON DELETE CASCADE, product_id TEXT, PRIMARY KEY(rule,product_id));
ALTER TABLE alerts ADD COLUMN audience TEXT;
ALTER TABLE carts ADD COLUMN recovery_url TEXT;
ALTER TABLE carts ADD COLUMN delivery TEXT NOT NULL DEFAULT 'Waiting';
ALTER TABLE carts ADD COLUMN sent_at TEXT;
CREATE TABLE recovery_settings(store_id TEXT PRIMARY KEY REFERENCES stores ON DELETE CASCADE, enabled INTEGER NOT NULL DEFAULT 0, delay_hours INTEGER NOT NULL DEFAULT 24);
CREATE INDEX case_queue ON case_files(store_id,state);
CREATE INDEX recovery_queue ON carts(store_id,recovery_status,delivery);
