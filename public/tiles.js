// Beveled emerald illustrations with pale mint edges.
const wallet = (up) =>
  '<path fill="url(#jade)" d="M7 20 28 9l13 6v23l-23 8L7 40Z"/><path fill="#0c7355" d="M7 20 18 26v20L7 40Z"/><path fill="url(#face)" d="M18 26 41 16v22L18 46Z"/><path fill="#0f3b30" d="M11 20 28 12l9 4-19 8Z"/><path fill="#0a4737" d="m33 26 10-4v9l-10 4q-6-1 0-9Z"/><circle cx="34" cy="30" r="1.4" fill="#96ffda" stroke="none"/><path d="' +
  (up ? 'M24 21V3m-7 7 7-7 7 7' : 'M24 3v18m-7-7 7 7 7-7') +
  '" stroke="#093c2c" stroke-width="6"/><path d="' +
  (up ? 'M24 21V3m-7 7 7-7 7 7' : 'M24 3v18m-7-7 7 7 7-7') +
  '" stroke="#bcffe3" stroke-width="3.4"/>'
const stack = (x, y, r) =>
  '<g transform="translate(' +
  x +
  ' ' +
  y +
  ') scale(' +
  r +
  ')"><path fill="url(#jade)" d="M-13 0v6a13 6 0 0 0 26 0v-6Z"/><ellipse rx="13" ry="6" fill="url(#face)"/></g>'
const tiles = {
  Deposit: wallet(false),
  Withdraw: wallet(true),
  IEO: '<path d="M19 19Q7 18 5 29l11-2M29 29q1 13-10 14l3-11" fill="url(#jade)"/><path d="M13 28Q22 5 43 5q0 21-23 30Z" fill="url(#face)"/><path d="M32 7q1 8 9 9L43 5Z" fill="#baffdf"/><circle cx="29.5" cy="18.5" r="4.8" fill="#0b654a" stroke="#afffd9" stroke-width="2"/><path d="m10 33-6 11 11-6" fill="#67ffb9"/><path d="m15 25 8 8" stroke="#0a7356" stroke-width="3"/>',
  Staking:
    stack(29, 29, 1.15) +
    stack(29, 22, 1.15) +
    stack(29, 15, 1.15) +
    stack(29, 8, 1.15) +
    stack(15, 35, 0.95) +
    stack(15, 29, 0.95) +
    '<path d="M8 29h14m-10-3 6 6m-2-6q-7 3 0 3t-2 3" stroke="#0b7c55" stroke-width="1.4"/>',
  Loan: '<path d="m3 33 9-6 13 2c5 1 4 6 1 6l12-5c6-2 8 2 5 5L24 45 3 40Z" fill="url(#face)"/><path d="m4 30 8 2-2 13-8-2Z" fill="#0c7c5c"/><path d="m19 35 8 .1" stroke="#087552" stroke-width="2"/><circle cx="26" cy="15" r="13" fill="url(#jade)"/><circle cx="28" cy="15" r="12" fill="url(#face)"/><path d="M32 10q-8-3-8 2t5 3q7 2 2 5l-7 .1M28 8v14" stroke="#075f45" stroke-width="2.4" fill="none"/>',
  Converter:
    '<path stroke="url(#face)" stroke-width="3" d="M7 22Q10 5 29 7l-4-4m4 4-6 5m18 13q-3 17-22 16l4 4m-4-4 6-5" fill="none"/><circle cx="34" cy="16" r="10.7" fill="url(#jade)"/><path fill="#c7ffe8" d="m34 8-5 8 5 3 5-3Zm0 12-5-3 5 7 5-7Z"/><circle cx="14" cy="30" r="11.3" fill="url(#face)"/><path d="M11 24h5q7 3 0 6 7 4-1 6h-5m2-12v12m0-6h4m-3-8v2m3-2v2m-3 12v2m3-2v2" stroke="#046349" stroke-width="2" fill="none" transform="rotate(15 14 30)"/>',
}
export function shortcuts() {
  return (
    '<svg width="0" height="0" style="position:absolute"><defs><linearGradient id="face" x2=".7" y2="1"><stop stop-color="#c1ffe5"/><stop offset=".45" stop-color="#51f5ae"/><stop offset="1" stop-color="#00a66f"/></linearGradient><linearGradient id="jade"><stop stop-color="#067357"/><stop offset=".5" stop-color="#00d58d"/><stop offset="1" stop-color="#007c55"/></linearGradient></defs></svg><div class="tiles">' +
    Object.entries(tiles)
      .map(
        ([k, art]) =>
          '<a href="#' +
          k.toLowerCase() +
          '"><svg viewBox="0 0 48 48" stroke="#5df9bc" stroke-width=".7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          art +
          '</svg>' +
          k +
          '</a>',
      )
      .join('') +
    '</div>'
  )
}
