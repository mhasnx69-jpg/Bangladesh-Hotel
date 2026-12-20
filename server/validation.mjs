import { randomBytes } from 'node:crypto'
import { z } from 'zod'
export class Problem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function insist(condition, message, status = 400) {
  if (!condition) throw new Problem(status, message)
}
export function permit(user, ...roles) {
  insist(roles.includes(user.role), 'Access denied', 403)
}
export const uid = (prefix = '') => prefix + randomBytes(12).toString('hex')
export const text = (value, min = 1, max = 400) =>
  z.string().trim().min(min).max(max).parse(value)
export const integer = (v, min, max) =>
  z.coerce.number().int().min(min).max(max).parse(v)
export const email = (v) =>
  z
    .email()
    .max(254)
    .parse(
      String(v || '')
        .trim()
        .toLowerCase()
    )
export const day = (v) => z.iso.date().parse(v)
export const today = () =>
  new Date(Date.now() + 6 * 3600000).toISOString().slice(0, 10)
export const addDays = (d, n) =>
  new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000)
    .toISOString()
    .slice(0, 10)
export const days = (a, b) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
export function dates(a, b) {
  const arrival = day(a),
    departure = day(b)
  insist(
    arrival >= today() &&
      arrival <= addDays(today(), 730) &&
      days(arrival, departure) >= 1 &&
      days(arrival, departure) <= 30,
    'Choose a future stay of 1–30 nights'
  )
  return { arrival, departure }
}
export const roles = [
  'owner',
  'admin','manager',
  'reception',
  'accounts',
  'housekeeping',
  'maintenance',
  'restaurant',
  'marketing',
]
export const hosted = () =>
  process.env.HOTEL_MODE === 'hosted' || Boolean(process.env.VERCEL || process.env.DATABASE_URL)
export const publicUser = { id: 'visitor', role: 'public' }
