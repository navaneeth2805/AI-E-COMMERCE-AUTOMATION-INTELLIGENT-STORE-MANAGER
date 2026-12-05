# Troubleshooting

| Symptom | What to check |
|---|---|
| Unknown .ts extension or node:sqlite missing | Run node -v and use Node 24.12+ in the 24.x line. |
| Port already in use | Choose another PORT and update PUBLIC_ORIGIN to match. |
| Frontend missing | Start from the extracted project root. Check dist/index.html. Rebuild with npm install and npm run build if necessary. |
| Invalid request origin | Match the protocol, hostname and port in PUBLIC_ORIGIN to the browser address. |
| Dashboard is empty | A real account begins empty. Add products and orders or synchronize a verified store. Demo workspaces are separate. |
| Manual reorder review | No paid sales in the last 30 days, or overstock does not call for another purchase. |
| Provider rejected or returned 401/403 | Check the exact HTTPS origin, credentials, scopes and protected field access. |
| Provider returned 429 | Wait for the provider's limit to reset and retry. The previous local snapshot remains available. |
| Sync failed | Read Automation center → Execution history. Check SKUs, tracked stock, supported currency and mandatory customer fields. |
| Password mail missing | Configure SMTP, check delivery and spam, or enable local-only mail preview and inspect data/mail-preview. |
| n8n missing workflows | Use a dedicated n8n API key with permission for the intended workflows. Import and validate the original templates in staging. |
| Browser test cannot find Chromium | Set BROWSER_PATH or install Playwright Chromium. |
