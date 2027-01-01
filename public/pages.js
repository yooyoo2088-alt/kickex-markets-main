import { loanRates, loanMin, loanMax, loanQuote } from './loan-terms.js'
import { preference, savePreference } from './preferences.js'
import {
  $,
  $$,
  api,
  e,
  coin,
  ic,
  select,
  input,
  button,
  details,
  price,
  num,
  date,
  table,
  status,
  empty,
  options,
  title,
  toast,
} from './ui.js'

const img = (ref, label) =>
  '<a target="_blank" rel="noopener" href="/api/files/' +
  ref +
  '"><img class="photo" src="/api/files/' +
  ref +
  '" alt="' +
  label +
  '"></a>'
const upload = (key, label) =>
  '<label class="upload">' +
  e(label) +
  '<input type="file" name="' +
  key +
  '" accept="image/png,image/jpeg,image/webp" required><img class="photo" alt="Preview" hidden></label>'
const link = (route, name) => '<a class="green" href="#' + route + '">' + name + '</a>'
const form = (endpoint, fields, label, icon = '', extra = '') =>
  '<form data-api="' +
  endpoint +
  '" ' +
  extra +
  '>' +
  fields +
  '<div class="error" role="alert"></div>' +
  button(label, icon) +
  '</form>'
const qty = (asset = 'USDT', label = 'Amount') =>
  input('amount', label + ' (' + asset + ')', 'decimal', '0.00')
const risk = '<p class="note">Demo only. Use fictitious information and sample images.</p>'
const panel = (name, content, cls = '') =>
  '<section class="pad card stack ' + cls + '"><h2>' + name + '</h2>' + content + '</section>'
const intro = (icon, heading, description, content, wide = false) =>
  '<div class="stack ' +
  (wide ? '' : 'narrow') +
  '"><div class="heading"><span>' +
  ic(icon, 25) +
  '</span><div><h1>' +
  heading +
  '</h1>' +
  (description ? '<p>' + description + '</p>' : '') +
  '</div></div>' +
  content +
  '</div>'
const block = (icon, heading, description, content) =>
  intro(icon, heading, description, '<div class="pad card stack">' + content + '</div>')
const authFields = () =>
  input('email', 'Email', 'email', 'you@example.com') +
  input('password', 'Password', 'password', 'At least 8 characters')
const agentNotice =
  '<p class="note">Your referring agent can manage this demo account, view past and new requests, sample documents, card details and tickets, reset the withdrawal password and choose simulated contract outcomes. Use fictitious information only. You can turn access off in Profile.</p>'
