import express from 'express'
import { agent, referrals, managed, checkDelegation } from './agent.js'
import { createMarketFeed } from './market-feed.js'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import jwt from 'jsonwebtoken'
import { rateLimit } from 'express-rate-limit'
import multer from 'multer'
import sharp from 'sharp'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { mkdir, writeFile, readFile, unlink } from 'node:fs/promises'
import {
  check,
  amount,
  fixed,
  field,
  integer,
  id,
  digest,
  userRecord,
  hash,
  matches,
  seal,
  unseal,
  lists,
  symbols,
  markets,
  terms,
} from './core.js'
import { notify, decide, createRequest, balances, product, actions, atomic } from './finance.js'
const root = path.resolve(import.meta.dirname, '..')
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 2, fileSize: 2 * 1024 * 1024, fields: 8, fieldSize: 2048 },
})
const recovery = () => randomBytes(18).toString('hex')
function emailOf(b) {
  const email = field(b.email, 'Email', 254).toLowerCase()
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Enter a valid email')
  return email
}
function publicUser(u, conf) {
  const { _id, email, uid, inviteCode, agent, creditScore, kycStatus, msb, createdAt } = u
  return {
    _id,
    email,
    uid,
    inviteCode,
    agent,
    referred: !!u.invitedBy,
    agentAccess: u.agentAccess === true,
    creditScore,
    kycStatus,
    msb,
    createdAt,
    hasWithdrawalPassword: !!u.withdrawalHash,
    admin: !!u.provisioned && email === conf.admin,
  }
}
const limit = (max) =>
  rateLimit({
    windowMs: 15 * 60000,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again later.' },
  })

