import pg from 'pg'
import { connectionOptions, enterRuntime } from '../server/database-config.mjs'
import { checkHost } from '../server/http.mjs'
import { master } from '../server/auth.mjs'

let db
try {
  if (!process.env.DATABASE_URL || !process.env.APP_ORIGIN) throw Error()
  checkHost({ headers: { host: new URL(process.env.APP_ORIGIN).host } })
  await master()
  if (!process.env.RESEND_API_KEY || !process.env.HOTEL_FROM_EMAIL) throw Error()
  db = new pg.Client(connectionOptions(process.env.DATABASE_URL))
  await db.connect()
  await db.query('begin read only')
  await enterRuntime(db)
  await db.query("select set_config('hotel.actor','visitor',true),set_config('hotel.duty','public',true)")
  const { rows: [row] } = await db.query(`select
    exists(select 1 from hotel.settings where id='property') as ready,
    exists(select last_seen from hotel.sessions) or exists(select 1 from hotel.staff) as exposed,
    exists(select 1 from pg_tables where schemaname='hotel' and not rowsecurity) as unprotected,
    exists(select 1 from pg_roles where rolname in ('anon','authenticated','service_role')
      and has_schema_privilege(oid,'hotel','USAGE')) as exposed_schema`)
  if (!row.ready || row.exposed || row.unprotected || row.exposed_schema) throw Error()
  await db.query('rollback')
  console.log('Verified TLS, runtime role, catalog and private schema checks passed. No email or payment sent.')
} catch {
  console.error('Hosted check failed. Verify HTTPS origin, server secrets, mail configuration, database URL, roles and migrations.')
  process.exitCode = 1
} finally {
  await db?.end()
}
