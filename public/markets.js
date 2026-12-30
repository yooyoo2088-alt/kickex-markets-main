import { translate } from './language.js'
import { preference, savePreference } from './preferences.js'
import { $, $$, api, ic, coin, price, num, empty, toast, input, button } from './ui.js'
import { showSource } from './quotes.js'
import { mountChart, chartBox, spark } from './chart.js'
import { shortcuts } from './tiles.js'

const favorites = new Set()
try {
  for (const asset of JSON.parse(preference('kickexStars') || '[]')) favorites.add(asset)
} catch {
  // Ignore invalid saved favorites.
}
let featured = 'BTC',
  filter = 'All',
  sortKey = '',
  ascending = false
const moneyPrice = (x) => (x == null ? '—' : '$' + price(x))
const pct = (m) =>
  m.change == null
    ? '<span class="muted">Unavailable</span>'
    : '<span class="pct ' +
      (m.change < 0 ? 'down' : '') +
      '">' +
      (m.change > 0 ? '+' : '') +
      num(m.change) +
      '%</span>'
const pair = (m, size = 32) => coin(m.asset, size) + '<span>' + m.asset + '<em> / USDT</em></span>'
const picker = (m) =>
  '<div class="picker"><button class="pairpick" aria-expanded="false">' +
  pair(m, 40) +
  ic('chevron-down', 19) +
  '</button><div class="flyout pairlist" hidden></div></div>'
function bindPicker(markets, fn) {
  const btn = $('.pairpick'),
    list = $('.pairlist')
  list.innerHTML = markets
    .map((m) => '<button data-pair="' + m.asset + '">' + pair(m, 25) + '</button>')
    .join('')
  btn.onclick = () => {
    list.hidden = !list.hidden
    btn.ariaExpanded = String(!list.hidden)
  }
  list.onclick = (ev) => {
    const target = ev.target.closest('[data-pair]')
    if (target) {
      list.hidden = true
      btn.ariaExpanded = 'false'
      fn(target.dataset.pair)
    }
  }
}
const money = (n) =>
  n == null
    ? '—'
    : '$' + (n >= 1e9 ? num(n / 1e9) + 'B' : n >= 1e6 ? num(n / 1e6) + 'M' : num(n / 1e3) + 'K')
