import pg from 'pg'
import { connectionOptions } from '../server/database-config.mjs'
import { inviteFirstOwner } from './hosted-owner.mjs'

if (process.env.VERCEL || !process.env.DATABASE_ADMIN_URL || !process.env.OWNER_EMAIL)
  throw Error('Run locally with DATABASE_ADMIN_URL and OWNER_EMAIL in .env.setup.local.')
const client = new pg.Client(connectionOptions(process.env.DATABASE_ADMIN_URL, true))
try {
  await client.connect()
  await client.query('begin')
  const token = await inviteFirstOwner(client, process.env.OWNER_EMAIL)
  await client.query('commit')
  console.log('Private invitation valid for 15 minutes. Open /admin → Set up staff access.\n' + token)
} catch (error) {
  await client.query('rollback').catch(() => {})
  console.error(error.message === 'An owner already exists. No changes made.' ? error.message :
    'Owner invitation failed. Check the setup credentials, schema and owner email.')
  process.exitCode = 1
} finally {
  await client.end()
}
