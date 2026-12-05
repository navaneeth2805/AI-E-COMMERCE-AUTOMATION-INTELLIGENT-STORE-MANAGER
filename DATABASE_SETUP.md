# Database and persistence

Startup applies ordered SQL migrations in db/ to data/relay.sqlite. Migration names are recorded transactionally. SQLite foreign keys, WAL and parameterized queries are enabled. Requests resolve the user's role and organization before looking up the active store. Product, order and customer records use composite store/entity keys.

The original source/schema.sql targets PostgreSQL. The local adaptation keeps the original business table and column names. It converts JSONB and timestamp storage to text and generated IDs to SQLite integer keys, names the supplied indexes, and links stores to organizations. Later migrations add sessions, memberships, execution history, account tokens and encrypted connections. SQLite supplies a single-host runtime. Its tenant isolation depends on the application authorization layer and scoped queries. Database row-level security for independent database clients remains a PostgreSQL deployment task.

Stop the app before backing up or restoring the whole data directory. Preserve connections.key with the database. Losing the key requires reconnecting providers. To rehearse migrations, copy the data directory and run the app with DATA_DIR pointing at that copy.

## PostgreSQL migration sequence

Provision a separate PostgreSQL database and apply source/schema.sql in staging. Extend it with organization membership, tenant ownership backfill, typed migrations and per-role access policies. Convert SQLite timestamps and JSON fields and verify row counts, financial totals, tenant isolation and inventory checks before cutting over. This release does not include a PostgreSQL runtime adapter. n8n templates require their own PostgreSQL credentials.
