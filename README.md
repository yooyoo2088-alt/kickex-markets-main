# KickEx

A self-hosted paper trading exchange with live OKX spot prices. Node.js and Express serve a static, hash-routed frontend from `public/`. MongoDB stores accounts, product requests, holds and the transaction ledger. The admin page is served by an authenticated route outside the public directory.

Use fictitious information and sample photos. Prices, charts, order books and recent trades come from OKX. Account balances and product yields are for practice. An administrator selects contract outcomes and manually settles requests. The application has no payment processor, blockchain connection, external email service or identity-verification integration. The MSB flag is a demo account field with no regulatory effect.

## Live market data

KickEx reads all 17 USDT pairs from the [OKX public spot market API](https://www.okx.com/docs-v5/en/#order-book-trading-market-data). The Node server needs outbound HTTPS to `www.okx.com` from a region where OKX provides these endpoints. No API key, account or trading permission is needed. The integration only sends market symbols and public request parameters. The browser contacts the local Express API.

- Visible pricing pages refresh quotes every five seconds. The server shares ticker and depth requests for two seconds. The trade page refreshes depth and prints alongside the ticker. Chart candles refresh every ten seconds and seven-day trends every three minutes.
- All quote prices and 24h volumes are denominated in USDT. Chart, quote and recent trade timestamps use UTC. The small green dot indicates a valid quote. The Money tab shows a read-only snapshot on load or refresh.
- Price-sensitive requests use the server's OKX last trade quote. The server stores the exchange name and timestamp with each new spot order, contract entry and loan request. It rejects missing or expired quotes with HTTP 503. The quote age limit is 15 seconds. Browser-supplied prices, old database prices and generated data cannot substitute for the feed.
- A feed outage leaves account operations available. The UI shows unavailable quotes and retries automatically. A difference between the last trade and the current bid or ask is normal. No orders are submitted to OKX. The demo administrator still determines contract outcomes, settles orders and sets IEO subscription terms.

## Local demo

Use Node.js 24 and npm. Run these commands in the project folder.

```sh
npm ci
npm run demo
```

Open [the local dashboard](http://localhost:3000/) and register a member. Record the recovery code when prompted. In a separate browser profile, open [the admin page](http://localhost:3000/admin.html) with the generated `ADMIN_EMAIL` and `ADMIN_PASSWORD` values from `.local/demo.json`. Keep that file private. The other two values in it are server secrets.

The demo starts one local MongoDB replica-set member on loopback port 41823 and the HTTP service on port 3000 by default. The first run downloads the MongoDB binary as a development dependency. It requires internet access during setup. Data, encrypted uploads and credentials persist in the ignored `.local/` directory. Reserve port 41823 for the demo. Use `npm start` with your own MongoDB replica set for deployment.

The private HTTPS Cloud preview runs `node demo.js --cloud-preview` to allow embedding in ChatGPT. It uses secure, partitioned cookies, so signing in within the preview and signing in from a standalone tab create separate browser sessions. Local demos and Render keep same-origin framing and strict cookies.

1. Submit a simulated USDT deposit with a sample image. In **Money**, confirm approval. The user's Assets page now lists a credit.
2. Set a withdrawal password from Profile, add a test USDT address and approve it in **Money**. Submit a withdrawal. The admin can approve, then mark it paid. Only the paid step debits the ledger.
3. Try spot, contract, staking, loans and IEO. Manage these in **Products**. Loans require collateral, so first buy an asset and fill the order. Create an offering to populate the initially empty IEO page.
4. Use **Users** for identity reviews and agent promotion, **Cards** for bank cards and **Support** for ticket responses. Refresh any page to see changes from another session.

## Run with your MongoDB instance

Use MongoDB 7+ with transaction support, such as a replica set or Atlas. Set the environment variables below in the process environment or an untracked `.env` in the project root. For HTTP-only local testing omit `NODE_ENV=production`. Use a connection string that selects a dedicated database.

```sh
npm ci --omit=dev
npm run seed
npm start
```

Startup automatically runs the same idempotent seed function as `npm run seed`. It creates indexes, 17 USDT markets, five staking products, one deposit settings record and the first admin. The seed stores market identifiers and names only. Existing settings and submitted requests survive restarts. A standalone MongoDB server cannot provide the cross-collection transactions required here.

## Design and operational limits

- Each user's financial mutations are serialized with a write to that user's document in a MongoDB snapshot transaction. The ledger is append-only through the API. A unique index on reference, transaction type and asset prevents replayed entries. Balances sum signed decimal strings with MongoDB decimal arithmetic. Inputs accept 12 integer digits and up to eight fractional digits. Derived amounts are truncated to eight decimal places.
- A request can place a hold, which reduces available funds. A hold never changes total balance. Admin decisions release the hold and post any ledger entries in the same transaction. Rejected requests release holds without a debit. Requests use server prices and terms captured at submission.
- Spot orders fill at their captured price. A contract win credits the yield on the stake. A loss debits the stake. The admin decides after expiry without using the chart. The five minute/yield pairs are 1/20%, 2/30%, 3/40%, 5/50% and 6/70%.
- Stake activation debits principal. After maturity, settlement returns principal multiplied by `(1 + APY / 100) ^ (days / 365)`. Loan approval exchanges collateral for a zero-interest USDT loan. Repayment debits the loan amount and returns collateral. IEO approval exchanges USDT for simulated token units. Unpriced tokens appear in balances and are excluded from the estimated USDT total.
- The converter displays a quote. No request, transfer or ledger entry is created. Local favorites, navigation and market-label language preferences are per browser. English and Spanish market/navigation labels are included. Account forms and admin copy are in English.
- Registration and reset each issue a one-time recovery code. Only its digest is stored. No reset email is sent. Without a recovery code, the public API cannot recover the password. An admin withdrawal reset invalidates sessions and clears the withdrawal password. Re-enrollment requires the account login password.
- A provisioned admin must also match `ADMIN_EMAIL`. The address is reserved against public registration. `ADMIN_PASSWORD` provisions the initial password once. Change an existing admin's password in Profile. Changing the environment value alone does not rotate it.
- Images are decoded, normalized to JPEG, stripped of metadata and encrypted on disk using AES-256-GCM. The protected image route checks owner/admin access. KYC identity fields and complete card data are encrypted in MongoDB. Bank names and last four digits remain available for masked listings. Use a stable data key, back it up separately and never publish it.
- Authentication uses 12-hour HTTP-only, same-site JWT cookies. Production enables the Secure attribute and trusts one reverse proxy. Sessions are invalidated on logout and password changes. Rate limits are process-local. This is a single-instance simulation. It has not been certified or audited for custody of funds, identity documents, or card processing.

## Verification

```sh
npm ci
npm test
npm run test:browser
npm run test:live
npm audit
```

The API and browser tests create isolated MongoDB replica sets and use a test-only exchange fixture for reproducibility. The separate `npm run test:live` check calls OKX to verify real quotes, candle intervals, depth, trades, trends and timestamp advancement. The browser suite uses installed Chromium at `/usr/bin/chromium` or the path specified by `CHROMIUM`. It runs headlessly, exercises member and administrator workflows, tests narrow screens and saves captures under `.local/`. Tests never use the deployment database.

## Vercel Hobby for a personal demo

Use a private personal GitHub repository. At the repository root, upload the extracted Vercel update folders and files alongside the existing KickEx files. Keep the folder names intact. Import that repository at [Vercel](https://vercel.com/new) with the Express preset and Node 24. The included vercel.json runs prepare-public.js for the browser assets. Vercel supplies VERCEL=1. Keep the default system environment variables enabled.

Add MONGODB_URI, ADMIN_EMAIL, ADMIN_PASSWORD, JWT_SECRET and DATA_KEY as private production variables. Use the formats in the table below. Generate JWT_SECRET separately for Vercel. Rotate any exposed database password and generate a fresh DATA_KEY before the first deployment. Keep the same key once data is encrypted. Do not upload secrets to GitHub. No UPLOAD_DIR or disk is needed on Vercel.

Use a dedicated Atlas database and database-scoped user. Configure Atlas network access for your deployment. Vercel Hobby uses dynamic outbound addresses, so an IP-restricted database may require a provider with fixed egress. Do not disable network protection just to get past a connection error. Check /api/health after deployment and confirm live pricing in /api/markets. Availability depends on the deployment region and service limits.

The Vercel runtime stores encrypted JPEGs in MongoDB privateImages. Use small sample images up to 2 MB each. Existing files on a Render disk are not copied. Use fictitious data only. This plan is intended for a personal, noncommercial demo.

## Render deployment and environment

Deploy the repository with the included [Render Blueprint](render.yaml). It defines a Node web service, a paid Starter plan, a 1 GB persistent disk mounted at `/var/data`, `npm ci --omit=dev`, `npm start` and a health check at `/api/health`. The disk keeps encrypted uploads through deploys. Back up MongoDB and the disk together. Allow the service's outbound IPs to reach the database and give the database user read/write and index creation access to the selected database. Use Render's HTTPS endpoint.

| Variable | Configuration |
| --- | --- |
| `MONGODB_URI` | Secret replica-set connection string including the database name |
| `ADMIN_EMAIL` | Dedicated email address for the provisioned administrator |
| `ADMIN_PASSWORD` | Private initial admin password of at least 12 characters and at most 72 UTF-8 bytes |
| `JWT_SECRET` | At least 32 characters, generated by the blueprint |
| `DATA_KEY` | Separate stable 64-character hex secret. Generate once with `openssl rand -hex 32` |
| `NODE_ENV` | `production` |
| `NODE_VERSION` | Node 24, pinned in the blueprint |
| `UPLOAD_DIR` | `/var/data/uploads` on the persistent disk. Local default is `uploads/` |
| `PORT` | Set by Render, default 3000 for local runs |

## Feature checklist

See [the complete route and endpoint checklist](ENDPOINTS.md) for frontend paths, HTTP methods, request fields and admin decisions.
