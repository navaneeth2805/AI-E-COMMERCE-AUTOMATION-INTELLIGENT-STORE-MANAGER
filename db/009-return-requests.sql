ALTER TABLE returns ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX unique_return_request ON returns(store_id,request_id) WHERE request_id IS NOT NULL;
