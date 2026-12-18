import { createHash, timingSafeEqual } from 'node:crypto'
import { privileged } from './db.mjs'
import { hosted, insist, text, uid } from './validation.mjs'
export const gatewayReady = () =>
  Boolean(
    (process.env.SSLC_ENV !== 'live' || hosted()) &&
    (process.env.VERCEL_ENV !== 'production' || process.env.SSLC_ENV === 'live') &&
    process.env.SSLC_STORE_ID &&
    process.env.SSLC_STORE_PASSWORD &&
    /^https:\/\//.test(process.env.APP_ORIGIN || '')
  )
const domain = () =>
  process.env.SSLC_ENV === 'live'
    ? 'securepay.sslcommerz.com'
    : 'sandbox.sslcommerz.com'
function merchant() {
  return {
    store_id: process.env.SSLC_STORE_ID,
    store_passwd: process.env.SSLC_STORE_PASSWORD,
  }
}
// The merchant API requires query parameters. Keep URLs and credentials out of logs and redirects.
export async function refundGateway(fields) {
  insist(gatewayReady(), 'Configure the merchant gateway first', 409)
  const params = new URLSearchParams({ ...merchant(), ...fields, format:'json', v:'1' })
  const response = await fetch('https://' + domain() + '/validator/api/merchantTransIDvalidationAPI.php?' + params,
    {signal:AbortSignal.timeout(10000),redirect:'error',cache:'no-store'})
  insist(response.ok, 'Gateway response unavailable', 502)
  return response.json()
}
export async function startGateway(user, p) {
  insist(gatewayReady(), 'Gateway unavailable', 503)
  const address=text(p.address,3,150), city=text(p.city,2,60), country=text(p.country,2,60)
  const attempt = await privileged(async (tx) => {
    const booking = await tx.one(
      "select * from bookings where id=$1 and owner_id=$2 and status='hold' and expires>now() for update",
      [text(p.id),user.id])
    insist(booking,'Hold expired',409)
    const old = await tx.one("select id,data from payments where booking=$1 and method='sslcommerz' and status='pending' order by created desc limit 1",[booking.id])
    if(old) {
      insist(old.data.checkoutUrl,'A checkout session is being verified. Check your reservation before retrying.',409)
      return {url:old.data.checkoutUrl}
    }
    const id=uid('HK')
    await tx.q("insert into payments(id,booking,amount,method,status) values($1,$2,$3,'sslcommerz','pending')",[id,booking.id,booking.quote.total])
    return {id,booking}
  })
  if(attempt.url) return {url:attempt.url}
  const {id,booking:b}=attempt
  const endpoint = process.env.APP_ORIGIN + '/api/gateway'
  const params = new URLSearchParams({
    ...merchant(),
    total_amount: String(b.quote.total),
    currency: 'BDT',
    tran_id: id,
    success_url: endpoint + '?event=success',
    fail_url: endpoint + '?event=fail',
    cancel_url: endpoint + '?event=cancel',
    ipn_url: endpoint + '?event=ipn',
    cus_name: b.details.name,
    cus_email: b.email,
    cus_phone: b.details.phone,
    cus_add1: address,
    cus_city: city,
    cus_country: country,
    shipping_method: 'NO',
    product_name: 'Room reservation',
    product_category: 'Hospitality',
    product_profile: 'non-physical-goods',
  })
  const response = await fetch(
    'https://' + domain() + '/gwprocess/v4/api.php',
    { method: 'POST', body: params, signal: AbortSignal.timeout(10000), redirect:'error' }
  )
  const data = await response.json()
  if (data.status === 'FAILED') await privileged(tx=>tx.q("update payments set status='failed' where id=$1 and status='pending'",[id]))
  insist(
    data.status === 'SUCCESS' && data.GatewayPageURL,
    'Gateway did not create a session',
    502
  )
  const url = new URL(data.GatewayPageURL)
  insist(
    url.protocol === 'https:' && url.hostname === domain(),
    'Invalid gateway destination',
    502
  )
  await privileged(tx=>tx.q("update payments set data=$2 where id=$1 and status='pending'",[id,{checkoutUrl:url.href}]))
  return { url: url.href }
}
const md5 = (v) => createHash('md5').update(v).digest('hex')
export async function callback(input) {
  insist(gatewayReady(), 'Unavailable', 503)
  const keyList = text(input.verify_key, 1, 2000).split(',')
  const fields = Object.fromEntries(
    keyList
      .filter((k) => Object.hasOwn(input, k) && typeof input[k] === 'string')
      .map((k) => [k, input[k]])
  )
  fields.store_passwd = md5(process.env.SSLC_STORE_PASSWORD)
  const expected = md5(
    Object.keys(fields)
      .sort()
      .map((k) => k + '=' + fields[k])
      .join('&')
  )
  const signature = text(input.verify_sign, 32, 32)
  insist(
    /^[a-f0-9]{32}$/.test(signature) &&
      timingSafeEqual(Buffer.from(expected), Buffer.from(signature)),
    'Invalid gateway signature',
    403
  )
  const val = text(input.val_id, 1, 128)
  const query = new URLSearchParams({
    ...merchant(),
    val_id: val,
    format: 'json',
  })
  const resp = await fetch(
    'https://' + domain() + '/validator/api/validationserverAPI.php?' + query,
    { signal: AbortSignal.timeout(10000),redirect:'error' }
  )
  insist(resp.ok, 'Validation unavailable', 502)
  const v = await resp.json()
  insist(
    ['VALID', 'VALIDATED'].includes(v.status) &&
      v.val_id === val &&
      v.tran_id === input.tran_id &&
      v.currency === 'BDT',
    'Payment could not be verified',
    409
  )
  return privileged(async (tx) => {
    const a = await tx.one(
      "select * from payments where id=$1 and method='sslcommerz' for update",
      [v.tran_id]
    )
    insist(a && Number(v.amount) === a.amount, 'Amount mismatch', 409)
    if (a.ref === val) return { ok: true }
    insist(!a.ref,'Payment already has a different merchant reference. Reconciliation required.',409)
    const b = await tx.one('select * from bookings where id=$1 for update', [
      a.booking,
    ])
    // An expired hold or a second successful attempt needs reconciliation; never allocate the room twice.
    const clear =
      b.status === 'hold' &&
      new Date(b.expires) > new Date() &&
      String(v.risk_level) === '0'
    await tx.q('update payments set status=$2,ref=$3,data=$4 where id=$1', [
      a.id,
      clear ? 'verified' : 'review',
      val,
      { bank: v.bank_tran_id, environment: process.env.SSLC_ENV === 'live' ? 'live' : 'sandbox' },
    ])
    if (clear)
      await tx.q("update bookings set status='confirmed' where id=$1", [b.id])
    await tx.audit(clear ? 'gateway.verified' : 'gateway.review', a.id)
    return { ok: true }
  })
}
