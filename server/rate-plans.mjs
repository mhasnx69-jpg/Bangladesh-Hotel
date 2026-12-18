import { createHash } from 'node:crypto'
import { z } from 'zod'
import { gatewayReady } from './gateway.mjs'
import { hosted, integer, Problem, text } from './validation.mjs'

export function demoAdvancePlan() {
  return {
    enabled: !hosted(), en: 'Advance purchase', bn: 'আগাম পরিশোধ',
    discount: 8, refundable: false, hours: 72,
  }
}

export function validateAdvancePlan(p) {
  return {
    enabled: z.boolean().parse(p.enabled),
    en: text(p.en, 2, 64),
    bn: text(p.bn, 2, 80),
    discount: integer(p.discount, 0, 50),
    refundable: z.boolean().parse(p.refundable),
    hours: integer(p.hours, 0, 720),
  }
}

export function flexiblePlan(property) {
  return {
    id: 'flexible', en: 'Flexible rate', bn: 'ফ্লেক্সিবল রেট',
    discount: 0, prepaid: false, refundable: true, hours: property.cutoff ?? 48,
  }
}

export function advancePlan(sales) {
  const p = sales.advance
  if (!p.enabled || (hosted() && !gatewayReady())) return null
  return {
    id: 'advance', en: p.en, bn: p.bn,
    discount: p.discount, prepaid: true, refundable: p.refundable, hours: p.refundable ? p.hours : 0,
  }
}

// The property uses Dhaka time even when a guest is booking from another time zone.
export function refundDeadline(arrival, checkin, hours) {
  const localCheckin = Date.parse(arrival + 'T' + checkin + ':00+06:00')
  return new Date(localCheckin - hours * 3600000).toISOString()
}

export function stampQuote(roomId, quote) {
  // Bind the guest's selection to the server price AND terms. A fresh hold still rechecks inventory.
  const canonical = [roomId, quote.arrival, quote.departure, quote.guests, quote.promo,
    quote.nightly.map(n => [n.date, n.rate]), quote.extras.map(e => [e.key, e.amount]),
    quote.service, quote.tax, quote.total, quote.checkin, quote.payAtHotel, quote.refundUntil,
    quote.ratePlan.id, quote.ratePlan.en, quote.ratePlan.bn, quote.ratePlan.prepaid,
    quote.ratePlan.refundable, quote.ratePlan.discount, quote.ratePlan.hours]
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex')
}

export function changedRate() {
  const err = new Problem(409, 'Rates or booking terms changed. Review the current options before holding a room.')
  err.reason = 'RATE_CHANGED'
  return err
}

