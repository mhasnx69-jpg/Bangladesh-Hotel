import { callback } from '../server/gateway.mjs'
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { randomBytes, createHash } from 'node:crypto'
import { privileged, withIdentity } from '../server/db.mjs'
import { admin, desk } from '../server/admin.mjs'
import { catalog } from '../server/service.mjs'
import { auth, session, totp, cookieName } from '../server/auth.mjs'
import { search, hold, payLocal, stayAction } from '../server/booking.mjs'
import { guard } from '../server/http.mjs'
import { addDays, today } from '../server/validation.mjs'
const guest = { id: 'test-visitor', role: 'visitor' },
  other = { id: 'other-visitor', role: 'visitor' },
  manager = { id: 'manager-test', role: 'manager' },
  owner = { id: 'owner', role: 'owner' },
  reception = { id: 'reception-test', role: 'reception' }
const future = addDays(today(), 10),
  end = addDays(future, 2)
const sample = {
  room: 'premium-sea',
  arrival: future,
  departure: end,
  guests: 2,
  name: 'Test Guest',
  email: 'local@example.test',
  phone: '01000000000',
  extras: ['breakfast'],
}
let dir
before(async () => {
  assert.ok(
    !process.env.DATABASE_URL,
    'Tests require a separate local database'
  )
  dir = await mkdtemp(path.join(os.tmpdir(), 'kollol-tests-'))
  process.env.HOTEL_DATA_DIR = dir
  process.env.HOTEL_MODE = 'local'
})
after(async () => {
  await globalThis[Symbol.for('kollol.closeDatabase')]?.()
  if (
    dir &&
    path.dirname(dir) === os.tmpdir() &&
    path.basename(dir).startsWith('kollol-tests-')
  )
    await rm(dir, { recursive: true, force: true })
})
test('room quote includes extras, service, tax, discounts and immutable nightly prices', async () => {
  const [r] = await search({ ...sample, promo: 'COAST10' })
  assert.equal(r.quote.nights, 2)
  assert.equal(r.quote.extras[0].amount, 2600)
  assert.equal(r.quote.service, Math.round((r.quote.roomTotal + 2600) * 0.05))
  assert.equal(
    r.quote.tax,
    Math.round((r.quote.roomTotal + 2600 + r.quote.service) * 0.1)
  )
  await assert.rejects(search({ ...sample, departure: future }))
  await assert.rejects(search({ ...sample, promo: 'UNKNOWN' }))
})
test('last-room contention, ownership, retry and cancellation refund only once', async () => {
  await admin(manager, { action: 'block', data: { ...sample, units: 1 } })
  const results = await Promise.allSettled([
    hold(guest, sample),
    hold(other, sample),
  ])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  const winner = results[0].status === 'fulfilled' ? guest : other,
    loser = winner === guest ? other : guest
  const { id, quote } = results.find((r) => r.status === 'fulfilled').value
  await assert.rejects(payLocal(loser, { id, method: 'hotel' }))
  assert.equal(
    (
      await withIdentity(loser, (tx) =>
        tx.q('select id from bookings where id=$1', [id])
      )
    ).length,
    0
  )
  const before = (await desk(manager)).allRooms.find((r) => r.id === sample.room)
  await admin(manager, {
    action: 'room',
    id: before.id,
    data: { ...before, base: before.base + 100, weekend: before.weekend + 100 },
  })
  await payLocal(winner, { id, method: 'demo-bKash' })
  await payLocal(winner, { id, method: 'demo-bKash' })
  const p = await privileged((tx) =>
    tx.q('select amount from payments where booking=$1', [id])
  )
  assert.equal(p.length, 1)
  assert.equal(p[0].amount, quote.total)
  await stayAction(winner, { id, kind: 'cancel' })
  const r = await privileged((tx) =>
    tx.one("select id from requests where kind='refund' and booking=$1", [id])
  )
  await admin(owner, { action: 'refund', id: r.id })
  await assert.rejects(admin(owner, { action: 'refund', id: r.id }))
  await admin(
    { id: 'accountant', role: 'accounts' },
    { action: 'refund', id: r.id }
  )
  await assert.rejects(admin(owner, { action: 'refund', id: r.id }))
  assert.equal((await search(sample))[0].remaining, 1)
})
test('eight management acceptance actions persist and roles enforce write boundaries', async () => {
  const s = await catalog(),
    room = (await desk(manager)).allRooms.find((r) => r.id === 'executive-couple')
  await admin(manager, {
    action: 'room',
    id: room.id,
    data: { ...room, base: room.base + 100 },
  })
  await admin(manager, {
    action: 'block',
    data: { room: room.id, arrival: future, departure: end, units: 1 },
  })
  await admin(manager, {
    action: 'offer',
    id: 'TEST15',
    data: { en: 'Offer', bn: 'অফার', percent: 15, minNights: 2, active: true },
  })
  await admin(manager, {
    action: 'settings',
    data: { hero: '/images/experience.webp' },
  })
  const dish = s.content.find((r) => r.section === 'dining')
  await admin(manager, {
    action: 'content',
    id: dish.slug,
    data: { ...dish, price: 800, published: true },
  })
  const b = await admin(manager, {
    action: 'manual',
    data: { ...sample, room: room.id },
  })
  await admin(manager, {
    action: 'content',
    id: 'guest-guide',
    data: { ...dish, section: 'blog', en: 'Guide', published: true },
  })
  const invite = await admin(manager, {
    action: 'invite',
    data: { email: 'reception@example.test', role: 'reception' },
  })
  assert.equal(invite.ticket.length, 64)
  const d = await desk(manager),
    next = await catalog()
  assert.ok(d.bookings.find((x) => x.id === b.id && x.source === 'phone'))
  assert.ok(d.staff.some((x) => x.email === 'reception@example.test'))
  assert.ok(d.blocks.some((x) => x.room === room.id))
  assert.equal(next.settings.hero, '/images/experience.webp')
  assert.ok(
    next.rooms.some((r) => r.id === room.id && r.base === room.base + 100)
  )
  assert.ok(next.offers.some((o) => o.id === 'TEST15'))
  assert.equal(next.content.find((x) => x.slug === dish.slug).price, 800)
  assert.ok(next.content.some((x) => x.slug === 'guest-guide'))
  await assert.rejects(
    admin(reception, { action: 'settings', data: { tax: 0 } })
  )
  await assert.rejects(admin(reception, { action: 'refund', id: 'x' }))
  assert.equal(
    (
      await withIdentity(reception, (tx) =>
        tx.q("update rooms set data='{}' where id=$1 returning id", [room.id])
      )
    ).length,
    0
  )
  await assert.rejects(withIdentity(owner, (tx) => tx.q('delete from audit')))
  const protectedAudit = await withIdentity(guest, (tx) =>
    tx.q('select * from audit')
  )
  assert.equal(protectedAudit.length, 0)
})
test('invalid request origin rejected, MFA enrollment once and logout invalidates token', async () => {
  await assert.rejects(
    guard(
      {
        method: 'POST',
        headers: {
          host: '127.0.0.1:3000',
          origin: 'https://other.example',
          'content-type': 'application/json',
        },
      },
      'hold'
    )
  )
  const ticket = randomBytes(32).toString('hex')
  await writeFile(
    path.join(dir, 'owner-invite.json'),
    JSON.stringify({
      until: Date.now() + 60000,
      hash: createHash('sha256').update(ticket).digest('hex'),
    })
  )
  const res = {
    setHeader: (key, v) => {
      res.cookie = v
    },
  }
  const req = { cookies: {} }
  const start = await auth('enrollStart', { ticket }, req, res, guest)
  const password = 'a unique local test password',
    address = 'owner@example.test'
  await auth(
    'enrollFinish',
    { ticket, email: address, password, code: totp(start.secret) },
    req,
    res,
    guest
  )
  req.cookies[cookieName()] = res.cookie.split(';')[0].split('=')[1]
  assert.equal((await session(req)).role, 'owner')
  await assert.rejects(auth('enrollStart', { ticket }, req, res, guest))
  await assert.rejects(
    auth(
      'staffLogin',
      { email: address, password, code: totp(start.secret) },
      req,
      res,
      guest
    )
  )
  await auth('logout', {}, req, res, guest)
  assert.equal((await session(req)).role, 'public')
})
test('verified gateway notification is idempotent with a local validation fixture', async () => {
  // Nothing is sent to a bank or payment provider during this test.
  const before=globalThis.fetch;
  const keys=['APP_ORIGIN','SSLC_STORE_ID','SSLC_STORE_PASSWORD','SSLC_ENV'];
  const previous=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  Object.assign(process.env,{APP_ORIGIN:'https://hotel.example',SSLC_STORE_ID:'test-store',SSLC_STORE_PASSWORD:'local-fixture-only',SSLC_ENV:'sandbox'});
  try {
    const b=await hold(guest,{...sample,room:'deluxe-pool',arrival:addDays(future,20),departure:addDays(end,20)});
    const id='fixture-payment',val='fixture-validation';
    await privileged(tx=>tx.q("insert into payments(id,booking,amount,method,status) values($1,$2,$3,'sslcommerz','pending')",[id,b.id,b.quote.total]));
    const md5=s=>createHash('md5').update(s).digest('hex');
    const notification={tran_id:id,val_id:val,verify_key:'tran_id,val_id',verify_sign:md5('store_passwd='+md5('local-fixture-only')+'&tran_id='+id+'&val_id='+val)};
    let amount=b.quote.total-1;
    globalThis.fetch=async()=>Response.json({status:'VALIDATED',val_id:val,tran_id:id,currency:'BDT',amount,risk_level:'0',bank_tran_id:'fixture-bank'});
    await assert.rejects(callback(notification));amount=b.quote.total;
    await callback(notification);await callback(notification);
    const actual=await privileged(tx=>tx.one('select status from bookings where id=$1',[b.id]));assert.equal(actual.status,'confirmed');
    const ledger=await privileged(tx=>tx.q("select amount from payments where booking=$1 and status='verified'",[b.id]));assert.equal(ledger.length,1);assert.equal(ledger[0].amount,b.quote.total);
  } finally {globalThis.fetch=before;for(const k of keys){if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}}
});

test('expired or declined local holds release inventory; live mode rejects test methods', async () => {
  const p = {
    ...sample,
    room: 'deluxe-pool',
    arrival: addDays(future, 10),
    departure: addDays(end, 10),
  }
  const { id } = await hold(guest, p)
  const previous = (await search(p))[0].remaining
  await payLocal(guest, { id, method: 'demo-fail' })
  assert.equal((await search(p))[0].remaining, previous + 1)
  const another = await hold(guest, p)
  await privileged((tx) =>
    tx.q("update bookings set expires=now()-interval '1 minute' where id=$1", [
      another.id,
    ])
  )
  await assert.rejects(payLocal(guest, { id: another.id, method: 'hotel' }))
  assert.equal((await search(p))[0].remaining, previous + 1)
  const valid = await hold(guest, p)
  process.env.HOTEL_MODE = 'hosted'
  try {
    await assert.rejects(payLocal(guest, { id: valid.id, method: 'demo-card' }))
  } finally {
    process.env.HOTEL_MODE = 'local'
  }
})
