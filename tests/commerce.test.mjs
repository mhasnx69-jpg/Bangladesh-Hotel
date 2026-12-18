import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { privileged, withIdentity } from '../server/db.mjs'
import { getFolio, settle } from '../server/folio.mjs'
import { updatePhysicalRoom,roomBoard } from '../server/room-desk.mjs'
import { admin, desk } from '../server/admin.mjs'
import {
  createOrder,
  updateOrder,
  orderList,
  salesReport,
} from '../server/orders.mjs'
import { listReservations } from '../server/reservations.mjs'
import { catalog } from '../server/service.mjs'
import { search, hold, changeStatus, stayAction } from '../server/booking.mjs'
import { roomCalendar } from '../server/calendar.mjs'
import { today, addDays } from '../server/validation.mjs'
const owner = { role: 'owner', id: 'test-owner' },
  cook = { role: 'restaurant', id: 'kitchen' },
  guest = { role: 'visitor', id: 'guest-a' },
  accounts = { role: 'accounts', id: 'cashier' }
const start = today(),
  end = addDays(start, 2),
  book = {
    name: 'Demo guest',
    email: 'test@example.test',
    phone: '01000000000',
    room: 'executive-couple',
    guests: 2,
    arrival: start,
    departure: end,
  }
let dir
before(async () => {
  assert.ok(!process.env.DATABASE_URL)
  dir = await mkdtemp(path.join(tmpdir(), 'kollol-commerce-'))
  process.env.HOTEL_DATA_DIR = dir
  process.env.HOTEL_MODE = 'local'
})
after(async () => {
  await globalThis[Symbol.for('kollol.closeDatabase')]?.()
  if (
    dir &&
    path.dirname(dir) === tmpdir() &&
    path.basename(dir).startsWith('kollol-commerce-')
  )
    await rm(dir, { recursive: true, force: true })
})
async function sales(data) {
  const settings = (await desk(owner)).sales
  return admin(owner, {
    action: 'sales',
    data: { ...data, version: settings.version },
  })
}
test('dated channel stop, rate override and minimum apply to the calendar, search and new bookings', async () => {
  await sales({ task: 'channels', online: false, desk: true, dining: true })
  assert.deepEqual(await search(book), [])
  await assert.rejects(hold(guest, book))
  await sales({ task: 'channels', online: true, desk: true, dining: true })
  await sales({
    task: 'rule',
    name: 'Two night rate',
    room: book.room,
    channel: 'online',
    from: start,
    to: end,
    minimum: 2,
    closed: false,
    rate: 6800,
  })
  assert.equal((await search(book))[0].quote.nightly[0].rate, 6800)
  assert.equal((await roomCalendar({ room: book.room, start }))[0].available, 0)
  await assert.rejects(hold(guest, { ...book, departure: addDays(start, 1) }))
  const original = await hold(guest, book)
  await sales({ task: 'channels', online: false, desk: true, dining: true })
  const persisted = await privileged((tx) =>
    tx.one('select quote from bookings where id=$1', [original.id])
  )
  assert.equal(persisted.quote.total, original.quote.total)
  const manual = await admin(owner, { action: 'manual', data: book })
  assert.ok(manual.id)
  await sales({ task: 'channels', online: true, desk: true, dining: true })
})
test('counter order preserves prices, validates transitions and prevents duplicate or excess receipts', async () => {
  const c = await catalog(),
    dish = c.content.find((x) => x.section === 'dining'),
    items = [{ item: dish.slug, quantity: 2 }]
  const p = {
    channel: 'table',
    customer: 'Table C7',
    items,
    requestKey: randomUUID(),
  }
  const r = await createOrder(cook, p)
  assert.equal((await createOrder(cook, p)).id, r.id)
  await assert.rejects(
    updateOrder(guest, r.id, { task: 'status', status: 'working', version: 1 })
  )
  await assert.rejects(
    updateOrder(cook, r.id, { task: 'status', status: 'done', version: 1 })
  )
  await updateOrder(cook, r.id, {
    task: 'edit',
    version: 1,
    items: [{ item: dish.slug, quantity: 3 }],
    customer: p.customer,
    note: 'No chilli',
  })
  await sales({ task: 'channels', online: true, desk: true, dining: false })
  await assert.rejects(createOrder(cook, { ...p, requestKey: randomUUID() }))
  for (const [i, status] of ['working', 'ready', 'done'].entries())
    await updateOrder(cook, r.id, { task: 'status', status, version: i + 2 })
  const row = (await orderList(accounts, { query: p.customer })).rows[0]
  assert.equal(row.order_data.subtotal, dish.price * 3)
  await assert.rejects(
    updateOrder(cook, r.id, { task: 'edit', version: 5, items })
  )
  const payment = {
    task: 'collect',
    requestKey: randomUUID(),
    amount: row.charge - 1,
    method: 'cash',
  }
  await Promise.all([
    updateOrder(accounts, r.id, payment),
    updateOrder(accounts, r.id, payment),
  ])
  await assert.rejects(
    updateOrder(accounts, r.id, {
      ...payment,
      requestKey: randomUUID(),
      amount: 2,
    })
  )
  await updateOrder(accounts, r.id, {
    ...payment,
    requestKey: randomUUID(),
    amount: 1,
  })
  const report = await salesReport(owner, start, start)
  assert.equal(report[0].dining, row.charge)
  assert.equal(report[0].collected, row.charge)
  assert.equal(report[0].orders, 1)
  assert.equal((await orderList(owner, { status: 'due' })).total, 0)
  await assert.rejects(orderList(guest, {}))
  await sales({ task: 'channels', online: true, desk: true, dining: true })
})
test('guest order appears in register, posts once to the correct room and prevents premature checkout', async () => {
  const c = await catalog(),
    dish = c.content.find((x) => x.section === 'dining'),
    b = await hold(guest, book)
  const { payLocal } = await import('../server/booking.mjs')
  await payLocal(guest, { id: b.id, method: 'hotel' })
  await changeStatus(owner, { id: b.id, status: 'in_house' })
  const p = {
    kind: 'dining',
    id: b.id,
    item: dish.slug,
    quantity: 2,
    requestKey: randomUUID(),
  }
  await assert.rejects(stayAction({ id: 'other', role: 'guest' }, p))
  const order = await stayAction(guest, p)
  await assert.rejects(changeStatus(owner, { id: b.id, status: 'departed' }))
  for (const [i, status] of ['working', 'ready', 'done'].entries())
    await updateOrder(cook, order.id, {
      task: 'status',
      version: i + 1,
      status,
    })
  await assert.rejects(
    updateOrder(accounts, order.id, {
      task: 'collect',
      method: 'cash',
      amount: 1,
      requestKey: randomUUID(),
    })
  )
  const own = await withIdentity(guest, (tx) =>
    tx.q("select * from requests where kind='dining' and status='done'")
  )
  assert.equal(own.length, 1)
  assert.equal(own[0].booking, b.id)
  const privateRows = await withIdentity(
    { role: 'visitor', id: 'other' },
    (tx) => tx.q("select id from requests where kind='dining'")
  )
  assert.deepEqual(privateRows, [])
  // The same folio includes the served meal in the guest portal and the cashier ledger.
  const bill = await getFolio(guest,b.id)
  assert.equal(bill.balance,b.quote.total+own[0].charge)
  await assert.rejects(getFolio({id:'other',role:'guest'},b.id),/unavailable/)
  await assert.rejects(changeStatus(owner,{id:b.id,status:'departed'}),/Settle/)
  await assert.rejects(settle(cook,b.id,{amount:1}),/denied/)
  const receipt = {method:'cash',amount:500,requestKey:randomUUID()}
  const first = await settle(accounts,b.id,receipt)
  assert.deepEqual(await settle(accounts,b.id,receipt),first)
  await assert.rejects(settle(accounts,b.id,{...receipt,amount:501}),/already used/)
  await settle(accounts,b.id,{method:'wallet',amount:bill.balance-500,requestKey:randomUUID()})
  await changeStatus(owner, { id: b.id, status: 'departed' })
  assert.equal((await getFolio(guest,b.id)).balance,0)
  const cleaner = {id:'hk',role:'housekeeping'}
  const board = await roomBoard(cleaner)
  let room=board.find(r=>r.label===bill.assigned_number)
  assert.ok(room && !room.occupied && room.state==='dirty')
  assert.equal(room.email,undefined)
  await assert.rejects(updatePhysicalRoom(cleaner,room.id,{task:'rename',label:'901',version:room.version}),/denied/)
  for (const state of ['cleaning','inspection','ready']) {
    const data={task:'clean',state,version:room.version}
    await updatePhysicalRoom(cleaner,room.id,data)
    await assert.rejects(updatePhysicalRoom(cleaner,room.id,data),/changed/)
    room=(await roomBoard(cleaner)).find(r=>r.id===room.id)
    assert.equal(room.state,state)
  }
  const before=(await search(book)).find(r=>r.id===room.room).remaining
  await updatePhysicalRoom(owner,room.id,{task:'block',arrival:start,departure:end,reason:'Bathroom repair',version:room.version})
  assert.equal((await search(book)).find(r=>r.id===room.room)?.remaining||0,before-1)
  room=(await roomBoard(owner)).find(r=>r.id===room.id)
  const another=await hold(owner,book,true)
  await assert.rejects(changeStatus(owner,{id:another.id,status:'in_house',physicalId:room.id}),/inspected room/)
  await updatePhysicalRoom(owner,room.id,{task:'release',block:room.work[0].id,version:room.version})
  await changeStatus(owner,{id:another.id,status:'in_house',physicalId:room.id})
  assert.equal((await getFolio(owner,another.id)).assigned_number,room.label)
  const second=await hold(owner,book,true)
  await assert.rejects(changeStatus(owner,{id:second.id,status:'in_house',physicalId:room.id}),/inspected room/)
})
test('website editor, access controls, stale revisions and reservation amendments', async () => {
  const c = await catalog(),
    a = {
      ...c.appearance,
      group: 'Coastal group',
      showOffers: false,
      gallery: [],
      copy: { 'Find your room': { en: 'Choose a room', bn: 'রুম বাছুন' } },
    }
  await assert.rejects(admin(cook, { action: 'appearance', data: a }))
  await admin(owner, { action: 'appearance', data: a })
  assert.equal((await catalog()).appearance.group, a.group)
  await assert.rejects(admin(owner, { action: 'appearance', data: a }))
  const b = await admin(owner, {
    action: 'manual',
    data: {
      ...book,
      arrival: addDays(start, 8),
      departure: addDays(start, 10),
    },
  })
  const change = {
    ...book,
    arrival: addDays(start, 9),
    departure: addDays(start, 12),
    name: 'Updated guest',
    requests: 'Late arrival',
    reason: 'Guest requested a new date',
    revision: 0,
  }
  await admin(owner, { action: 'amend', id: b.id, data: change })
  await assert.rejects(
    admin(owner, { action: 'amend', id: b.id, data: change })
  )
  const saved = (await desk(owner)).bookings.find((x) => x.id === b.id)
  assert.equal(saved.quote.nights, 3)
  assert.equal(saved.details.name, change.name)
  assert.ok(
    (await listReservations(owner, { query: change.name })).rows.some(
      (row) => row.id === b.id
    )
  )
  await assert.rejects(listReservations(guest, {}))
})
