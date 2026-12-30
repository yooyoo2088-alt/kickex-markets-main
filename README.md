# KickEx

A self-hosted crypto exchange with live OKX spot prices. Node.js and Express serve a static, hash-routed frontend from `public/`. MongoDB stores accounts, product requests, holds and the transaction ledger. The admin page is served by an authenticated route outside the public directory.

Prices, charts, order books and recent trades come from OKX. An administrator selects contract outcomes and manually settles requests. The application has no payment processor, blockchain connection, external email service or identity-verification integration. The MSB flag is set by the administrator.

## Live market data

KickEx reads all 17 USDT pairs from the [OKX public spot market API](https://www.okx.com/docs-v5/en/). The Node server needs outbound HTTPS to `www.okx.com` from a region where OKX provides these endpoints. No API key, account or trading permission is needed. The integration only sends market symbols and public request parameters. The browser contacts the local Express API.

- Visible pricing pages refresh quotes every five seconds. The server shares ticker and depth requests for two seconds. The trade page refreshes depth and prints alongside the ticker. Chart candles refresh every ten seconds and seven-day trends every three minutes.
- All quote prices and 24h volumes are denominated in USDT. Chart, quote and recent trade timestamps use UTC. The small green dot indicates a valid quote. The Money tab shows a read-only snapshot on load or refresh.
- Price-sensitive requests use the server's OKX last trade quote. The server stores the exchange name and timestamp with each new spot order, contract entry and loan request. It rejects missing or expired quotes with HTTP 503. The quote age limit is 15 seconds. Browser-supplied prices, old database prices and generated data cannot substitute for the feed.
- A feed outage leaves account operations available. The UI shows unavailable quotes and retries automatically. A difference between the last trade and the current bid or ask is normal. No orders are submitted to OKX. The administrator still determines contract outcomes, settles orders and sets IEO subscription terms.

## Local setup

Use Node.js 24 and npm. Run these commands in the project folder.

```
npm ci
npm run demo
```

Open [the local dashboard](http://localhost:3000/) and register a member. Record the recovery code when prompted. In a separate browser profile, open [the admin page](http://localhost:3000/admin.html) with the generated `ADMIN_EMAIL` and `ADMIN_PASSWORD` values from `.local/demo.json`. Keep that file private. The other two values in it are server secrets.

This starts one local MongoDB replica-set member on loopback port 41823 and the HTTP service on port 3000 by default. The first run downloads the MongoDB binary as a development dependency. It requires internet access during setup. Data, encrypted uploads and credentials persist in the ignored `.local/` directory. Reserve port 41823 for local runs. Use `npm start` with your own MongoDB replica set for deployment.

1. Submit a USDT deposit with a proof image. In **Money**, confirm approval. The user's Assets page now lists a credit.
2. Set a withdrawal password from Profile, add a USDT address and approve it in **Money**. Submit a withdrawal. The admin can approve, then mark it paid. Only the paid step debits the ledger.
3. Try spot, contract, staking, loans and IEO. Manage these in **Products**. Loans require collateral, so first buy an asset and fill the order. Create an offering to populate the initially empty IEO page.
4. Use **Users** for identity reviews and agent promotion, **Cards** for bank cards and **Support** for ticket responses. Refresh any page to see changes from another session.

## Run with your MongoDB instance

Use MongoDB 7+ with transaction support, such as a replica set or Atlas. Set the environment variables below in the process environment or an untracked `.env` in the project root. For HTTP-only local testing omit `NODE_ENV=production`. Use a connection string that selects a dedicated database.

```
npm ci --omit=dev
npm run seed
npm start
```

Startup automatically runs the same idempotent seed function as `npm run seed`. It creates indexes, 17 USDT markets, five staking products, one deposit settings record and the first admin. The seed stores market identifiers and names only. Existing settings and submitted requests survive restarts. A standalone MongoDB server cannot provide the cross-collection transactions required here.
