# WORKFLOW_17_AI_ECOMMERCE_MANAGER: status

**Nothing here has been imported into n8n or executed.** No n8n access was available when this was generated. All 25 tests are NOT RUN.

## Included (importable JSON, inactive by default)
| File | What it does |
|---|---|
| schema.sql | Core PostgreSQL tables, uniqueness constraints, indexes |
| 17A_store_event_receiver.json | Webhook, signature + event validation, idempotency table, routing to sub-workflows |
| 17C_order_processing.json | Validate, upsert as PENDING, verify payment with the store API, atomic stock reservation, confirmation email, exceptions |
| 17D_inventory_intelligence_alerts.json | Scheduled/manual/sub-workflow inventory check, deterministic status + reorder math, deduped alerts to Slack |
| 17M_error_handling.json | Error Trigger, error_logs, admin alert |

## Not built yet
17B, 17E, 17F, 17G, 17H, 17I, 17J, 17K, 17L: catalog sync, AI support, recommendations, cart recovery, returns/refunds, shipping notifications, back-in-stock, analytics, AI reporting. Also store config UI, CRM and WhatsApp integrations.

## Setup
1. Run schema.sql on PostgreSQL; insert a row in `stores` and some `products`.
2. Create credentials: Postgres, Slack, SMTP, Store API (header auth). Replace the `REPLACE_*` placeholders (credential IDs, channel ID, sub-workflow IDs).
3. Env vars: `STORE_WEBHOOK_SECRET`, `STORE_API_BASE`, `STORE_FROM_EMAIL`, `NODE_FUNCTION_ALLOW_BUILTIN=crypto`.
4. Import 17M first, then 17C/17D, then 17A; set each workflow's Error Workflow to 17M.

## Design rules enforced
- Orders are never marked paid without a verified store API response.
- Reorder quantity is null when there is no sales history (never invented). POs always `requires_approval: true`.
- Alerts deduped per store, status, SKU and day.

## Known limitations
- Webhook HMAC is computed over re-serialised JSON. Enable rawBody for exact platform signature checks.
- Node parameter versions (Slack, Postgres, Switch) may need adjusting for your n8n version.
- The Stock OK branch assumes the reservation query always returns a row.