export function createApp(database, conf, feed = createMarketFeed()) {
  const app = express(),
    api = express.Router()
  // A cold serverless instance can serve public data while Atlas is unreachable.
  // Only requests requiring storage wait for the shared connection attempt.
  let db, users, images, connecting
  async function requireDatabase(req, res, next) {
    if (!db) {
      connecting ??= Promise.resolve()
        .then(() => (typeof database === 'function' ? database() : database))
        .then((connection) => {
          users = connection.collection('users')
          images = connection.collection('privateImages')
          db = connection
        })
        .catch((error) => {
          connecting = undefined
          console.error('KickEx initialization failed', error.name, error.code || '')
        })
      await connecting
    }
    if (!db)
      return res.status(503).set('Cache-Control', 'no-store').json({
        ok: false,
        db: 'unavailable',
        error: 'Account services are temporarily unavailable. Please try again shortly.',
      })
    next()
  }
  app.disable('x-powered-by')
  const embedded = conf.cloudPreview === true && !conf.production
  const frameAncestors = ["'self'"]
  if (embedded) {
    frameAncestors.push(
      'https://chatgpt.com',
      'https://*.chatgpt.com',
      'https://chat.openai.com',
      'https://chatgpt.site',
      'https://*.chatgpt.site',
      'app:',
      'codex:',
    )
  }
  if (conf.production) app.set('trust proxy', 1)
  app.use(
    helmet({
      xFrameOptions: embedded ? false : { action: 'sameorigin' },
      contentSecurityPolicy: {
        directives: {
          'default-src': ["'self'"],
          'frame-ancestors': frameAncestors,
          'img-src': ["'self'", 'blob:', 'data:'],
          'upgrade-insecure-requests': conf.production ? [] : null,
        },
      },
      strictTransportSecurity: conf.production ? undefined : false,
    }),
  )
  app.use(cors({ origin: true }), express.json({ limit: '32kb' }), cookieParser())
  // Isolate an embedded preview's login by top-level site, including when third-party cookies are blocked.
  const cookie = {
    httpOnly: true,
    path: '/',
    sameSite: embedded ? 'none' : 'strict',
    secure: embedded || conf.production,
    partitioned: embedded,
  }
  const session = (res, u) => {
    const token = jwt.sign({ sub: u._id, v: u.version }, conf.secret, {
      algorithm: 'HS256',
      expiresIn: '12h',
    })
    res.cookie('kickex', token, { ...cookie, maxAge: 43200000 })
    return publicUser(u, conf)
  }
  const auth = async (req, res, next) => {
    const token = req.get('authorization')?.replace(/^Bearer /, '') || req.cookies.kickex
    let claims
    try {
      claims = jwt.verify(token, conf.secret, { algorithms: ['HS256'] })
    } catch {}
    if (claims) req.user = await users.findOne({ _id: claims.sub, version: claims.v })
    if (!req.user && req.path === '/session') return res.json(null)
    if (!req.user && req.path === '/agent.html') return res.redirect('/index.html#login/agent')
    if (!req.user && req.path === '/admin.html') return res.redirect('/#login/admin')
    check(req.user, 'Sign in to continue', 401)
    next()
  }
  function admin(req, res, next) {
    check(publicUser(req.user, conf).admin, 'Administrator only', 403)
    next()
  }
  app.get('/admin.html', requireDatabase, auth, admin, (req, res) =>
    res.set('Cache-Control', 'no-store').sendFile(path.join(root, 'lib/admin.html')),
  )
  app.get('/agent.html', requireDatabase, auth, agent, (req, res) =>
    res.set('Cache-Control', 'no-store').sendFile(path.join(root, 'lib/admin.html')),
  )
  app.use(express.static(path.join(root, 'public')))
  for (const [url, file] of Object.entries({
    '/vendor/inter.woff2': '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
    '/vendor/charts.js': 'lightweight-charts/dist/lightweight-charts.standalone.production.js',
    '/vendor/icons.svg': 'lucide-static/sprite.svg',
  }))
    app.get(url, (req, res) => res.sendFile(path.join(root, 'node_modules', file)))
  app.use('/coins', express.static(path.join(root, 'node_modules/cryptocurrency-icons/svg/color')))
  app.use('/api', api)
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (!['GET', 'HEAD'].includes(req.method))
      check(req.get('X-KickEx') === '1', 'Missing request header', 403)
    next()
  })
  api.get('/markets', async (req, res) => res.json({ ...(await feed.list()), terms }))
  const catalog = markets.map(([asset, name], rank) => ({ _id: asset, asset, name, rank }))
  api.get('/markets/catalog', (req, res) => res.json({ markets: catalog }))
  api.get('/markets/trends', async (req, res) => res.json(await feed.trends()))
  api.get('/markets/:asset/candles', async (req, res) =>
    res.json(await feed.candles(req.params.asset, req.query.period)),
  )
  api.get('/markets/:asset/activity', async (req, res) =>
    res.json(await feed.activity(req.params.asset)),
  )
  api.get('/session', (req, res, next) => {
    if (!req.get('authorization') && !req.cookies.kickex) return res.json(null)
    next()
  })
  api.use(requireDatabase)
  api.get('/health', async (req, res) => {
    try {
      await db.command({ ping: 1 }, { timeoutMS: 3000 })
      res.json({ ok: true, db: 'connected' })
    } catch {
      res.status(503).json({ ok: false, db: 'disconnected' })
    }
  })
  for (const kind of ['products', 'offerings'])
    api.get('/' + kind, async (req, res) =>
      res.json(await db.collection(kind).find({ active: true }).toArray()),
    )
  const logins = limit(35)
  api.post('/auth/register', logins, async (req, res) => {
    const email = emailOf(req.body)
    check(email !== conf.admin, 'Email unavailable', 409)
    const code = recovery(),
      u = userRecord(email, await hash(req.body.password))
    if (req.body.inviteCode) {
      const inviter = await users.findOne({
        inviteCode: field(req.body.inviteCode, 'Invite code').toUpperCase(),
        agent: true,
      })
      check(inviter, 'Invalid agent invite code')
      u.invitedBy = inviter._id
      u.agentAccess = req.body.agentAccess === 'allow'
    }
    u.recoveryHash = digest(code)
    await users.insertOne(u)
    res.status(201).json({ user: session(res, u), recoveryCode: code })
  })
  api.post('/auth/login', logins, async (req, res) => {
    const u = await users.findOne({ email: emailOf(req.body) })
    check(u && (await matches(req.body.password, u.passwordHash)), 'Email or password incorrect.', 401)
    res.json({ user: session(res, u) })
  })
  api.post('/auth/forgot', logins, async (req, res) => {
    const code = recovery(),
      email = emailOf(req.body),
      recoveryHash = digest(field(req.body.code, 'Recovery code'))
    const u = await users.findOneAndUpdate(
      { email, recoveryHash, provisioned: { $ne: true } },
      {
        $set: { passwordHash: await hash(req.body.password), recoveryHash: digest(code) },
        $inc: { version: 1 },
      },
      { returnDocument: 'after' },
    )
    check(u, 'Email or recovery code incorrect.')
    res.json({ user: session(res, u), recoveryCode: code })
  })
  const profile = async (req, res) =>
    res.json({
      ...publicUser(req.user, conf),
      unread: await db.collection('notifications').countDocuments({ userId: req.user._id, read: false }),
    })
  api.get('/session', auth, profile)
  api.use(auth, limit(600))
  api.get('/me', profile)
  api.post('/me/agent-access', async (req, res) => {
    const enabled = req.body.enabled
    check(req.user.invitedBy && typeof enabled === 'boolean', 'Invalid referral setting')
    if (enabled)
      check(await users.findOne({ _id: req.user.invitedBy, agent: true }), 'Agent is unavailable.', 409)
    await users.updateOne({ _id: req.user._id }, { $set: { agentAccess: enabled } })
    res.json({ enabled })
  })
  api.post('/auth/logout', async (req, res) => {
    await users.updateOne({ _id: req.user._id }, { $inc: { version: 1 } })
    res.clearCookie('kickex', cookie).json({ ok: true })
  })
  api.post('/auth/password', logins, async (req, res) => {
    check(await matches(req.body.current, req.user.passwordHash), 'Current password incorrect.')
    const u = await users.findOneAndUpdate(
      { _id: req.user._id, version: req.user.version },
      { $set: { passwordHash: await hash(req.body.password) }, $inc: { version: 1 } },
      { returnDocument: 'after' },
    )
    check(u, 'Sign in again', 401)
    res.json({ user: session(res, u) })
  })
  api.post('/auth/withdrawal-password', logins, async (req, res) => {
    const u = req.user
    check(
      await matches(req.body.current, u.withdrawalHash || u.passwordHash),
      'Current password incorrect.',
    )
    check(
      !(await matches(req.body.password, u.passwordHash)),
      'Choose a password different from your sign-in password.',
    )
    const result = await users.updateOne(
      { _id: u._id, version: u.version, withdrawalHash: u.withdrawalHash || null },
      { $set: { withdrawalHash: await hash(req.body.password) } },
    )
    check(result.matchedCount, 'Please reload', 409)
    res.json({ ok: true })
  })
  api.get('/balances', async (req, res) =>
    res.json(await db.client.withSession({ snapshot: true }, (s) => balances(db, req.user._id, s))),
  )
  const rows = (kind, filter) =>
    db
      .collection(kind)
      .find(filter, { projection: { privateData: 0 } })
      .sort({ createdAt: -1 })
      .toArray()
  for (const kind of lists)
    api.get('/' + kind, async (req, res) => res.json(await rows(kind, { userId: req.user._id })))
  api.post('/notifications/read', async (req, res) => {
    await db.collection('notifications').updateMany({ userId: req.user._id }, { $set: { read: true } })
    res.json({ ok: true })
  })
  for (const kind of ['orders', 'trades', 'stakes', 'allocations', 'loans', 'withdrawals']) {
    api.post(
      '/' + kind,
      kind === 'withdrawals' ? logins : (req, res, next) => next(),
      async (req, res) => res.status(201).json(await createRequest(db, req.user, kind, req.body, feed)),
    )
  }
  async function submit(req, res, kind, values) {
    const row = { _id: id(), userId: req.user._id, status: 'pending', createdAt: new Date(), ...values }
    await db.collection(kind).insertOne(row)
    res.status(201).json({ _id: row._id, status: row.status })
  }
  api.post('/addresses', async (req, res) => {
    const { asset, address, network } = req.body
    check(
      symbols.includes(asset) && typeof address === 'string' && /^[a-zA-Z0-9:._-]{6,150}$/.test(address),
      'Enter a valid asset and address',
    )
    await submit(req, res, 'addresses', { asset, address, network: field(network, 'Network', 40) })
  })
  api.post('/tickets', async (req, res) =>
    submit(req, res, 'tickets', {
      subject: field(req.body.subject, 'Subject', 90),
      message: field(req.body.message, 'Message', 2000),
    }),
  )
  const hide = (data) => seal(conf.key, JSON.stringify(data)).toString('base64')
  const reveal = (row) =>
    row.privateData
      ? JSON.parse(unseal(conf.key, Buffer.from(row.privateData, 'base64')).toString())
      : {}
  api.post('/cards', async (req, res) => {
    const b = req.body,
      number = field(b.number, 'Bank Card Number', 24).replace(/[ -]/g, '')
    check(/^\d{8,19}$/.test(number), 'Please Enter Bank Card Number')
    await submit(req, res, 'cards', {
      bank: field(b.bank, 'Bank Name', 80),
      last4: number.slice(-4),
      privateData: hide({
        number,
        information: field(b.information, 'Bank Card Information', 250),
        name: field(b.name, 'Name', 100),
      }),
    })
  })
  api.get('/settings/deposit', async (req, res) =>
    res.json(await db.collection('settings').findOne({ _id: 'deposit' })),
  )
  // Small encrypted image documents stay below both MongoDB and serverless size limits.
  const removeImage = (file) =>
    conf.databaseUploads ? images.deleteOne({ _id: file }) : unlink(path.join(conf.dir, file))
  async function loadImage(file) {
    if (!conf.databaseUploads) return readFile(path.join(conf.dir, file))
    const row = await images.findOne({ _id: file })
    check(row, 'Image unavailable', 404)
    return Buffer.from(row.bytes.buffer)
  }
  async function uploadFiles(req, names, save) {
    const files = []
    if (!conf.databaseUploads) await mkdir(conf.dir, { recursive: true, mode: 0o700 })
    try {
      for (const name of names) {
        const f = req.files?.[name]?.[0]
        check(f, 'Please upload ' + name)
        const img = sharp(f.buffer, { limitInputPixels: 20000000, failOn: 'warning' })
        const meta = await img.metadata().catch(() => null)
        check(
          ['jpeg', 'png', 'webp'].includes(meta?.format),
          'Upload a JPEG, PNG or WebP up to 20 megapixels.',
        )
        const bytes = await img
          .rotate()
          .resize({ width: 2200, height: 2200, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 88 })
          .toBuffer()
          .catch(() => null)
        check(bytes, 'Unreadable image')
        const file = id()
        check(bytes.length <= 4000000, 'Choose a smaller photo')
        if (conf.databaseUploads)
          await images.insertOne({ _id: file, bytes: seal(conf.key, bytes), createdAt: new Date() })
        else
          await writeFile(path.join(conf.dir, file), seal(conf.key, bytes), { mode: 0o600, flag: 'wx' })
        files.push(file)
      }
      return await save(...files)
    } catch (e) {
      await Promise.allSettled(files.map(removeImage))
      throw e
    }
  }
  api.post('/deposits', limit(30), upload.fields([{ name: 'proof', maxCount: 1 }]), async (req, res) => {
    const n = fixed(amount(req.body.amount)),
      settings = await db.collection('settings').findOne({ _id: 'deposit' })
    check(req.body.asset === settings.asset, 'Payment asset changed. Reload deposit details.')
    await uploadFiles(req, ['proof'], (proof) =>
      submit(req, res, 'deposits', {
        asset: settings.asset,
        network: settings.network,
        address: settings.address,
        amount: n,
        proof,
      }),
    )
  })
  api.post(
    '/kyc',
    limit(10),
    upload.fields([
      { name: 'front', maxCount: 1 },
      { name: 'back', maxCount: 1 },
    ]),
    async (req, res) => {
      const b = req.body
      const privateData = hide({
        firstName: field(b.firstName, 'First Name', 80),
        lastName: field(b.lastName, 'Last Name', 80),
        idNumber: field(b.idNumber, 'ID Number', 80),
        country: field(b.country, 'Country', 80),
      })
      await uploadFiles(req, ['front', 'back'], async (front, back) => {
        const r = await users.updateOne(
          { _id: req.user._id, kycStatus: { $in: ['unverified', 'rejected'] } },
          { $set: { kycStatus: 'pending', privateData, front, back } },
        )
        check(r.matchedCount, 'Verification already submitted', 409)
        for (const old of [req.user.front, req.user.back].filter(Boolean))
          await removeImage(old).catch(() => {})
        res.status(201).json({ status: 'pending' })
      })
    },
  )
  api.get('/kyc', (req, res) =>
    res.json({ status: req.user.kycStatus, front: req.user.front, back: req.user.back }),
  )
  // Do not mount the encrypted upload directory as an unrestricted static path.
  api.get('/files/:id', async (req, res) => {
    const file = req.params.id
    check(/^[a-f0-9]{24}$/.test(file), 'Image unavailable', 404)
    const owner =
      (await users.findOne({ $or: [{ front: file }, { back: file }] }, { projection: { _id: 1 } }))
        ?._id ||
      (await db.collection('deposits').findOne({ proof: file }, { projection: { userId: 1 } }))?.userId
    check(
      owner &&
        (owner === req.user._id ||
          publicUser(req.user, conf).admin ||
          (req.user.agent === true && (await users.findOne({ _id: owner, ...managed(req.user._id) })))),
      'Image unavailable',
      404,
    )
    res.type('jpeg').send(unseal(conf.key, await loadImage(file)))
  })
  const panel = express.Router()
  api.use('/admin', admin, panel)
  api.use('/agent', agent, panel)
  // Global settings, role changes and product definitions stay with the owner.
  const scope = (req) => (req.agentId ? managed(req.agentId) : {})
  async function queueFilter(req) {
    if (!req.agentId) return {}
    const ids = await users.distinct('_id', scope(req))
    return { userId: { $in: ids } }
  }
  panel.get('/users', async (req, res) => {
    const all = await users
      .find(req.agentId ? referrals(req.agentId) : {})
      .sort({ createdAt: -1 })
      .toArray()
    res.json(
      all.map((u) => {
        if (req.agentId && !u.agentAccess) return { uid: u.uid, agentAccess: false }
        const person = { ...publicUser(u, conf), front: u.front, back: u.back }
        if (!req.agentId) person.invitedBy = u.invitedBy
        else delete person.inviteCode
        return person
      }),
    )
  })
  panel.get('/users/:id/kyc', async (req, res) => {
    const u = await users.findOne({ _id: req.params.id, ...scope(req) })
    check(u?.front, 'Verification unavailable', 404)
    res.json({ ...reveal(u), front: u.front, back: u.back })
  })
  panel.get('/cards/:id', async (req, res) => {
    const row = await db.collection('cards').findOne({ _id: req.params.id, ...(await queueFilter(req)) })
    check(row, 'Card unavailable', 404)
    res.json(reveal(row))
  })
  panel.patch('/users/:id', async (req, res) => {
    const b = req.body
    if (req.agentId) {
      check(['kyc', 'credit', 'msb', 'reset'].includes(b.action), 'Administrator only', 403)
      check(await users.findOne({ _id: req.params.id, ...scope(req) }), 'Record unavailable', 404)
    }
    await atomic(db, req.params.id, async (s, u) => {
      await checkDelegation(db, s, req.agentId, u, 'account.' + b.action, u._id)
      const change = {}
      switch (b.action) {
        case 'kyc':
          check(
            u.kycStatus === 'pending' && ['approved', 'rejected'].includes(b.value),
            'Invalid verification decision',
          )
          change.kycStatus = b.value
          break
        case 'credit':
          change.creditScore = integer(b.value, 0, 1000)
          break
        case 'msb':
          check(typeof b.value === 'boolean', 'Invalid flag')
          change.msb = b.value
          break
        case 'agent':
          check(
            !u.provisioned && (b.value === undefined || typeof b.value === 'boolean'),
            'Invalid agent change',
          )
          change.agent = b.value ?? true
          break
        case 'reset':
          change.withdrawalHash = null
          change.version = u.version + 1
          break
        default:
          check(false, 'Unknown account action')
      }
      await users.updateOne({ _id: u._id }, { $set: change }, { session: s })
      await notify(
        db,
        u._id,
        (req.agentId ? 'Referring agent · ' : '') +
          {
            kyc: 'Identity verification ' + b.value,
            credit: 'Credit score updated to ' + b.value,
            msb: 'MSB status updated',
            agent: change.agent
              ? 'Agent access enabled. Open Profile → Agent panel.'
              : 'Agent access removed.',
            reset: 'Withdrawal password reset. Set a new one before withdrawing.',
          }[b.action],
        s,
      )
    })
    res.json({ ok: true })
  })
  panel.put('/settings/deposit', admin, async (req, res) => {
    const b = req.body
    check(symbols.includes(b.asset), 'Invalid asset')
    const data = {
      asset: b.asset,
      address: field(b.address, 'Payment details', 300),
      network: field(b.network, 'Network', 80),
      instructions: field(b.instructions, 'Instructions', 1000),
    }
    await db.collection('settings').updateOne({ _id: 'deposit' }, { $set: data })
    res.json(data)
  })
  for (const kind of ['products', 'offerings']) {
    panel.get('/' + kind, admin, async (req, res) => res.json(await rows(kind, {})))
    panel.post('/' + kind, admin, async (req, res) => {
      const row = { _id: id(), ...product(kind, req.body), createdAt: new Date() }
      await db.collection(kind).insertOne(row)
      res.status(201).json(row)
    })
    panel.put('/' + kind + '/:id', admin, async (req, res) => {
      const data = product(kind, req.body)
      const result = await db
        .collection(kind)
        .updateOne(
          { _id: req.params.id, ...(kind === 'offerings' ? { symbol: data.symbol } : {}) },
          { $set: data },
        )
      check(result.matchedCount, 'Product missing or symbol changed.')
      res.json(data)
    })
  }
  panel.get('/activity', admin, async (req, res) =>
    res.json(await db.collection('agentActivity').find().sort({ createdAt: -1 }).limit(100).toArray()),
  )
  panel.post('/tickets/:id/reply', async (req, res) => {
    const reply = field(req.body.reply, 'Reply', 2000)
    const tickets = db.collection('tickets')
    const t = await tickets.findOne({ _id: req.params.id, ...(await queueFilter(req)) })
    check(t, 'Ticket unavailable', 404)
    await atomic(db, t.userId, async (session, member) => {
      await checkDelegation(db, session, req.agentId, member, 'tickets.reply', t._id)
      const filter = { _id: t._id, userId: member._id }
      if (req.agentId) filter.status = 'pending'
      const repliedBy = req.agentId ? 'Referring agent' : 'Support'
      const result = await tickets.updateOne(
        filter,
        { $set: { reply, repliedBy, status: 'answered', updatedAt: new Date() } },
        { session },
      )
      check(result.matchedCount, 'Ticket already answered.', 409)
      await notify(
        db,
        member._id,
        repliedBy + ' replied to “' + t.subject + '”. See Help Center.',
        session,
      )
    })
    res.json({ ok: true })
  })
  for (const kind of Object.keys(actions)) {
    panel.post('/' + kind + '/:id', async (req, res) =>
      res.json(await decide(db, req.user, kind, req.params.id, req.body.action, req.agentId)),
    )
  }
  for (const kind of [...Object.keys(actions), 'tickets', 'transactions'])
    panel.get('/' + kind, async (req, res) => {
      const records = await rows(kind, await queueFilter(req))
      if (req.agentId) for (const row of records) delete row.adminId
      res.json(records)
    })
  app.use((req, res) => res.status(404).json({ error: 'Page unavailable' }))
  app.use((e, req, res, next) => {
    if (['MongoServerSelectionError', 'MongoNetworkError', 'MongoNetworkTimeoutError'].includes(e.name))
      return res.status(503).json({ error: 'Account services are temporarily unavailable.' })
    if (e.code === 11000) return res.status(409).json({ error: 'Record already exists.' })
    if (e instanceof multer.MulterError)
      return res.status(400).json({ error: 'Use the required images, up to 2 MB each.' })
    if (e.status && (e.status < 500 || (e.status === 503 && e.expose)))
      return res.status(e.status).json({ error: e.expose ? e.message : 'Invalid request' })
    if (e instanceof TypeError && !req.body && req.method === 'POST')
      return res.status(400).json({ error: 'Request body required' })
    console.error(e.name, e.code || 'Internal error')
    res.status(500).json({ error: 'Unable to process request.' })
  })
  return app
}
