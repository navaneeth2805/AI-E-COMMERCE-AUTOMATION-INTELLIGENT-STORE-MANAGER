ALTER TABLE users ADD COLUMN verified_at TEXT;
CREATE TABLE account_tokens(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE,kind TEXT NOT NULL CHECK(kind IN ('verify','reset')),expires INTEGER NOT NULL);
CREATE INDEX idx_account_tokens_user ON account_tokens(user_id,kind);
