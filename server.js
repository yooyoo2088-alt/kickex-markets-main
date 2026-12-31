import express from 'express'
import { config, connect } from './lib/core.js'
import { createApp } from './lib/app.js'

const hosted = process.env.VERCEL === '1'
const app = express()
app.disable('x-powered-by')
let pending

async function start() {
  const conf = config()
  if (hosted) Object.assign(conf, { production: true, databaseUploads: true })
  const { db, client } = await connect(conf)
  return { handler: createApp(db, conf), client }
}

if (hosted) {
  app.set('trust proxy', 1)
  app.use(async (req, res, next) => {
    pending ??= start().catch((error) => {
      pending = undefined
      console.error('KickEx initialization failed', error.name, error.code || '')
      return null
    })
    const instance = await pending
    if (!instance)
      return res
        .status(503)
        .json({ ok: false, db: 'unavailable', error: 'Check deployment variables and database access.' })
    instance.handler(req, res, next)
  })
} else {
  const { handler, client } = await start()
  const server = handler.listen(Number(process.env.PORT || 3000), '0.0.0.0', () =>
    console.log('KickEx listening on port ' + server.address().port),
  )
  for (const signal of ['SIGTERM', 'SIGINT'])
    process.once(signal, () => server.close(() => client.close()))
}
export default app
