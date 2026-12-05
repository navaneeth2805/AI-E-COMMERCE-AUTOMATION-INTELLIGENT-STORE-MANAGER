-- WORKFLOW_17_AI_ECOMMERCE_MANAGER : PostgreSQL schema (core tables)
CREATE TABLE stores (store_id TEXT PRIMARY KEY, store_name TEXT NOT NULL, platform TEXT, currency CHAR(3), timezone TEXT, org_id TEXT NOT NULL REFERENCES organizations(id), configuration TEXT DEFAULT '{}');
CREATE TABLE products (
  store_id TEXT REFERENCES stores(store_id) ON DELETE CASCADE, product_id TEXT, sku TEXT NOT NULL, name TEXT, category TEXT, supplier TEXT,
  price NUMERIC(12,2), cost NUMERIC(12,2), stock_on_hand INT DEFAULT 0, reserved_stock INT DEFAULT 0,
  reorder_threshold INT DEFAULT 0, safety_stock INT DEFAULT 0, max_stock INT, lead_time_days INT DEFAULT 7,
  status TEXT DEFAULT 'active', updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (store_id, product_id), UNIQUE (store_id, sku), CHECK (reserved_stock >= 0 AND stock_on_hand >= 0));
CREATE TABLE customers (store_id TEXT REFERENCES stores(store_id) ON DELETE CASCADE, customer_id TEXT, email TEXT, phone TEXT, registration_date TEXT,
  order_count INT DEFAULT 0, lifetime_value NUMERIC(12,2) DEFAULT 0, customer_segment TEXT, marketing_consent BOOLEAN DEFAULT FALSE,
  suppressed BOOLEAN DEFAULT FALSE, PRIMARY KEY (store_id, customer_id));
CREATE TABLE orders (store_id TEXT REFERENCES stores(store_id) ON DELETE CASCADE, order_id TEXT, customer_id TEXT, order_date TEXT, total NUMERIC(12,2),
  currency CHAR(3), payment_status TEXT, fulfillment_status TEXT, lifecycle_state TEXT DEFAULT 'PENDING', raw TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (store_id, order_id));
CREATE TABLE order_items (store_id TEXT, order_id TEXT, product_id TEXT, sku TEXT, quantity INT CHECK (quantity>0), price NUMERIC(12,2),
  FOREIGN KEY (store_id, order_id) REFERENCES orders ON DELETE CASCADE, PRIMARY KEY (store_id, order_id, sku));
CREATE TABLE inventory_events (event_id INTEGER PRIMARY KEY, store_id TEXT, product_id TEXT, event_type TEXT, quantity_change INT, ref TEXT, ts TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE carts (store_id TEXT, cart_id TEXT, customer_id TEXT, items TEXT, total NUMERIC(12,2), abandoned_at TEXT,
  recovery_status TEXT DEFAULT 'NONE', attempts INT DEFAULT 0, PRIMARY KEY (store_id, cart_id));
CREATE TABLE returns (return_id INTEGER PRIMARY KEY, store_id TEXT, order_id TEXT, customer_id TEXT, reason TEXT,
  status TEXT DEFAULT 'NEW' CHECK (status IN ('NEW','UNDER_REVIEW','APPROVED','REJECTED','RETURN_IN_PROGRESS','REFUND_PENDING','REFUNDED','CLOSED')),
  approved_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE alerts (alert_id INTEGER PRIMARY KEY, store_id TEXT, alert_type TEXT, entity_id TEXT, priority TEXT, status TEXT DEFAULT 'OPEN',
  payload TEXT, dedupe_key TEXT UNIQUE NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE processed_events (idempotency_key TEXT PRIMARY KEY, store_id TEXT, event_type TEXT, received_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE exceptions (exception_id INTEGER PRIMARY KEY, store_id TEXT, entity_type TEXT, entity_id TEXT, reason TEXT, original TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE ai_insights (insight_id INTEGER PRIMARY KEY, store_id TEXT, category TEXT, summary TEXT, evidence TEXT, recommendation TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE analytics (event_id INTEGER PRIMARY KEY, store_id TEXT, event_type TEXT, entity_id TEXT, value NUMERIC, ts TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE error_logs (error_id INTEGER PRIMARY KEY, workflow_id TEXT, execution_id TEXT, error_type TEXT, message TEXT, ts TEXT DEFAULT CURRENT_TIMESTAMP, retry_status TEXT DEFAULT 'NONE');
CREATE INDEX idx_orders_source ON orders (store_id, order_date); CREATE INDEX idx_inventory_events_source ON inventory_events (store_id, product_id, ts); CREATE INDEX idx_carts_source ON carts (store_id, recovery_status);