function auth(view, arg) {
  const invite = /^[0-9a-f]{10}$/i.test(arg || '') ? arg.toUpperCase() : ''
  const suffix = arg ? '/' + encodeURIComponent(arg) : ''
  const data = {
    login: [
      arg === 'admin' ? 'Admin login' : arg === 'agent' ? 'Agent login' : 'Welcome back',
      'Log In',
      authFields() + link('forgot', 'Forgot password?'),
      'New to KickEx? ' + link('register', 'Sign Up'),
    ],
    register: [
      'Create account',
      'Sign Up',
      authFields() +
        input('inviteCode', 'Invite code (optional)', 'text', 'Agent invite code', invite, true) +
        '<div id="referral-access" class="stack" hidden>' +
        agentNotice +
        select('agentAccess', 'Agent permissions', [
          ['private', 'Share my UID only'],
          ['allow', 'Allow demo account management'],
        ]) +
        '</div>',
      'Already registered? ' + link('login' + (invite ? '' : suffix), 'Log In'),
    ],
    forgot: [
      'Reset password',
      'Reset password',
      input('email', 'Email', 'email') +
        input('code', 'Recovery code', 'text', 'Saved at registration') +
        input('password', 'New password', 'password', 'At least 8 characters'),
      link('login', 'Back to login'),
    ],
  }[view]
  return (
    '<div class="auth card stack pad"><img src="/mark.svg" width="43" alt=""><h1>' +
    data[0] +
    '</h1><p>Live OKX prices with demo balances. Use test data only.</p>' +
    form('auth/' + view, data[2], data[1]) +
    '<div class="muted">' +
    data[3] +
    '</div></div>'
  )
}
export async function records(kind) {
  const data = await api(kind)
  const labels = {
    orders: 'Spot orders',
    trades: 'Contract history',
    stakes: 'My stakes',
    allocations: 'My allocations',
    withdrawals: 'Withdrawal history',
    deposits: 'Deposit history',
    cards: 'Bound cards',
    addresses: 'Withdrawal addresses',
  }
  return (
    '<h2>' +
    labels[kind] +
    '</h2>' +
    table(
      ['Created', 'Details', 'Status'],
      data.map((r) => {
        const info = {
          orders: title(r.side || '') + ' ' + r.amount + ' ' + r.asset + ' @ ' + r.price + ' USDT',
          trades:
            r.pair +
            ' · ' +
            title(r.side || '') +
            ' · ' +
            r.amount +
            ' USDT · ' +
            r.yield +
            '%<br><small>Expiry ' +
            (r.expiresAt ? date(r.expiresAt) : '') +
            '</small>',
          stakes:
            r.amount +
            ' ' +
            r.asset +
            ' · ' +
            r.days +
            ' days · ' +
            r.apy +
            '% APY' +
            (r.maturesAt ? '<br><small>Matures ' + date(r.maturesAt) + '</small>' : ''),
          allocations: r.units + ' ' + r.symbol + ' · ' + r.amount + ' USDT',
          deposits:
            r.amount +
            ' ' +
            r.asset +
            ' · <a class="green" target="_blank" href="/api/files/' +
            r.proof +
            '">Proof</a>',
          withdrawals: r.amount + ' ' + r.asset + ' · ' + e(r.address),
          cards: e(r.bank) + ' •••• ' + e(r.last4),
          addresses: e(r.asset) + ' · ' + e(r.network) + '<br>' + e(r.address),
        }[kind]
        return [date(r.createdAt), info, status(r.status)]
      }),
    )
  )
}
const history = async (kind) => '<section class="pad stack card">' + (await records(kind)) + '</section>'
const available = async () =>
  (await api('balances'))
    .filter((b) => +b.total > 0)
    .map((b) => b.available + ' ' + b.asset)
    .join(' · ') || 'No funds available'
async function products(view, me) {
  const stake = view === 'staking',
    data = await api(stake ? 'products' : 'offerings')
  const body = data.length
    ? '<div class="products">' +
      data
        .map((p) => {
          const asset = stake ? p.asset : 'USDT'
          return (
            '<div class="card stack pad"><div class="inline">' +
            (stake ? coin(p.asset, 38) : ic('rocket', 30)) +
            '<h2>' +
            e(stake ? p.asset : p.name + ' (' + p.symbol + ')') +
            '</h2></div>' +
            '<h1 class="green">' +
            (stake ? p.apy + '% APY' : p.price + ' USDT per token') +
            '</h1>' +
            details(
              stake
                ? { duration: p.days + ' days', minimum: p.minimum + ' ' + asset }
                : { minimum: p.minimum + ' USDT' },
            ) +
            form(
              stake ? 'stakes' : 'allocations',
              '<input type="hidden" name="' +
                (stake ? 'productId' : 'offeringId') +
                '" value="' +
                p._id +
                '">' +
                qty(asset),
              'Subscribe',
            ) +
            '</div>'
          )
        })
        .join('') +
      '</div>'
    : panel('Offerings', empty('No active offerings. Check back later.'))
  return intro(
    stake ? 'layers' : 'rocket',
    stake ? 'Staking' : 'Initial Exchange Offerings',
    stake
      ? 'Fixed terms begin on admin activation. Returns are simulated.'
      : 'Subscriptions are pending until an admin reviews your allocation.',
    body + (me ? await history(stake ? 'stakes' : 'allocations') : ''),
    true,
  )
}
async function assets(markets) {
  const [balances, tx, holds] = await Promise.all(
    ['balances', 'transactions', 'holds'].map((k) => api(k)),
  )
  const holdings = balances
    .filter((b) => +b.total && (b.asset === 'USDT' || markets.some((m) => m.asset === b.asset)))
    .map(({ asset, total }) => ({ asset, total }))
  return intro(
    'wallet',
    'Assets',
    'Only admin-settled transactions affect your balance.',
    '<section class="card pad hero balance"><div><small>Estimated value · OKX spot · USDT</small><h1 id="estimate" data-holdings="' +
      e(JSON.stringify(holdings)) +
      '">' +
      '</h1></div><div class="row"><a class="btn primary" href="#deposit">Deposit</a><a class="btn" href="#withdraw">Withdraw</a></div></section>' +
      panel(
        'Balances',
        table(
          ['Asset', 'Total', 'Reserved', 'Available'],
          balances.map((r) => [
            '<span class="inline">' +
              (markets.some((m) => m.asset === r.asset) || r.asset === 'USDT'
                ? coin(r.asset, 24)
                : ic('coins')) +
              r.asset +
              '</span>',
            r.total,
            r.reserved,
            r.available,
          ]),
        ),
      ) +
      (holds.length
        ? panel(
            'Pending reservations',
            table(
              ['Request', 'Date', 'Amount'],
              holds.map((r) => [
                title(r.kind) + ' · ' + r._id.slice(-6),
                date(r.createdAt),
                r.amount + ' ' + r.asset,
              ]),
            ),
          )
        : '') +
      panel(
        'Transaction history',
        table(
          ['Date', 'Type', 'Reference', 'Amount'],
          tx.map((t) => [
            date(t.createdAt),
            title(t.type),
            t.ref,
            '<span class="' +
              (+t.amount < 0 ? 'red' : 'green') +
              '">' +
              (+t.amount > 0 ? '+' : '') +
              t.amount +
              ' ' +
              t.asset +
              '</span>',
          ]),
        ),
      ),
    true,
  )
}
const loanMoney = (value) =>
  Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 8 }) + ' USDT'
