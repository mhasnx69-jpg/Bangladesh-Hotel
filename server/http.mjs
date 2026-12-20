import { hosted, insist, Problem } from './validation.mjs'
import { throttle } from './auth.mjs'
export function checkHost(req) {
  const value = req.headers.host || ''
  const local = /^(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/i.test(value)
  if (hosted()) {
    insist(
      process.env.APP_ORIGIN === 'https://' + value &&
        URL.canParse(process.env.APP_ORIGIN) &&
        new URL(process.env.APP_ORIGIN).origin === process.env.APP_ORIGIN,
      'Host unavailable',
      403
    )
    return process.env.APP_ORIGIN
  }
  insist(local, 'Local preview accepts loopback hosts only', 403)
  return 'http://' + value
}
// Only trust a forwarded address when a known proxy sets it; otherwise use the socket.
export function clientIp(req) {
  return hosted() && process.env.VERCEL
    ? String(req.headers['x-vercel-forwarded-for'] || 'unknown').split(',')[0].trim()
    : req.socket?.remoteAddress || 'local'
}
// Per-address budget for endpoints called by partners rather than the browser.
export async function limitCaller(req, name, limit, seconds = 600) {
  await throttle('caller:' + name + ':' + clientIp(req), limit, seconds)
}
export async function guard(req, op) {
  const origin = checkHost(req)
  insist(req.method === 'POST', 'Use POST', 405)
  insist(
    req.headers.origin === origin &&
      (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin') &&
      req.headers['content-type']?.split(';')[0] === 'application/json',
    'Invalid request origin or content type',
    403
  )
  const ip = clientIp(req)
  const budgets = {
    otpSend: 12,
    otpVerify: 25,
    staffLogin: 15,
    enrollStart: 16,
    enrollFinish: 12,
    factorSetupStart: 16,
    factorSetupFinish: 12,
    hold: 25,
    enquiry: 15,
    search: 240,
    admin: 120,
  }
  // Only known actions create rate counters. Unknown requests cannot grow the limits table.
  const allowed = ['calendar', 'me', 'logout', 'catalog', 'photo', 'pay', 'gateway', 'account',
    'profile', 'stay', 'reservations', 'folio', 'orders', 'salesReport', 'desk']
  insist(Object.hasOwn(budgets, op) || allowed.includes(op), 'Unknown action', 400)
  await throttle('request:' + ip + ':' + op, budgets[op] ?? 160, 600)
}
export function problem(res, error) {
  const known = error instanceof Problem
  const status =
    (known && error.status) ||
    (error.name === 'ZodError' ||
    error.code === '23505' ||
    error.code === '23514'
      ? 400
      : error.code === '42501'
        ? 403
        : 500)
  if (status >= 500)
    console.error(
      '[hotel]',
      error.name,
      error.code || '',
      known ? error.message : 'Server operation failed'
    )
  res
    .status(status)
    .json({
      ...(error.reason === 'RATE_CHANGED' ? { reason: error.reason } : {}),
      error: known
        ? error.message
        : status === 400
          ? 'Check the fields or choose a unique value.'
          : status === 403
            ? 'Access denied'
            : 'Service unavailable. Please retry.',
    })
}
