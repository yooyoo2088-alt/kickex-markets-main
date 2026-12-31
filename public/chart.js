import { $, api, ic, price } from './ui.js'
export function spark(m) {
  const data = m.trend
  if (!data?.length) return '<span class="muted">—</span>'
  const low = Math.min(...data),
    high = Math.max(...data)
  const line = data
    .map(
      (value, i) =>
        (125 * i) / (data.length - 1) +
        ',' +
        (high === low ? 16 : 3 + (25 * (high - value)) / (high - low)),
    )
    .join(' ')
  const color = data.at(-1) < data[0] ? '#F6465D' : '#00d787'
  return (
    '<svg class="spark" viewBox="0 0 125 34"><defs><linearGradient id="g' +
    m.rank +
    '" x1="0%" x2="0%" y1="0%" y2="100%"><stop stop-color="' +
    color +
    '" stop-opacity=".18"/><stop offset="1" stop-color="' +
    color +
    '" stop-opacity="0"/></linearGradient></defs><polygon points="0,34 ' +
    line +
    ' 125,34" fill="url(#g' +
    m.rank +
    ')"/><polyline points="' +
    line +
    '" stroke="' +
    color +
    '" stroke-linecap="round" stroke-width="1.6" stroke-linejoin="round" fill="none"/></svg>'
  )
}
export const chartBox = (candle = false) =>
  '<div class="chartbox ' +
  (candle ? 'candle' : '') +
  '"><div class="charttools">' +
  (candle ? '' : '<small class="feed-status"></small>') +
  (candle ? ['1m', '5m', '15m', '1h', '4h', '1d'] : ['1H', '24H', '7D', '1M', '1Y'])
    .map((p) => '<button data-period="' + p + '">' + p + '</button>')
    .join('') +
  '<i></i><button class="iconbtn expand" aria-label="Expand chart">' +
  ic('maximize-2', 16) +
  '</button></div><div class="graph"><div class="canvas"></div><span class="dot" hidden></span><small class="chart-load">Loading OKX history…</small></div></div>'
let dispose
export function removeChart() {
  dispose?.()
  dispose = null
}
export function mountChart(m, candle = false, initial = candle ? '15m' : '24H') {
  removeChart()
  const box = $('.chartbox'),
    host = $('.canvas', box)
  if (!host) return
  if (!window.LightweightCharts?.createChart) {
    $('.chart-load', box).textContent = 'Chart unavailable. Refresh to retry.'
    for (const button of box.querySelectorAll('button')) button.disabled = true
    return
  }
  let color = m.change >= 0 ? '#00da88' : '#F6465D'
  const chart = window.LightweightCharts.createChart(host, {
    width: host.clientWidth,
    height: host.clientHeight,
    layout: {
      background: { color: 'transparent' },
      textColor: '#7FA294',
      fontFamily: 'Inter, sans-serif',
      fontSize: 11,
      attributionLogo: false,
    },
    grid: {
      vertLines: { visible: candle, color: '#1e2b25' },
      horzLines: { color: '#7fa2942b', style: 2 },
    },
    crosshair: { mode: 0, vertLine: { color: '#7fa2946b' }, horzLine: { color: '#7fa2946b' } },
    localization: { priceFormatter: price },
    handleScroll: false,
    handleScale: false,
    rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.08 } },
    timeScale: {
      borderVisible: false,
      timeVisible: true,
      secondsVisible: false,
      rightOffset: candle ? 2 : 4,
      fixLeftEdge: true,
      minBarSpacing: 0.1,
    },
  })
  const series = candle
    ? chart.addCandlestickSeries({
        upColor: '#00c878',
        downColor: '#f6465d',
        wickUpColor: '#00c878',
        wickDownColor: '#f6465d',
        borderVisible: false,
      })
    : chart.addAreaSeries({
        lineColor: color,
        lineWidth: 2,
        topColor: color + '57',
        bottomColor: color + '00',
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerRadius: 4,
      })
  const label = $('.chart-load', box)
  let lastTime,
    lastClose,
    selected,
    sequence = 0,
    loading = false
  series.applyOptions({ priceFormat: { type: 'custom', minMove: 0.00000001, formatter: price } })
  const dot = $('.dot', box)
  function position() {
    if (candle || !lastTime) return
    const x = chart.timeScale().timeToCoordinate(lastTime),
      y = series.priceToCoordinate(lastClose)
    dot.style.cssText =
      'left:' +
      x +
      'px;top:' +
      y +
      'px;background:' +
      color +
      ';box-shadow:0 0 0 5px ' +
      color +
      '33,0 0 13px ' +
      color +
      ';'
  }
  async function draw(period) {
    const request = ++sequence
    loading = true
    if (selected !== period) {
      selected = period
      lastTime = null
      dot.hidden = true
      series.setData([])
      label.textContent = 'Loading OKX history…'
      label.hidden = false
    }
    for (const btn of box.querySelectorAll('[data-period]'))
      btn.classList.toggle('on', btn.dataset.period === period)
    try {
      const rows = await api('markets/' + m.asset + '/candles?period=' + period)
      if (request !== sequence) return
      lastTime = rows.at(-1).time
      lastClose = rows.at(-1).close
      color = lastClose >= rows[0].open ? '#00da88' : '#F6465D'
      if (!candle)
        series.applyOptions({ lineColor: color, topColor: color + '57', bottomColor: color + '00' })
      chart.applyOptions({
        timeScale: { timeVisible: ['1H', '24H', '1m', '5m', '15m', '1h'].includes(period) },
      })
      series.setData(candle ? rows : rows.map((r) => ({ time: r.time, value: r.close })))
      chart.timeScale().fitContent()
      label.hidden = true
      dot.hidden = candle
      requestAnimationFrame(position)
    } catch {
      if (request !== sequence) return
      lastTime = null
      dot.hidden = true
      series.setData([])
      label.textContent = 'OKX history unavailable · Retrying'
      label.hidden = false
    } finally {
      if (request === sequence) loading = false
    }
  }
  const refresh = () => {
    if (!document.hidden && !loading) draw(selected)
  }
  const timer = setInterval(refresh, 10000)
  document.addEventListener('visibilitychange', refresh)
  const observer = new ResizeObserver(() => {
    chart.resize(host.clientWidth, host.clientHeight)
    chart.timeScale().fitContent()
    requestAnimationFrame(position)
  })
  observer.observe(host)
  function expand() {
    const large = box.classList.toggle('large')
    $('.expand', box).innerHTML = ic(large ? 'minimize-2' : 'maximize-2', 16)
    $('.expand', box).setAttribute('aria-label', large ? 'Collapse chart' : 'Expand chart')
  }
  const escape = (event) => {
    if (event.key === 'Escape' && box.classList.contains('large')) expand()
  }
  window.addEventListener('keydown', escape)
  box.onclick = (ev) => {
    const b = ev.target.closest('button')
    if (b?.dataset.period) draw(b.dataset.period)
    else if (b?.classList.contains('expand')) expand()
  }
  draw(initial)
  dispose = () => {
    sequence++
    clearInterval(timer)
    document.removeEventListener('visibilitychange', refresh)
    lastTime = null
    observer.disconnect()
    chart.remove()
    window.removeEventListener('keydown', escape)
  }
}
