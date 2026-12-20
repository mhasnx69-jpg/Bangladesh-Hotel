import { privileged, withIdentity } from './db.mjs'
import { auth, anonymous, session, throttle } from './auth.mjs'
import { roomCalendar } from './calendar.mjs'
import { storePhoto } from './media.mjs'
import { appearance } from './appearance.mjs'
import { publicMarketing } from './marketing.mjs'
import { orderList, salesReport } from './orders.mjs'
import { getFolio } from './folio.mjs'
import { listReservations } from './reservations.mjs'
import { salesSettings } from './sales.mjs'
import { admin, desk } from './admin.mjs'
import { hold, payLocal, search, stayAction } from './booking.mjs'
import { gatewayReady, startGateway } from './gateway.mjs'
import {
  email,
  hosted,
  insist,
  permit,
  publicUser,
  text,
  uid,
} from './validation.mjs'
export async function catalog() {
  const site = await withIdentity(publicUser, async (tx) => ({
    settings: {
      // Local illustrative rates are editable in Settings. Hosted properties opt in to EUR and GBP.
      eur: hosted() ? 0 : 140,
      gbp: hosted() ? 0 : 165,
      ...(await tx.one("select data - 'refundThreshold' as data from settings where id='property'")).data,
    },
    rooms: (
      await tx.q(
        "select id,data - 'floor' - 'ceiling' - 'seasonRate' - 'seasonFrom' - 'seasonTo' as data from rooms where (data->>'active')::boolean order by (data->>'base')::int"
      )
    ).map((r) => ({ id: r.id, ...r.data })),
    offers: (
      await tx.q("select * from offers where (data->>'active')::boolean")
    ).map((r) => ({ id: r.id, ...r.data })),
    content: (
      await tx.q('select data from content where published order by id')
    ).map((r) => r.data),
    reviews: await tx.q(
      'select author,score,message from reviews where published'
    ),
    appearance: await appearance(tx),
    marketing: await publicMarketing(tx),
    channels: await salesSettings(tx).then(({ online, desk, dining }) => ({
      online: online && (!hosted() || Boolean(process.env.RESEND_API_KEY && process.env.HOTEL_FROM_EMAIL)),
      desk,
      dining,
    })),
    demo: !hosted(),
    gateway: gatewayReady(),
  }))
  if (hosted()) {
    // Keep third-party code off the origin that holds staff and guest sessions.
    site.marketing.tracking = {}
    if (!site.gateway && !site.settings.payHotel) site.channels.online = false
  }
  return site
}
// Browser input never determines a staff role. Each request resolves its own session first.
export async function run(op, p, req, res) {
  // Read-only public operations should neither issue nor extend a staff session.
  if (op === 'calendar') return roomCalendar(p)
  if (op === 'search') return search(p)
  if (op === 'catalog') return catalog()
  const user = await session(req)
  if (
    [
      'otpSend',
      'otpVerify',
      'logout',
      'enrollStart',
      'enrollFinish',
      'staffLogin',
        'factorSetupStart',
        'factorSetupFinish','changePassword','changeEmail','factorResetSelf',
    ].includes(op)
  )
    return auth(op, p, req, res, user)
  if (op === 'me') return { role: user.role }
  if (op === 'photo') return storePhoto(user, p)
  if (op === 'hold') {
    insist(
      ['visitor', 'public', 'guest'].includes(user.role),
      'Sign out of staff access before booking'
    )
    return hold(await anonymous(req, res, user), p)
  }
  if (op === 'pay') return payLocal(user, p)
  if (op === 'gateway') return startGateway(user, p)
  if (op === 'account')
    return withIdentity(user, async (tx) => {
      if (!['guest', 'visitor'].includes(user.role))
        return {
          role: user.role,
          bookings: [],
          requests: [],
          payments: [],
          points: 0,
          profile: {},
        }
      return {
        role: user.role,
        bookings: await tx.q(
          "select id,room,assigned_number,arrival::text,departure::text,guests,case when status='hold' and expires<=now() then 'expired' else status end as status,quote,details,code,expires from bookings where owner_id=actor() order by created desc"
        ),
        requests: await tx.q('select * from requests order by created'),
        payments: await tx.q(
          'select id,booking,amount,method,status from payments'
        ),
        points: (
          await tx.one('select coalesce(sum(amount),0)::int as n from points')
        ).n,
        profile:
          (await tx.one('select data from profiles where id=actor()'))?.data ||
          {},
      }
    })
  if (op === 'profile') {
    permit(user, 'guest')
    return withIdentity(user, async (tx) => {
      await tx.q(
        'insert into profiles values(actor(),$1) on conflict(id) do update set data=excluded.data',
        [
          {
            name: text(p.name, 1, 100),
            phone: text(p.phone, 5, 25),
            marketing: p.marketing === true,
          },
        ]
      )
      await tx.audit('profile.consent', String(p.marketing === true))
      return { ok: true }
    })
  }
  if (op === 'stay') {
    permit(user, 'guest', 'visitor')
    return stayAction(user, p)
  }
  if (op === 'reservations') return listReservations(user, p)
  if (op === 'folio') return getFolio(user,p.id)
  if (op === 'orders') return orderList(user, p)
  if (op === 'salesReport') return salesReport(user, p.from, p.to)
  if (op === 'desk') return desk(user)
  if (op === 'admin') return admin(user, p)
  if (op === 'enquiry') {
    const address = email(p.email),
      message = text(p.message, 5, 1000)
    await throttle('enquiry:' + address, 4, 600)
    await privileged((tx) =>
      tx.q('insert into enquiries(id,email,message) values($1,$2,$3)', [
        uid(),
        address,
        message,
      ])
    )
    return { ok: true }
  }
  insist(false, 'Unknown action', 404)
}
