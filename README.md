# Relay Store Manager

Relay is a local-first, multi-tenant commerce workspace built from the supplied AI E-Commerce Automation and Intelligent Store Manager workflow pack. The ZIP includes the compiled browser client and TypeScript server. Node.js 24.12+ in the 24.x line runs the app without downloading npm packages.

## Run on Windows

Extract the ZIP. Open the RelayStore folder and double-click **Start-Relay.cmd**, or run the following in PowerShell from that folder.

```powershell
node --env-file-if-exists=.env server/main.ts
```

Open http://127.0.0.1:4173. Use **Explore demo store** for a private, seeded workspace or **Create an account** for an empty store. Leave the terminal open while working. Ctrl+C stops the server. Data persists under `data/`.

## What works

- Accounts, sessions, email verification and password reset with configured delivery. Organization switcher, multiple stores, five roles and backend membership checks.
- Database-backed catalog CRUD, CSV import and export, customer preferences, order creation and order details. Manual orders start pending. Revenue counts paid orders.
- Inventory health, movement history, manual audits, alert deduplication and 30-day reorder estimates. Items without paid sales history request manual review.
- Read-only Shopify, WooCommerce and custom REST synchronization. Every connection requires a successful provider response. A failed snapshot rolls back. Execution history records results.
- A signed custom event receiver can trigger a new provider pull. n8n workflow list and activation controls read the remote instance's state.
- Reporting windows, prior-period comparisons, product performance, CSV and print-to-PDF. The local assistant answers from store queries. Optional model providers can select a validated lookup.
- Isolated demo data, Node unit and API tests, provider fixtures and a Playwright browser journey.

## Store operations

Open the **Operations** navigation group for six tools.

| Tool | What you can do |
|---|---|
| Exception center | Manage three case queues, assign an organization member, inspect source records, retry a verified connection and track repeated sync failures. Cases reconcile with current store records when the queue refreshes. |
| Purchase drafts | Review 30-day sales, available stock and lead time. Group purchase lines by supplier, edit quantities and quoted costs, then approve the draft for purchasing. Fulfill supplier orders separately. |
| Gross profit | Compare paid merchandise line revenue and historical costs by SKU or order in the selected UTC date window. Unknown cost produces an incomplete margin. Imported order lines may provide unit_cost. Otherwise the app uses a cost recorded on or before the order date. Shipping, taxes, fees and order-level adjustments are outside this merchandise measure. |
| Returns & exchanges | Request a return for a paid order line, inspect sellable or damaged units, restock eligible units and issue replacement inventory atomically. Refund status advances on a confirmed fully refunded upstream order. |
| Automation rules | Preview products with available stock below a threshold, save a disabled rule and enable in-app alerts for a role. A new alert fires when a product crosses back below the threshold. Owners and administrators also see these alerts. |
| Cart recovery | Record carts manually or import custom REST cart snapshots. Enable a delay of 1–720 hours. The running server scans every minute. It claims at most one reminder per cart and checks consent, suppression and subsequent orders before dispatch. Use SMTP for delivery or LOCAL_MAIL_PREVIEW for local previews. Demo workspaces simulate delivery. |

A purchase draft approval records a local decision. Refund confirmation records a payment provider outcome. Neither operation moves funds or transmits a supplier order.

## Implementation status

This release delivers a runnable foundation and commerce core, plus selected automation and assistant capabilities. The client uses React and Vite. The server uses Node's HTTP and SQLite modules. The original PostgreSQL schema and four inactive n8n templates are preserved byte-for-byte under `source/`. The original templates have separate setup requirements.

Live merchant credentials, paid AI accounts, SMTP delivery and a live n8n deployment were unavailable for acceptance testing. Provider tests use fixtures. Full production PostgreSQL/Prisma migration, native platform webhook receivers, fulfillment reservations, customer-facing support, native merchant cart feeds, partial refund reconciliation, shipments, back-in-stock subscriptions, a visual workflow builder and billing remain open. The app does not initiate payment, refund or supplier transactions.

## Project guide

| File | Contents |
|---|---|
| INSTALLATION.md | Local launch and development build |
| ENVIRONMENT_VARIABLES.md | Runtime options and account mail |
| DATABASE_SETUP.md | Local schema, persistence and migration notes |
| STORE_INTEGRATION_GUIDE.md | Platform setup, REST contract and signed events |
| N8N_SETUP.md | Original workflow import and n8n management |
| AI_PROVIDER_SETUP.md | Local and optional provider-assisted lookups |
| API_DOCUMENTATION.md | Authenticated endpoints and payloads |
| DEPLOYMENT.md | Docker and single-host deployment |
| TROUBLESHOOTING.md | Diagnostics and recovery |
| IMPLEMENTATION.md | Delivery sequence |

## Verification

```powershell
node --test tests/*.test.ts
npm install
npm run build
npm run test:e2e
```

The unit/API suite runs without npm dependencies. Browser tests use the installed Playwright package and Chrome or Edge on Windows. The tests use private temporary databases and local IPC to run real HTTP requests in network-restricted environments.
