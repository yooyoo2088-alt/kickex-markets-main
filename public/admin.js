import {
  $,
  $$,
  e,
  api,
  ic,
  logo,
  button,
  details,
  input,
  select,
  status,
  empty,
  forms,
  title,
  date,
  modal,
  toast,
} from './ui.js'
const tabs = ['Users', 'Money', 'Products', 'Cards', 'Support']
const root = $('#content')
$('header').innerHTML =
  '<div class="top">' +
  logo +
  '<a href="/">Return to exchange ' +
  ic('arrow-up-right', 15) +
  '</a></div>'
let markets,
  users,
  assets,
  sequence = 0
const labels = {
  deposits: 'Deposits',
  withdrawals: 'Withdrawals',
  addresses: 'Address whitelist',
  trades: 'Contracts',
  orders: 'Spot orders',
  stakes: 'Stakes',
  loans: 'Loans',
  allocations: 'IEO allocations',
  tickets: 'Support tickets',
  cards: 'Bound cards',
  transactions: 'Ledger',
}
const decisions = {
  deposits: { pending: ['approve', 'reject'] },
  addresses: { pending: ['approve', 'reject'] },
  withdrawals: { pending: ['approve', 'reject'], approved: ['pay', 'reject'] },
  orders: { pending: ['fill', 'reject'] },
  trades: { open: ['won', 'lost'] },
  loans: { pending: ['approve', 'reject'], approved: ['repay'] },
  stakes: { pending: ['activate', 'reject'], active: ['settle'] },
  allocations: { pending: ['approve', 'reject'] },
  cards: { pending: ['approve', 'reject'] },
}
const section = (name, body) => '<h2>' + name + '</h2><div class="queue">' + body + '</div>'
const card = (html) => '<section class="card pad stack">' + html + '</section>'
const action = (label, path, body, style = '') =>
  '<button type="button" class="btn ' +
  style +
  '" data-path="' +
  path +
  '" data-body="' +
  e(JSON.stringify(body)) +
  '">' +
  e(label) +
  '</button>'
const image = (ref) =>
  '<a target="_blank" rel="noopener" href="/api/files/' +
  ref +
  '"><img class="photo" alt="Uploaded image" src="/api/files/' +
  ref +
  '"></a>'
const inspect = (name, url) =>
  '<button class="btn" data-inspect="' + url + '">' + ic('eye', 16) + name + '</button>'
