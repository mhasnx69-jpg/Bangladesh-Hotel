import {
  randomBytes,
  randomInt,
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  timingSafeEqual,
  scrypt as derive,
} from 'node:crypto'
import { promisify } from 'node:util'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import QRCode from 'qrcode'
import { privileged, privateDir } from './db.mjs'
import {
  email,
  hosted,
  insist,
  publicUser,
  roles,
  text,
  uid,
} from './validation.mjs'
const scrypt = promisify(derive)
const hash = (v) => createHash('sha256').update(v).digest('hex')
const safe = (a, b) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b))
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export async function master() {
  if (process.env.HOTEL_SECRET) {
    insist(
      process.env.HOTEL_SECRET.length >= 40 && (!hosted() ||
        (process.env.HOTEL_SECRET.trim() === process.env.HOTEL_SECRET && new Set(process.env.HOTEL_SECRET).size >= 10)),
      'Server configuration unavailable',
      503
    )
    return process.env.HOTEL_SECRET
  }
  insist(!hosted(), 'Server configuration unavailable', 503)
  await mkdir(privateDir(), { recursive: true })
  const filename = path.join(privateDir(), 'secret')
  try {
    await writeFile(filename, randomBytes(40).toString('hex'), {
      flag: 'wx',
      mode: 0o600,
    })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
  }
  return readFile(filename, 'utf8')
}
async function factorKey() {
  return createHash('sha256')
    .update('staff-factor-v1|' + (await master()))
    .digest()
}
async function sealFactor(secret) {
  const iv = randomBytes(12),
    c = createCipheriv('aes-256-gcm', await factorKey(), iv)
  const data = Buffer.concat([c.update(secret, 'utf8'), c.final()])
  return [iv, c.getAuthTag(), data].map((b) => b.toString('hex')).join('.')
}
async function openFactor(value) {
  const [iv, tag, data] = value.split('.').map((v) => Buffer.from(v, 'hex'))
  const c = createDecipheriv('aes-256-gcm', await factorKey(), iv)
  c.setAuthTag(tag)
  return Buffer.concat([c.update(data), c.final()]).toString('utf8')
}
export async function keyed(value) {
  return createHmac('sha256', await master())
    .update(value)
    .digest('hex')
}
export async function throttle(key, limit, seconds) {
  const row = await privileged(async (tx) => {
    if (randomInt(100) === 0) {
      // Small bounded sweeps need no separate cron process on serverless deployments.
      for (const table of ['sessions', 'challenges', 'limits'])
        await tx.q(`delete from ${table} where id in
          (select id from ${table} where expires <= now() order by expires limit 100 for update skip locked)`)
    }
    return tx.one(
      `insert into limits(id,count,expires) values($1,1,now()+$2*interval '1 second')
    on conflict(id) do update set count=case when limits.expires<=now() then 1 else limits.count+1 end,
    expires=case when limits.expires<=now() then excluded.expires else limits.expires end returning count`,
      [hash(key), seconds]
    )
  })
  insist(row.count <= limit, 'Too many attempts. Try again later.', 429)
}
export function totp(secret, counter = Math.floor(Date.now() / 30000)) {
  // RFC 6238: decode the authenticator's Base32 key, then use a moving 30-second counter.
  const bits = [...secret]
    .map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0'))
    .join('')
  const key = Buffer.from(
    (bits.match(/.{8}/g) || []).map((v) => parseInt(v, 2))
  )
  const input = Buffer.alloc(8)
  input.writeBigUInt64BE(BigInt(counter))
  const mac = createHmac('sha1', key).update(input).digest(),
    offset = mac[19] & 15
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(
    6,
    '0'
  )
}
function verifyFactor(secret, code, last = -1) {
  const now = Math.floor(Date.now() / 30000)
  return [now - 1, now, now + 1].find(
    (n) => n > Number(last) && safe(totp(secret, n), String(code))
  )
}
async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  const result = await scrypt(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  })
  return salt + '.' + result.toString('hex')
}
export const cookieName = () => (hosted() ? '__Host-kollol' : 'kollol_local')
export function writeCookie(res, token, age) {
  res.setHeader(
    'Set-Cookie',
    cookieName() +
      '=' +
      token +
      '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' +
      age +
      (hosted() ? '; Secure' : '')
  )
}
export async function session(req) {
  const token = req.cookies?.[cookieName()]
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return publicUser
  const row = await privileged(async (tx) => {
    const key = hash(token)
    const current = await tx.one(
      "select actor_id as id,kind from sessions where id=$1 and expires>now()", [key])
    if (!current || ['visitor','guest'].includes(current.kind)) return current
    if (current.kind !== 'staff') return null
    return tx.one(`update sessions s set last_seen=now() from staff f
      where s.id=$1 and s.kind='staff' and s.actor_id=f.id and f.active
      and s.expires>now() and s.last_seen>now()-interval '20 minutes'
      returning f.id, f.role as kind`, [key])
  })
  return row ? { id: row.id, role: row.kind } : publicUser
}
export async function issue(tx, id, kind) {
  const token = randomBytes(32).toString('hex'),
    age = kind === 'staff' ? 8 * 3600 : 7 * 86400
  await tx.q(
    "insert into sessions(id,actor_id,kind,expires) values($1,$2,$3,now()+$4*interval '1 second')",
    [hash(token), id, kind, age]
  )
  return { token, age }
}
export async function anonymous(req, res, user) {
  if (user.role !== 'public') return user
  const id = uid('visitor_'),
    s = await privileged((tx) => issue(tx, id, 'visitor'))
  writeCookie(res, s.token, s.age)
  return { id, role: 'visitor' }
}
export async function verifiedGuest(address) {
  return 'guest_' + await keyed('guest|' + email(address))
}
export async function deliverOTP(input) {
  const address = email(input),
    code = String(randomInt(100000, 1000000))
  await throttle('otp-to:' + address, 3, 600)
  const digest = await keyed(address + '|' + code)
  await privileged((tx) =>
    tx.q(
      "insert into challenges values($1,$2,0,now()+interval '8 minutes') on conflict(id) do update set digest=excluded.digest,tries=0,expires=excluded.expires",
      [address, digest]
    )
  )
  if (hosted() || process.env.RESEND_API_KEY) {
    insist(
      process.env.RESEND_API_KEY && process.env.HOTEL_FROM_EMAIL,
      'Email provider unavailable',
      503
    )
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.RESEND_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.HOTEL_FROM_EMAIL,
        to: address,
        subject: 'Your guest sign-in code',
        text: 'Your code is ' + code + '. It expires in 8 minutes.',
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
    insist(r.ok, 'Email delivery failed. Try again.', 503)
  } else console.info('[LOCAL GUEST MAILBOX]', address, 'sign-in code', code)
  return { ok: true, local: !hosted() && !process.env.RESEND_API_KEY }
}
// ইমেইল যাচাই সফল হলেই সেই ঠিকানার আগের রিজার্ভেশনগুলো অতিথির অ্যাকাউন্টে যুক্ত হয়।
async function verifyOTP(p, res) {
  const address = email(p.email),
    digest = await keyed(address + '|' + text(p.code, 6, 6))
  const result = await privileged(async (tx) => {
    const challenge = await tx.one(
      'select * from challenges where id=$1 and tries<5 and expires>now() for update',
      [address]
    )
    if (!challenge) return null
    if (!safe(digest, challenge.digest)) {
      await tx.q('update challenges set tries=tries+1 where id=$1', [address])
      return null
    }
    await tx.q('delete from challenges where id=$1', [address])
    const id = await verifiedGuest(address)
    await tx.q('update bookings set owner_id=$1 where email=$2', [id, address])
    await tx.q(
      'update points set owner_id=$1 where booking in (select id from bookings where email=$2)',
      [id, address]
    )
    return issue(tx, id, 'guest')
  })
  insist(result, 'Invalid or expired code', 401)
  writeCookie(res, result.token, result.age)
  return { ok: true }
}
async function invitation(ticket, tx) {
  text(ticket, 48, 96)
  const member = await tx.one(
    'select id,email,role,hash from staff where invite_hash=$1 and active and factor is null and invite_expiry>now() for update',
    [hash(ticket)]
  )
  if (member) return member
  const existing = await tx.one(
    "select id from staff where role='owner' limit 1"
  )
  if (!existing && !hosted()) {
    const file = await readFile(
      path.join(privateDir(), 'owner-invite.json'),
      'utf8'
    ).catch(() => '{}')
    const data = JSON.parse(file)
    if (data.until > Date.now() && safe(hash(ticket), data.hash))
      return { id: 'owner', role: 'owner', email: null, bootstrap: true }
  }
  insist(false, 'Invitation is invalid or expired', 403)
}
async function factorFor(ticket) {
  const b = Buffer.from(await keyed('factor|' + ticket), 'hex')
  return Array.from(b.slice(0, 32), (v) => alphabet[v & 31]).join('')
}
export async function inviteStaff(tx, user, p) {
  insist(['manager', 'owner'].includes(user.role), 'Access denied', 403)
  const address = email(p.email),
    role = text(p.role)
  insist(
    roles.includes(role) &&
      role !== 'owner' &&
      (user.role === 'owner' || !['manager', 'accounts'].includes(role)),
    'Role cannot be granted',
    403
  )
  const token = randomBytes(32).toString('hex')
  await tx.q(
    "insert into staff(id,email,role,invite_hash,invite_expiry) values($1,$2,$3,$4,now()+interval '24 hours')",
    [uid('staff_'), address, role, hash(token)]
  )
  return { ticket: token }
}
export async function verifySensitive(tx,user,p){const me=await tx.one('select * from staff where id=$1 and active',[user?.id]);insist(me&&me.factor,'Authenticator must be set up for this action.',403);insist(await verifyPassword(p?.currentPassword,me.hash),'Current password is wrong.',401);const counter=await verifyFactor(me,p?.code);insist(counter!==null,'Authenticator code is wrong.',401);await tx.q('update staff set last_counter=$2 where id=$1',[me.id,counter]);return me}export async function inviteOwner(tx,user,p){insist(user?.role==='owner','Only the super admin can hand over ownership.',403);await verifySensitive(tx,user,p);r admin can hand over ownership.',403);const em=email(p?.email);insist(em!==user.email.toLowerCase(),'The new owner must be a different email.');await tx.q("delete from staff where role='owner' and hash is null and invite_hash is not null");const ticket=randomBytes(32).toString('hex');const existing=await tx.one('select id,hash from staff where email=$1',[em]);insist(!existing||!existing.hash,'That email already has an account. Use a new email for the buyer.');if(existing)await tx.q("update staff set role='owner',active=true,hash=null,factor=null,last_counter=0,invite_hash=$2,invite_expiry=now()+interval '7 days' where id=$1",[existing.id,hash(ticket)]);else await tx.q("insert into staff(id,email,role,invite_hash,invite_expiry)values($1,$2,'owner',$3,now()+interval '7 days')",[uid(),em,hash(ticket)]);await audit(tx,user,'owner.invite',em);return{ticket,email:em,expiresInDays:7}}export async function auth(op, p, req, res, user) {
  if (op === 'otpSend') return deliverOTP(p.email)
  if (op === 'otpVerify') return verifyOTP(p, res)
  if (op === 'logout') {
    const token = req.cookies?.[cookieName()] || ''
    await privileged((tx) =>
      tx.q('delete from sessions where id=$1', [hash(token)])
    )
    writeCookie(res, '', 0)
    return { ok: true }
  }
  if (op === 'enrollStart' || op === 'enrollFinish') {
    const result = await privileged(async (tx) => {
      const member = await invitation(p.ticket, tx)
      if (op === 'enrollStart') return { email: member.email }
      const address = member.email || email(p.email)
      const encoded = member.hash || await passwordHash(text(p.password, 12, 128))
      if (member.bootstrap)
        await tx.q(
          "insert into staff(id,email,role,hash,factor,last_counter) values($1,$2,'owner',$3,null,0)",
          [member.id, address, encoded]
        )
      else
        await tx.q(
          'update staff set hash=$2,factor=null,last_counter=0,invite_hash=null,invite_expiry=null where id=$1',
          [member.id, encoded]
        )
      await tx.audit('staff.enrolled', member.id)
      return issue(tx, member.id, 'staff')
    })
    if (op === 'enrollStart') return result
    writeCookie(res, result.token, result.age)
    return { ok: true }
  }
  if (op === 'factorSetupStart' || op === 'factorSetupFinish') {
    insist(user?.id && user.role !== 'guest', 'Access denied', 403)
    return privileged(async (tx) => {
      const member = await tx.one(
        'select id,email,hash,factor from staff where id=$1 and active',
        [user.id],
      )
      insist(member, 'Access denied', 403)
      if (p.check) return { enabled: !!member.factor }
      insist(!member.factor, 'Authenticator already enabled', 409)
      const secret = await factorFor('setup|' + member.id + '|' + member.hash)
      if (op === 'factorSetupStart') {
        const url =
          'otpauth://totp/' +
          encodeURIComponent('Hotel Kollol:' + member.email) +
          '?secret=' + secret + '&issuer=' + encodeURIComponent('Hotel Kollol') +
          '&algorithm=SHA1&digits=6&period=30'
        return {
          email: member.email,
          secret,
          qr: await QRCode.toDataURL(url, { width: 240, margin: 1 }),
        }
      }
      await throttle('factor:' + member.id, 8, 900)
      const counter = verifyFactor(secret, p.code)
      insist(counter !== undefined, 'Check the authenticator code', 401)
      await tx.q(
        'update staff set factor=$2,last_counter=$3 where id=$1 and active and factor is null',
        [member.id, await sealFactor(secret), counter],
      )
      await tx.audit('staff.factor_enabled', member.id)
      return { ok: true }
    })
  }
  if(['changePassword','changeEmail','factorResetSelf'].includes(op)){insist(user,'Sign in first.',401);return privileged(async tx=>{const me=await tx.one('select * from staff where id=$1 and active',[user.id]);insist(me,'Account not found.',401);insist(await verifyPassword(p.currentPassword,me.hash),'Current password is wrong.',401);insist(me.factor,'Authenticator must be set up for this action.',403);const counter=await verifyFactor(me,p.code);insist(counter!==null,'Authenticator code is wrong.',401);await tx.q('update staff set last_counter=$2 where id=$1',[me.id,counter]);if(op==='changePassword'){insist(typeof p.newPassword==='string'&&p.newPassword.length>=12&&p.newPassword.length<=200,'New password must be at least 12 characters.');await tx.q('update staff set hash=$2 where id=$1',[me.id,await passwordHash(p.newPassword)]);await audit(tx,me,'staff.password_change',me.email)}else if(op==='changeEmail'){const em=email(p.newEmail);insist(em!==me.email,'Enter a different email.');const taken=await tx.one('select id from staff where email=$1',[em]);insist(!taken,'That email is already in use.');await tx.q('update staff set email=$2 where id=$1',[me.id,em]);await audit(tx,me,'staff.email_change',em)}else{await tx.q('update staff set factor=null,last_counter=0 where id=$1',[me.id]);await audit(tx,me,'staff.factor_reset_self',me.email)}return{ok:true}})}if (op === 'staffLogin') {
    const address = email(p.email)
    await throttle('staff:' + address, 8, 900)
    const member = await privileged((tx) =>
      tx.one('select * from staff where email=$1 and active', [address])
    )
    const encoded = await passwordHash(
      text(p.password, 1, 128),
      member?.hash?.split('.')[0] || '00000000000000000000000000000000'
    )
    const counter = member?.factor
      ? verifyFactor(
          await openFactor(member.factor),
          p.code,
          member.last_counter
        )
      : undefined
    if (!member?.hash || !safe(encoded, member.hash) || (member.factor && counter === undefined)) {
      if (member) await privileged(tx => tx.audit('staff.login_failed', member.id))
      insist(false, 'Invalid credentials or already-used code', 401)
    }
    const s = await privileged(async (tx) => {
      const claimed = !member.factor || await tx.one(
        'update staff set last_counter=$1 where id=$2 and active and last_counter<$1 and hash=$3 and factor=$4 and role=$5 returning id',
        [counter, member.id, encoded, member.factor, member.role]
      )
      insist(claimed, 'Code already used', 401)
      // A fresh staff login revokes previous staff sessions, including those on shared desks.
      await tx.q("delete from sessions where kind='staff' and actor_id=$1", [member.id])
      await tx.audit('staff.login', member.id)
      return issue(tx, member.id, 'staff')
    })
    writeCookie(res, s.token, s.age)
    return { ok: true }
  }
}
