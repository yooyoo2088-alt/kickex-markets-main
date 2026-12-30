// Explicit network check, separate from deterministic API and browser tests.
import { strict as assert } from 'node:assert'
import { createMarketFeed } from '../lib/market-feed.js'
const feed = createMarketFeed()
const { markets } = await feed.list()
const firstSnapshot = Date.now()
const missing = markets.filter((m) => !m.price)
assert.equal(missing.length, 0, 'No fresh OKX quote for ' + missing.map((m) => m.asset).join(', '))
assert.equal(markets.length, 17)
console.log('17 OKX spot quotes received at', new Date(markets[0].asOf).toISOString())
for (const period of ['1H', '24H', '7D', '1M', '1Y', '1m', '5m', '15m', '1h', '4h', '1d']) {
  const rows = await feed.candles('BTC', period)
  assert(rows.length > 1)
  console.log('BTC/USDT', period, rows.length, 'candles')
}
const book = await feed.activity('BTC')
assert(book.bids.length && book.asks.length && book.trades.length)
const trends = await feed.trends()
for (const { asset } of markets) assert(trends[asset].length > 1, 'No 7-day history for ' + asset)
await new Promise((resolve) => setTimeout(resolve, Math.max(0, firstSnapshot + 3000 - Date.now())))
const last = await feed.quote('BTC')
assert(last.asOf > markets[0].asOf, 'Exchange timestamp did not advance')
console.log(
  'Depth, trades, all market trends and fresh BTC/USDT quote verified',
  last.price,
  new Date(last.asOf).toISOString(),
)
