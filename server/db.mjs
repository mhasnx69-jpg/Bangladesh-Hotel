import { PGlite } from '@electric-sql/pglite'
import pg from 'pg'
import { readFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { seed } from './seed.mjs'
import { connectionOptions, enterRuntime } from './database-config.mjs'
import { hosted } from './validation.mjs'

export const privateDir = () =>
  path.resolve(process.env.HOTEL_DATA_DIR || '.hotel')
const system = { id: 'server', role: 'system' }
export const privileged = (fn) => withIdentity(system, fn)
async function open() {
  let transaction
  if (process.env.DATABASE_URL) {
    const pool = new pg.Pool({
      ...connectionOptions(process.env.DATABASE_URL),
      max: 3,
      idleTimeoutMillis: 10000,
      allowExitOnIdle: true,
    })
    pool.on('error', () => console.error('[hotel] Idle database connection closed'))
    transaction = async (fn) => {
      const c = await pool.connect()
      try {
        await c.query('BEGIN')
        const result = await fn(c)
        await c.query('COMMIT')
        return result
      } catch (e) {
        await c.query('ROLLBACK')
        throw e
      } finally {
        c.release()
      }
    }
  } else {
    if (hosted())
      throw Error('Configure a PostgreSQL database for hosted operation.')
    await mkdir(privateDir(), { recursive: true })
    const embedded = new PGlite(path.join(privateDir(), 'postgres'))
    transaction = (fn) => embedded.transaction(fn)
    globalThis[Symbol.for('kollol.dumpDatabase')] = () => embedded.dumpDataDir('gzip')
    globalThis[Symbol.for('kollol.closeDatabase')] = () => embedded.close()
  }
  await transaction(async (c) => {
    if (process.env.DATABASE_URL) await enterRuntime(c)
    const { rows } = await c.query(
      "select to_regclass('hotel.settings') as installed"
    )
    if (!rows[0].installed) {
      if (process.env.DATABASE_URL)
        throw Error(
          'Apply server/schema.sql and seed the external database first.'
        )
      const sql = await readFile(path.resolve('server/schema.sql'), 'utf8')
      await c.exec(sql)
      await seed({ q: (s, p) => c.query(s, p) })
    }
    const migration = await c.query(
      "select to_regclass('hotel.order_receipts') as installed"
    )
    if (!migration.rows[0].installed) {
      if (process.env.DATABASE_URL)
        throw Error(
          'Apply server/migrations/002-commerce.sql with the database administrator before starting.'
        )
      await c.exec(
        await readFile(
          path.resolve('server/migrations/002-commerce.sql'),
          'utf8'
        )
      )
    }
    const desk = await c.query("select to_regclass('hotel.physical_rooms') as installed")
    if (!desk.rows[0].installed) {
      if (process.env.DATABASE_URL) throw Error('Apply server/migrations/003-room-desk.sql before starting.')
      await c.exec(await readFile(path.resolve('server/migrations/003-room-desk.sql'), 'utf8'))
    }
    const integration = await c.query("select to_regclass('hotel.gateway_refunds') as installed")
    if (!integration.rows[0].installed) {
      if (process.env.DATABASE_URL) throw Error('Apply server/migrations/004-integrations.sql before starting.')
      await c.exec(await readFile(path.resolve('server/migrations/004-integrations.sql'), 'utf8'))
    }
    const security = await c.query("select to_regclass('hotel.sessions_expiry') as installed")
    if (!security.rows[0].installed) {
      if (process.env.DATABASE_URL) throw Error('Apply server/migrations/005-security.sql before starting.')
      await c.exec(await readFile(path.resolve('server/migrations/005-security.sql'), 'utf8'))
    }
    if (!process.env.DATABASE_URL) {
      const bootstrap = await readFile(path.join(privateDir(), 'owner-setup.json'), 'utf8').catch(e => {
        if (e.code !== 'ENOENT') throw e
        return null
      })
      if (bootstrap) {
        const {email, hash} = JSON.parse(bootstrap)
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[a-f0-9]{32}\.[a-f0-9]{128}$/.test(hash)) throw Error('Invalid personal owner setup file.')
        // A personal local package can reserve its first owner. Existing owners and MFA always take precedence.
        await c.query("insert into hotel.staff(id,email,role,hash) select 'personal-owner',$1,'owner',$2 where not exists(select 1 from hotel.staff where role='owner') on conflict do nothing", [email.toLowerCase(),hash])
      }
    }
  })
  return transaction
}
export async function withIdentity(identity, fn) {
  // A single instance also survives Next.js hot reload. Each request receives a transaction-local identity.
  const key = Symbol.for('kollol.postgres')
  const transaction = await (globalThis[key] ??= open().catch((e) => {
    delete globalThis[key]
    throw e
  }))
  return transaction(async (c) => {
    await c.query('set local role hotel_runtime')
    await c.query('set local search_path to hotel, pg_catalog')
    await c.query(
      "select set_config('hotel.actor',$1,true),set_config('hotel.duty',$2,true)",
      [identity.id, identity.role === 'admin' ? 'manager' : identity.role]
    )
    const q = async (s, p = []) => (await c.query(s, p)).rows
    return fn({
      q,
      one: async (s, p) => (await q(s, p))[0],
      audit: (action, target) =>
        q('insert into audit(actor_id,action,target) values(actor(),$1,$2)', [
          action,
          target,
        ]),
    })
  })
}
