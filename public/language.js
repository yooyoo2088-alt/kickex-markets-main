import { preference } from './preferences.js'
const es = {
  'OKX offline': 'OKX sin conexión',
  Home: 'Inicio',
  Trade: 'Operar',
  Contract: 'Contrato',
  Earn: 'Rendimiento',
  Assets: 'Activos',
  Staking: 'Staking',
  Loan: 'Préstamo',
  IEO: 'IEO',
  Deposit: 'Depósito',
  Withdraw: 'Retiro',
  Converter: 'Conversor',
  'Log In': 'Entrar',
  'Sign Up': 'Registro',
  Profile: 'Perfil',
  '24h High': 'Máx. 24h',
  '24h Low': 'Mín. 24h',
  Markets: 'Mercados',
  All: 'Todos',
  Favorites: 'Favoritos',
  Gainers: 'Al alza',
  Losers: 'A la baja',
  'Trading Pair': 'Par',
  'Last Price': 'Último precio',
  '24h Change': 'Cambio 24h',
  '24h Volume': 'Volumen 24h',
  'Last 7 Days': 'Últimos 7 días',
  Action: 'Acción',
  Language: 'Idioma',
  'Display language': 'Idioma de pantalla',
  'Choose a display language for navigation and market labels.':
    'Elige el idioma de navegación y de los mercados.',
  'Help Center': 'Centro de ayuda',
  'Bind Bank Card': 'Vincular tarjeta',
  Notification: 'Notificaciones',
  'Change Password': 'Cambiar contraseña',
  'Withdraw Password': 'Contraseña de retiro',
  'Withdraw Coins Address': 'Dirección de retiro',
  'Real Name Authentication': 'Verificación de identidad',
  'MSB Certification': 'Certificación MSB',
  Logout: 'Cerrar sesión',
  'Admin panel': 'Administración',
  'Invite Code': 'Código de invitación',
  'Credit Score': 'Puntuación de crédito',
  'Order book': 'Libro de órdenes',
  'Recent trades': 'Últimas operaciones',
  'Spot order': 'Orden al contado',
  'No matching markets': 'Sin coincidencias',
  'Star a trading pair to save it here.': 'Marca un par con la estrella para guardarlo aquí.',
}
export function translate(root = document.body) {
  const spanish = preference('kickexLang') === 'es'
  document.documentElement.lang = spanish ? 'es' : 'en'
  if (!spanish) return
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const n = walker.currentNode,
      key = n.nodeValue.trim()
    if (!n.parentElement.closest('input,textarea,option,dd,code,.canvas') && Object.hasOwn(es, key))
      n.nodeValue = n.nodeValue.replace(key, es[key])
  }
  const search = document.querySelector('#search')
  if (search) search.placeholder = 'Buscar pares'
}
