import { config, connect } from './lib/core.js'
const { client } = await connect(config())
console.log('KickEx indexes and seed data ready.')
await client.close()
