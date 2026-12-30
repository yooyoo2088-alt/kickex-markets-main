// Local sandbox. Credentials and the replica set live outside the source archive.
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { config, connect } from './lib/core.js'
import { createApp } from './lib/app.js'
const base = path.resolve('.local')
for (const dir of ['db', 'mongo']) await mkdir(path.join(base, dir), { recursive: true, mode: 0o700 })
process.env.MONGOMS_DOWNLOAD_DIR = path.join(base, 'mongo')
process.env.MONGOMS_DOWNLOAD_IGNORE_MISSING_HEADER = 'true'
const hex = () => randomBytes(32).toString('hex')
const file = path.join(base, 'demo.json')
try {
  await writeFile(
    file,
    JSON.stringify({
      ADMIN_EMAIL: 'admin@kickex.test',
      ADMIN_PASSWORD: hex().slice(0, 24),
      JWT_SECRET: hex(),
      DATA_KEY: hex(),
    }),
    { mode: 0o600, flag: 'wx' },
  )
} catch (e) {
  if (e.code !== 'EEXIST') throw e
}
const repl = await MongoMemoryReplSet.create({
  replSet: { count: 1 },
  instanceOpts: [{ port: 41823, dbPath: path.join(base, 'db') }],
})
Object.assign(process.env, JSON.parse(await readFile(file)), {
  MONGODB_URI: repl.getUri('demo'),
  UPLOAD_DIR: path.join(base, 'uploads'),
  NODE_ENV: 'development',
})
const conf = config()
conf.cloudPreview = process.argv.includes('--cloud-preview')
const { db, client } = await connect(conf)
const server = createApp(db, conf).listen(Number(process.env.PORT || 3000), '0.0.0.0', () =>
  console.log(
    'KickEx demo listening on ' +
      server.address().port +
      '. Local admin credentials in .local/demo.json.',
  ),
)
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, () =>
    server.close(async () => {
      await client.close()
      await repl.stop({ doCleanup: false })
    }),
  )
