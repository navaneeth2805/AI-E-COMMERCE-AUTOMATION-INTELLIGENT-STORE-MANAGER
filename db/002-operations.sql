ALTER TABLE customers ADD COLUMN name TEXT;
CREATE TABLE workflow_executions(id TEXT PRIMARY KEY, store_id TEXT REFERENCES stores ON DELETE CASCADE, workflow TEXT NOT NULL, status TEXT NOT NULL, detail TEXT NOT NULL, ts TEXT NOT NULL);
CREATE TABLE store_connections(store_id TEXT REFERENCES stores ON DELETE CASCADE, provider TEXT, endpoint TEXT NOT NULL, encrypted TEXT NOT NULL, verified_at TEXT NOT NULL, last_sync TEXT, PRIMARY KEY(store_id,provider));
CREATE TABLE audit_logs(id INTEGER PRIMARY KEY, org_id TEXT NOT NULL, user_id TEXT NOT NULL, action TEXT NOT NULL, entity TEXT, ts TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX idx_store_org ON stores(org_id);
CREATE INDEX idx_exec_store ON workflow_executions(store_id,ts);
CREATE INDEX idx_alert_store ON alerts(store_id,status);
CREATE INDEX idx_items ON order_items(store_id,product_id);
