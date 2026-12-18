import { attribution } from './marketing.mjs'
import { advancePlan, changedRate, flexiblePlan, refundDeadline, stampQuote } from './rate-plans.mjs'
import { assignRoom, releaseRoom } from './room-desk.mjs'
import { stayBill } from './folio.mjs'
import { privileged } from './db.mjs'
import { verifiedGuest } from './auth.mjs'
import {
  addDays,
  dates,
  days,
  email,
  hosted,
  insist,
  integer,
  permit,
  text,
  today,
  uid,
} from './validation.mjs'
import {
  applicableRules,
  salesSettings,
  nightlyOverride,
  saleAllowed,
} from './sales.mjs'
import { createOrder } from './orders.mjs'
import { randomUUID, randomInt } from 'node:crypto'

const live =
  "(status in ('confirmed','in_house') or (status='hold' and expires>now()))"
export async function nightlyStock(tx, room, arrival, departure, exceptBooking = null) {
  // All sales channels count the same inventory per night, with checkout day excluded.
  return tx.q(`with stock as (select n::date::text as day, ($5::int -
    (select count(*) from bookings where room=$1 and arrival<=n and departure>n and ($4::text is null or id<>$4) and ${live}) -
    (select coalesce(sum(units),0) from blocks where room=$1 and arrival<=n and departure>n) -
    (select coalesce(sum(units),0) from channel_stays where room=$1 and not cancelled and arrival<=n and departure>n)
    )::int as remaining from generate_series($2::date,$3::date-1,interval '1 day') n)
    select day,greatest(0,remaining) as available,greatest(0,-remaining) as shortfall from stock order by day`,
    [room.id,arrival,departure,exceptBooking,room.data.units])
}
export async function availability(tx, room, arrival, departure, exceptBooking = null) {
  const nights = await nightlyStock(tx,room,arrival,departure,exceptBooking)
  return Math.min(...nights.map(n=>n.available))
}
export async function quote(tx, p, room, settings, rules = [], plan = flexiblePlan(settings)) {
  const { arrival, departure } = dates(p.arrival, p.departure),
    guests = integer(p.guests, 1, 12),
    nights = days(arrival, departure)
  insist(
    room?.data.active && guests <= room.data.capacity,
    'Room does not fit this party'
  )
  const r = room.data,
    nightly = []
  let offer = null
  const code = String(p.promo || '')
    .trim()
    .toUpperCase()
  if (code) {
    offer = (
      await tx.one('select data from offers where id=$1', [text(code, 1, 32)])
    )?.data
    insist(
      offer?.active &&
        (!offer.from || arrival >= offer.from) &&
        (!offer.to || addDays(departure, -1) <= offer.to) &&
        nights >= offer.minNights,
      'Offer does not apply to these dates'
    )
  }
  for (let i = 0; i < nights; i++) {
    const date = addDays(arrival, i),
      weekday = new Date(date + 'T00:00:00Z').getUTCDay()
    const scheduled =
      r.seasonFrom && date >= r.seasonFrom && date <= r.seasonTo
        ? r.seasonRate
        : [5, 6].includes(weekday)
          ? r.weekend
          : r.base
    const raw = nightlyOverride(rules, date) ?? scheduled
    const rate = Math.max(
      r.floor,
      Math.min(
        r.ceiling,
        Math.round(raw * (100 - (offer?.percent || 0)) * (100 - plan.discount) / 10000)
      )
    )
    nightly.push({ date, rate })
  }
  const selected = Array.isArray(p.extras) ? [...new Set(p.extras)] : []
  insist(
    selected.every((k) => ['breakfast', 'pickup', 'extraBed'].includes(k)),
    'Unknown extra'
  )
  const extras = selected.map((key) => ({
    key,
    amount:
      settings[key] *
      (key === 'breakfast' ? guests * nights : key === 'extraBed' ? nights : 1),
  }))
  const roomTotal = nightly.reduce((sum, n) => sum + n.rate, 0),
    subtotal = roomTotal + extras.reduce((sum, e) => sum + e.amount, 0)
  const service = Math.round((subtotal * settings.service) / 100),
    tax = Math.round(((subtotal + service) * settings.tax) / 100)
  const snapshot = {
    arrival,
    departure,
    guests,
    nights,
    roomTotal,
    nightly,
    extras,
    service,
    tax,
    total: subtotal + tax + service,
    promo: code,
    ratePlan: plan,
    currency: 'BDT',
    payAtHotel: !plan.prepaid && settings.payHotel,
    refundUntil: plan.refundable ? refundDeadline(arrival, settings.checkin, plan.hours) : null,
    cutoff: plan.hours,
    checkin: settings.checkin,
    roomName: r.en,
    roomNameBn: r.bn,
  }
  return { ...snapshot, termsKey: stampQuote(room.id, snapshot) }
}
export async function search(p) {
  dates(p.arrival, p.departure)
  return privileged(async (tx) => {
    const s = (await tx.one("select data from settings where id='property'"))
      .data
    const sales = await salesSettings(tx)
    const out = []
    for (const room of await tx.q(
      "select * from rooms order by (data->>'base')::int"
    )) {
      if (
        !saleAllowed(
          sales,
          room.id,
          'online',
          p.arrival,
          p.departure,
          days(p.arrival, p.departure)
        ) ||
        !room.data.active ||
        integer(p.guests, 1, 12) > room.data.capacity ||
        (p.room && p.room !== room.id)
      )
        continue
      const remaining = await availability(tx, room, p.arrival, p.departure)
      if (!remaining) continue
      const rules = applicableRules(sales, room.id, 'online', p.arrival, p.departure)
      const baseQuote = await quote(tx, p, room, s, rules)
      const result = { id: room.id, remaining, quote: baseQuote }
      if (p.compareRates === true && p.room === room.id) {
        const advance = advancePlan(sales)
        result.alternatives = advance ? [await quote(tx, p, room, s, rules, advance)] : []
      }
      out.push(result)
    }
    return out
  })
}
// রুমের একই সারি লক করে স্টক পরীক্ষা ও হোল্ড একই ট্রানজ্যাকশনে করা হয়।
export async function hold(user, p, manual = false) {
  const { arrival, departure } = dates(p.arrival, p.departure),
    roomId = text(p.room, 1, 80)
  const details = {
      name: text(p.name, 2, 100),
      phone: text(p.phone, 6, 30),
      arrivalTime: text(p.arrivalTime || '', 0, 16),
      requests: text(p.requests || '', 0, 800),
      marketing: p.marketing === true,
      ...(manual ? {} : { attribution: attribution(p.attribution) }),
    },
    address = email(p.email)
  if (hosted() && !manual)
    insist(user.role === 'guest' && user.id === await verifiedGuest(address),
      'Verify this email before placing a reservation.', 403)
  return privileged(async (tx) => {
    const room = await tx.one('select * from rooms where id=$1 for update', [
      roomId,
    ])
    const s = (await tx.one("select data from settings where id='property'"))
      .data
    const attempt = p.requestKey ? text(p.requestKey, 20, 80) : null
    if (attempt && !manual) {
      const previous = await tx.one(
        'select id,quote,expires,status from bookings where owner_id=$1 and client_key=$2',
        [user.id, attempt]
      )
      if (previous) {
        if (p.termsKey && previous.quote.termsKey !== p.termsKey) throw changedRate()
        insist(
          previous.status === 'hold' &&
            new Date(previous.expires).getTime() > Date.now(),
          'Reservation expired. Start a fresh booking.',
          409
        )
        return {
          id: previous.id,
          quote: previous.quote,
          expires: new Date(previous.expires).getTime(),
        }
      }
    }
    if (hosted() && !manual) {
      // Serialize the per-account limit even when two different room types are requested.
      await tx.q('select pg_advisory_xact_lock(hashtext($1))', [user.id])
      const active = await tx.one("select count(*)::int as count from bookings where owner_id=$1 and status='hold' and expires>now()", [user.id])
      insist(active.count < 2, 'Finish an existing reservation or wait for its hold to expire.', 429)
    }
    const sales = await salesSettings(tx, true),
      channel = manual ? 'desk' : 'online'
    insist(
      saleAllowed(
        sales,
        roomId,
        channel,
        arrival,
        departure,
        days(arrival, departure)
      ),
      'Room sales are closed or the stay is shorter than the sales rule allows.',
      409
    )
    const requested = p.ratePlan ?? 'flexible'
    const plan = requested === 'flexible' ? flexiblePlan(s) : requested === 'advance' && !manual ? advancePlan(sales) : null
    if (!plan) throw changedRate()
    const snapshot = await quote(
      tx,
      p,
      room,
      s,
      applicableRules(sales, roomId, channel, arrival, departure),
      plan
    )
    if ((p.termsKey != null || plan.prepaid) && p.termsKey !== snapshot.termsKey) throw changedRate()
    insist(
      (await availability(tx, room, arrival, departure)) > 0,
      'This room has just sold out. Choose another room.',
      409
    )
    const id = uid('HK-').toUpperCase(),
      owner = manual ? uid('unclaimed_') : user.id
    await tx.q(
      `insert into bookings(id,owner_id,email,room,arrival,departure,guests,status,expires,quote,details,code,source)
      values($1,$2,$3,$4,$5,$6,$7,$8,now()+interval '15 minutes',$9,$10,$11,$12)`,
      [
        id,
        owner,
        address,
        roomId,
        arrival,
        departure,
        snapshot.guests,
        manual ? 'confirmed' : 'hold',
        snapshot,
        details,
        String(randomInt(100000, 1000000)),
        manual ? 'phone' : 'direct',
      ]
    )
    if (attempt && !manual)
      await tx.q('update bookings set client_key=$1 where id=$2', [attempt, id])
    await tx.audit(manual ? 'booking.phone.' + user.id : 'booking.hold', id)
    return { id, quote: snapshot, expires: Date.now() + 900000 }
  })
}
export async function payLocal(user, p) {
  const method = text(p.method)
  insist(
    [
      'hotel',
      'demo-bKash',
      'demo-Nagad',
      'demo-Rocket',
      'demo-card',
      'demo-fail',
    ].includes(method),
    'Unsupported method'
  )
  return privileged(async (tx) => {
    const b = await tx.one(
      'select * from bookings where id=$1 and owner_id=$2 for update',
      [text(p.id), user.id]
    )
    insist(b, 'Booking unavailable', 404)
    if (b.status === 'confirmed') return { id: b.id, ok: true }
    insist(
      b.status === 'hold' && new Date(b.expires).getTime() > Date.now(),
      'Reservation expired. Please search again.',
      409
    )
    const s = (await tx.one("select data from settings where id='property'"))
      .data
    insist(
      method === 'hotel' ? !b.quote.ratePlan?.prepaid && (b.quote.payAtHotel ?? s.payHotel) : !hosted(),
      'Payment method unavailable'
    )
    const failed = method === 'demo-fail'
    await tx.q('update bookings set status=$2 where id=$1', [
      b.id,
      failed ? 'expired' : 'confirmed',
    ])
    await tx.q(
      'insert into payments(id,booking,amount,method,status) values($1,$2,$3,$4,$5)',
      [
        uid('pay_'),
        b.id,
        method === 'hotel' || failed ? 0 : b.quote.total,
        method,
        failed ? 'failed' : method === 'hotel' ? 'due' : 'simulated',
      ]
    )
    await tx.audit(
      failed
        ? 'payment.test_declined'
        : method === 'hotel'
          ? 'booking.pay_at_hotel'
          : 'payment.test_approved',
      b.id
    )
    return { id: b.id, ok: !failed }
  })
}
async function queueEligibleRefund(tx, b) {
  if (b.quote.ratePlan?.refundable === false) return
  // Pre-upgrade bookings retain the cancellation terms stored in their original quote.
  const deadline = b.quote.refundUntil ?? refundDeadline(b.start, b.quote.checkin || '14:00', b.quote.cutoff ?? 48)
  const eligible = Date.now() <= Date.parse(deadline)
  const paid = await tx.one(
    "select coalesce(sum(amount),0)::int as amount from payments where booking=$1 and status in ('verified','simulated','received')",
    [b.id]
  )
  if (eligible && paid.amount > 0)
    await tx.q(
      "insert into requests(id,booking,kind,message,status,charge) values($1,$2,'refund','Cancellation within policy','open',$3)",
      [uid(), b.id, paid.amount]
    )
}
export async function stayAction(user, p) {
  if (p.kind === 'dining')
    return createOrder(
      user,
      {
        booking: p.id,
        requestKey: p.requestKey || randomUUID(),
        items: [{ item: p.item, quantity: p.quantity }],
        note: p.note,
      },
      true
    )
  return privileged(async (tx) => {
    const b = await tx.one(
      'select *,arrival::text as start,departure::text as finish from bookings where id=$1 and owner_id=$2 for update',
      [text(p.id), user.id]
    )
    insist(b, 'Booking unavailable', 404)
    if (p.kind === 'cancel') {
      insist(
        b.status === 'confirmed' || b.status === 'hold',
        'Booking cannot be cancelled'
      )
      await tx.q("update bookings set status='cancelled' where id=$1", [b.id])
      await queueEligibleRefund(tx, b)
    } else if (p.kind === 'review') {
      insist(b.status === 'departed', 'Reviews open after checkout')
      await tx.q(
        'insert into reviews(id,booking,author,score,message) values($1,$2,$3,$4,$5)',
        [
          uid(),
          b.id,
          b.details.name.split(' ')[0],
          integer(p.score, 1, 5),
          text(p.message, 3, 600),
        ]
      )
    } else {
      insist(
        ['confirmed', 'in_house'].includes(b.status),
        'This stay is no longer active'
      )
      const kind = text(p.kind)
      insist(
        [
          'date_change',
          'checkin',
          'housekeeping',
          'maintenance',
          'dining',
          'chat',
          'checkout',
          'feedback',
        ].includes(kind),
        'Unknown request'
      )
      if (['housekeeping', 'maintenance', 'dining', 'checkout'].includes(kind))
        insist(
          b.status === 'in_house',
          'Available after reception checks you in'
        )
      const message = text(p.message || kind, 1, 800),
        charge = 0
      await tx.q(
        "insert into requests(id,booking,kind,message,status,charge) values($1,$2,$3,$4,'open',$5)",
        [uid(), b.id, kind, message, charge]
      )
    }
    await tx.audit('guest.' + p.kind, b.id)
    return { ok: true }
  })
}
export async function changeStatus(user, p) {
  permit(user, 'owner', 'manager', 'reception')
  return privileged(async (tx) => {
    const b = await tx.one(
      'select *,arrival::text as start,departure::text as finish from bookings where id=$1 for update',
      [text(p.id)]
    )
    const allowed = {
      confirmed: ['in_house', 'no_show', 'cancelled'],
      in_house: ['departed'],
    }
    insist(
      b && allowed[b.status]?.includes(p.status),
      'Invalid booking transition'
    )
    if (p.status === 'in_house') {
      insist(
        b.start <= today() && today() < b.finish,
        'Check-in is available during the booked stay'
      )
      await assignRoom(tx,b,p.physicalId)
    }
    if (p.status === 'departed') {
      const unfinished = await tx.one(
        "select id from requests where booking=$1 and kind='dining' and status in ('open','working','ready') limit 1",
        [b.id]
      )
      insist(
        !unfinished,
        'Serve or cancel the open dining orders before checkout.',
        409
      )
      const bill = await stayBill(tx,b)
      insist(bill.balance === 0, 'Settle the stay bill before checkout. Balance (BDT) '+bill.balance, 409)
    }
    if (p.status === 'no_show')
      insist(b.start <= today(), 'Arrival date has not been reached')
    await tx.q('update bookings set status=$2 where id=$1', [b.id, p.status])
    if (p.status === 'cancelled') await queueEligibleRefund(tx, b)
    if (p.status === 'departed') {
      const s = (await tx.one("select data from settings where id='property'"))
        .data
      await tx.q('insert into points values($1,$2,$3) on conflict do nothing', [
        b.id,
        b.owner_id,
        Math.floor(b.quote.total / s.pointsPer),
      ])
      await releaseRoom(tx,b)
    }
    await tx.audit('staff.' + user.id + '.' + p.status, b.id)
    return { ok: true }
  })
}