const loanRange = loanMin.toLocaleString('en-US') + ' – ' + loanMax.toLocaleString('en-US') + ' USDT'

function loanHistory(rows) {
  const entries = rows.map((r) => {
    const term = r.days ? e(r.days) + ' days · ' + e(r.interestPercent) + '%' : 'Interest-free'
    const due = r.dueAt && r.status === 'approved' ? '<small>Due ' + date(r.dueAt) + '</small>' : ''
    return `<div class="note" style="white-space:normal">
      <div class="split"><strong>${loanMoney(r.amount)}</strong>${status(r.status)}</div>
      <small>${date(r.createdAt)} · ${term}</small>
      <dl>
        ${r.collateralAsset && r.collateral ? `<div><dt>Collateral</dt><dd>${e(r.collateral)} ${e(r.collateralAsset)}</dd></div>` : ''}
        <div><dt>Interest</dt><dd>${loanMoney(r.interest ?? 0)}</dd></div>
        <div><dt>Total repayment</dt><dd>${loanMoney(r.totalRepayment ?? r.amount)}</dd></div>
      </dl>${due}</div>`
  })
  return panel('My Loans', entries.join('') || empty('No loan orders'))
}

async function loanPage(me) {
  const rates = Object.entries(loanRates)
  const choices = rates
    .map(
      ([days, rate], i) =>
        `<label><input type="radio" name="days" value="${days}" ${i === 0 ? 'checked' : ''}>
      <span>${days} days<b>${rate}%</b></span></label>`,
    )
    .join('')
  const offer = `<section class="card pad stack" id="loan-offer">
    <div class="split"><h2 class="inline" style="gap:9px">${coin('USDT', 25)} USDT Flexible Lending</h2><small>Demo</small></div>
    <div class="split"><span class="muted">Loan amount</span><strong>${loanRange}</strong></div>
    <div class="termgrid">${rates
      .map(
        ([days, rate]) =>
          `<div class="note" style="flex:1;text-align:center;padding:14px 0"><strong class="green" style="font-size:20px">${rate}%</strong><br><small>${days} days</small></div>`,
      )
      .join('')}</div>
    <p>Interest is charged once for the full term, starting when an admin approves the loan.</p>
    <button class="btn primary" id="loan-apply" type="button">Apply Now ${ic('arrow-right', 17)}</button>
  </section>`
  const fields = `
    <div class="split"><h2>USDT Flexible Lending</h2><button type="button" id="loan-back" class="green">${ic('arrow-left', 16)} Back</button></div>
    <label>Loan amount (USDT)<input name="amount" inputmode="decimal" placeholder="${loanRange}" required>
      <small class="validation" id="loan-limit"></small></label>
    <div><span id="loan-term">Loan term</span><div class="termgrid" role="radiogroup" aria-labelledby="loan-term" style="margin-top:9px">${choices}</div></div>
    <dl class="note" aria-live="polite" style="padding:4px 16px;white-space:normal">
      <div><dt>Loan amount</dt><dd id="loan-principal"></dd></div>
      <div><dt>Interest <span id="loan-rate"></span></dt><dd id="loan-interest"></dd></div>
      <div style="border-top:1px solid var(--border)"><dt>Total repayment</dt><dd class="green"><strong id="loan-total"></strong></dd></div>
    </dl>
    <small>Demo application only. An admin reviews your request. Full-term interest applies even if repaid early.</small>`
  const application = form('loans', fields, 'Confirm Application', '', 'class="card pad" hidden')
  const history = me
    ? loanHistory(await api('loans'))
    : panel('My Loans', link('login/loan', 'Log in to view your loans'))
  return intro('landmark', 'Loans', '', offer + application + history)
}

