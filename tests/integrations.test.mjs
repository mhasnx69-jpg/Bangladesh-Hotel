import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises'
import { randomBytes, scryptSync } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { auth, totp } from '../server/auth.mjs'
import { privileged } from '../server/db.mjs'
import { createBackup, verifyBackup, restoreBackup } from '../server/backup.mjs'
import { mapRoom, importStay, syncStock, authorizeBridge } from '../server/channels.mjs'
import { search, hold } from '../server/booking.mjs'
import { startGateway } from '../server/gateway.mjs'
import { refund, checkRefund } from '../server/finance.mjs'
import { today, addDays } from '../server/validation.mjs'
let dir
const owner = { id: 'personal-owner', role: 'owner' }, accounts = { id: 'cashier', role: 'accounts' }, visitor = { id: 'v', role: 'visitor' }
const room = 'executive-couple', arrival = addDays(today(), 5), departure = addDays(arrival, 2)
const form = {
  room,
  arrival,
  departure,
  guests: 2,
  name: 'Recovery guest',
  phone: '01000000000',
  email: 'qa@example.test'
}
const pass = 'Local fixture long password', address = 'private-owner@example.test'
before(async () => {
  assert.ok(!process.env.DATABASE_URL)
  dir = await mkdtemp(path.join(tmpdir(), 'kollol-ops-'))
  process.env.HOTEL_DATA_DIR = dir
  process.env.HOTEL_MODE = 'local'
  process.env.CHANNEL_MODE = 'preview'
  const salt = randomBytes(16).toString('hex')
  const hash = salt + '.' + scryptSync(pass, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('hex')
  await writeFile(path.join(dir, 'owner-setup.json'), JSON.stringify({ email: address, hash }))
})
after(async () => {
  await globalThis[Symbol.for('kollol.closeDatabase')]?.()
  if (dir && path.dirname(dir) === tmpdir() && path.basename(dir).startsWith('kollol-ops-'))
    await rm(dir, { recursive: true, force: true })
})
test('personal owner must verify the preset password and finish MFA before receiving a session', async () => {
  const res = {    
setHeader: () => {
      throw Error('Premature cookie')
    }  
}
  await assert.rejects(auth('staffLogin', { email: address, password: 'wrong' }, {}, res, visitor))
  const pending = await auth('staffLogin', { email: address, password: pass }, {}, res, visitor)
  assert.ok(pending.setup && pending.secret)
  let cookie = ''
  await auth('enrollFinish', { ticket: pending.ticket, code: totp(pending.secret) }, {}, { setHeader: (k, v) => cookie = v }, visitor)
  assert.match(cookie, /HttpOnly/)
  await assert.rejects(auth('staffLogin', { email: address, password: pass }, {}, res, visitor))
  await assert.rejects(auth('enrollFinish', { ticket: pending.ticket, code: totp(pending.secret) }, {}, res, visitor))
})
test('channel revisions change shared stock once and deliver only changed nights', async () => {
  const p = { provider: 'booking', room, remote: '801', property: '900' }
  await mapRoom(owner, p)
  const input = {
    ...p,
    reference: 'EXT-7#1',
    revision: 1,
    units: 1,
    arrival,
    departure,
    cancelled: false
  }
  const before = (await search(form))[0].remaining
  assert.equal((await importStay('booking', input)).changed, true)
  assert.equal((await importStay('booking', input)).changed, false)
  assert.equal((await search(form))[0].remaining, before - 1)
  await assert.rejects(importStay('booking', { ...input, units: 2 }))
  const first = await syncStock('booking', arrival, 2)
  assert.equal(first.sent, 2)
  assert.equal(first.sample[0].units, before - 1)
  assert.equal((await syncStock('booking', arrival, 2)).sent, 0)
  await importStay('booking', { ...input, revision: 2, cancelled: true })
  await importStay('booking', input)
  assert.equal((await search(form))[0].remaining, before)
  assert.throws(() => authorizeBridge('Bearer wrong', 'a'.repeat(40)))
})
test('gateway refund waits for matched merchant confirmation and posts the ledger once', async () => {
  const booking = await hold(visitor, form)
  await privileged(async tx => {
    await tx.q("insert into payments(id,booking,amount,method,status,data) values('test-txn',$1,1200,'sslcommerz','verified',$2)", [booking.id, { bank: 'test-bank', environment: 'sandbox' }])
    await tx.q("insert into requests(id,booking,kind,message,charge,status) values('test-refund',$1,'refund','Cancellation',1200,'open')", [booking.id])
  })
  const prev = globalThis.fetch
  Object.assign(process.env, {
    SSLC_ENV: 'sandbox',
    SSLC_STORE_ID: 'fixture',
    SSLC_STORE_PASSWORD: 'fixture',
    APP_ORIGIN: 'https://fixture.invalid'
  })
  let calls = 0, matched = false
  globalThis.fetch = async input => {
    const query = new URL(input).searchParams
    if (query.has('refund_amount')) calls++
    return Response.json({
      APIConnect: 'DONE',
      status: query.has('refund_amount') ? 'success' : 'refunded',
      refund_ref_id: 'RR-1',
      bank_tran_id: query.has('refund_amount') || matched ? 'test-bank' : 'other',
      tran_id: 'test-txn',
      refund_amount: '1200'
    })
  }
  try {
    await refund(accounts, 'test-refund')
    await assert.rejects(refund(accounts, 'test-refund'))
    await assert.rejects(checkRefund(accounts, 'test-refund'))
    matched = true
    await checkRefund(accounts, 'test-refund')
    await checkRefund(accounts, 'test-refund')
    assert.equal(calls, 1)
    assert.deepEqual(await privileged(tx => tx.q("select amount from payments where ref='test-refund'")), [{ amount: -1200 }])
  } finally {
    globalThis.fetch = prev
  }
})
test('partner inventory adapters exchange tokens, reject partial success and retry identical stock', async () => {
  await mapRoom(owner, { provider: 'agoda', property: '901', remote: '802', room })
  const previous = globalThis.fetch
  Object.assign(process.env, {
    CHANNEL_MODE: 'partner',
    HOTEL_MODE: 'hosted',
    BOOKING_CLIENT_ID: 'fixture',
    BOOKING_CLIENT_SECRET: 'fixture',
    BOOKING_PROPERTY_ID: '900',
    AGODA_CLIENT_ID: 'fixture',
    AGODA_CLIENT_SECRET: 'fixture',
    AGODA_PROPERTY_ID: '901'
  })
  let partial = true, exchange = 0
  globalThis.fetch = async (address, opts) => {
    const url = new URL(address)
    if (url.pathname.endsWith('/exchange')) {
      exchange++
      return Response.json({
        jwt: 'fixture-access-token-booking',
        access_token: 'fixture-access-token-agoda',
        expires_in: 3600
      })
    }
    assert.match(opts.headers.authorization, /^Bearer fixture-access-token/)
    if (url.hostname === 'supply.agoda.com') {
      assert.match(opts.body, /type="10"/)
      assert.match(opts.body, /room_id="802"/)
      if (partial)
        return new Response('<result status="PartialSuccess"><errors/></result>', { status: 207 })
      return new Response('<result TUID="test" timestamp="1234"/>')
    }
    assert.match(opts.body, /InvTypeCode="801"/)
    assert.match(opts.body, /BookingLimit="/)
    return new Response('<OTA_HotelAvailNotifRS><Success /></OTA_HotelAvailNotifRS><!-- RUID: [fixture] -->')
  }
  try {
    assert.equal((await syncStock('booking', arrival, 2)).sent, 2)
    await assert.rejects(syncStock('agoda', arrival, 2))
    partial = false
    assert.equal((await syncStock('agoda', arrival, 2)).sent, 2)
    assert.equal((await syncStock('agoda', arrival, 2)).sent, 0)
    assert.equal(exchange, 2)
  } finally {
    globalThis.fetch = previous
    process.env.CHANNEL_MODE = 'preview'
    process.env.HOTEL_MODE = 'local'
  }
})
test('checkout retries reuse one verified provider URL', async () => {
  const previous = globalThis.fetch
  Object.assign(process.env, {
    SSLC_ENV: 'sandbox',
    SSLC_STORE_ID: 'fixture',
    SSLC_STORE_PASSWORD: 'fixture',
    APP_ORIGIN: 'https://fixture.invalid'
  })
  const b = await hold(visitor, {
    ...form,
    arrival: addDays(arrival, 20),
    departure: addDays(departure, 20)
  })
  let hits = 0
  globalThis.fetch = async () => {
    hits++
    return Response.json({ status: 'SUCCESS', GatewayPageURL: 'https://sandbox.sslcommerz.com/test-checkout' })
  }
  try {
    const p = { id: b.id, address: 'Local road', city: 'Dhaka', country: 'Bangladesh' }
    assert.deepEqual(await startGateway(visitor, p), await startGateway(visitor, p))
    assert.equal(hits, 1)
  } finally {
    globalThis.fetch = previous
  }
})
test('authenticated archive restores actual data and staff into a new persistent directory', async () => {
  await assert.rejects(createBackup(accounts))
  const { name } = await createBackup(owner)
  const counts = await verifyBackup(owner, name)
  assert.ok(counts.bookings > 0 && counts.payments > 0 && counts.staff > 0)
  const restored = path.join(dir, 'fresh'), archive = path.join(dir, 'archives', name), key = path.join(dir, 'recovery.key')
  await restoreBackup(archive, key, restored)
  const db = await PGlite.create(path.join(restored, 'postgres'))
  try {
    assert.equal((await db.query("select amount from hotel.payments where ref='test-refund'")).rows[0].amount, -1200)
    assert.equal((await db.query('select count(*)::int as n from hotel.sessions')).rows[0].n, 0)
    assert.ok((await db.query("select factor from hotel.staff where id='personal-owner'")).rows[0].factor)
    assert.deepEqual(await readFile(path.join(dir, 'secret')), await readFile(path.join(restored, 'secret')))
  } finally {
    await db.close()
  }
  await assert.rejects(restoreBackup(archive, key, restored))
  const bad = path.join(dir, 'bad.key')
  await writeFile(bad, randomBytes(32))
  await assert.rejects(restoreBackup(archive, bad, path.join(dir, 'wrong-key')))
})

