// Run explicitly against a NEW, dedicated development/staging database, never over an existing hotel.
import pg from 'pg'
import { connectionOptions } from '../server/database-config.mjs'
import { initializeHotel } from './initialize-hotel.mjs'
if (process.env.VERCEL || !process.env.DATABASE_ADMIN_URL)
  throw Error('Set DATABASE_ADMIN_URL for the new dedicated database.')
const client = new pg.Client(connectionOptions(process.env.DATABASE_ADMIN_URL, true))
await client.connect()
try {
  await client.query('begin')
  await initializeHotel(client)
  await client.query('commit')
  console.log('Hotel schema, RLS and sample catalog initialized. Sales are paused until reviewed in /admin.')
} catch (e) {
  await client.query('rollback')
  throw e
} finally {
  await client.end()
}
