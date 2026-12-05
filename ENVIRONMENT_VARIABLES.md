# Runtime configuration

| Setting | Purpose |
|---|---|
| HOST, PORT | Default 127.0.0.1 and 4173 |
| PUBLIC_ORIGIN | Exact browser origin used for mutation checks and mail links. Include the port. |
| DATA_DIR | Database, encryption key and optional local account-mail previews |
| COOKIE_SECURE | Set true behind HTTPS |
| CONNECTOR_ORIGINS | Comma-separated exact HTTPS origins approved by the operator for custom REST, WooCommerce and n8n |
| LOCAL_MAIL_PREVIEW | Set true for development-only verification/reset letters in data/mail-preview |
| SMTP_HOST, SMTP_PORT | TLS-upgraded SMTP server and port, default 587 |
| SMTP_FROM, SMTP_USER, SMTP_PASSWORD | Sender address and optional SMTP login |
| PYTHON_BIN | Interpreter used by optional SMTP helper. Python 3 is required for SMTP delivery. |
| AI_PROVIDER, AI_MODEL, AI_API_KEY | Optional server-side assistant intent classifier |

Verification links are requested from Settings. Forgot password on the sign-in screen sends a single-use reset link. Verification lasts 24 hours. Reset links last 30 minutes and revoke existing sessions on consumption. Use SMTP for a shared deployment. Development previews are sensitive local files accessible to the machine's operator. Account verification status is recorded. Current registration allows dashboard use before verification.
