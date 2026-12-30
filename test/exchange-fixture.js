// Isolated HTTP transport fixture for offline integration tests. Never loaded by the app.
import { markets } from '../lib/core.js'
import { createMarketFeed } from '../lib/market-feed.js'

export function testFeed() {
  return createMarketFeed(async (path) => {
    const now = Math.floor(Date.now() / 1000) * 1000
    const id = new URL(path, 'https://test.invalid').searchParams.get('instId')
    if (path.startsWith('tickers?'))
      return markets.map(([asset]) => ({
        instId: asset + '-USDT',
        last: '66000',
        open24h: '65000',
        high24h: '67000',
        low24h: '64000',
        volCcy24h: '12000',
        ts: now,
      }))
    if (path.startsWith('candles?'))
      return [
        [now, '65000', '67000', '64000', '66000'],
        [now - 60000, '64000', '65500', '63000', '65000'],
      ]
    if (path.startsWith('books?'))
      return [{ ts: now, asks: [['66001', '0.2']], bids: [['65999', '0.1']] }]
    if (path.startsWith('trades?'))
      return [{ instId: id, ts: now, px: '66000', sz: '0.01', side: 'buy' }]
    throw new Error('Unexpected request')
  })
}
