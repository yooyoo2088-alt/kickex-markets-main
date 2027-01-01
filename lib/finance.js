import Decimal from 'decimal.js'
import { checkDelegation, managed } from './agent.js'
import { loanQuote, loanRates, loanMin, loanMax } from '../public/loan-terms.js'
import { requireFresh } from './market-feed.js'
import { id, check, amount, integer, fixed, field, terms, symbols, matches } from './core.js'

export const requests = [
  'deposits',
  'withdrawals',
  'orders',
  'trades',
  'stakes',
  'loans',
  'allocations',
  'cards',
  'addresses',
]

// All financial requests and decisions lock the same user document first.
// A competing writer will hit a write conflict and retry with a fresh snapshot.
export function atomic(db, userId, fn) {
  return db.client.withSession((session) =>
    session.withTransaction(
      async () => {
        const user = await db
          .collection('users')
          .findOneAndUpdate(
            { _id: userId },
            { $inc: { revision: 1 } },
            { session, returnDocument: 'after' },
          )
        check(user, 'Account unavailable', 404)
        return fn(session, user)
      },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
    ),
  )
}
export async function balances(db, userId, session) {
  const totals = new Map(
    symbols.map((asset) => [asset, { total: new Decimal(0), reserved: new Decimal(0) }]),
  )
  for (const [name, key] of [
    ['transactions', 'total'],
    ['holds', 'reserved'],
  ]) {
    const grouped = db
      .collection(name)
      .aggregate(
        [
          { $match: { userId } },
          { $group: { _id: '$asset', value: { $sum: { $toDecimal: '$amount' } } } },
        ],
        { session },
      )
    for await (const row of grouped) {
      if (!totals.has(row._id)) totals.set(row._id, { total: new Decimal(0), reserved: new Decimal(0) })
      totals.get(row._id)[key] = new Decimal(row.value.toString())
    }
  }
  return [...totals].map(([asset, { total, reserved }]) => ({
    asset,
    total: fixed(total),
    reserved: fixed(reserved),
    available: fixed(total.minus(reserved)),
  }))
}
async function enough(db, userId, session, asset, n) {
  const b = (await balances(db, userId, session)).find((x) => x.asset === asset)
  check(
    b && new Decimal(b.available).gte(n),
    'Insufficient available ' + asset + '. Check balances and pending requests.',
  )
}
export function notify(db, userId, message, session) {
  return db
    .collection('notifications')
    .insertOne({ _id: id(), userId, message, read: false, createdAt: new Date() }, { session })
}
export async function createRequest(db, user, kind, body, feed) {
  // Fetch before opening the transaction. Recheck the exchange timestamp on every retry.
  const priced = ['orders', 'trades'].includes(kind)
  const market = priced ? await feed.quote(body.asset) : null
  const userId = user._id
  return atomic(db, userId, async (session, current) => {
    check(user.version === current.version, 'Sign in again', 401)
    const get = (name, _id) => db.collection(name).findOne({ _id: String(_id) }, { session })
    const row = { _id: id(), userId, createdAt: new Date(), status: 'pending' }
    if (priced) {
      requireFresh(market)
      row.priceSource = market.source
      row.quotedAt = new Date(market.asOf)
    }
    const n = amount(body.amount)
    row.amount = fixed(n)
    async function reserve(asset, value) {
      check(new Decimal(value).gt(0), 'Amount too small')
      await enough(db, userId, session, asset, value)
      await db
        .collection('holds')
        .insertOne(
          { _id: row._id, userId, createdAt: row.createdAt, asset, amount: fixed(value), kind },
          { session },
        )
    }
    switch (kind) {
      case 'withdrawals': {
        check(
          await matches(body.password, current.withdrawalHash),
          'Incorrect withdrawal password. Set it in your profile first.',
        )
        const address = await get('addresses', body.addressId)
        check(
          address?.status === 'approved' && address.userId === userId && address.asset === body.asset,
          'Select an approved address for this asset.',
        )
        Object.assign(row, {
          asset: address.asset,
          address: address.address,
          network: address.network,
          addressId: address._id,
        })
        await reserve(row.asset, n)
        break
      }
      case 'orders':
      case 'trades': {
        row.pair = market.asset + '/USDT'
        row.price = String(market.price)
        if (kind === 'orders') {
          check(['buy', 'sell'].includes(body.side), 'Select buy or sell')
          row.asset = market.asset
          row.side = body.side
          row.cost = fixed(n.times(row.price))
          check(+row.cost > 0, 'Order is too small')
          await (row.side === 'buy' ? reserve('USDT', row.cost) : reserve(row.asset, n))
        } else {
          check(['up', 'down'].includes(body.side), 'Select up or down')
          const minutes = integer(body.minutes, 1, 6)
          check(terms[minutes] && n.gte(1), 'Select a valid expiry and stake at least 1 USDT')
          Object.assign(row, {
            status: 'open',
            side: body.side,
            asset: 'USDT',
            minutes,
            yield: terms[minutes],
            expiresAt: new Date(Date.now() + minutes * 60000),
          })
          await reserve('USDT', n)
        }
        break
      }
      case 'stakes': {
        const p = await get('products', body.productId)
        check(p?.active && n.gte(p.minimum), 'Product unavailable or minimum not met.')
        Object.assign(row, { productId: p._id, asset: p.asset, days: p.days, apy: p.apy })
        await reserve(p.asset, n)
        break
      }
      case 'loans': {
        const days = integer(body.days, 1, 365)
        check(Object.hasOwn(loanRates, days), 'Choose a valid loan term.')
        const quote = loanQuote(row.amount, days)
        check(quote, `Loan amount must be between ${loanMin} and ${loanMax} USDT.`)
        Object.assign(row, { asset: 'USDT', ...quote })
        break
      }
      case 'allocations': {
        const offer = await get('offerings', body.offeringId)
        check(offer?.active && n.gte(offer.minimum), 'Offering unavailable or minimum not met.')
        Object.assign(row, {
          offeringId: offer._id,
          symbol: offer.symbol,
          price: offer.price,
          asset: 'USDT',
          units: fixed(n.div(offer.price)),
        })
        check(+row.units > 0, 'Subscription is too small')
        await reserve('USDT', n)
        break
      }
      default:
        check(false, 'Invalid request')
    }
    await db.collection(kind).insertOne(row, { session })
    return row
  })
}
export const actions = {
  deposits: { pending: ['approve', 'reject'] },
  withdrawals: { pending: ['approve', 'reject'], approved: ['pay', 'reject'] },
  orders: { pending: ['fill', 'reject'] },
  trades: { open: ['won', 'lost'] },
  stakes: { pending: ['activate', 'reject'], active: ['settle'] },
  loans: { pending: ['approve', 'reject'], approved: ['repay'] },
  allocations: { pending: ['approve', 'reject'] },
  cards: { pending: ['approve', 'reject'] },
  addresses: { pending: ['approve', 'reject'] },
}
const statuses = {
  approve: 'approved',
  reject: 'rejected',
  pay: 'paid',
  fill: 'filled',
  won: 'won',
  lost: 'lost',
  activate: 'active',
  settle: 'settled',
  repay: 'repaid',
}
export async function decide(db, admin, kind, ref, action, agentId) {
  check(requests.includes(kind), 'Invalid queue')
  const collection = db.collection(kind)
  const initial = await collection.findOne({ _id: ref })
  check(initial, 'Request unavailable', 404)
  const { userId } = initial
  if (agentId)
    check(
      await db.collection('users').findOne({ _id: userId, ...managed(agentId) }),
      'Request unavailable',
      404,
    )
  return atomic(db, userId, async (session, member) => {
    await checkDelegation(db, session, agentId, member, kind + '.' + action, ref)
    const r = await collection.findOne({ _id: ref, userId }, { session })
    check(r, 'Request unavailable', 404)
    check(actions[kind][r.status]?.includes(action), 'Action unavailable for this status.', 409)
    const status = statuses[action],
      now = new Date()
    const update = { status, updatedAt: now, adminId: admin._id }
    const post = async (asset, delta) => {
      const amount = fixed(delta)
      if (new Decimal(amount).lt(0)) await enough(db, userId, session, asset, new Decimal(amount).neg())
      await db.collection('transactions').insertOne(
        {
          _id: id(),
          userId,
          ref,
          type: kind + ' · ' + status,
          amount,
          asset,
          adminId: admin._id,
          createdAt: now,
        },
        { session },
      )
    }
    if (!(kind === 'withdrawals' && action === 'approve'))
      await db.collection('holds').deleteOne({ _id: ref, userId }, { session })
    if (action !== 'reject') {
      const n = new Decimal(r.amount || 0)
      switch (kind) {
        case 'deposits':
          await post(r.asset, n)
          break
        case 'withdrawals':
          if (action === 'pay') await post(r.asset, n.neg())
          break
        case 'orders': {
          const buy = r.side === 'buy'
          await post(r.asset, buy ? n : n.neg())
          await post('USDT', new Decimal(r.cost).times(buy ? -1 : 1))
          break
        }
        case 'trades':
          check(now >= r.expiresAt, 'Wait for contract expiry.')
          await post('USDT', action === 'won' ? n.times(r.yield).div(100) : n.neg())
          break
        case 'stakes':
          if (action === 'activate') {
            update.maturesAt = new Date(Date.now() + r.days * 86400000)
            await post(r.asset, n.neg())
          } else {
            check(now >= r.maturesAt, 'Stake has not matured.')
            const factor = new Decimal(r.apy).div(100).plus(1).pow(new Decimal(r.days).div(365))
            await post(r.asset, n.times(factor))
          }
          break
        case 'loans': {
          if (action === 'approve') {
            if (r.days) update.dueAt = new Date(now.getTime() + r.days * 86400000)
            if (r.collateralAsset && r.collateral)
              await post(r.collateralAsset, new Decimal(r.collateral).neg())
            await post('USDT', n)
          } else {
            // Existing interest-free loans have no stored repayment quote.
            await post('USDT', new Decimal(r.totalRepayment ?? r.amount).neg())
            if (r.collateralAsset && r.collateral)
              await post(r.collateralAsset, new Decimal(r.collateral))
          }
          break
        }
        case 'allocations':
          await post('USDT', n.neg())
          await post(r.symbol, r.units)
          break
      }
    }
    await collection.updateOne({ _id: ref }, { $set: update }, { session })
    await notify(
      db,
      userId,
      (agentId ? 'Referring agent · ' : '') +
        kind[0].toUpperCase() +
        kind.slice(1) +
        ' · ' +
        ref.slice(-6) +
        ' · ' +
        status,
      session,
    )
    return { status }
  })
}

export function product(kind, b) {
  check(typeof b.active === 'boolean', 'Choose active status')
  const spec = { active: b.active, minimum: fixed(amount(b.minimum)) }
  if (kind === 'offerings') {
    const symbol = field(b.symbol, 'Symbol', 10).toUpperCase()
    check(
      /^[A-Z][A-Z0-9]{1,9}$/.test(symbol) && !symbols.includes(symbol),
      'Use a unique 2–10 character token symbol.',
    )
    return { ...spec, symbol, name: field(b.name, 'Name', 50), price: fixed(amount(b.price)) }
  }
  const apy = +amount(b.apy)
  check(apy <= 100 && symbols.includes(b.asset), 'Invalid APY or asset')
  return { ...spec, asset: b.asset, days: integer(b.days, 1, 3650), apy }
}
