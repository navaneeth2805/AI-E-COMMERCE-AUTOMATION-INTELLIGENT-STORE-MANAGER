# Deployment

The archive runs as one Node process with a writable data volume. Start it on a private machine first. The compiled client and local SQLite database do not require a cloud account.

## Docker

Run `docker compose up --build` from the extracted project and open http://127.0.0.1:4173. The named volume persists SQLite and the connection key. Docker packaging is provided. The current verification used the native Node runtime. The slim container only includes Node. To enable SMTP in a container, extend the image with Python 3, pass SMTP_* variables and set PYTHON_BIN=python3. Use LOCAL_MAIL_PREVIEW for a local-only delivery rehearsal.

## Shared hosting

Use a single instance with durable storage, TLS termination, an exact PUBLIC_ORIGIN and COOKIE_SECURE=true. Keep the data directory private. Supply credentials through server environment variables or a secret manager. Stop the app to take consistent backups of the full directory. Validate a restored copy. Use externally managed identities, a PostgreSQL adapter with row policies, a job queue, stronger distributed rate limits, monitoring and a security review before offering public multi-tenant service.

The current runtime targets a persistent Node host. A static host can serve the client assets, but the API requires the server. Ephemeral serverless filesystems cannot hold the active database. Redis, external queues and paid subscriptions have not been enabled.
