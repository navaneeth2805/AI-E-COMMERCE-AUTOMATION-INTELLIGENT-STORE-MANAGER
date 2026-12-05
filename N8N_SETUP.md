# n8n setup

The four supplied templates remain inactive and unchanged under source/. The original README records their deployment assumptions.

1. In a staging n8n project, create PostgreSQL, Slack, SMTP and authenticated store API credentials. Use a dedicated instance or project-bound key for each Relay store. Relay lists up to 100 workflows visible to that key.
2. Import 17M first, then 17C and 17D, then 17A. Replace every REPLACE_* credential, channel and workflow reference with your own. Set the error workflow on each template to 17M.
3. Configure the environment and schema described in source/README.md. Resolve the missing 17B and 17E–17L dependencies before routing events to them. The original 17A computes a signature from reserialized JSON. The new Relay receiver verifies raw bytes under a separate signed-event contract.
4. Test a staging order, failed payment, duplicate event and insufficient-stock path before enabling the original 17C. Its reservation branch requires validation of affected rows. Never enable real payment, refund or supplier actions based on a successful template import.
5. Configure CONNECTOR_ORIGINS for the n8n origin, restart Relay, then open Integrations → n8n. Supply an API key for the dedicated instance. Automation center → View workflows reads the remote state and rechecks activation changes.

The built-in inventory audit and execution log run against the local store. They do not require an n8n deployment. The local execution list covers local audits and store sync runs. Remote n8n execution history is available in n8n itself.

Provider reference: https://docs.n8n.io/api/authentication/
