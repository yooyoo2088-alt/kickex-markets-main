import { testFeed } from './exchange-fixture.js'
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { mkdir, mkdtemp, rm, readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import request from 'supertest'
import sharp from 'sharp'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { connect, seed } from '../lib/core.js'
import { createApp } from '../lib/app.js'

let repl, client, db, app, user, admin, other, conf, photo, account, code
const pw = 'SampleKey1186',
  pin = 'Withdraw2026'
const email = 'member@example.test'
const post = (agent, url, body) =>
  agent
    .post('/api/' + url)
    .set('X-KickEx', '1')
    .send(body)
const update = (url, body, method = 'put') =>
  admin[method]('/api/admin/' + url)
    .set('X-KickEx', '1')
    .send(body)
const submit = async (kind, body) => (await post(user, kind, body).expect(201)).body
const decide = (kind, row, action) => post(admin, 'admin/' + kind + '/' + row._id, { action })
const balance = async (asset) =>
  (await user.get('/api/balances').expect(200)).body.find((b) => b.asset === asset)
const deposit = (n) =>
  user
    .post('/api/deposits')
    .set('X-KickEx', '1')
    .field('amount', n)
    .field('asset', 'USDT')
    .attach('proof', photo, 'test.png')

before(async () => {
  process.env.MONGOMS_DOWNLOAD_DIR = path.resolve('.local/mongo')
  process.env.MONGOMS_DOWNLOAD_IGNORE_MISSING_HEADER = 'true'
  await mkdir('.local', { recursive: true })
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  conf = {
    admin: 'admin@example.test',
    adminPassword: pw + 'a',
    secret: randomBytes(32).toString('hex'),
    key: randomBytes(32),
    uri: repl.getUri('test'),
    dir: await mkdtemp('.local/files-'),
  }
  ;({ client, db } = await connect(conf))
  app = createApp(db, conf, testFeed())
  user = request.agent(app)
  admin = request.agent(app)
  other = request.agent(app)
  photo = await sharp({ create: { width: 32, height: 32, channels: 3, background: 'green' } })
    .png()
    .toBuffer()
})
after(async () => {
  await client?.close()
  await repl?.stop()
  if (conf?.dir) await rm(conf.dir, { recursive: true, force: true })
})
test('only the private demo permits ChatGPT framing and partitioned cookies', async () => {
  for (const [mode, embedded] of [
    [{ cloudPreview: true }, true],
    [{}, false],
    [{ production: true, cloudPreview: true }, false],
  ]) {
    const agent = request.agent(createApp(db, { ...conf, ...mode }))
    const page = await agent.get('/').expect(200)
    const policy = page.headers['content-security-policy']
    const cookie = (
      await post(agent, 'auth/login', {
        email: conf.admin,
        password: conf.adminPassword,
      }).expect(200)
    ).headers['set-cookie'][0]
    if (embedded) {
      assert.match(policy, /frame-ancestors 'self' https:\/\/chatgpt\.com /)
      assert.equal(page.headers['x-frame-options'], undefined)
      assert.match(cookie, /HttpOnly; Secure; Partitioned; SameSite=None/)
    } else {
      assert.match(policy, /frame-ancestors 'self';/)
      assert.equal(page.headers['x-frame-options'], 'SAMEORIGIN')
      assert.match(cookie, /SameSite=Strict/)
      assert.doesNotMatch(cookie, /Partitioned/)
    }
  }
})
test('health, seed data, reserved admin, authentication and role boundaries', async () => {
  assert.deepEqual((await user.get('/api/health')).body, { ok: true, db: 'connected' })
  assert.equal((await user.get('/api/markets')).body.markets.length, 17)
  assert.equal((await user.get('/api/products')).body.length, 5)
  assert.equal((await user.get('/api/offerings')).body.length, 0)
  await user.get('/admin.html').expect(302)
  await post(user, 'auth/register', { email: conf.admin, password: pw }).expect(409)
  const reg = await post(user, 'auth/register', { email, password: pw }).expect(201)
  account = reg.body.user
  code = reg.body.recoveryCode
  await user.get('/admin.html').expect(403)
  await user.get('/api/admin/users').expect(403)
  await post(admin, 'auth/login', { email: conf.admin, password: conf.adminPassword }).expect(200)
  await admin.get('/admin.html').expect(200)
  await update('users/' + account._id, { action: 'agent' }, 'patch').expect(200)
  await post(other, 'auth/register', {
    email: 'second@example.test',
    password: pw,
    inviteCode: account.inviteCode,
  }).expect(201)
  await user.post('/api/orders').send({}).expect(403)
})
test('admin payment settings persist but market prices cannot be overridden', async () => {
  const m = (await user.get('/api/markets')).body.markets[0]
  await update('markets/BTC', { ...m, price: 67000 }).expect(404)
  await db.collection('markets').updateOne({ _id: 'BTC' }, { $set: { price: 1 } })
  await update('settings/deposit', {
    asset: 'USDT',
    network: 'Demo',
    address: 'TEST12345',
    instructions: 'Sample only',
  }).expect(200)
  await seed(db, conf)
  assert.equal((await user.get('/api/markets')).body.markets[0].price, 66000)
  assert.equal((await user.get('/api/settings/deposit')).body.address, 'TEST12345')
})
test('reject non-images, encrypt proof and post precisely once for concurrent decisions', async () => {
  await user
    .post('/api/deposits')
    .set('X-KickEx', '1')
    .field('asset', 'USDT')
    .field('amount', 1)
    .attach('proof', Buffer.from('fake'), 'fake.png')
    .expect(400)
  const dep = (await deposit('5000.12345678').expect(201)).body
  const proof = (await admin.get('/api/admin/deposits')).body[0].proof
  assert.notDeepEqual(
    (await readFile(path.join(conf.dir, proof))).subarray(0, 2),
    Buffer.from([255, 216]),
  )
  await user
    .get('/api/files/' + proof)
    .expect(200)
    .expect('Content-Type', /jpeg/)
  await other.get('/api/files/' + proof).expect(404)
  await admin.get('/api/files/' + proof).expect(200)
  assert.equal((await balance('USDT')).total, '0')
  const results = await Promise.all([
    decide('deposits', dep, 'approve'),
    decide('deposits', dep, 'approve'),
  ])
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
  assert.equal((await balance('USDT')).total, '5000.12345678')
  const rejected = (await deposit('2')).body
  await decide('deposits', rejected, 'reject').expect(200)
  assert.equal((await user.get('/api/transactions')).body.length, 1)
})
test('approved owner address, bcrypt password, reservation race, approval and payment', async () => {
  await post(user, 'auth/withdrawal-password', { current: pw, password: pin }).expect(200)
  const addr = await submit('addresses', { asset: 'USDT', network: 'Demo', address: 'DEMO-ACCOUNT-01' })
  const b = { asset: 'USDT', amount: '4000', password: pin, addressId: addr._id }
  await post(user, 'withdrawals', b).expect(400)
  await decide('addresses', addr, 'approve').expect(200)
  await post(user, 'withdrawals', { ...b, password: 'bad' }).expect(400)
  await post(other, 'auth/withdrawal-password', { current: pw, password: pin }).expect(200)
  await post(other, 'withdrawals', b).expect(400)
  const race = await Promise.all([post(user, 'withdrawals', b), post(user, 'withdrawals', b)])
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 400])
  const row = race.find((r) => r.status === 201).body
  await decide('withdrawals', row, 'pay').expect(409)
  await decide('withdrawals', row, 'approve').expect(200)
  assert.equal((await balance('USDT')).reserved, '4000')
  await decide('withdrawals', row, 'pay').expect(200)
  assert.equal((await balance('USDT')).total, '1000.12345678')
  assert.equal((await balance('USDT')).reserved, '0')
})
test('spot order, collateral, loan and repayment are atomic and manual', async () => {
  const order = await submit('orders', { asset: 'BTC', amount: '0.01', side: 'buy' })
  assert.equal(order.priceSource, 'OKX')
  assert.equal(order.price, '66000')
  assert.equal(order.cost, '660')
  assert.ok(order.quotedAt)
  assert.equal((await balance('BTC')).total, '0')
  await decide('orders', order, 'fill').expect(200)
  assert.equal((await balance('BTC')).total, '0.01')
  await post(user, 'loans', { amount: '700', collateral: '0.01', collateralAsset: 'BTC' }).expect(400)
  const loan = await submit('loans', { amount: '250', collateral: '0.005', collateralAsset: 'BTC' })
  await decide('loans', loan, 'approve').expect(200)
  assert.equal((await balance('BTC')).total, '0.005')
  await decide('loans', loan, 'repay').expect(200)
  assert.equal((await balance('BTC')).total, '0.01')
  const sell = await submit('orders', { asset: 'BTC', amount: '0.01', side: 'sell' })
  await decide('orders', sell, 'fill').expect(200)
  assert.equal((await balance('USDT')).total, '1000.12345678')
})
test('contract expiry and server-side yield, losing and winning stakes', async () => {
  for (const action of ['won', 'lost']) {
    const bet = await submit('trades', {
      asset: 'BTC',
      amount: '100',
      side: 'up',
      minutes: 2,
      yield: 99,
    })
    assert.equal(bet.yield, 30)
    await decide('trades', bet, action).expect(400)
    await db.collection('trades').updateOne({ _id: bet._id }, { $set: { expiresAt: new Date(0) } })
    await decide('trades', bet, action).expect(200)
  }
  assert.equal((await balance('USDT')).total, '930.12345678')
})
test('staking, maturity, IEO creation, allocation and pause', async () => {
  const p = { asset: 'USDT', minimum: '1', days: 365, apy: '10', active: true }
  const product = (await post(admin, 'admin/products', p).expect(201)).body
  const stake = await submit('stakes', { productId: product._id, amount: '100' })
  await decide('stakes', stake, 'activate').expect(200)
  await decide('stakes', stake, 'settle').expect(400)
  await db.collection('stakes').updateOne({ _id: stake._id }, { $set: { maturesAt: new Date(0) } })
  await decide('stakes', stake, 'settle').expect(200)
  assert.equal((await balance('USDT')).total, '940.12345678')
  const offer = { symbol: 'TEST', name: 'Test token', minimum: '2', price: '0.25', active: true }
  const offering = (await post(admin, 'admin/offerings', offer).expect(201)).body
  const allocation = await submit('allocations', { offeringId: offering._id, amount: '20' })
  await decide('allocations', allocation, 'approve').expect(200)
  assert.equal((await balance('TEST')).total, '80')
  await update('offerings/' + offering._id, { ...offer, active: false }).expect(200)
  await post(user, 'allocations', { offeringId: offering._id, amount: '20' }).expect(400)
})
test('private KYC, cards, credit, MSB, ticket replies and notifications', async () => {
  await user
    .post('/api/kyc')
    .set('X-KickEx', '1')
    .field('firstName', 'Demo')
    .field('lastName', 'User')
    .field('idNumber', 'ABC')
    .field('country', 'Test')
    .attach('front', photo, 'a.png')
    .attach('back', photo, 'b.png')
    .expect(201)
  const identity = (await admin.get('/api/admin/users/' + account._id + '/kyc').expect(200)).body
  assert.equal(identity.idNumber, 'ABC')
  await other.get('/api/files/' + identity.front).expect(404)
  for (const [action, value] of [
    ['kyc', 'approved'],
    ['msb', true],
    ['credit', 780],
  ])
    await update('users/' + account._id, { action, value }, 'patch').expect(200)
  const me = (await user.get('/api/me')).body
  assert.equal(me.kycStatus, 'approved')
  assert.equal(me.msb, true)
  assert.equal(me.creditScore, 780)
  const card = await submit('cards', {
    bank: 'Test',
    number: '123456789',
    information: 'demo',
    name: 'Demo Card',
  })
  assert.equal((await user.get('/api/cards')).body[0].privateData, undefined)
  assert.equal((await admin.get('/api/admin/cards/' + card._id)).body.number, '123456789')
  await decide('cards', card, 'approve').expect(200)
  const ticket = await submit('tickets', { subject: 'Question', message: 'Message' })
  await post(admin, 'admin/tickets/' + ticket._id + '/reply', { reply: 'Answered' }).expect(200)
  assert.equal((await user.get('/api/tickets')).body[0].reply, 'Answered')
  await post(user, 'notifications/read', {}).expect(200)
  assert.equal((await user.get('/api/me')).body.unread, 0)
})
test('password rotation, single-use recovery, admin reset and logout', async () => {
  await post(user, 'auth/withdrawal-password', { current: pin, password: pin + '2' }).expect(200)
  await post(user, 'auth/password', { current: pw, password: pw + '2' }).expect(200)
  await update('users/' + account._id, { action: 'reset' }, 'patch').expect(200)
  await user.get('/api/me').expect(401)
  await post(user, 'auth/forgot', { email, code, password: pw }).expect(200)
  await post(user, 'auth/forgot', { email, code, password: pw }).expect(400)
  assert.equal((await user.get('/api/me')).body.hasWithdrawalPassword, false)
  await post(user, 'auth/logout', {}).expect(200)
  await user.get('/api/me').expect(401)
})

