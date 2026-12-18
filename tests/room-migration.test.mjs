import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

// Upgrade a populated database made with the previous schema, independently of the fresh-install path.
test('room desk upgrade preserves old stays, receipts and stock when a manager adds units', async () => {
  const db = await PGlite.create()
  const sql = name => readFile(new URL('../server/' + name, import.meta.url), 'utf8')
  try {
    await db.transaction(async tx => {
      await tx.exec(await sql('schema.sql'))
      await tx.exec(await sql('migrations/002-commerce.sql'))
      await tx.query("insert into rooms values ('suite',$1)", [{ units: 2 }])
      for (const id of ['old-one', 'old-two']) {
        await tx.query(
          `insert into bookings(id,owner_id,email,room,arrival,departure,guests,status,expires,quote,details,code,source)
           values($1,'legacy-guest','legacy@example.test','suite',current_date,current_date+1,2,'in_house',now(),$2,$3,'123456','phone')`,
          [id, { total: 4000 }, { name: 'Legacy guest' }]
        )
      }
      await tx.query("insert into payments(id,booking,amount,method,status) values('previous-receipt','old-one',1250,'desk','received')")
      await tx.exec(await sql('migrations/003-room-desk.sql'))
    })
    await db.exec('set search_path to hotel,public')
    const { rows } = await db.query('select id,assigned_number,quote from bookings order by id')
    assert.equal(rows.length, 2)
    assert.equal(new Set(rows.map(b => b.assigned_number)).size, 2)
    assert.ok(rows.every(b => b.assigned_number && b.quote.total === 4000))
    assert.equal((await db.query("select amount from payments where id='previous-receipt'")).rows[0].amount, 1250)
    await db.transaction(async tx => {
      await tx.exec("set local role hotel_runtime; select set_config('hotel.duty','manager',true)")
      await tx.query("update rooms set data=$1 where id='suite'", [{ units: 4 }])
      const inventory = await tx.query("select label from physical_rooms where room='suite'")
      assert.equal(inventory.rows.length, 4)
    })
    await db.transaction(async tx => {
      await tx.exec("set local role hotel_runtime; select set_config('hotel.duty','visitor',true)")
      assert.deepEqual((await tx.query('select * from physical_rooms')).rows, [])
    })
  } finally {
    await db.close()
  }
})

