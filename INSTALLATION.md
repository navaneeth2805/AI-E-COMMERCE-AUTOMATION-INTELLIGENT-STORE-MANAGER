# Installation

1. Install Node.js 24.12 or newer within Node 24. Run `node -v` to check.
2. Extract all files. Open PowerShell in the folder containing package.json.
3. Run `npm start` or double-click Start-Relay.cmd. Open http://127.0.0.1:4173.
4. For environment overrides, copy .env.example to .env, edit values, and restart. The launcher and npm start load this file.
5. Select Explore demo store or create a real account. A real account starts with zero sales and inventory. Choose Products → Add product, Customers → Add customer, then Orders → Create order.

## Edit the source

Install development dependencies with `npm install`, run `npm run build` and restart. The included dist/ is ready to run offline. Source changes to the browser need a rebuild. Server source runs directly through Node type stripping.

## Browser test

Use `npm run test:e2e` after rebuilding. Set BROWSER_PATH to a Chrome/Edge executable if it is installed in a custom location. On Linux use `npx playwright install chromium` or BROWSER_PATH. Test runs leave your store database untouched.
