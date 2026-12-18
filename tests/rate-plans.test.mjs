import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { admin, desk } from '../server/admin.mjs'
import { privileged } from '../server/db.mjs'
import { search, hold, payLocal, stayAction } from '../server/booking.mjs'
import { catalog } from '../server/service.mjs'
import { today, addDays } from '../server/validation.mjs'

const owner = { id: 'rate-owner', role: 'owner' }
const guest = { id: 'rate-guest', role: 'visitor' }
const cook = { id: 'rate-chef', role: 'restaurant' }
const start = today()
const book = {
  room: 'executive-couple',
  guests: 2,
  name: 'Rates guest',
  email: 'rates@example.test',
  phone: '01000000000'
}
let dir
before(async () => {
  assert.ok(!process.env.DATABASE_URL)
  dir = await mkdtemp(path.join(tmpdir(), 'kollol-rates-'))
  process.env.HOTEL_DATA_DIR = dir
  process.env.HOTEL_MODE = 'local'
})
after(async () => {
  await globalThis[Symbol.for('kollol.closeDatabase')]?.()
  if (dir && path.dirname(dir) === tmpdir() && path.basename(dir).startsWith('kollol-rates-')) {
    await rm(dir, { recursive: true, force: true })
  }
})
async function sales(data) {
  const settings = (await desk(owner)).sales
  return admin(owner, {
    action: 'sales',
    data: { ...data, version: settings.version },
  })
}

test('advance rates use server prices, preserve booked terms and prevent pay-at-hotel or duplicate holds', async () => {
  const date = addDays(start, 90)
  const input = {
    ...book,
    arrival: date,
    departure: addDays(date, 3),
    compareRates: true,
    promo: 'COAST10',
    extras: ['breakfast']
  }
  const config = (await desk(owner)).sales.advance
  const [room] = await search(input)
  const [advance] = room.alternatives
  assert.equal(room.quote.ratePlan.id, 'flexible')
  assert.equal(advance.ratePlan.id, 'advance')
  assert.ok(advance.total < room.quote.total)
  assert.deepEqual(advance.extras, room.quote.extras)
  assert.equal(advance.refundUntil, null)
  const data = {
    ...input,
    requestKey: randomUUID(),
    ratePlan: 'advance',
    termsKey: advance.termsKey
  }
  await assert.rejects(hold(guest, { ...data, termsKey: room.quote.termsKey }), /terms changed/)
  const h = await hold(guest, data)
  await assert.rejects(payLocal(guest, { id: h.id, method: 'hotel' }), /unavailable/)
  await sales({ task: 'advance', ...config, refundable: true, hours: 24 })
  const repeated = await hold(guest, data)
  assert.equal(repeated.id, h.id)
  assert.equal(repeated.quote.refundUntil, null)
  await assert.rejects(hold(guest, { ...data, requestKey: randomUUID() }), /terms changed/)
  await payLocal(guest, { id: h.id, method: 'demo-card' })
  await stayAction(guest, { id: h.id, kind: 'cancel' })
  const refunds = id => privileged(tx => tx.q(
    "select charge from requests where booking=$1 and kind='refund'", [id]))
  assert.deepEqual(await refunds(h.id), [])
  const [changed] = await search(input)
  const [refundable] = changed.alternatives
  const expected = new Date(Date.parse(date + 'T14:00:00+06:00') - 86400000).toISOString()
  assert.equal(refundable.refundUntil, expected)
  assert.notEqual(refundable.termsKey, advance.termsKey)
  const next = await hold(guest, { ...data, requestKey: randomUUID(), termsKey: refundable.termsKey })
  await sales({ task: 'advance', ...config, enabled: false })
  assert.deepEqual((await search(input))[0].alternatives, [])
  await assert.rejects(hold(guest, { ...data, requestKey: randomUUID(), termsKey: refundable.termsKey }), /terms changed/)
  await payLocal(guest, { id: next.id, method: 'demo-card' })
  await stayAction(guest, { id: next.id, kind: 'cancel' })
  assert.deepEqual(await refunds(next.id), [{ charge: next.quote.total }])
  await assert.rejects(admin(cook, { action: 'sales', data: { task: 'advance', ...config } }), /denied/)
  await sales({ task: 'advance', ...config })
})


test('currency display rates are editable while the underlying BDT quote is unchanged', async () => {
  const arrival = addDays(start, 30)
  const p = { ...book, arrival, departure: addDays(arrival, 1) }
  const [before] = await search(p)
  await admin(owner, { action: 'settings', data: { usd: '119.35', eur: '0', gbp: '178.1234' } })
  const { settings } = await catalog()
  assert.equal(settings.usd, 119.35)
  assert.equal(settings.eur, 0)
  assert.equal(settings.gbp, 178.1234)
  assert.deepEqual((await search(p))[0].quote, before.quote)
  await assert.rejects(admin(owner, { action: 'settings', data: { usd: 0 } }))
  await assert.rejects(admin(cook, { action: 'settings', data: { gbp: 1 } }))
})

