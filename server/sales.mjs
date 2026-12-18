import { z } from 'zod'
import { demoAdvancePlan, validateAdvancePlan } from './rate-plans.mjs'
import { withIdentity } from './db.mjs'
import {
  day,
  today,
  addDays,
  insist,
  permit,
  text,
  integer,
  uid,
} from './validation.mjs'

export async function salesSettings(tx, lock = false) {
  const row = await tx.one(
    "select data from settings where id='sales'" + (lock ? ' for share' : '')
  )
  return { ...row.data, advance: row.data.advance ?? demoAdvancePlan() }
}
export function applicableRules(sales, room, channel, arrival, departure) {
  return sales.rules.filter(
    (r) =>
      (r.room === '*' || r.room === room) &&
      (r.channel === 'all' || r.channel === channel) &&
      r.from < departure &&
      r.to >= arrival
  )
}
export function saleAllowed(sales, room, channel, arrival, departure, nights) {
  if (!sales[channel]) return false
  return applicableRules(sales, room, channel, arrival, departure).every(
    (r) => !r.closed && nights >= r.minimum
  )
}
export function nightlyOverride(rules, date) {
  // A channel-specific rate takes precedence over the same room's general rate.
  const matches = rules.filter(
    (r) => r.rate !== null && r.from <= date && date <= r.to
  )
  return (matches.find((r) => r.channel !== 'all') || matches[0])?.rate
}
export async function editSales(user, p) {
  permit(user, 'owner', 'manager')
  return withIdentity(user, async (tx) => {
    const s = (
      await tx.one("select data from settings where id='sales' for update")
    ).data
    insist(
      p.version === s.version,
      'Sales settings changed. Refresh before saving.',
      409
    )
    if (p.task === 'advance') {
      s.advance = validateAdvancePlan(p)
    } else if (p.task === 'channels') {
      for (const channel of ['online', 'desk', 'dining'])
        s[channel] = z.boolean().parse(p[channel])
    } else if (p.task === 'remove') {
      insist(
        s.rules.some((r) => r.id === p.id),
        'Rule no longer exists',
        404
      )
      s.rules = s.rules.filter((r) => r.id !== p.id)
    } else {
      insist(p.task === 'rule', 'Unknown sales action')
      const id = p.id ? text(p.id, 1, 80) : uid('rule-'),
        room = text(p.room, 1, 80)
      const from = day(p.from),
        to = day(p.to)
      insist(
        from <= to && to >= today() && to <= addDays(today(), 730),
        'Choose a valid sales window within two years'
      )
      const r = {
        id,
        room,
        from,
        to,
        name: text(p.name, 1, 100),
        channel: z.enum(['all', 'online', 'desk']).parse(p.channel),
        minimum: integer(p.minimum, 1, 30),
        closed: z.boolean().parse(p.closed),
        rate:
          p.rate === '' || p.rate == null ? null : integer(p.rate, 1, 999999),
      }
      if (room !== '*') {
        const found = await tx.one('select data from rooms where id=$1', [room])
        insist(found, 'Room not found')
        if (r.rate !== null)
          insist(
            r.rate >= found.data.floor && r.rate <= found.data.ceiling,
            'Rate outside owner limits'
          )
      } else insist(r.rate === null, 'Select one room type for a rate override')
      insist(
        !s.rules.some(
          (x) =>
            x.id !== id &&
            x.room === room &&
            x.channel === r.channel &&
            x.rate !== null &&
            r.rate !== null &&
            x.from <= to &&
            from <= x.to
        ),
        'Overlapping rate overrides for the same channel'
      )
      if (p.id)
        insist(
          s.rules.some((x) => x.id === id),
          'Rule not found',
          404
        )
      else insist(s.rules.length < 250, 'Remove old rules before adding more')
      s.rules = [...s.rules.filter((x) => x.id !== id), r]
    }
    s.version++
    await tx.q("update settings set data=$1 where id='sales'", [s])
    await tx.audit('sales.' + p.task, p.id || 'property')
    return { ok: true }
  })
}
