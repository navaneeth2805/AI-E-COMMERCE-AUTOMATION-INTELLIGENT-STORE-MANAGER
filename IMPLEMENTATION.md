# Delivery plan
1. Inspect the four workflow graphs, the source README and the PostgreSQL DDL. Preserve the inputs in source/.
2. Build a runnable local foundation with persistent organizations, memberships, authentication, per-store access checks and a responsive React shell. Verify session and store isolation before enabling commerce actions.
3. Add catalog CRUD, customers, orders, stock health and verified read-only synchronization. Exercise malformed records, atomic imports, retries and multi-tenant data access.
4. Layer inventory audits, analytics, alerts, execution history and scoped assistant queries on the same data. Integrations must visibly report configuration and failures.
5. Qualify remote providers and the original n8n workflows in a separate deployment before enabling production automation.
