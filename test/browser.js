import { testFeed } from './exchange-fixture.js'
import { chromium } from 'playwright-core'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import assert from 'node:assert/strict'
import { connect } from '../lib/core.js'
import { createApp } from '../lib/app.js'

await mkdir('.local', { recursive: true })
process.env.MONGOMS_DOWNLOAD_DIR = path.resolve('.local/mongo')
process.env.MONGOMS_DOWNLOAD_IGNORE_MISSING_HEADER = 'true'
const repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
const conf = {
  admin: 'admin@example.test',
  adminPassword: 'BrowserTest0123',
  uri: repl.getUri('browser'),
  dir: await mkdtemp('.local/ui-'),
  secret: randomBytes(32).toString('hex'),
  key: randomBytes(32),
}
const { db, client } = await connect(conf)
const server = createApp(db, conf, testFeed()).listen(0, '127.0.0.1')
await new Promise((resolve) => server.once('listening', resolve))
const url = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
try {
  // Some preview hosts block storage even for scripts served by the embedded app.
  const restricted = await browser.newPage()
  await restricted.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage blocked', 'SecurityError')
      },
    })
  })
  await restricted.goto(url)
  await restricted.waitForSelector('.hero canvas', { timeout: 6500 })
  assert.equal(await restricted.locator('#market-rows tr').count(), 17)
  await restricted.locator('.star').first().click()
  await restricted.locator('[data-filter=Favorites]').click()
  assert.equal(await restricted.locator('#market-rows tr').count(), 1)
  await restricted.close()
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  const admin = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const issues = []
  for (const p of [admin, page]) {
    p.setDefaultTimeout(6500)
    p.on('pageerror', (err) => {
      console.log(err)
      issues.push(err.message)
    })
    p.on('console', (msg) => {
      if (msg.type() === 'error') issues.push(msg.text().slice(0, 400))
    })
  }
  const capture = async (p, name) => {
    await p.waitForTimeout(180)
    await p.screenshot({ path: '.local/' + name + '.png' })
  }
  const check = async (p, label) => {
    await p.waitForTimeout(160)
    const width = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    if (width[0] > width[1] + 1) {
      console.log(
        await p.evaluate(() => [
          document.documentElement.lang,
          ...Array.from(document.querySelectorAll('*'))
            .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
            .slice(0, 6)
            .map((el) => el.tagName + ':' + el.className),
        ]),
      )
      issues.push(label + ' overflows ' + width)
    }
    if (await p.getByText('Unable to load this page').count()) issues.push(label + ' error')
  }
  const go = async (hash, selector, p = page) => {
    await p.goto(url + '/#' + hash)
    await p.waitForSelector(selector)
    await check(p, hash)
  }
  const click = (selector, p = page) => p.locator(selector).first().click()
  const fill = async (o, p = page) => {
    for (const [k, v] of Object.entries(o))
      await p
        .locator('[name="' + k + '"]')
        .first()
        .fill(v)
  }
  await go('home', '.hero canvas')
  await capture(page, 'desktop')
  assert.equal(await page.locator('#market-rows tr').count(), 17)
  await click('.pairpick')
  await click('[data-pair=ETH]')
  await click('[data-period="7D"]')
  await click('.star')
  await click('[data-filter=Favorites]')
  assert.equal(await page.locator('#market-rows tr').count(), 1)
  await click('[data-filter=All]')
  await page.fill('#search', 'BCH')
  assert.equal(await page.locator('#market-rows tr').count(), 1)
  await click('.tradebtn')
  await page.waitForSelector('.book')
  await capture(page, 'trade')
  await go('register', '[name=inviteCode]')
  await fill({ email: 'browser@example.test', password: 'Member01234' })
  await click('button[type=submit]')
  await click('#saved')
  await page.waitForSelector('.hero')
  await click('.avatar')
  await click('[href="#cards"]')
  await click('button[type=submit]')
  assert.equal(await page.getByText('Please Enter Bank Name').count(), 1)
  await fill({ bank: 'Sample bank', number: '111111111111', information: 'Test', name: 'Tester' })
  await click('button[type=submit]')
  await page.waitForSelector('.pending')
  const file = {
    name: 'sample.png',
    mimeType: 'image/png',
    buffer: await sharp({ create: { width: 30, height: 30, channels: 3, background: 'orange' } })
      .png()
      .toBuffer(),
  }
  await go('kyc', '[name=front]')
  await fill({ firstName: 'Test', lastName: 'User', country: 'Test', idNumber: 'TEST-1' })
  for (const side of ['front', 'back']) await page.setInputFiles('[name=' + side + ']', file)
  await page.waitForSelector('img.photo:not([hidden])')
  await click('button[type=submit]')
  await page.waitForSelector('.pending')
  await go('deposit', '[name=proof]')
  await fill({ amount: '2500' })
  await page.setInputFiles('[name=proof]', file)
  await click('button[type=submit]')
  await page.waitForSelector('.pending')
  await admin.goto(url + '/admin.html')
  await admin.waitForSelector('[data-api="auth/login"]')
  await fill({ email: conf.admin, password: conf.adminPassword }, admin)
  await click('button[type=submit]', admin)
  await admin.waitForSelector('[data-inspect]')
  await click('[data-inspect]', admin)
  await admin.waitForSelector('img.photo')
  await click('.close', admin)
  await click('[data-tab=money]', admin)
  await admin.waitForSelector('[data-path^="deposits/"]')
  await capture(admin, 'money')
  await click('[data-path^="deposits/"]', admin)
  await click('#confirm', admin)
  await admin.waitForSelector('.approved')
  await admin.getByText('OKX spot prices').waitFor()
  assert.equal(await admin.locator('#pricing input').count(), 0)
  await go('trade/BTC', '[data-api=orders]')
  await fill({ amount: '0.001' })
  await click('[data-api=orders] button[type=submit]')
  await page.waitForSelector('#recent .pending')
  await go('contract', '[data-api=trades]')
  await click('[data-amount="500"]')
  await click('button[value="down"]')
  await page.waitForSelector('#recent .open')
  await capture(page, 'contract')
  await go('staking', '[data-api=stakes]')
  await fill({ amount: '100' })
  await click('button[type=submit]')
  await page.waitForSelector('.pending')
  await go('assets', '.balance')
  await page.getByText('1834', { exact: true }).waitFor()
  assert.equal(await db.collection('holds').countDocuments(), 3)
  await go('withdraw-password', '[name=current]')
  await fill({ current: 'Member01234', password: 'TestsOnly01234' })
  await click('button[type=submit]')
  await page.getByText('Current withdrawal password').waitFor()
  await go('addresses', '[name=network]')
  await fill({ network: 'Sim', address: 'TEST-ADDRESS-001' })
  await click('button[type=submit]')
  await page.waitForSelector('.pending')
  await click('#refresh', admin)
  await click('[data-path^="addresses/"]', admin)
  await click('#confirm', admin)
  await admin.waitForSelector('[data-path^="addresses/"]', { state: 'detached' })
  await go('withdraw', '[name=addressId]')
  await fill({ amount: '10.00', password: 'TestsOnly01234' })
  await click('button[type=submit]')
  await page.waitForSelector('.pending')
  await go('help', '[name=subject]')
  await fill({ subject: 'Test', message: 'Can you help?' })
  await click('button[type=submit]')
  await page.waitForSelector('.pending')
  for (const tab of ['products', 'cards', 'support', 'users']) {
    await click('[data-tab=' + tab + ']', admin)
    await admin.waitForSelector(
      {
        products: '[data-path=products]',
        cards: '[data-inspect^="cards/"]',
        support: '[name=reply]',
        users: '[name=value]',
      }[tab],
    )
    await check(admin, tab)
  }
  for (const width of [390, 768, 1024, 1366, 360]) {
    await page.setViewportSize({ width, height: 850 })
    await go('home', '.hero canvas')
    await capture(page, 'home' + width)
    if (width === 390 || width === 768) {
      for (const [route, sel] of Object.entries({
        trade: '.book',
        contract: '.termgrid',
        kyc: '.photo',
        cards: '[name=bank]',
        staking: '.products',
        loan: '[name=collateral]',
        ieo: '.empty',
        assets: '.balance',
        deposit: '[name=proof]',
        withdraw: '[name=addressId]',
        converter: '#convert',
        addresses: '[name=address]',
        password: '[name=current]',
        'withdraw-password': '[data-api="auth/withdrawal-password"]',
        language: '[name=language]',
        msb: '.status',
        help: '[name=subject]',
        notifications: '.heading',
      })) {
        await go(route, sel)
        if (width === 390 && ['trade', 'contract', 'withdraw'].includes(route))
          await capture(page, 'mobile' + route)
      }
    }
  }
  await go('language', '[name=language]')
  await page.selectOption('[name=language]', 'es')
  await page.getByText('Idioma de pantalla').waitFor()
  await go('home', '.hero canvas')
  await page.getByText('Mercados').waitFor()
  assert.deepEqual(issues, [])
  console.log('Passed public, member, admin and responsive browser checks.')
} finally {
  await browser.close()
  await new Promise((resolve) => server.close(resolve))
  await client.close()
  await repl.stop()
  await rm(conf.dir, { recursive: true, force: true })
}
