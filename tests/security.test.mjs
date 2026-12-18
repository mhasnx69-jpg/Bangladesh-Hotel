import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { cookieName, session, totp, master } from '../server/auth.mjs'
import { connectionOptions } from '../server/database-config.mjs'
import { privileged, withIdentity } from '../server/db.mjs'
import { checkHost, guard } from '../server/http.mjs'
import { catalog, run } from '../server/service.mjs'
import { addDays, today, publicUser } from '../server/validation.mjs'
import { inviteFirstOwner } from '../scripts/hosted-owner.mjs'

let dir
before(async () => {
  assert.ok(!process.env.DATABASE_URL && !process.env.VERCEL)
  dir = await mkdtemp(path.join(tmpdir(), 'kollol-security-'))
  process.env.HOTEL_MODE = 'local'
  process.env.HOTEL_DATA_DIR = dir
  await catalog()
  // Switch the isolated PGlite fixture to hosted application rules without contacting any service.
  Object.assign(process.env, { HOTEL_MODE: 'hosted', APP_ORIGIN: 'https://hotel.example',
    HOTEL_SECRET: randomBytes(48).toString('hex'), RESEND_API_KEY: '', HOTEL_FROM_EMAIL: '' })
})
after(async () => {
  await globalThis[Symbol.for('kollol.closeDatabase')]?.()
  if (dir && path.dirname(dir) === tmpdir() && path.basename(dir).startsWith('kollol-security-'))
    await rm(dir, { recursive: true, force: true })
})

function client() {
  const req = { cookies: {} }
  const res = { setHeader(name, value) {
    assert.equal(name, 'Set-Cookie')
    assert.match(value, /^__Host-kollol=.*; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/)
    req.cookies[cookieName()] = value.split(';')[0].split('=')[1]
  } }
  return { req, res, send: (op, p) => run(op, p, req, res) }
}

test('hosted mode enforces TLS, restricted login, HTTPS origin and finite operation names', async () => {
  const url = 'postgres://hotel_app.ref:example@db.example:6543/postgres'
  const config = connectionOptions(url + '?sslmode=require')
  assert.equal(config.ssl.rejectUnauthorized, true)
  for (const suffix of ['?sslmode=disable', '?sslmode=no-verify', '?sslcert=bad', '?user=postgres'])
    assert.throws(() => connectionOptions(url + suffix))
  assert.throws(() => connectionOptions(url.replace('hotel_app.ref', 'postgres.ref')))
  const req = { method: 'POST', headers: { host: 'hotel.example', origin: process.env.APP_ORIGIN, 'content-type': 'application/json' } }
  assert.equal(checkHost(req), process.env.APP_ORIGIN)
  assert.throws(() => checkHost({ headers: {host:'evil.example'} }))
  await assert.rejects(guard(req, 'constructor'), { status: 400 })
  await assert.rejects(guard({ ...req, headers: {...req.headers, 'sec-fetch-site': 'cross-site'} }, 'me'), { status: 403 })
  const old = process.env.HOTEL_SECRET
  process.env.HOTEL_SECRET = 'x'.repeat(48)
  await assert.rejects(master(), { status: 503 })
  process.env.HOTEL_SECRET = old
  const site = await catalog()
  assert.equal(site.demo, false)
  assert.equal(site.channels.online, false)
  assert.equal('refundThreshold' in site.settings, false)
})

test('first hosted owner is bound to one email, requires MFA and cannot be re-enrolled', async () => {
  const email = 'owner@example.test'
  const invite = address => privileged(tx => inviteFirstOwner({
    query: async (sql, params) => ({ rows: await tx.q(sql, params) }),
  }, address))
  const old = await invite(email)
  await assert.rejects(invite('new@example.test'))
  const ticket = await invite(email)
  const staff = client()
  await assert.rejects(staff.send('enrollStart', {ticket:old}), {status:403})
  const start = await staff.send('enrollStart', {ticket})
  assert.equal(start.email, email)
  const password = randomBytes(20).toString('hex')
  const counter = Math.floor(Date.now()/30000)
  const data = {ticket, email: 'different@example.test', password, code:totp(start.secret,counter)}
  await assert.rejects(staff.send('enrollFinish', {...data,code:'invalid'}), {status:401})
  assert.equal((await session(staff.req)).role, 'public')
  await staff.send('enrollFinish', data)
  assert.equal((await session(staff.req)).role, 'owner')
  await assert.rejects(staff.send('enrollFinish', data), {status:403})
  await assert.rejects(invite(email))
  await assert.rejects(staff.send('staffLogin', {...data,email}), {status:401})
  const other = client()
  await other.send('staffLogin', {email, password, code:totp(start.secret,counter+1)})
  assert.equal((await session(staff.req)).role, 'public')
  assert.equal((await session(other.req)).role, 'owner')
  await privileged(tx => tx.q("update sessions set last_seen=now()-interval '21 minutes' where kind='staff'"))
  await assert.rejects(other.send('desk', {}), {status:403})
  assert.equal((await session(other.req)).role, 'public')
  await withIdentity(publicUser, async tx => {
    assert.equal((await tx.q('select * from staff')).length, 0)
    assert.equal((await tx.q('select * from sessions')).length, 0)
  })
})

test('hosted holds require verified matching email, enforce the limit, and allow retries', async () => {
  const guest = client()
  const p = { email:'visitor@example.test', name:'Test guest', phone:'01000000000',
    room:'executive-couple', guests:2, arrival:addDays(today(),1), departure:addDays(today(),2) }
  await assert.rejects(guest.send('hold',p), {status:403})
  const fetchBefore = globalThis.fetch
  let code
  try {
    process.env.RESEND_API_KEY = 'fixture'
    process.env.HOTEL_FROM_EMAIL = 'hotel@example.test'
    globalThis.fetch = async (url, request) => {
      assert.equal(url,'https://api.resend.com/emails')
      const mail = JSON.parse(request.body)
      assert.equal(mail.to,p.email)
      code = mail.text.match(/\d{6}/)[0]
      return Response.json({})
    }
    await guest.send('otpSend',p)
  } finally {
    globalThis.fetch = fetchBefore
  }
  await guest.send('otpVerify', {email:p.email,code})
  await assert.rejects(guest.send('otpVerify', {email:p.email,code}), {status:401})
  await assert.rejects(guest.send('hold', {...p,email:'other@example.test'}), {status:403})
  const requestKey = randomBytes(18).toString('hex')
  const first = await guest.send('hold', {...p,requestKey})
  await guest.send('hold',p)
  await assert.rejects(guest.send('hold',p), {status:429})
  assert.equal((await guest.send('hold', {...p,requestKey})).id,first.id)
  assert.equal((await guest.send('account', {})).bookings.length,2)
  const token = guest.req.cookies[cookieName()]
  const id = createHash('sha256').update(token).digest('hex')
  await guest.send('logout', {})
  assert.equal((await privileged(tx => tx.q('select id from sessions where id=$1',[id]))).length,0)
})
