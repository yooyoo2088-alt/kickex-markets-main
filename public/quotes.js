import { api } from './ui.js'

export function showSource(label, market) {
  const active = Boolean(market?.price)
  label.classList.toggle('offline', !active)
  label.textContent = active
    ? 'OKX · ' + new Date(market.asOf).toISOString().slice(11, 19) + ' UTC'
    : 'OKX offline'
  label.title = active
    ? 'OKX spot · ' + new Date(market.asOf).toLocaleString()
    : 'No fresh price available. Retrying…'
}

// Base expiry on the server's age calculation so a skewed browser clock cannot prolong a quote.
export function watchQuotes(initial, paint) {
  const markets = initial.markets
  let disposed = false,
    loading = false,
    expiry
  const clearQuote = (market) => {
    for (const field of ['price', 'open', 'change', 'high', 'low', 'volume', 'asOf'])
      market[field] = null
  }
  const arm = (data) => {
    clearTimeout(expiry)
    const started = performance.now()
    const check = () => {
      const now = data.serverTime + performance.now() - started
      let delay = Infinity,
        expired = false
      for (const m of markets) {
        if (!m.asOf) continue
        const remaining = m.asOf + data.maxAge - now
        if (remaining <= 0) {
          clearQuote(m)
          expired = true
        } else delay = Math.min(delay, remaining)
      }
      if (expired) paint()
      if (Number.isFinite(delay)) expiry = setTimeout(check, Math.ceil(delay))
    }
    check()
  }
  const refresh = async () => {
    if (disposed || document.hidden || loading) return
    loading = true
    try {
      const next = await api('markets')
      if (disposed) return
      for (const current of markets)
        Object.assign(
          current,
          next.markets.find((m) => m.asset === current.asset),
        )
      arm(next)
      paint()
    } catch {
      if (!disposed) {
        markets.forEach(clearQuote)
        paint()
      }
    } finally {
      loading = false
    }
  }
  arm(initial)
  const timer = setInterval(refresh, 5000)
  document.addEventListener('visibilitychange', refresh)
  return () => {
    disposed = true
    clearTimeout(expiry)
    clearInterval(timer)
    document.removeEventListener('visibilitychange', refresh)
  }
}