function renderMarketRows(markets) {
  const query = $('#search').value.toLowerCase().trim()
  let result = markets.filter(
    (m) =>
      (m.asset + '/USDT ' + m.name).toLowerCase().includes(query) &&
      (filter === 'Favorites'
        ? favorites.has(m.asset)
        : filter === 'Gainers'
          ? m.change > 0
          : filter === 'Losers'
            ? m.change < 0
            : true),
  )
  if (sortKey)
    result.sort(
      (a, b) =>
        (ascending ? 1 : -1) *
        (sortKey === 'asset' ? a.asset.localeCompare(b.asset) : a[sortKey] - b[sortKey]),
    )
  $('#market-rows').innerHTML = result
    .map(
      (m) =>
        '<tr data-asset="' +
        m.asset +
        '"><td><div class="inline"><button aria-label="Favorite ' +
        m.asset +
        '" aria-pressed="' +
        favorites.has(m.asset) +
        '" class="star iconbtn">' +
        ic('star', 17) +
        '</button><a class="marketpair" href="#trade/' +
        m.asset +
        '">' +
        pair(m) +
        '</a></div></td><td class="last">' +
        moneyPrice(m.price) +
        '</td><td>' +
        pct(m) +
        '</td><td class="vol">' +
        money(m.volume) +
        '</td><td class="trend">' +
        spark(m) +
        '</td><td class="action"><a class="tradebtn" href="#trade/' +
        m.asset +
        '">Trade</a></td></tr>',
    )
    .join('')
  $('#nomatch').innerHTML = result.length
    ? ''
    : empty(
        filter === 'Favorites' && !query
          ? 'Star a trading pair to save it here.'
          : 'No matching markets',
      )
}
function updateHero(markets) {
  const m = markets.find((m) => m.asset === featured)
  const sign = m.change < 0 ? '-' : '+'
  $('.bigprice').textContent = moneyPrice(m.price)
  const delta = $('.changes')
  delta.classList.toggle('negative', m.change < 0)
  delta.innerHTML = m.price
    ? '<span>' +
      ic(m.change < 0 ? 'arrow-down-right' : 'arrow-up-right', 17) +
      sign +
      num(Math.abs(m.change)) +
      '%</span>' +
      sign +
      '$' +
      price(Math.abs(m.price - m.open)) +
      ' <small>24h</small>'
    : '<small>Price unavailable · Retrying</small>'
  $('#high').textContent = moneyPrice(m.high)
  $('#low').textContent = moneyPrice(m.low)
  showSource($('.feed-status'), m)
}
function hero(markets) {
  const m = markets.find((m) => m.asset === featured)
  $('.hero').innerHTML =
    '<div class="summary">' +
    picker(m) +
    '<div class="bigprice"></div><div class="changes"></div><div class="highlow"><div><small>24h High</small><span id="high"></span></div><div><small>24h Low</small><span id="low"></span></div></div></div>' +
    chartBox()
  bindPicker(markets.slice(0, 3), (asset) => {
    featured = asset
    hero(markets)
  })
  updateHero(markets)
  mountChart(m)
  translate($('.hero'))
}
export function home(markets) {
  const sort = (k, label) =>
    '<button data-sort="' + k + '">' + label + ic('chevrons-up-down', 13) + '</button>'
  $('#main').innerHTML =
    '<section class="hero card"></section>' +
    shortcuts() +
    '<section class="market"><div class="marketbar"><h1>Markets</h1><div class="tabs">' +
    ['All', 'Favorites', 'Gainers', 'Losers']
      .map(
        (v) =>
          '<button data-filter="' +
          v +
          '" class="' +
          (v === filter ? 'on' : '') +
          '">' +
          (v === 'Favorites' ? ic('star', 15) : '') +
          v +
          '</button>',
      )
      .join('') +
    '</div><label class="search">' +
    ic('search', 17) +
    '<input type="search" id="search" aria-label="Search pairs" placeholder="Search pairs"><kbd>/</kbd></label></div>' +
    '<div class="card quotes"><table><thead><tr><th>' +
    sort('asset', 'Trading Pair') +
    '</th><th>' +
    sort('price', 'Last Price') +
    '</th><th>' +
    sort('change', '24h Change') +
    '</th><th class="vol">' +
    sort('volume', '24h Volume') +
    '</th><th class="trend">Last 7 Days</th><th class="action">Action</th></tr></thead><tbody id="market-rows"></tbody></table><div id="nomatch"></div></div></section>'
  hero(markets)
  const render = () => {
    renderMarketRows(markets)
    translate($('.quotes'))
  }
  const table = $('#market-rows')
  let nextTrend = 0
  function trends() {
    if (document.hidden || innerWidth < 960 || Date.now() < nextTrend) return
    nextTrend = Date.now() + 180000
    api('markets/trends')
      .then((data) => {
        if (!table.isConnected) return
        for (const m of markets) m.trend = data[m.asset]
        if (markets.some((m) => !m.trend?.length)) nextTrend = Date.now() + 30000
        render()
      })
      .catch(() => {
        nextTrend = Date.now() + 30000
      })
  }
  trends()
  render()
  $('#search').oninput = render
  $('.market').onclick = (ev) => {
    const b = ev.target.closest('button'),
      row = ev.target.closest('tr[data-asset]')
    if (b?.classList.contains('star')) {
      const a = row.dataset.asset
      if (favorites.has(a)) favorites.delete(a)
      else favorites.add(a)
      savePreference('kickexStars', JSON.stringify([...favorites]))
      render()
    } else if (b?.dataset.filter) {
      filter = b.dataset.filter
      $$('[data-filter]').forEach((el) => el.classList.toggle('on', el === b))
      render()
    } else if (b?.dataset.sort) {
      ascending = sortKey === b.dataset.sort ? !ascending : b.dataset.sort === 'asset'
      sortKey = b.dataset.sort
      $$('[data-sort]').forEach((el) => {
        $('svg', el).outerHTML = ic(
          el === b ? (ascending ? 'chevron-up' : 'chevron-down') : 'chevrons-up-down',
          13,
        )
      })
      render()
    } else if (row) location.hash = 'trade/' + row.dataset.asset
  }
  return () => {
    updateHero(markets)
    render()
    trends()
  }
}
const head = (a, b, c) =>
  '<div class="bookrow"><span>' + a + '</span><span>' + b + '</span><span>' + c + '</span></div>'
