import express from 'express'
import { config, connect } from './lib/core.js'
import { createApp } from './lib/app.js'

const conf = config()
const app = express()
app.disable('x-powered-by')
if (process.env.VERCEL === '1') {
  Object.assign(conf, { production: true, databaseUploads: true })
  app.set('trust proxy', 1)
  app.use(createApp(async () => (await connect(conf)).db, conf))
} else {
  const { db, client } = await connect(conf)
  app.use(createApp(db, conf))
  const server = app.listen(Number(process.env.PORT || 3000), '0.0.0.0', () =>
    console.log('KickEx listening on port ' + server.address().port),
  )
  for (const signal of ['SIGTERM', 'SIGINT'])
    process.once(signal, () => server.close(() => client.close()))
}
export default app
