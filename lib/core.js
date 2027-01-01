import { randomBytes, randomInt, createHash, createCipheriv, createDecipheriv } from 'node:crypto'
import { MongoClient } from 'mongodb'
import bcrypt from 'bcryptjs'
import Decimal from 'decimal.js'
import 'dotenv/config'

Decimal.set({ precision: 40 })
export const id = () => randomBytes(12).toString('hex')
export const digest = (value) => createHash('sha256').update(value).digest('hex')
export function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status, expose: true })
}
export function field(value, label, max = 150) {
  check(
    typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max,
    'Please Enter ' + label + ' (up to ' + max + ' characters)',
  )
  return value.trim()
}
export function password(p) {
  check(
    typeof p === 'string' && p.length >= 8 && Buffer.byteLength(p) <= 72,
    'Use at least 8 characters and at most 72 bytes.',
  )
  return p
}
export const hash = (value) => bcrypt.hash(password(value), 12)
export const matches = async (p, h) =>
  Boolean(h && typeof p === 'string' && Buffer.byteLength(p) <= 72 && (await bcrypt.compare(p, h)))
export function amount(value) {
  check(
    ['number', 'string'].includes(typeof value) &&
      /^\d{1,12}(\.\d{1,8})?$/.test(String(value)) &&
      Number(value) > 0,
    'Enter a positive amount with up to 8 decimal places.',
  )
  return new Decimal(value)
}
export const fixed = (n) => new Decimal(n).toDecimalPlaces(8, Decimal.ROUND_DOWN).toFixed()
export function integer(x, min, max) {
  check(
    ['string', 'number'].includes(typeof x) &&
      x !== '' &&
      Number.isInteger(+x) &&
      +x >= min &&
      +x <= max,
    'Expected a whole number from ' + min + ' to ' + max,
  )
  return +x
}
export function seal(key, data) {
  const iv = randomBytes(12),
    c = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(data), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body])
}
export function unseal(key, data) {
  const c = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
  c.setAuthTag(data.subarray(12, 28))
  return Buffer.concat([c.update(data.subarray(28)), c.final()])
}
export function config() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, JWT_SECRET, DATA_KEY, MONGODB_URI, UPLOAD_DIR } = process.env
  check(
    ADMIN_EMAIL?.includes('@') && ADMIN_PASSWORD?.length >= 12,
    'Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters).',
  )
  check(
    MONGODB_URI &&
      JWT_SECRET?.length >= 32 &&
      /^[0-9a-f]{64}$/i.test(DATA_KEY) &&
      DATA_KEY !== JWT_SECRET,
    'Set MONGODB_URI, JWT_SECRET (32+ characters) and a separate DATA_KEY (64 hex characters).',
  )
  return {
    uri: MONGODB_URI,
    secret: JWT_SECRET,
    key: Buffer.from(DATA_KEY, 'hex'),
    admin: ADMIN_EMAIL.trim().toLowerCase(),
    adminPassword: password(ADMIN_PASSWORD),
    dir: UPLOAD_DIR || 'uploads',
    production: process.env.NODE_ENV === 'production',
  }
}
export async function connect(conf) {
  const client = await new MongoClient(conf.uri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 8,
    maxIdleTimeMS: 60000,
  }).connect()
  const db = client.db()
  try {
    const info = await db.admin().command({ hello: 1 })
    check(
      info.setName || info.msg === 'isdbgrid',
      'MongoDB must support transactions. Use a replica set or Atlas.',
    )
    await seed(db, conf)
    return { client, db }
  } catch (e) {
    await client.close()
    throw e
  }
}
export const markets = [
  ['BTC', 'Bitcoin'],
  ['ETH', 'Ethereum'],
  ['BCH', 'Bitcoin Cash'],
  ['SOL', 'Solana'],
  ['BNB', 'BNB'],
  ['XRP', 'XRP'],
  ['DOGE', 'Dogecoin'],
  ['ADA', 'Cardano'],
  ['AVAX', 'Avalanche'],
  ['DOT', 'Polkadot'],
  ['LINK', 'Chainlink'],
  ['LTC', 'Litecoin'],
  ['TRX', 'TRON'],
  ['ATOM', 'Cosmos'],
  ['UNI', 'Uniswap'],
  ['XLM', 'Stellar'],
  ['ETC', 'Ethereum Classic'],
]
export const symbols = ['USDT', ...markets.map((m) => m[0])]
export const terms = { 1: 20, 2: 30, 3: 40, 5: 50, 6: 70 }
export const lists = [
  'deposits',
  'withdrawals',
  'addresses',
  'cards',
  'trades',
  'orders',
  'stakes',
  'loans',
  'allocations',
  'tickets',
  'notifications',
  'holds',
  'transactions',
]
export function userRecord(email, passwordHash) {
  return {
    _id: id(),
    email,
    passwordHash,
    uid: String(randomInt(10000000, 100000000)),
    inviteCode: randomBytes(5).toString('hex').toUpperCase(),
    creditScore: 100,
    msb: false,
    agent: false,
    kycStatus: 'unverified',
    createdAt: new Date(),
    version: 0,
  }
}
export async function seed(db, conf) {
  const users = db.collection('users')
  for (const k of ['email', 'uid', 'inviteCode']) await users.createIndex({ [k]: 1 }, { unique: true })
  await users.createIndex({ invitedBy: 1, createdAt: -1 })
  await db.collection('agentActivity').createIndex({ createdAt: -1 })
  for (const k of lists) await db.collection(k).createIndex({ userId: 1, createdAt: -1 })
  await db.collection('transactions').createIndex({ ref: 1, type: 1, asset: 1 }, { unique: true })
  await db
    .collection('addresses')
    .createIndex(
      { userId: 1, asset: 1, address: 1 },
      { unique: true, partialFilterExpression: { status: { $in: ['pending', 'approved'] } } },
    )
  const put = (name, _id, doc) =>
    db.collection(name).updateOne({ _id }, { $setOnInsert: doc }, { upsert: true })
  for (const [rank, [asset, name]] of markets.entries())
    await put('markets', asset, { asset, name, rank })
  for (const [asset, minimum, days, apy] of [
    ['USDT', '100', 7, 4.8],
    ['USDT', '500', 30, 7.5],
    ['BTC', '0.001', 60, 4.2],
    ['ETH', '0.05', 90, 6.8],
    ['SOL', '1', 120, 9.2],
  ])
    await put('products', asset + days, { asset, minimum, days, apy, active: true })
  await put('settings', 'deposit', {
    asset: 'USDT',
    network: 'KickEx test network',
    address: 'KICKEX-DEMO-USDT-001',
    instructions: 'Simulation only. Use a sample receipt. Never transfer real funds.',
  })
  await db.collection('offerings').createIndex({ symbol: 1 }, { unique: true })
  let admin = await users.findOne({ email: conf.admin })
  if (!admin) {
    const account = { ...userRecord(conf.admin, await hash(conf.adminPassword)), provisioned: true }
    try {
      await users.insertOne(account)
      admin = account
    } catch (e) {
      if (e.code !== 11000) throw e
      admin = await users.findOne({ email: conf.admin })
    }
  }
  check(admin?.provisioned, 'ADMIN_EMAIL belongs to a registered user. Choose a new email.')
}
