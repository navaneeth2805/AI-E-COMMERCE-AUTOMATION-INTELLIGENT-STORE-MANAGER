CREATE TABLE webhook_keys(store_id TEXT PRIMARY KEY REFERENCES stores ON DELETE CASCADE,encrypted TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX idx_processed_store ON processed_events(store_id);
