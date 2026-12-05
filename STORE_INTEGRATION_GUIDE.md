# Store integration

Use a real workspace. The store currency must match imported order currency. For WooCommerce, n8n and custom REST, set CONNECTOR_ORIGINS to the exact HTTPS origin on the server, then restart. This is an operator trust list. Only approve services whose operator may receive the specified credential. Redirects are disabled. Each store supports one commerce source plus n8n. After the first successful sync, use a new Relay store for a different upstream.

## Shopify

Use the https://your-shop.myshopify.com origin and an Admin API access token with read access to products, inventory, customers and orders. The GraphQL adapter requests API version 2026-10. The app must have permission to read protected customer fields. Order history depends on granted access. Product variants require unique SKUs and tracked quantities. Nested line items above 250 cause an explicit failure. Configure the store currency first.

## WooCommerce

Use the merchant's HTTPS origin and a read-only REST credential in consumer_key:consumer_secret format. The adapter reads wp-json/wc/v3 products, variations, customers and orders with pagination. It uses date_paid_gmt as the positive paid signal and recognizes failed and refunded orders. Products require unique SKUs and nonnegative tracked quantities. Records missing mandatory fields fail the transaction and appear in execution history.

## Custom REST

Provide an HTTPS origin with GET /store returning a JSON object containing a nonempty name. GET /snapshot returns all three arrays below. Both endpoints require Authorization: Bearer followed by the configured token.

```json
{
  "products": [{"id":"p1","sku":"MUG-01","name":"Ceramic mug","category":"Objects","price":20,"stock_on_hand":12}],
  "customers": [{"id":"c1","email":"buyer@example.test","name":"Sample buyer","marketing_consent":false}],
  "orders": [{"id":"o1","customer_id":"c1","date":"2026-12-01T12:00:00Z","currency":"USD","total":40,"payment_status":"PAID","fulfillment_status":"Fulfilled","items":[{"product_id":"p1","sku":"MUG-01","quantity":2,"price":20}]}]
}
```

Use stable unique IDs and ISO dates. Supported payment states are PAID, PENDING, REFUNDED and FAILED. Imported financial state is trusted only from an authenticated server pull. Relay upserts records using stable external IDs, recalculates order lines in a transaction, and leaves existing historical records in place when omitted. Inventory quantities reflect the upstream snapshot. Manual pending orders do not reserve stock. Partially paid or partially refunded orders require operator review for financial reconciliation.

## Signed event notification

After verifying a store connection, choose Configure webhook and set a store-specific signing secret with at least 32 characters. Relay displays the endpoint. An API client posts raw UTF-8 JSON containing store_id, event_id and event_type. The x-relay-timestamp header carries Unix seconds. The x-relay-signature header is lowercase hexadecimal HMAC-SHA256 over the timestamp, a literal period, and the exact original request bytes. Acceptable clock skew is five minutes.

Example event types include product.updated, order.created, payment.confirmed and inventory.updated. The implementation validates the event, then pulls the authenticated upstream snapshot. Senders retry failed events using the same event ID and a fresh timestamp/signature. Duplicate successful IDs are acknowledged. A crash after sync and before event acknowledgment can repeat an idempotent pull. A concurrent active sync returns 409. Reconfiguring the store connection disables the old receiver.

This endpoint is a custom signed contract. Native Shopify or WooCommerce signatures require their own provider-specific receiver or a trusted adapter.

Provider references: https://shopify.dev/docs/api/admin-graphql and https://woocommerce.github.io/woocommerce-rest-api-docs/

## Optional cart and cost fields for custom REST

A snapshot may include a carts array. Each abandoned cart contains id, customer_id, total, abandoned_at (ISO 8601) and recovery_url (HTTPS). The customer_id is the same upstream ID used by the customers array. Send an entry with id and recovered set to true after checkout. Signed cart.abandoned and cart.recovered events request a fresh snapshot through the existing webhook receiver. The Shopify and WooCommerce adapters currently import catalog, customer and order records. Cart capture for those platforms requires a merchant-side feed.

To supply historical costs, add unit_cost to each order item. An explicit zero represents a recorded zero cost. A missing historical cost remains unknown unless Relay already has a dated cost record for that product at the time of sale. Existing orders are never backfilled from today's catalog price.

Reminders default to paused. SMTP permits actual delivery and local mail preview writes to data/mail-preview. A customer must have marketing consent and an active email preference when a cart is claimed. A subsequent order for that customer suppresses further reminders, including when the precise originating cart ID is unavailable. A failed or interrupted dispatch stays in review or Sending for manual reconciliation to avoid duplicate email.
