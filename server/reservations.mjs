import { randomInt } from 'node:crypto'
import { privileged, withIdentity } from './db.mjs'
import { flexiblePlan } from './rate-plans.mjs'
import { availability, quote } from './booking.mjs'
import { applicableRules, salesSettings, saleAllowed } from './sales.mjs'
import {
  permit,
  insist,
  email,
  text,
  integer,
  dates,
  days,
  uid,
} from './validation.mjs'

// Search across the entire register, including bookings older than the dashboard snapshot.
export async function listReservations(user, p) {
  permit(user, 'owner', 'manager', 'reception', 'accounts')
  const page = integer(p.page || 1, 1, 100000),
    query = text(p.query || '', 0, 120)
  return withIdentity(user, async (tx) => {
    const rows = await tx.q(
      `select id,email,room,assigned_number,arrival::text,departure::text,guests,case when status='hold' and expires<=now() then 'expired' else status end as status,quote,details,source,count(*) over()::int as matches
      from bookings where $1='' or position(lower($1) in lower(concat_ws(' ',id,email,details->>'name',details->>'phone'))) > 0
      order by created desc,id limit 25 offset $2`,
      [query, (page - 1) * 25]
    )
    return { rows, total: rows[0]?.matches || 0 }
  })
}
export async function amendReservation(user, id, p) {
  permit(user, 'owner', 'manager', 'reception')
  const reason = text(p.reason, 3, 240)
  return privileged(async (tx) => {
    const b = await tx.one(
      'select *,arrival::text as start,departure::text as finish from bookings where id=$1 for update',
      [id]
    )
    insist(
      b && ['confirmed', 'in_house'].includes(b.status),
      'Only active bookings can be amended',
      409
    )
    insist(
      (b.details.revision || 0) === p.revision,
      'Reservation was edited elsewhere. Reload the latest booking.',
      409
    )
    const address = email(p.email),
      phone = text(p.phone, 6, 30),
      name = text(p.name, 2, 100),
      roomId = text(p.room, 1, 80),
      guests = integer(p.guests, 1, 12)
    const reprice =
      roomId !== b.room ||
      b.start !== p.arrival ||
      b.finish !== p.departure ||
      guests !== b.guests
    let snapshot = b.quote
    if (reprice) {
      insist(
        b.status === 'confirmed',
        'Stay dates and room are fixed after check-in',
        409
      )
      const { arrival, departure } = dates(p.arrival, p.departure)
      const room = await tx.one('select * from rooms where id=$1 for update', [
        roomId,
      ])
      const sales = await salesSettings(tx, true)
      insist(
        room &&
          saleAllowed(
            sales,
            roomId,
            'desk',
            arrival,
            departure,
            days(arrival, departure)
          ),
        'New stay does not meet current sales rules',
        409
      )
      insist(
        (await availability(tx, room, arrival, departure, id)) > 0,
        'No stock for the amended stay',
        409
      )
      const settings = (
        await tx.one("select data from settings where id='property'")
      ).data
      snapshot = await quote(
        tx,
        {
          arrival,
          departure,
          guests,
          promo: b.quote.promo,
          extras: b.quote.extras.map((x) => x.key),
        },
        room,
        { ...settings, checkin: b.quote.checkin ?? settings.checkin, payHotel: b.quote.payAtHotel ?? settings.payHotel },
        applicableRules(sales, roomId, 'desk', arrival, departure),
        b.quote.ratePlan ?? flexiblePlan({cutoff: b.quote.cutoff ?? settings.cutoff})
      )
      const paid = await tx.one(
        "select coalesce(sum(amount),0)::int as n from payments where booking=$1 and status in ('received','verified','simulated','refunded')",
        [id]
      )
      insist(
        snapshot.total >= paid.n,
        'Resolve the credit balance before reducing the booking value',
        409
      )
    }
    // Reassign access on an email correction. The new address must complete OTP to claim the stay.
    const identityChanged = address !== b.email
    const details = {
      ...b.details,
      name,
      phone,
      requests: text(p.requests || '', 0, 800),
      revision: (b.details.revision || 0) + 1,
    }
    await tx.q(
      'update bookings set email=$2,room=$3,arrival=$4,departure=$5,guests=$6,quote=$7,details=$8,owner_id=$9,code=$10 where id=$1',
      [
        id,
        address,
        roomId,
        p.arrival,
        p.departure,
        guests,
        snapshot,
        details,
        identityChanged ? uid('unclaimed_') : b.owner_id,
        identityChanged ? String(randomInt(100000, 1000000)) : b.code,
      ]
    )
    await tx.audit(
      'reservation.amend.' + user.id,
      id +
        ' · ' +
        b.start +
        '/' +
        b.finish +
        ' → ' +
        p.arrival +
        '/' +
        p.departure +
        ' · BDT ' +
        b.quote.total +
        ' → ' +
        snapshot.total +
        ' · ' +
        reason
    )
    return { id, total: snapshot.total }
  })
}