function book(m, activity, message = 'Loading OKX data…') {
  const group = (rows, cls) => {
    const max = Math.max(...rows.map((r) => r.amount))
    return rows
      .map(
        (r) =>
          '<button class="bookrow ' +
          cls +
          '" data-depth="' +
          Number(r.amount).toFixed(8) +
          '" style="--depth:' +
          (r.amount / max) * 100 +
          '%"><span>' +
          price(r.price) +
          '</span><span>' +
          num(r.amount, Math.abs(r.amount) < 0.001 ? 8 : 4) +
          '</span><span>' +
          num(r.price * r.amount) +
          '</span></button>',
      )
      .join('')
  }
  const recent = activity?.trades
    .map(
      (t) =>
        '<div class="bookrow"><span class="' +
        (t.side === 'buy' ? 'green' : 'red') +
        '">' +
        price(t.price) +
        '</span><span>' +
        num(t.amount, t.amount < 0.001 ? 8 : 5) +
        '</span><span>' +
        new Date(t.time).toISOString().slice(11, 19) +
        '</span></div>',
    )
    .join('')
  const notice = '<small>' + message + '</small>'
  return (
    '<section class="card pad book"><h2>Order book</h2>' +
    head('Price (USDT)', 'Amount', 'Total') +
    (activity
      ? group([...activity.asks].reverse(), 'red') +
        '<div class="mid green">' +
        (m.price ? price(m.price) : '—') +
        '</div>' +
        group(activity.bids, 'green')
      : notice) +
    '</section><section class="card pad book"><h2>Recent trades</h2>' +
    head('Price (USDT)', 'Amount', 'Time (UTC)') +
    (recent || notice) +
    '</section>'
  )
}
export function trade(markets, asset, contract, terms, logged) {
  const m = markets.find((m) => m.asset === asset) || markets[0]
  const confirm =
    'Estimated at the OKX spot price. The server captures the latest quote on submission. Demo orders are settled manually.'
  const hidden = '<input type="hidden" name="asset" value="' + m.asset + '">'
  const order = (side) =>
    '<form data-api="orders">' +
    hidden +
    '<input type="hidden" name="side" value="' +
    side +
    '">' +
    input('amount', 'Amount (' + m.asset + ')', 'decimal', '0.00') +
    '<div class="split"><small>Total</small><output>0.00 USDT</output></div><div class="error"></div>' +
    button((side === 'buy' ? 'Buy ' : 'Sell ') + m.asset, '', side === 'sell' ? 'danger' : 'primary') +
    '</form>'
  const ticket =
    '<section class="card pad stack"><h2>Spot order</h2><div class="two">' +
    order('buy') +
    order('sell') +
    '</div><small>' +
    confirm +
    '</small></section>'
  const bet =
    '<form data-api="trades" class="card pad"><h2>Contract</h2>' +
    hidden +
    '<small>Expiry &amp; yield</small><div class="termgrid">' +
    Object.entries(terms)
      .map(
        ([t, y]) =>
          '<label><input type="radio" name="minutes" value="' +
          t +
          '" ' +
          (t === '1' ? 'checked' : '') +
          '><span>' +
          t +
          ' min<b>' +
          y +
          '%</b></span></label>',
      )
      .join('') +
    '</div>' +
    input('amount', 'Stake (USDT)', 'decimal', '100', '100') +
    '<div class="presets">' +
    [100, 500, 1000, 2000]
      .map((n) => '<button type="button" data-amount="' + n + '">' + n + '</button>')
      .join('') +
    '</div><div class="split"><small>Potential profit</small><output class="green">20.00 USDT</output></div><p class="note">Live OKX prices. This is a demo contract. An admin manually selects won or lost after expiry, regardless of the chart. A loss costs the full stake.</p><div class="error"></div><div class="two"><button type="submit" class="btn primary" value="up">' +
    ic('trending-up') +
    'Buy Up</button><button type="submit" value="down" class="btn danger">' +
    ic('trending-down') +
    'Buy Down</button></div></form>'
  $('#main').innerHTML =
    '<div class="exchange ' +
    (contract ? 'contract' : '') +
    '"><div class="stack"><section class="card pad"><div class="tradehead">' +
    picker(m) +
    '<div id="quote" class="inline"></div></div>' +
    chartBox(true) +
    '<small class="feed-status"></small></section>' +
    (contract ? '' : ticket) +
    (logged ? '<section id="recent" class="card pad"></section>' : '') +
    '</div>' +
    (contract ? bet : '<aside class="stack" id="activity">' + book(m) + '</aside>') +
    '</div>'
  bindPicker(markets, (a) => (location.hash = (contract ? 'contract/' : 'trade/') + a))
  mountChart(m, true)
  const calc = (f) => {
    const n = +f.amount.value || 0
    $('output', f).textContent = !m.price
      ? 'Unavailable'
      : (n * (contract ? terms[f.minutes.value] / 100 : m.price)).toLocaleString('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 8,
        }) + ' USDT'
  }
  for (const f of $$('#main form')) f.oninput = () => calc(f)
  for (const b of $$('[data-amount]'))
    b.onclick = () => {
      b.form.amount.value = b.dataset.amount
      calc(b.form)
    }
  const activity = $('#activity')
  if (activity)
    activity.onclick = (ev) => {
      const btn = ev.target.closest('[data-depth]')
      if (!btn) return
      for (const f of $$('#main form')) {
        f.amount.value = btn.dataset.depth
        calc(f)
      }
      toast('Order amount selected')
    }
  let fetching = false
  const paint = () => {
    $('#quote').innerHTML = '<strong>' + moneyPrice(m.price) + '</strong>' + pct(m)
    showSource($('.feed-status'), m)
    for (const f of $$('#main form')) {
      if (f.ariaBusy !== 'true') for (const b of $$('button[type=submit]', f)) b.disabled = !m.price
      calc(f)
    }
    if (!activity) return
    if (!m.price) {
      activity.innerHTML = book(m, null, 'Price unavailable · Retrying')
      return
    }
    if (fetching) return
    fetching = true
    api('markets/' + m.asset + '/activity')
      .then((snapshot) => {
        if (activity.isConnected && m.price) activity.innerHTML = book(m, snapshot)
      })
      .catch(() => {
        activity.innerHTML = book(m, null, 'Activity unavailable · Retrying')
      })
      .finally(() => {
        fetching = false
      })
  }
  paint()
  return paint
}