function userCard(u) {
  const url = 'users/' + u._id
  const update = (label, key, value, style) => action(label, url, { action: key, value }, style)
  return card(
    '<div class="split"><h3>' +
      e(u.email) +
      '</h3>' +
      status(u.kycStatus) +
      '</div>' +
      details({
        UID: u.uid,
        role: u.admin ? 'Admin' : u.agent ? 'Agent' : 'Member',
        inviteCode: u.inviteCode,
        msb: u.msb ? 'Enabled' : 'Disabled',
        ...(u.invitedBy ? { invitedBy: users.find((v) => v._id === u.invitedBy)?.uid } : {}),
      }) +
      '<form data-path="' +
      url +
      '" data-method="PATCH"><input type="hidden" name="action" value="credit"><label>Credit score</label><div class="row"><input type="number" name="value" aria-label="Credit score" min="0" max="1000" value="' +
      u.creditScore +
      '" required>' +
      button('Save') +
      '</div></form>' +
      '<div class="row">' +
      (u.front ? inspect('View ID', url + '/kyc') : '') +
      (u.kycStatus === 'pending'
        ? update('Approve KYC', 'kyc', 'approved', 'primary') + update('Reject KYC', 'kyc', 'rejected')
        : '') +
      update(u.msb ? 'Disable MSB' : 'Enable MSB', 'msb', !u.msb) +
      (!u.agent ? update('Promote to agent', 'agent', true) : '') +
      (u.hasWithdrawalPassword ? update('Reset withdrawal password', 'reset', true) : '') +
      '</div>',
  )
}
function queue(kind, rows) {
  if (!rows.length)
    return '<div class="card pad"><h2>' + labels[kind] + '</h2>' + empty('No records yet') + '</div>'
  const actions = (r) => decisions[kind]?.[r.status] || []
  const body = rows
    .sort((a, b) => Number(!!actions(b).length) - Number(!!actions(a).length))
    .map((r) => {
      const { _id, userId, createdAt, updatedAt, adminId, proof, status: s, ...values } = r
      const who = users.find((u) => u._id === userId)
      const path = kind + '/' + _id
      for (const key in values) if (key.endsWith('At')) values[key] = date(values[key])
      return card(
        '<div class="split"><h3>' +
          e(who?.email) +
          '</h3>' +
          (s ? status(s) : '') +
          '</div><small>' +
          date(createdAt) +
          ' · ' +
          _id.slice(-6) +
          '</small>' +
          details(values) +
          (proof ? image(proof) : '') +
          (kind === 'tickets'
            ? '<form data-path="' +
              path +
              '/reply">' +
              input('reply', 'Reply', 'textarea', '', r.reply) +
              button('Reply') +
              '</form>'
            : '') +
          '<div class="row">' +
          (kind === 'cards' ? inspect('View details', path) : '') +
          actions(r)
            .map((a) =>
              action(title(a), path, { action: a }, ['reject', 'lost'].includes(a) ? '' : 'primary'),
            )
            .join('') +
          '</div>',
      )
    })
    .join('')
  return section(labels[kind], body)
}
const field = (p, k, label, type = 'decimal') => input(k, label, type, '', p[k] ?? '')
const editForm = (path, content, method = 'PUT', name = 'Save') =>
  '<form data-path="' +
  path +
  '" data-method="' +
  method +
  '">' +
  content +
  '<div class="error"></div>' +
  button(name) +
  '</form>'
