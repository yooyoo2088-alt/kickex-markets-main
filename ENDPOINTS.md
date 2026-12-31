# KickEx feature and endpoint checklist

All paths below use the site origin. API requests use the `/api` prefix, shown explicitly. Send `X-KickEx: 1` on every mutation. Send JSON except for the two multipart uploads. Include the session cookie from registration, login or recovery. Authentication also accepts a bearer JWT. Read operations are GET unless otherwise shown. Identifiers such as `:id` come from the corresponding list response. Invalid input returns HTTP 400, an expired session 401, an unauthorized role 403 and a repeated decision 409.

## Public pages and authentication

| Feature | Route | Endpoint and fields |
| --- | --- | --- |
| ✓ Health | Server | `GET /api/health` returns `{ok, db}` with 503 on database failure |
| ✓ Home, switcher, high/low, area chart, quick tiles, 17 markets | `/#home` | `GET /api/markets`. Each live row has an OKX asOf timestamp in milliseconds. Unavailable prices are null. BTC, ETH and BCH switch the hero. Chart intervals use the candles endpoint. Search, sorting, favorites and filters are local |
| ✓ Market metadata and seven-day trends | `/#home` | `GET /api/markets/catalog` supplies symbols and names. `GET /api/markets/trends` supplies two-hour candle closes for each pair |
| ✓ Trade chart, order book and recent trades | `/#trade/BTC` | `GET /api/markets`. `GET /api/markets/:asset/candles?period=15m` returns OKX OHLC bars. `GET /api/markets/:asset/activity` returns current bids, asks and recent trades |
| ✓ Contract expiry/yield options | `/#contract/BTC` | `GET /api/markets` returns server terms. Presets are 100, 500, 1000 and 2000 USDT |
| ✓ Converter | `/#converter` | `GET /api/markets` for cross-rates |
| ✓ Staking and IEO catalogues | `/#staking`, `/#ieo` | `GET /api/products`, `GET /api/offerings`. Only active rows are shown. No seed offerings |
| ✓ Registration and referral | `/#register` | `POST /api/auth/register` with email, password and optional agent inviteCode. Returns user and one-time recoveryCode |
| ✓ Login | `/#login` | `POST /api/auth/login` with email and password. Sets the JWT cookie |
| ✓ Forgot password | `/#forgot` | `POST /api/auth/forgot` with email, code and new password in password. Returns a replacement recoveryCode |
| ✓ Profile drawer | Avatar | `GET /api/session` for optional session or `GET /api/me` for member details including email, UID, invite code, credit score, MSB, agent, verification status and unread count. Avatar uses the email initial |
| ✓ Language | `/#language` | Local preference in localStorage for English or Spanish navigation and market labels |

## Signed-in member workflows

For rows marked GET/POST, GET lists the current user's records and POST submits the listed fields. Amounts are decimal strings. Images may be JPEG, PNG or WebP, up to 2 MB and 20 megapixels each.

| Feature | Route | Endpoint and fields |
| --- | --- | --- |
| ✓ Buy and sell | `/#trade` | `GET/POST /api/orders` with asset, side (buy/sell), amount in base units |
| ✓ Buy Up and Buy Down | `/#contract` | `GET/POST /api/trades` with asset, side (up/down), minutes, amount in USDT. Creates an open trade |
| ✓ Staking | `/#staking` | `GET/POST /api/stakes` with productId and amount |
| ✓ Collateral loan | `/#loan` | `GET/POST /api/loans` with amount in USDT, collateralAsset and collateral |
| ✓ IEO | `/#ieo` | `GET/POST /api/allocations` with offeringId and amount in USDT. Creates a pending allocation |
| ✓ Deposit | `/#deposit` | `GET /api/settings/deposit`, `GET/POST /api/deposits`. Multipart asset, amount and proof image. Creates a pending deposit |
| ✓ Withdrawal | `/#withdraw` | `GET/POST /api/withdrawals` with asset, amount, addressId and password. Invalid bcrypt password, wrong owner, mismatched asset or unapproved address returns 400 |
| ✓ Whitelisted addresses | `/#addresses` | `GET/POST /api/addresses` with asset, network, address |
| ✓ Assets and history | `/#assets` | `GET /api/balances`, `GET /api/holds`, `GET /api/transactions` for totals, reservations and full signed ledger |
| ✓ Bank card with inline errors | `/#cards` | `GET/POST /api/cards` with bank, number, information, name. Creates a pending card |
| ✓ Real Name Authentication | `/#kyc` | `GET/POST /api/kyc`. Multipart firstName, lastName, idNumber, country, front and back images. Sets kycStatus to pending |
| ✓ Private thumbnails and proof | KYC and deposit pages | `GET /api/files/:id` requires owner or admin. Uploads are outside the static tree |
| ✓ Help Center | `/#help` | Public FAQ. `GET/POST /api/tickets` with subject and message. Replies appear on the ticket |
| ✓ Notification | `/#notifications` | `GET /api/notifications`, `POST /api/notifications/read` |
| ✓ Change Password | `/#password` | `POST /api/auth/password` with current and password |
| ✓ Withdraw Password | `/#withdraw-password` | `POST /api/auth/withdrawal-password` with current and password. Current is the login password on first setup and the withdrawal password thereafter |
| ✓ MSB Certification | `/#msb` | `GET /api/me` returns the admin-managed demo MSB flag |
| ✓ Logout | Drawer | `POST /api/auth/logout` revokes sessions and clears the cookie |

