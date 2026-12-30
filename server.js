import { config, connect } from './lib/core.js'
import { createApp } from './lib/app.js'
const conf = config()
const { db, client } = await connect(conf)
const server = createApp(db, conf).listen(Number(process.env.PORT || 3000), '0.0.0.0', () =>
  console.log('KickEx listening on port ' + server.address().port),
)
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, () => server.close(() => client.close()))