function settingsForm(s) {
  return card(
    '<h2>Deposit details</h2>' +
      editForm(
        'settings/deposit',
        select('asset', 'Asset', assets, s.asset) +
          field(s, 'network', 'Network', 'text') +
          field(s, 'address', 'Payment details', 'text') +
          field(s, 'instructions', 'Instructions', 'textarea'),
      ),
  )
}
function marketView() {
  const quotes = markets.filter((m) => m.price)
  return (
    '<h2>OKX spot prices</h2><small>Read-only USDT snapshot · ' +
    (quotes.length ? date(Math.max(...quotes.map((m) => m.asOf))) : 'Feed unavailable') +
    '</small><div class="admin-quotes">' +
    markets
      .map(
        (m) =>
          '<div class="split"><strong>' +
          e(m.asset) +
          '</strong><span>' +
          (m.price ?? 'Unavailable') +
          '</span></div>',
      )
      .join('') +
    '</div><small>Refresh to fetch the latest prices.</small>'
  )
}
function manage(kind, data) {
  const stake = kind === 'products'
  return section(
    stake ? 'Staking products' : 'IEO offerings',
    [{}, ...data]
      .map((p) => {
        const fields = stake
          ? select('asset', 'Asset', assets, p.asset) +
            field(p, 'days', 'Duration (days)', 'number') +
            field(p, 'apy', 'APY (%)')
          : field(p, 'symbol', 'Token symbol', 'text') +
            field(p, 'name', 'Name', 'text') +
            field(p, 'price', 'Price (USDT)')
        return card(
          '<h3>' +
            (p._id
              ? e(p.symbol || p.asset + ' · ' + p.days + ' days')
              : 'Add ' + (stake ? 'staking product' : 'offering')) +
            '</h3>' +
            editForm(
              kind + (p._id ? '/' + p._id : ''),
              fields +
                field(p, 'minimum', 'Minimum ' + (stake ? 'amount' : 'USDT')) +
                select(
                  'active',
                  'Availability',
                  [
                    ['true', 'Active'],
                    ['false', 'Paused'],
                  ],
                  String(p.active ?? true),
                ),
              p._id ? 'PUT' : 'POST',
              p._id ? 'Save' : 'Create',
            ),
        )
      })
      .join(''),
  )
}
async function render() {
  const task = ++sequence
  const tab = tabs.find((t) => t.toLowerCase() === location.hash.slice(1)) || 'Users'
  $('.tabs').innerHTML = tabs
    .map(
      (t) =>
        '<button data-tab="' +
        t.toLowerCase() +
        '" class="' +
        (t === tab ? 'on' : '') +
        '">' +
        t +
        '</button>',
    )
    .join('')
  for (const b of $$('[data-tab]')) b.onclick = () => (location.hash = b.dataset.tab)
  const kinds = {
    Users: [],
    Money: ['deposits', 'withdrawals', 'addresses', 'transactions'],
    Products: ['trades', 'orders', 'stakes', 'loans', 'allocations', 'products', 'offerings'],
    Cards: ['cards'],
    Support: ['tickets'],
  }[tab]
  try {
    const [people, data, ...records] = await Promise.all([
      api('admin/users'),
      api(tab === 'Money' ? 'markets' : 'markets/catalog'),
      ...kinds.map((k) => api('admin/' + k)),
      ...(tab === 'Money' ? [api('settings/deposit')] : []),
    ])
    if (task !== sequence) return
    users = people
    markets = data.markets
    assets = ['USDT', ...markets.map((m) => m.asset)]
    root.innerHTML =
      (tab === 'Users' ? section('Accounts', users.map(userCard).join('')) : '') +
      (tab === 'Money'
        ? '<div class="queue">' +
          settingsForm(records.at(-1)) +
          '<section class="card pad stack" id="pricing">' +
          marketView() +
          '</section></div>'
        : '') +
      kinds
        .map((k, i) =>
          ['products', 'offerings'].includes(k) ? manage(k, records[i]) : queue(k, records[i]),
        )
        .join('')
    function bind() {
      forms('form[data-path]', async (f, b) => {
        if ('active' in b) b.active = b.active === 'true'
        await api('admin/' + f.dataset.path, b, f.dataset.method || 'POST')
        toast('Saved')
        await render()
      })
    }
    bind()
  } catch (err) {
    if (err.status === 401) location.replace('/#login/admin')
    else root.innerHTML = '<p class="error">' + e(err.message) + '</p>'
  }
}
root.onclick = async (ev) => {
  const b = ev.target.closest('button')
  if (!b) return
  try {
    if (b.dataset.inspect) {
      const { front, back, ...info } = await api('admin/' + b.dataset.inspect)
      modal(
        '<h2>Verification details</h2>' +
          details(info) +
          (front ? '<div class="two">' + image(front) + image(back) + '</div>' : ''),
        'stack',
      )
    } else if (b.dataset.path) {
      const path = b.dataset.path,
        body = JSON.parse(b.dataset.body),
        parent = b.closest('section')
      const d = modal(
        '<h2>' +
          e(b.textContent) +
          '?</h2><p>' +
          e($('h3', parent).textContent) +
          ' · ' +
          e(path.split('/')[0]) +
          '</p>' +
          ($('dl', parent)?.outerHTML || '') +
          '<button id="confirm" class="btn primary">Confirm</button><div class="error"></div>',
        'stack',
      )
      $('#confirm').onclick = async (ev) => {
        const btn = ev.currentTarget
        btn.disabled = true
        try {
          await api('admin/' + path, body, path.startsWith('users/') ? 'PATCH' : 'POST')
          d.close()
          toast('Decision recorded')
          await render()
        } catch (err) {
          $('.error', d).textContent = err.message
          btn.disabled = false
        }
      }
    }
  } catch (err) {
    toast(err.message)
  }
}
$('#refresh').onclick = render
window.addEventListener('hashchange', () => {
  window.scrollTo(0, 0)
  render()
})
render()
