import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { initializeHotel } from '../scripts/initialize-hotel.mjs'
import { enterRuntime } from '../server/database-config.mjs'
import { inviteFirstOwner } from '../scripts/hosted-owner.mjs'

test('new hosted schema starts with sales off and supports a non-owner login without exposing tables to Supabase API roles', async () => {
  const db = await PGlite.create()
  try {
    await db.exec(`create role hotel_app login noinherit;
      create role anon; create role authenticated; create role service_role bypassrls;`)
    const install = () => db.transaction(tx => initializeHotel({
      query: (sql, args) => sql.includes('CREATE TABLE') ? tx.exec(sql) :
        sql.startsWith('-- Run as schema owner') ? tx.exec(sql) : tx.query(sql, args)
    }))
    await install()
    await assert.rejects(install(), /already exists/)
    await db.transaction(tx => inviteFirstOwner(tx,'owner@example.test'))
    const sales = (await db.query("select data from hotel.settings where id='sales'")).rows[0].data
    assert.equal(sales.online || sales.desk || sales.dining, false)
    for (const role of ['anon','authenticated','service_role']) {
      assert.equal((await db.query("select has_schema_privilege($1::name,'hotel','usage') as allowed",[role])).rows[0].allowed,false)
    }
    await assert.rejects(db.transaction(tx => enterRuntime(tx)), /restricted database login/)
    await db.exec('set session authorization hotel_app')
    await db.transaction(async tx => {
      await enterRuntime(tx)
      await tx.exec("set local search_path to hotel,pg_catalog; select set_config('hotel.duty','public',true)")
      assert.equal((await tx.query("select id from settings where id='property'")).rows.length,1)
      assert.deepEqual((await tx.query("select email from staff")).rows,[])
      await tx.query("select set_config('hotel.duty','system',true)")
      assert.equal((await tx.query('select email from staff')).rows.length,1)
    })
    await assert.rejects(db.query('select * from hotel.staff'), /permission denied/)
  } finally { await db.close() }
})
