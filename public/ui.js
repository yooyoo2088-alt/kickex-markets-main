export const $ = (q, base = document) => base.querySelector(q)
export const $$ = (q, base = document) => [...base.querySelectorAll(q)]
export const e = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m],
  )
export const ic = (n, size = 18) =>
  '<svg class="icon" width="' +
  size +
  '" height="' +
  size +
  '" aria-hidden="true"><use href="/vendor/icons.svg#' +
  n +
  '"/></svg>'
export const coin = (a, size = 32) =>
  '<img class="coin" src="/coins/' +
  e(a.toLowerCase()) +
  '.svg" alt="" width="' +
  size +
  '" height="' +
  size +
  '">'
export const logo =
  '<a class="logo" href="/#home"><img src="/mark.svg" width="34" height="34" alt="">KickEx</a>'
export const num = (x, d = 2) =>
  Number(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
export const price = (x) =>
  x == null
    ? '—'
    : Number(x).toLocaleString('en-US', {
        minimumFractionDigits: Math.abs(x) < 1 ? 4 : 2,
        maximumFractionDigits: 8,
      })
export const date = (v) =>
  new Date(v).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
export const title = (s) => s.charAt(0).toUpperCase() + s.slice(1)
export const status = (s) => '<span class="status ' + e(s) + '">' + e(title(s)) + '</span>'
export const cap = (s) => e(s.replace(/[A-Z]/g, (c) => ' ' + c).replace(/^./, (c) => c.toUpperCase()))
export const empty = (s) => '<div class="empty">' + ic('inbox', 32) + '<span>' + e(s) + '</span></div>'
export const options = (values, selected) =>
  values
    .map((v) => {
      const [key, label] = Array.isArray(v) ? v : [v, v]
      return (
        '<option value="' +
        e(key) +
        '" ' +
        (key === selected ? 'selected' : '') +
        '>' +
        e(label) +
        '</option>'
      )
    })
    .join('')
export const select = (name, label, values, selected) =>
  '<label>' +
  e(label) +
  '<select required name="' +
  name +
  '">' +
  options(values, selected) +
  '</select></label>'
export function input(name, label, type = 'text', hint = '', value = '', optional = false) {
  const attrs =
    ' name="' + name + '" placeholder="' + e(hint) + '" ' + (optional ? '' : 'required') + ' '
  const el =
    type === 'textarea'
      ? '<textarea ' + attrs + ' rows="3">' + e(value) + '</textarea>'
      : '<input ' +
        attrs +
        'type="' +
        (type === 'decimal' ? 'text' : type) +
        '" ' +
        (type === 'decimal' ? 'inputmode="decimal"' : '') +
        ' value="' +
        e(value) +
        '" ' +
        (type === 'password'
          ? 'minlength="8" autocomplete="' +
            (name === 'current' ? 'current-password' : 'new-password') +
            '"'
          : '') +
        '>'
  return '<label>' + e(label) + el + '<small class="validation"></small></label>'
}
export const button = (label, icon = '', cls = 'primary') =>
  '<button type="submit" class="btn ' + cls + '">' + (icon ? ic(icon) : '') + e(label) + '</button>'
export const table = (columns, rows, msg = 'No records yet') =>
  rows.length
    ? '<div class="scroll"><table><thead><tr>' +
      columns.map((s) => '<th>' + s + '</th>').join('') +
      '</tr></thead><tbody>' +
      rows.map((r) => '<tr>' + r.map((c) => '<td>' + c + '</td>').join('') + '</tr>').join('') +
      '</tbody></table></div>'
    : empty(msg)
export async function api(url, data, method = data ? 'POST' : 'GET') {
  const isFile = data instanceof FormData
  const resp = await fetch('/api/' + url, {
    method,
    signal: AbortSignal.timeout(url.startsWith('markets') ? 9000 : 60000),
    headers: { 'X-KickEx': '1', ...(!isFile && data ? { 'Content-Type': 'application/json' } : {}) },
    body: isFile ? data : JSON.stringify(data),
  })
  const result = await resp.json()
  if (!resp.ok) throw Object.assign(new Error(result.error || 'Request failed'), { status: resp.status })
  return result
}
let timer
export function toast(message) {
  const t = $('#toast')
  t.textContent = message
  t.classList.add('show')
  clearTimeout(timer)
  timer = setTimeout(() => t.classList.remove('show'), 3700)
}
export function modal(content, cls = '') {
  const d = $('#dialog')
  d.className = cls
  d.innerHTML = '<button aria-label="Close" class="close iconbtn">' + ic('x', 22) + '</button>' + content
  $('.close', d).onclick = () => d.close()
  d.onclick = (event) => {
    if (
      (event.target === d && event.clientX < d.getBoundingClientRect().left) ||
      (event.target === d && event.clientX > d.getBoundingClientRect().right)
    )
      d.close()
  }
  if (!d.open) d.showModal()
  return d
}
export const details = (o) =>
  '<dl>' +
  Object.entries(o)
    .map(([k, v]) => '<div><dt>' + cap(k) + '</dt><dd>' + e(v) + '</dd></div>')
    .join('') +
  '</dl>'
export const forms = (selector, fn) => {
  for (const f of $$(selector)) {
    f.onsubmit = async (event) => {
      event.preventDefault()
      if (f.ariaBusy === 'true') return
      const payload = new FormData(f)
      const submit = $('button[type=submit]', f)
      f.ariaBusy = 'true'
      if (submit) submit.disabled = true
      const error = $('.error', f)
      if (error) error.textContent = ''
      try {
        await fn(f, Object.fromEntries(payload), payload, event.submitter)
      } catch (err) {
        if (error) error.textContent = err.message
        else toast(err.message)
      } finally {
        f.ariaBusy = 'false'
        if (submit) submit.disabled = false
      }
    }
  }
}
