import https from 'node:https'
import { check, markets } from './core.js'

// Fixed, public, read-only endpoints. No customer data or credentials leave KickEx.
const agent = new https.Agent({ keepAlive: true, maxSockets: 6, proxyEnv: process.env })
const catalog = markets.map(([asset, name], rank) => ({ _id: asset, asset, name, rank }))
const instruments = new Set(catalog.map((m) => m.asset))
const bars = new Map(
  Object.entries({
    '1H': ['1m', 60],
    '24H': ['5m', 288],
    '7D': ['1H', 168],
    '1M': ['4H', 180],
    '1Y': ['3Dutc', 122],
    '1m': ['1m', 120],
    '5m': ['5m', 120],
    '15m': ['15m', 120],
    '1h': ['1H', 120],
    '4h': ['4H', 120],
    '1d': ['1Dutc', 120],
  }),
)
const maxAge = 15000
const unavailable = 'Live OKX data unavailable. Please retry shortly.'
function readOKX(path) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      'https://www.okx.com/api/v5/market/' + path,
      {
        agent,
        signal: AbortSignal.timeout(5000),
        headers: { Accept: 'application/json' },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume()
          reject(new Error('OKX HTTP ' + res.statusCode))
          return
        }
        let text = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          text += chunk
          if (text.length > 4000000) res.destroy(new Error('Oversized exchange response'))
        })
        res.on('error', reject)
        res.on('end', () => {
          try {
            const body = JSON.parse(text)
            if (body.code !== '0' || !Array.isArray(body.data) || !body.data.length)
              throw new Error('OKX returned no data')
            resolve(body.data)
          } catch (error) {
            reject(error)
          }
        })
      },
    )
    request.on('error', reject)
  })
}

const positive = (x) => Number.isFinite(x) && x > 0
const fresh = (ts) => Number.isSafeInteger(ts) && Date.now() - ts < maxAge && ts <= Date.now() + 5000
const symbol = (asset) => {
  check(instruments.has(asset), 'Unknown market')
  return asset + '-USDT'
}
function ticker(row) {
  if (!row) return null
  const price = Number(row.last),
    open = Number(row.open24h),
    high = Number(row.high24h),
    low = Number(row.low24h),
    volume = Number(row.volCcy24h),
    asOf = Number(row.ts)
  if (
    !fresh(asOf) ||
    ![price, open, high, low].every(positive) ||
    price < low ||
    price > high ||
    !Number.isFinite(volume) ||
    volume < 0 ||
    !row.volCcy24h
  )
    return null
  return { price, open, high, low, volume, asOf, change: (price / open - 1) * 100 }
}
export function requireFresh(quote) {
  check(quote && positive(quote.price) && fresh(quote.asOf), unavailable, 503)
  return quote
}

export function createMarketFeed(request = readOKX) {
  // Coalesce concurrent requests. Cache failures briefly to avoid retry storms.
  const cache = new Map()
  const get = (path, ttl) => {
    const hit = cache.get(path)
    if (hit && hit.until > Date.now()) return hit.promise
    const entry = { until: Infinity }
    entry.promise = Promise.resolve()
      .then(() => request(path))
      .then((rows) => {
        entry.until = Date.now() + ttl
        return rows
      })
      .catch(() => {
        entry.until = Date.now() + 1500
        check(false, unavailable, 503)
      })
    cache.set(path, entry)
    return entry.promise
  }
  const tickers = () => get('tickers?instType=SPOT', 2000)
  async function list() {
    const rows = await tickers().catch(() => [])
    const lookup = new Map(rows.map((r) => [r.instId, r]))
    const data = catalog.map((m) => {
      const current = ticker(lookup.get(symbol(m.asset)))
      return current
        ? { ...m, ...current }
        : {
            ...m,
            price: null,
            open: null,
            change: null,
            high: null,
            low: null,
            volume: null,
            asOf: null,
          }
    })
    return { source: 'OKX', markets: data, serverTime: Date.now(), maxAge }
  }
  async function quote(asset) {
    const instrument = symbol(asset)
    const data = await tickers()
    return { ...requireFresh(ticker(data.find((r) => r.instId === instrument))), asset, source: 'OKX' }
  }
  async function series(asset, bar, limit, ttl) {
    const rows = await get('candles?instId=' + symbol(asset) + '&bar=' + bar + '&limit=' + limit, ttl)
    const result = rows
      .map(([ts, o, h, l, c]) => ({ time: +ts / 1000, open: +o, high: +h, low: +l, close: +c }))
      .reverse()
    const valid =
      result.length > 1 &&
      result.every(
        ({ time, open, high, low, close }, i) =>
          Number.isSafeInteger(time) &&
          time > 0 &&
          (!i || time > result[i - 1].time) &&
          [open, high, low, close].every(positive) &&
          high >= Math.max(open, close) &&
          low <= Math.min(open, close),
      )
    const interval = parseInt(bar) * { m: 60, H: 3600, D: 86400 }[bar.replace(/\d+|utc/g, '')]
    const age = Date.now() / 1000 - result.at(-1)?.time
    check(valid && age >= -5 && age <= interval + Math.max(30, ttl / 1000), unavailable, 503)
    return result
  }
  async function candles(asset, period) {
    check(bars.has(period), 'Invalid chart interval')
    return series(asset, ...bars.get(period), 8000)
  }
  async function trends() {
    const pairs = await Promise.all(
      catalog.map(async ({ asset }) => {
        const values = await series(asset, '2H', 84, 180000).catch(() => [])
        return [asset, values.map((v) => v.close)]
      }),
    )
    return Object.fromEntries(pairs)
  }
  async function activity(asset) {
    const id = symbol(asset)
    const [[book], rows] = await Promise.all([
      get('books?instId=' + id + '&sz=7', 2000),
      get('trades?instId=' + id + '&limit=9', 2000),
    ])
    const side = (levels) => levels.map(([p, q]) => ({ price: +p, amount: +q }))
    check(fresh(+book?.ts) && book.asks?.length && book.bids?.length, unavailable, 503)
    const asks = side(book.asks),
      bids = side(book.bids)
    const trades = rows
      .filter((r) => r.instId === id)
      .map((r) => ({ price: +r.px, amount: +r.sz, side: r.side, time: +r.ts }))
    check(
      [...asks, ...bids, ...trades].every((r) => positive(r.price) && positive(r.amount)) &&
        trades.length &&
        trades.every((r) => Number.isSafeInteger(r.time) && ['buy', 'sell'].includes(r.side)),
      unavailable,
      503,
    )
    return { asks, bids, trades, asOf: +book.ts }
  }
  return { list, quote, candles, trends, activity }
}