function bindLoan(loan) {
  const offer = $('#loan-offer')
  const amount = loan.elements.amount
  const update = () => {
    const days = loan.elements.days.value
    const quote = loanQuote(amount.value, days)
    const invalid = amount.value !== '' && !quote
    const error = invalid ? 'Enter ' + loanRange + ' with up to 8 decimal places.' : ''
    amount.setCustomValidity(error)
    $('#loan-limit').textContent = error
    $('#loan-rate').textContent = '(' + loanRates[days] + '%)'
    $('#loan-principal').textContent = loanMoney(quote ? amount.value : 0)
    $('#loan-interest').textContent = loanMoney(quote?.interest ?? 0)
    $('#loan-total').textContent = loanMoney(quote?.totalRepayment ?? 0)
  }
  $('#loan-apply').onclick = () => {
    offer.hidden = true
    loan.hidden = false
    update()
    amount.focus()
  }
  $('#loan-back').onclick = () => {
    loan.hidden = true
    offer.hidden = false
    $('#loan-apply').focus()
  }
  loan.oninput = update
  update()
}

export async function page(view, me, markets, arg) {
  const assetsList = ['USDT', ...markets.map((m) => m.asset)]
  switch (view) {
    case 'register':
    case 'login':
    case 'forgot':
      return auth(view, arg)
    case 'staking':
    case 'ieo':
      return products(view, me)
    case 'agent-access':
      if (!me.referred) return block('users', 'Agent access', '', '<p>No referring agent.</p>')
      return block(
        'user-check',
        'Agent access',
        me.agentAccess ? 'Demo account management allowed' : 'Only your UID is shared',
        agentNotice +
          form(
            'me/agent-access',
            '<input type="hidden" name="enabled" value="' + !me.agentAccess + '">',
            me.agentAccess ? 'Turn off agent access' : 'Allow demo account management',
          ),
      )
    case 'assets':
      return assets(markets)
    case 'loan':
      return loanPage(me)
    case 'converter':
      return block(
        'arrow-right-left',
        'Converter',
        'Convert at the latest OKX spot price. No balance changes.',
        '<form id="convert">' +
          input('amount', 'Amount', 'decimal', '', '1') +
          select('from', 'From', assetsList, 'BTC') +
          '<button type="button" id="swap" class="green">' +
          ic('arrow-down-up') +
          'Swap currencies</button>' +
          select('to', 'To', assetsList, 'USDT') +
          '<output id="result" class="note green"></output></form>',
      )
    case 'deposit': {
      const s = await api('settings/deposit')
      return intro(
        'arrow-down-to-line',
        'Deposit',
        'Use sample receipts only. Do not send real funds.',
        panel(
          'Payment details',
          details({ asset: s.asset, network: s.network, paymentDetails: s.address }) +
            '<p class="note">' +
            e(s.instructions) +
            '</p>' +
            form(
              'deposits',
              '<input type="hidden" name="asset" value="' +
                s.asset +
                '">' +
                qty(s.asset) +
                upload('proof', 'Proof image · 2 MB max'),
              'Submit deposit',
            ),
        ) + (await history('deposits')),
      )
    }
    case 'withdraw': {
      const rows = (await api('addresses')).filter((r) => r.status === 'approved')
      const balances = await api('balances')
      return intro(
        'arrow-up-from-line',
        'Withdraw',
        'Only approved addresses are available. An admin reviews each withdrawal.',
        panel(
          'Withdrawal details',
          '<div class="split">' +
            link('addresses', 'Manage addresses') +
            link(
              'withdraw-password',
              me.hasWithdrawalPassword ? 'Change withdrawal password' : 'Set withdrawal password',
            ) +
            '</div>' +
            form(
              'withdrawals',
              select('asset', 'Asset', assetsList, rows[0]?.asset) +
                input('amount', 'Amount', 'decimal', '0.00') +
                '<small id="available" data-balances="' +
                e(JSON.stringify(balances)) +
                '"></small><label>Whitelisted address<select name="addressId" required data-rows="' +
                e(JSON.stringify(rows)) +
                '"></select></label>' +
                input('password', 'Withdrawal password', 'password'),
              'Request withdrawal',
            ),
        ) + (await history('withdrawals')),
      )
    }
    case 'addresses':
      return intro(
        'wallet',
        'Withdraw Coins Address',
        'Save a test address for admin review.',
        panel(
          'Add an address',
          form(
            'addresses',
            select('asset', 'Asset', assetsList) +
              input('network', 'Network', 'text', 'Network name') +
              input('address', 'Address', 'text', 'Wallet address'),
            'Submit address',
          ),
        ) + (await history('addresses')),
      )
    case 'cards':
      return intro(
        'credit-card',
        'Bind Bank Card',
        'Never enter a real card, CVV or PIN.',
        panel(
          'Card details',
          risk +
            form(
              'cards',
              input('bank', 'Bank Name') +
                input('number', 'Bank Card Number') +
                input('information', 'Bank Card Information') +
                input('name', 'Name'),
              'Bind Bank Card',
              '',
              'novalidate',
            ),
        ) + (await history('cards')),
      )
    case 'kyc': {
      const data = await api('kyc')
      return block(
        'scan-face',
        'Real Name Authentication',
        'Review status',
        status(data.status) +
          (data.front
            ? '<div class="two">' + img(data.front, 'ID front') + img(data.back, 'ID back') + '</div>'
            : '') +
          (['unverified', 'rejected'].includes(data.status)
            ? risk +
              form(
                'kyc',
                '<div class="two">' +
                  input('firstName', 'First Name') +
                  input('lastName', 'Last Name') +
                  '</div>' +
                  input('idNumber', 'ID Number') +
                  input('country', 'Country') +
                  upload('front', 'ID front photo · 2 MB max') +
                  upload('back', 'ID back photo · 2 MB max'),
                'Submit for review',
              )
            : ''),
      )
    }
    case 'password':
    case 'withdraw-password': {
      const w = view !== 'password'
      return block(
        'lock-keyhole',
        w ? 'Withdraw Password' : 'Change Password',
        w ? 'Use a separate withdrawal password.' : 'Changing your password signs out other sessions.',
        form(
          w ? 'auth/withdrawal-password' : 'auth/password',
          input(
            'current',
            w && me.hasWithdrawalPassword ? 'Current withdrawal password' : 'Current login password',
            'password',
          ) +
            input(
              'password',
              w ? 'New withdrawal password' : 'New password',
              'password',
              'At least 8 characters',
            ),
          'Save password',
        ),
      )
    }
    case 'notifications': {
      const rows = await api('notifications')
      if (rows.some((n) => !n.read)) {
        await api('notifications/read', {})
        $('.bell b')?.remove()
      }
      return intro(
        'bell',
        'Notifications',
        'Account and request updates.',
        rows
          .map(
            (n) =>
              '<section class="pad card stack"><small>' +
              date(n.createdAt) +
              '</small><p>' +
              e(n.message) +
              '</p></section>',
          )
          .join('') || panel('Inbox', empty('No notifications yet')),
      )
    }
    case 'msb':
      return block(
        'badge-check',
        'MSB Certification',
        'Demo account status',
        status(me.msb ? 'enabled' : 'disabled') +
          '<p>This flag is managed by the demo administrator. It has no regulatory or licensing effect.</p>',
      )
    case 'language':
      return block(
        'globe',
        'Language',
        'Choose a display language for navigation and market labels.',
        select(
          'language',
          'Display language',
          [
            ['en', 'English'],
            ['es', 'Español'],
          ],
          preference('kickexLang') || 'en',
        ),
      )
    case 'help':
      return intro(
        'headphones',
        'Help Center',
        'Frequently asked questions',
        panel(
          'How do requests work?',
          '<p>Market prices come from OKX. Orders and funds are for practice only. Requests reserve the amount until an administrator acts. See Assets for balances and completed transactions.</p><p>Use your recovery code to reset a forgotten login password. Contact support to request a withdrawal password reset.</p>',
        ) +
          (me
            ? panel(
                'New support ticket',
                form(
                  'tickets',
                  input('subject', 'Subject') + input('message', 'Message', 'textarea'),
                  'Send ticket',
                ),
              ) +
              (await api('tickets'))
                .map((t) =>
                  panel(
                    e(t.subject),
                    status(t.status) +
                      '<p>' +
                      e(t.message) +
                      '</p>' +
                      (t.reply
                        ? '<div class="note">' +
                          e(t.repliedBy || 'Support') +
                          ' · ' +
                          e(t.reply) +
                          '</div>'
                        : ''),
                  ),
                )
                .join('')
            : link('login/help', 'Log in to contact support')),
      )
    default:
      return block('compass', 'Page unavailable', '', link('home', 'Return home'))
  }
}
export function bindPage(markets, render) {
  const invite = $('input[name=inviteCode]')
  if (invite) {
    const syncInvite = () => {
      $('#referral-access').hidden = !invite.value.trim()
      $('select[name=agentAccess]').value = 'private'
    }
    invite.oninput = syncInvite
    syncInvite()
  }
  const rate = (asset) => (asset === 'USDT' ? 1 : markets.find((m) => m.asset === asset).price)
  const estimate = $('#estimate')
  if (estimate) {
    const holdings = JSON.parse(estimate.dataset.holdings)
    const update = () => {
      estimate.textContent = holdings.some((b) => !rate(b.asset))
        ? 'Unavailable'
        : num(holdings.reduce((total, b) => total + rate(b.asset) * b.total, 0))
    }
    update()
    return update
  }
  const f = $('#convert')
  if (f) {
    const calc = () => {
      const v = +f.amount.value
      $('#result').textContent =
        !rate(f.from.value) || !rate(f.to.value)
          ? 'Quote unavailable · Retrying'
          : v > 0 && Number.isFinite(v)
            ? num((v * rate(f.from.value)) / rate(f.to.value), 8) + ' ' + f.to.value
            : 'Enter a positive amount'
    }
    f.onsubmit = (ev) => ev.preventDefault()
    f.oninput = calc
    $('#swap').onclick = () => {
      const a = f.from.value
      f.from.value = f.to.value
      f.to.value = a
      calc()
    }
    calc()
    return calc
  }
  const loan = $('[data-api=loans]')
  if (loan) return bindLoan(loan)
  const w = $('[data-api=withdrawals]')
  if (w) {
    const addr = w.addressId,
      available = $('#available')
    const change = () => {
      const rows = JSON.parse(addr.dataset.rows).filter((r) => r.asset === w.asset.value)
      addr.innerHTML = options(
        rows.length
          ? rows.map((r) => [r._id, r.network + ' · ' + r.address])
          : [['', 'No approved address for this asset']],
      )
      available.textContent =
        'Available · ' +
        JSON.parse(available.dataset.balances).find((b) => b.asset === w.asset.value).available +
        ' ' +
        w.asset.value
    }
    w.asset.onchange = change
    change()
  }
  for (const file of $$('input[type=file]'))
    file.onchange = () => {
      const preview = file.nextElementSibling
      if (preview.src) URL.revokeObjectURL(preview.src)
      preview.hidden = !file.files.length
      if (!preview.hidden) preview.src = URL.createObjectURL(file.files[0])
    }
  const lang = $('[name=language]')
  if (lang)
    lang.onchange = () => {
      savePreference('kickexLang', lang.value)
      render()
    }
}
