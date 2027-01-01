import { watchQuotes } from './quotes.js'
let stopQuotes
import { translate } from './language.js'
import { $, $$, api, e, ic, toast, logo, modal, forms, details } from './ui.js'
import { home, trade } from './markets.js'
import { removeChart } from './chart.js'
import { page, records, bindPage } from './pages.js'
let me,
  markets,
  terms,
  seq = 0
const main = $('#main')
const route = () => location.hash.slice(1).split('/')[0] || 'home'
function nav(view) {
  const link = (key, label) =>
    '<a href="#' + key + '" class="' + (view === key ? 'active' : '') + '">' + label + '</a>'
  const earn = ['staking', 'loan', 'ieo'].includes(view)
  $('header').innerHTML =
    '<div class="top">' +
    logo +
    '<nav>' +
    link('home', 'Home') +
    link('trade', 'Trade') +
    link('contract', 'Contract') +
    '<div class="picker ' +
    (earn ? 'active' : '') +
    '"><button id="earn" aria-expanded="false">' +
    (view === 'loan' ? 'Loan ' : 'Earn ') +
    ic('chevron-down', 15) +
    '</button><div class="flyout" hidden>' +
    link('staking', ic('coins') + 'Staking') +
    link('loan', ic('landmark') + 'Loan') +
    link('ieo', ic('rocket') + 'IEO') +
    '</div></div>' +
    link('assets', 'Assets') +
    '</nav>' +
    '<div class="right">' +
    (me
      ? '<a class="btn primary" href="#deposit">' +
        ic('plus', 16) +
        'Deposit</a><a class="iconbtn bell" href="#notifications" aria-label="Notifications">' +
        ic('bell', 21) +
        (me.unread ? '<b></b>' : '') +
        '</a>'
      : '<a class="login" href="#login">Log In</a><a class="btn primary" href="#register">Sign Up</a>') +
    '<i></i><a class="iconbtn lang" aria-label="Language" href="#language">' +
    ic('globe', 21) +
    '</a><button class="avatar" aria-label="Profile">' +
    (me ? e(me.email[0].toUpperCase()) : ic('user-round', 20)) +
    '</button></div></div>'
  $('#earn').onclick = (ev) => {
    const b = ev.currentTarget
    b.nextElementSibling.hidden = !b.nextElementSibling.hidden
    b.ariaExpanded = String(!b.nextElementSibling.hidden)
  }
  $('.avatar').onclick = drawer
}
function drawer() {
  const links = [
    ['language', 'languages', 'Language'],
    ['help', 'headphones', 'Help Center'],
    ['cards', 'credit-card', 'Bind Bank Card'],
    ['notifications', 'bell', 'Notification'],
    ['password', 'lock-keyhole', 'Change Password'],
    ['withdraw-password', 'key-round', 'Withdraw Password'],
    ['addresses', 'wallet', 'Withdraw Coins Address'],
    ['kyc', 'scan-face', 'Real Name Authentication'],
    ['msb', 'badge-check', 'MSB Certification'],
  ]
  if (me?.referred) links.unshift(['agent-access', 'user-check', 'Agent access'])
  const d = modal(
    (me
      ? '<div class="profile"><b class="avatar">' +
        e(me.email[0].toUpperCase()) +
        '</b><h2>' +
        e(me.email) +
        '</h2></div>' +
        details({ UID: me.uid, inviteCode: me.inviteCode, creditScore: me.creditScore }) +
        (me.agent
          ? '<a class="btn primary" href="/agent.html">' + ic('users') + 'Agent panel</a>'
          : '') +
        (me.admin ? '<a class="btn primary" href="/admin.html">Admin panel</a>' : '')
      : '<h2>Profile</h2><div class="two"><a href="#login" class="btn">Log In</a><a href="#register" class="btn primary">Sign Up</a></div>') +
      '<div class="drawerlinks">' +
      links
        .map(
          ([key, icon, name]) =>
            '<a href="#' + key + '">' + ic(icon, 19) + name + ic('chevron-right', 16) + '</a>',
        )
        .join('') +
      (me ? '<button class="red" id="logout">' + ic('log-out') + 'Logout</button>' : '') +
      '</div>',
    'drawer',
  )
  translate(d)
  for (const a of $$('a', d)) a.onclick = () => d.close()
  if (me)
    $('#logout').onclick = async () => {
      await api('auth/logout', {})
      d.close()
      me = null
      go('home')
    }
}
function go(target) {
  if (location.hash === '#' + target) render()
  else location.hash = target
}
document.addEventListener('click', (ev) => {
  for (const p of $$('.picker'))
    if (!p.contains(ev.target)) {
      $('.flyout', p).hidden = true
      $('button', p).ariaExpanded = 'false'
    }
})
document.addEventListener('keydown', (ev) => {
  if (ev.key === '/' && $('#search') && !ev.target.closest('input,textarea') && !$('dialog[open]')) {
    ev.preventDefault()
    $('#search').focus()
  }
  if (ev.key === 'Escape')
    for (const p of $$('.picker')) {
      $('.flyout', p).hidden = true
      $('button', p).ariaExpanded = 'false'
    }
})
const publicRoutes = [
  'home',
  'trade',
  'contract',
  'staking',
  'loan',
  'ieo',
  'converter',
  'login',
  'register',
  'forgot',
  'language',
  'help',
]
async function render() {
  const task = ++seq
  let view = route(),
    arg = location.hash.split('/')[1]
  $('#dialog').close()
  removeChart()
  stopQuotes?.()
  const live = ['home', 'trade', 'contract', 'assets', 'converter'].includes(view)
  let paint
  try {
    let accountsOffline = false
    const [data, user] = await Promise.all([
      api(live ? 'markets' : 'markets/catalog'),
      api('session').catch((error) => {
        if (!['home', 'trade', 'contract'].includes(view) || error.status !== 503) throw error
        accountsOffline = true
        return null
      }),
    ])
    if (seq !== task) return
    me = user
    markets = data.markets
    terms = data.terms
    if (!me && !publicRoutes.includes(view)) {
      go('login/' + view)
      return
    }
    nav(view)
    window.scrollTo(0, 0)
    document.title =
      'KickEx · ' +
      (view === 'home'
        ? 'Markets'
        : view === 'ieo'
          ? 'IEO'
          : view[0].toUpperCase() + view.slice(1).replaceAll('-', ' '))
    if (view === 'home') paint = home(markets)
    else if (['trade', 'contract'].includes(view)) {
      paint = trade(markets, arg, view === 'contract', terms, me)
      if (me) {
        const kind = view === 'trade' ? 'orders' : 'trades'
        const html = await records(kind)
        if (seq !== task) return
        $('#recent').innerHTML = html
      }
    } else {
      const html = await page(view, me, markets, arg)
      if (seq !== task) return
      main.innerHTML = html
      paint = bindPage(markets, render)
    }
    if (me?.agentAccess) {
      main.insertAdjacentHTML(
        'afterbegin',
        '<p class="note">Demo account · Your referring agent can review your requests and choose simulated contract results. <a class="green" href="#agent-access">Manage access</a></p>',
      )
    }
    if (accountsOffline) {
      main.insertAdjacentHTML(
        'afterbegin',
        '<div class="note" role="status">Account services are temporarily unavailable. Showing public markets only. <button class="btn" id="retry-session">Retry</button></div>',
      )
      $('#retry-session').onclick = render
    }
    if (live && paint) stopQuotes = watchQuotes(data, paint)
    translate()
    forms('form[data-api]', async (f, b, payload, submitter) => {
      const path = f.dataset.api
      if (!me && !path.startsWith('auth/')) {
        go('login/' + view)
        return
      }
      if (path === 'cards') {
        let valid = true
        for (const label of $$('label', f)) {
          const i = $('input', label)
          const ok =
            i.value.trim() && (i.name !== 'number' || /^\d{8,19}$/.test(i.value.replace(/[ -]/g, '')))
          $('.validation', label).textContent = ok ? '' : 'Please Enter ' + label.firstChild.textContent
          if (!ok) valid = false
        }
        if (!valid) return
      }
      if (path === 'me/agent-access') b.enabled = b.enabled === 'true'
      if (path === 'trades') b.side = submitter.value
      const result = await api(path, ['kyc', 'deposits'].includes(path) ? payload : b)
      if (result.recoveryCode) {
        const d = modal(
          '<h2>Save your recovery code</h2><p>This one-time code is the only way to reset your password. Store it privately. Your previous code expires immediately.</p><code>' +
            e(result.recoveryCode) +
            '</code><button id="saved" class="btn primary">I saved my code</button>',
          'stack',
        )
        $('#saved').onclick = () => d.close()
        d.onclose = () => {
          d.onclose = null
          go('home')
        }
      } else if (path === 'auth/login') {
        if (arg === 'admin' && result.user.admin) location.assign('/admin.html')
        else if (arg === 'agent') {
          if (result.user.agent) location.assign('/agent.html')
          else {
            toast('Agent access is required. Contact the administrator.')
            go('home')
          }
        } else go(arg && arg !== 'admin' ? arg : 'home')
      } else {
        toast(
          path === 'me/agent-access'
            ? 'Agent access updated.'
            : path.startsWith('auth/')
              ? 'Password saved.'
              : path === 'tickets'
                ? 'Ticket sent.'
                : 'Submitted for admin review.',
        )
        await render()
      }
    })
  } catch (err) {
    if (seq !== task) return
    main.innerHTML =
      '<section class="card pad stack"><h2>Unable to load this page</h2><p>' +
      e(err.message) +
      '</p><button class="btn" id="retry">Try again</button></section>'
    $('#retry').onclick = render
    console.error(err)
  }
}
window.addEventListener('hashchange', render)
render()
