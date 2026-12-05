# HTTP API

All browser API requests use same-origin sessions. Mutations send JSON and X-Relay-Request: 1. Reads require a valid session except health and public account routes. Errors return an error string with a non-success HTTP status. Tenant and role checks run on the server.

| Path under /api | Methods | Function |
|---|---|---|
| health | GET | Health check |
| auth/register, auth/login, auth/logout, auth/demo | POST | Create or rotate a session |
| auth/forgot-password, auth/reset-password, auth/verify-email, auth/send-verification | POST | Account mail and single-use actions |
| workspace | GET | Current user, memberships and stores |
| organizations, organizations/switch | POST | Create or switch organization |
| team | GET, POST | List members or grant a registered account a role |
| stores | POST | Add store |
| stores/{id} | PUT, DELETE | Edit or remove store |
| stores/{id}/overview | GET | KPIs, comparison period, daily series, rankings and recent orders |
| stores/{id}/products | GET, POST | List or create products |
| stores/{id}/products/{product_id} | PUT, DELETE | Edit or archive an item |
| stores/{id}/products/import | POST | Atomic array import under products |
| stores/{id}/orders | GET, POST | List or create pending orders |
| stores/{id}/orders/{order_id} | GET | Order fields and items |
| stores/{id}/customers | GET, POST | Customer records with lifetime paid totals |
| stores/{id}/customers/{customer_id} | PUT | Update customer details and consent |
| stores/{id}/inventory, stores/{id}/movements | GET | Health and stock history |
| stores/{id}/audit | POST | Calculate and deduplicate stock alerts |
| stores/{id}/alerts, stores/{id}/alerts/{alert_id} | GET, POST respectively | List alerts or mark one read |
| stores/{id}/executions | GET | Local audit and sync history |
| stores/{id}/assistant | POST | Scoped lookup with question and optional use_provider |
| stores/{id}/connections | GET, POST | List metadata or verify a credential |
| stores/{id}/connections/{provider} | DELETE | Disconnect a provider |
| stores/{id}/sync | POST | Pull the verified store API |
| stores/{id}/webhook | POST, DELETE | Configure or disable custom event signing |
| stores/{id}/workflows, stores/{id}/workflows/{workflow_id} | GET, POST respectively | Remote n8n state or verified activation change |
| webhooks/store/{id} | POST | Signed event with timestamp and raw-body HMAC |

Registration requires name, organization, email and password (12–256 characters). Add store accepts name, currency and timezone. Product creation requires sku, name and price. Manual orders require an items array of product_id and positive integer quantity, with optional customer_id. Encode remote IDs as URL path components.

Report dates use start and end in YYYY-MM-DD form, inclusive, up to 366 days. This release groups by UTC date. Average order value uses paid order count. Active customers counts distinct identified customers on orders in the period. Revenue uses fully paid order totals. Net accounting, refunds and conversion tracking require richer upstream event data.

## Operations endpoints

These routes use the existing authenticated /api/stores/{id}/ prefix. Viewers have read access. Staff may manage cases and request returns. Managers and higher roles may approve drafts, inspect returns and manage rules and recovery. Retrying a connector requires an owner or administrator in a live workspace.

| Route | Request |
|---|---|
| exceptions | GET reconciles the queue with store records. GET exceptions/{case} returns source details. POST accepts state and assignee, or action=retry for a sync case. |
| purchase-orders | GET lists drafts and catalog evidence. POST adds a product_id, supplier, quantity and unit_cost to a supplier draft. POST purchase-orders/{id} approves the draft, or accepts action=edit-line to edit quantity and unit_cost. |
| profit | GET accepts start and end and returns paid merchandise results grouped by SKU and order. |
| returns | GET lists cases and eligible lines. POST requires order_id, sku, quantity, reason, outcome and replacement product ID for exchanges. POST returns/{id} accepts inspect, reject or confirm in action. Inspection requires condition=Sellable or Damaged. |
| rules | GET lists stock rules. POST rules/preview evaluates threshold and audience. POST creates a named disabled rule. POST rules/{id} accepts a boolean enabled. |
| recovery | GET lists cart state and delivery settings. POST records an abandoned or recovered cart. POST recovery/settings sets enabled and delay_hours. POST recovery/run processes due reminders. |