test('offline or stale exchange prices never fall back to MongoDB or a client price', async () => {
  const { createMarketFeed } = await import('../lib/market-feed.js')
  for (const upstream of [
    async () => {
      throw new Error('offline')
    },
    async () => [
      {
        instId: 'BTC-USDT',
        last: '50000',
        open24h: '49000',
        low24h: '48000',
        high24h: '51000',
        volCcy24h: '100',
        ts: Date.now() - 20000,
      },
    ],
  ]) {
    const offline = request.agent(createApp(db, conf, createMarketFeed(upstream)))
    const { body } = await offline.get('/api/markets').expect(200)
    assert.equal(body.markets.length, 17)
    assert.ok(body.markets.every((m) => m.price === null))
    await post(offline, 'auth/login', { email: conf.admin, password: conf.adminPassword }).expect(200)
    for (const kind of ['orders', 'trades', 'loans']) {
      await post(offline, kind, {
        asset: 'BTC',
        side: 'buy',
        amount: '1',
        collateral: '1',
        collateralAsset: 'BTC',
        price: '1',
      }).expect(503)
    }
  }
})
test('exchange endpoints preserve transport values and reject unsupported symbols and timeframes', async () => {
  const activity = (await user.get('/api/markets/BTC/activity').expect(200)).body
  assert.equal(activity.asks[0].price, 66001)
  assert.equal(activity.bids[0].price, 65999)
  assert.equal(activity.trades[0].amount, 0.01)
  const rows = (await user.get('/api/markets/BTC/candles?period=24H').expect(200)).body
  assert.equal(rows.at(-1).close, 66000)
  assert.ok(rows[0].time < rows[1].time)
  await user.get('/api/markets/XYZ/activity').expect(400)
  await user.get('/api/markets/XYZ/candles?period=1H').expect(400)
  await user.get('/api/markets/BTC/candles?period=invalid').expect(400)
})
test('serverless upload persists after reinitialization and remains private', async () => {
  const hosted = () => request.agent(createApp(db, { ...conf, databaseUploads: true }, testFeed()))
  const member = hosted()
  const profile = { email: 'sample-image@example.test', password: pw }
  await post(member, 'auth/register', profile).expect(201)
  await member
    .post('/api/kyc')
    .set('X-KickEx', '1')
    .field('firstName', 'Sample')
    .field('lastName', 'User')
    .field('country', 'Demo')
    .field('idNumber', '123')
    .attach('front', photo, 'front.png')
    .attach('back', photo, 'back.png')
    .expect(201)
  const { front, back } = (await member.get('/api/kyc')).body
  const fresh = hosted()
  await post(fresh, 'auth/login', profile).expect(200)
  for (const file of [front, back]) {
    await fresh
      .get('/api/files/' + file)
      .expect(200)
      .expect('Content-Type', /jpeg/)
    await hosted()
      .get('/api/files/' + file)
      .expect(401)
    const row = await db.collection('privateImages').findOne({ _id: file })
    assert.notEqual(row.bytes.buffer.subarray(0, 2).toString('hex'), 'ffd8')
  }
})