## Administration

The service protects `GET /admin.html` and all `/api/admin/` routes with JWT authentication and the provisioned admin email. A queue uses GET on the listed path and POST on that path plus `/:id` with an `action` field. Each decision checks the current status. No route edits the ledger directly.

| Tab | Feature | Endpoint and actions |
| --- | --- | --- |
| ✓ Users | Accounts and uploaded IDs | `GET /api/admin/users`, `GET /api/admin/users/:id/kyc`, `GET /api/files/:id` |
| ✓ Users | Verification, credit, MSB, withdrawal reset and agent promotion | `PATCH /api/admin/users/:id`. Use action kyc with value approved/rejected, credit with value 0–1000, msb with a boolean value, reset or agent. Promotion enables the displayed invite code |
| ✓ Money | Payment instructions | `GET /api/settings/deposit`, `PUT /api/admin/settings/deposit` with asset, network, address and instructions |
| ✓ Money | OKX market snapshot | `GET /api/markets` is read-only. Admin price overrides are disabled |
| ✓ Money | Deposit decisions | Queue `/api/admin/deposits` supports approve or reject |
| ✓ Money | Withdrawal whitelist | Queue `/api/admin/addresses` supports approve or reject |
| ✓ Money | Withdrawal decisions | Queue `/api/admin/withdrawals` supports approve, pay or reject |
| ✓ Money | All ledger entries | `GET /api/admin/transactions` |
| ✓ Products | Spot orders | Queue `/api/admin/orders` supports fill or reject |
| ✓ Products | Expired contracts | Queue `/api/admin/trades` supports won or lost after expiry |
| ✓ Products | Staking catalogue | `GET/POST /api/admin/products`, `PUT /api/admin/products/:id` with asset, minimum, days, apy and active |
| ✓ Products | Stake decisions | Queue `/api/admin/stakes` supports activate, reject or settle at maturity |
| ✓ Products | Loan decisions | Queue `/api/admin/loans` supports approve, reject or repay |
| ✓ Products | IEO offerings | `GET/POST /api/admin/offerings`, `PUT /api/admin/offerings/:id` with name, symbol, minimum, price and active. The symbol is immutable |
| ✓ Products | IEO decisions | Queue `/api/admin/allocations` supports approve or reject |
| ✓ Cards | Full card and decisions | `GET /api/admin/cards/:id` and queue `/api/admin/cards` with approve or reject |
| ✓ Support | Review tickets and reply | `GET /api/admin/tickets`, `POST /api/admin/tickets/:id/reply` with reply |

The public frontend uses hash navigation. All runtime scripts, styles, fonts and chart assets load from the same Express service. The TradingView attribution link is a normal outbound hyperlink. The server uses only public OKX market-data GET requests. The chart period is case sensitive. Home supports 1H, 24H, 7D, 1M and 1Y. Trade supports 1m, 5m, 15m, 1h, 4h and 1d. Orders, contracts and collateral loans return 503 when the requested price is missing or at least 15 seconds old.
