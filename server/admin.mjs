import { settle } from './folio.mjs';import { manageAction } from './manage.mjs'
import { roomBoard, roomDeskRoles, updatePhysicalRoom } from './room-desk.mjs'
import { saveAppearance } from './appearance.mjs'
import { editSales, salesSettings } from './sales.mjs'
import { createOrder, updateOrder } from './orders.mjs'
import { createBackup, verifyBackup, listBackups } from './backup.mjs'
import { channelBoard, mapRoom, syncStock, importStay } from './channels.mjs'
import { refund, checkRefund } from './finance.mjs'
import { z } from 'zod'
import { privileged, withIdentity } from './db.mjs'
import { amendReservation } from './reservations.mjs'
import { availability, hold, changeStatus } from './booking.mjs'
import { inviteStaff } from './auth.mjs'
import { marketingBoard, saveMarketing } from './marketing.mjs'
import {
  dates,
  day,
  email,
  insist,
  integer,
  permit,
  roles,
  text,
  today,
  uid,
} from './validation.mjs'
const team = (u) => permit(u, ...roles)
const image = z
  .string()
  .regex(/^\/images\/[a-zA-Z0-9_-]+\.webp$|^\/api\/media\/[a-f0-9]{24}$/)
const optDay = (v) => (v ? day(v) : '')
function windowOf(d) {
  const from = optDay(d.from),
    to = optDay(d.to)
  insist(
    (!from && !to) || (from && to && from <= to),
    'Enter a valid date range'
  )
  return { from, to }
}
export async function desk(u) {
  team(u)
  const managed = ['owner', 'manager', 'admin'].includes(u.role);const sensitive = managed && u.role !== 'admin'
  const data = await withIdentity(u, async (tx) => ({
    bookings: await tx.q(
      "select id,email,room,arrival::text,departure::text,guests,case when status='hold' and expires<=now() then 'expired' else status end as status,quote,details,source from bookings order by created desc limit 500"
    ),
    requests: await tx.q(
      'select * from requests order by created desc limit 300'
    ),
    content: await tx.q('select * from content order by section,id'),
    blocks: await tx.q(
      'select id,room,arrival::text,departure::text,units,physical_id from blocks order by arrival'
    ),
    payments: await tx.q(
      'select id,booking,amount,method,status,created from payments order by created desc limit 400'
    ),
    reviews: await tx.q('select * from reviews order by id'),
    enquiries: await tx.q(
      'select * from enquiries order by created desc limit 100'
    ),
    audit: await tx.q('select * from audit order by id desc limit 150'),
    journal: await tx.q(
      'select * from journal order by created desc limit 100'
    ),
  }))
  if (roomDeskRoles.includes(u.role)) data.physicalRooms = await roomBoard(u)
  if (['owner','accounts'].includes(u.role)) data.gatewayRefunds = await privileged(tx => tx.q('select id,state,reference from gateway_refunds order by updated desc limit 300'))
  if (managed) {
    data.propertySettings = await withIdentity(u, async (tx) =>
      (await tx.one("select data from settings where id='property'")).data)
    data.sales = await withIdentity(u, (tx) => salesSettings(tx))
    data.media = await withIdentity(u, (tx) =>
      tx.q('select id,caption from media order by caption')
    )
    data.staff = await privileged((tx) =>
      tx.q(
        'select id,email,role,active,(hash is not null) as enrolled from staff order by email'
      )
    )
    const records = await withIdentity(u, async (tx) => ({
      allRooms: await tx.q('select * from rooms order by id'),
      allOffers: await tx.q('select * from offers order by id'),
    }))
    for (const [key, rows] of Object.entries(records))
      data[key] = rows.map((r) => ({ id: r.id, ...r.data }))
  }
  if (['owner', 'manager', 'restaurant', 'reception'].includes(u.role))
    data.inHouse = await privileged((tx) =>
      tx.q(
        "select id,details->>'name' as name from bookings where status='in_house' order by id"
      )
    )
  if(u.role==='admin'){delete data.propertySettings;delete data.sales;delete data.staff;delete data.audit;delete data.channels}return data
}
async function staffAccess(u, id, d) {
  permit(u, 'owner')
  const role = z.enum(roles.filter((x) => x !== 'owner')).parse(d.role),
    active = z.boolean().parse(d.active)
  return privileged(async (tx) => {
    const r = await tx.one(
      "update staff set role=$2,active=$3 where id=$1 and role<>'owner' returning id",
      [id, role, active]
    )
    insist(r, 'Staff account unavailable', 404)
    await tx.q('delete from sessions where actor_id=$1', [id])
    await tx.audit(
      'staff.access.' + u.id,
      id + ' ' + role + ' ' + (active ? 'enabled' : 'disabled')
    )
    return { ok: true }
  })
}
export async function admin(u, p) {
  team(u)
  const action = text(p.action),
    id = String(p.id || '').slice(0, 80),
    d = p.data || {};if(u.role==='admin'&&['settings','invite','staffAccess','disableStaff','sales','backup','backupVerify','integrations','channelSync'].includes(action))insist(false,'Admins cannot access settings, staff, backup or database tools.',403);if(action==='invite'&&['admin','owner'].includes(d.role))permit(u,'owner');if(['roomExtras','roomDelete','physicalSave','physicalDelete','physicalList','contentDelete','staffList','factorReset','ownerInvite','ownerInviteStatus','ownerInviteCancel','backupExport'].includes(action))return privileged(tx=>manageAction(tx,action,d,u))
  if (action === 'integrations') return { ...await channelBoard(u), backups: u.role==='owner' ? await listBackups(u) : [] }
  if (action === 'mapRoom') return mapRoom(u,d)
  if (action === 'syncStock') { permit(u,'owner','manager'); return syncStock(d.provider,d.from,d.days) }
  if (action === 'sampleStay') {
    permit(u,'owner','manager')
    insist(!process.env.DATABASE_URL && !process.env.VERCEL && process.env.HOTEL_MODE!=='hosted' && process.env.CHANNEL_MODE!=='partner','Sample import is local only',403)
    return importStay(d.provider,d)
  }
  if (action === 'backup') return createBackup(u)
  if (action === 'verifyBackup') return verifyBackup(u,text(d.name))
  if (action === 'checkRefund') return checkRefund(u,id,d.reference,d.confirmedAmount)
  if (action === 'appearance') return saveAppearance(u, d)
  if (action === 'marketingBoard') return marketingBoard(u)
  if (action === 'marketing') return saveMarketing(u, d)
  if (action === 'amend') return amendReservation(u, id, d)
  if (action === 'staffAccess') return staffAccess(u, id, d)
  if (action === 'sales') return editSales(u, d)
  if (action === 'orderCreate') return createOrder(u, d)
  if (action === 'orderUpdate') return updateOrder(u, id, d)
  if (action === 'refund') return refund(u, id)
  if (action === 'manual') {
    permit(u, 'owner', 'manager', 'admin', 'reception')
    return hold(u, d, true)
  }
  if (action === 'status') return changeStatus(u, d)
  if (action === 'invite') {
    permit(u, 'owner', 'manager', 'admin')
    return privileged(async (tx) => {
      const v = await inviteStaff(tx, u, d)
      await tx.audit('staff.invite.' + u.id, d.role)
      return v
    })
  }
  if (action === 'disable') {
    permit(u, 'owner')
    return privileged(async (tx) => {
      const row = await tx.one(
        "update staff set active=false where id=$1 and role<>'owner' returning id",
        [id]
      )
      insist(row, 'Staff unavailable')
      await tx.q('delete from sessions where actor_id=$1', [id])
      await tx.audit('staff.disable.' + u.id, id)
      return { ok: true }
    })
  }
  if (action === 'block') {
    permit(u, 'owner', 'manager', 'admin')
    const { arrival, departure } = dates(d.arrival, d.departure),
      units = integer(d.units, 1, 999)
    return privileged(async (tx) => {
      const room = await tx.one('select * from rooms where id=$1 for update', [
        text(d.room),
      ])
      insist(
        room && (await availability(tx, room, arrival, departure)) >= units,
        'Block exceeds available inventory'
      )
      await tx.q('insert into blocks values($1,$2,$3,$4,$5)', [
        uid(),
        room.id,
        arrival,
        departure,
        units,
      ])
      await tx.audit('inventory.block.' + u.id, room.id)
      return { ok: true }
    })
  }
  if (action === 'settle') return settle(u,id,d)
  if (action === 'physical') return updatePhysicalRoom(u,id,d)
  return withIdentity(u, async (tx) => {
    if (action === 'room') {
      permit(u, 'owner', 'manager', 'admin')
      const key = text(id || uid('room-'), 1, 80)
      const prev = await tx.one(
        'select data from rooms where id=$1 for update',
        [key]
      )
      const base = integer(d.base, 1, 999999),
        floor = integer(d.floor, 1, base),
        ceiling = integer(d.ceiling, base, 9999999)
      if (prev && u.role !== 'owner')
        insist(
          prev.data.floor === floor && prev.data.ceiling === ceiling,
          'Only the owner edits price limits',
          403
        )
      const span = windowOf({ from: d.seasonFrom, to: d.seasonTo })
      const data = {
        en: text(d.en, 2, 80),
        bn: text(d.bn, 2, 100),
        bodyEn: text(d.bodyEn, 1, 800),
        bodyBn: text(d.bodyBn, 1, 900),
        photo: image.parse(d.photo),
        size: integer(d.size, 1, 600),
        capacity: integer(d.capacity, 1, 12),
        units: integer(d.units, 1, 999),
        base,
        floor,
        ceiling,
        weekend: integer(d.weekend, floor, ceiling),
        seasonRate: integer(d.seasonRate, floor, ceiling),
        seasonFrom: span.from,
        seasonTo: span.to,
        bed: text(d.bed),
        bedBn: text(d.bedBn),amenities:Array.isArray(d.amenities)?d.amenities.filter(x=>typeof x==='string'&&x.trim()&&x.length<=80).slice(0,30).map(x=>x.trim()):(prev?.amenities||[]),amenitiesBn:Array.isArray(d.amenitiesBn)?d.amenitiesBn.filter(x=>typeof x==='string'&&x.trim()&&x.length<=80).slice(0,30).map(x=>x.trim()):(prev?.amenitiesBn||[]),
        active: d.active === true,
      }
      if (prev && data.units < prev.data.units)
        insist(false, 'Use a dated inventory block to reduce sellable rooms')
      await tx.q(
        'insert into rooms values($1,$2) on conflict(id) do update set data=excluded.data',
        [key, data]
      )
    } else if (action === 'unblock') {
      permit(u, 'owner', 'manager', 'admin')
      const deleted = await tx.one('delete from blocks where id=$1 and physical_id is null returning id', [id])
      insist(deleted, 'Use the room board for a numbered room.', 409)
    } else if (action === 'offer') {
      permit(u, 'owner', 'manager', 'admin')
      const code = text(id, 2, 32).toUpperCase()
      insist(/^[A-Z0-9_-]+$/.test(code), 'Invalid promo code')
      await tx.q(
        'insert into offers values($1,$2) on conflict(id) do update set data=excluded.data',
        [
          code,
          {
            en: text(d.en),
            bn: text(d.bn),
            percent: integer(d.percent, 1, 80),
            minNights: integer(d.minNights, 1, 30),
            active: d.active === true,
            ...windowOf(d),
          },
        ]
      )
    } else if (action === 'settings') {
      permit(u, 'owner', 'manager', 'admin')
      const prev = (
        await tx.one("select data from settings where id='property' for update")
      ).data
      const v = { ...prev }
      for (const k of [
        'name',
        'nameBn',
        'locality',
        'localityBn',
        'intro',
        'introBn',
        'welcome',
        'welcomeBn',
        'address',
      ])
        if (k in d) v[k] = text(d[k], 1, 400)
      for (const k of ['phone', 'whatsapp'])
        if (k in d)
          v[k] = z
            .string()
            .regex(/^[+0-9 -]{0,25}$/)
            .parse(d[k])
      if (d.email) v.email = email(d.email)
      if ('map' in d)
        v.map = d.map ? z.url({ protocol: /^https$/ }).parse(d.map) : ''
      if ('hero' in d) v.hero = image.parse(d.hero)
      for (const k of ['tax', 'service'])
        if (k in d) v[k] = integer(d[k], 0, 40)
      for (const k of ['breakfast', 'pickup', 'extraBed', 'refundThreshold'])
        if (k in d) v[k] = integer(d[k], 0, 999999)
      for (const currency of ['usd', 'eur', 'gbp']) {
        if (currency in d) {
          const rate = z.coerce.number().min(0).max(10000).parse(d[currency])
          insist(rate >= 0.01 || (currency !== 'usd' && rate === 0), 'Enter a valid display exchange rate')
          v[currency] = Math.round(rate * 10000) / 10000
        }
      }
      if ('pointsPer' in d) v.pointsPer = integer(d.pointsPer, 1, 99999)
      if ('cutoff' in d) v.cutoff = integer(d.cutoff, 0, 720)
      for (const k of ['checkin', 'checkout'])
        if (k in d)
          v[k] = z
            .string()
            .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
            .parse(d[k])
      if ('payHotel' in d) v.payHotel = d.payHotel === true
      await tx.q("update settings set data=$1 where id='property'", [v])
    } else if (action === 'content') {
      permit(u, 'owner', 'manager', 'marketing', 'restaurant')
      const section = z
        .enum(['dining', 'experiences', 'blog', 'about', 'faq', 'banner'])
        .parse(d.section)
      const key = text(id || uid('post-'), 1, 80),
        data = {
          slug: key,
          section,
          en: text(d.en, 1, 140),
          bn: text(d.bn, 1, 160),
          bodyEn: text(d.bodyEn, 1, 4000),
          bodyBn: text(d.bodyBn, 1, 4500),
          price: integer(d.price, 0, 999999),
        }
      await tx.q(
        "insert into content(id,section,data,published) values($1,$2,$3,$4) on conflict(id) do update set previous=jsonb_build_object('data',content.data,'published',content.published),data=excluded.data,published=excluded.published,section=excluded.section",
        [key, section, data, d.published === true]
      )
    } else if (action === 'restore') {
      permit(u, 'owner', 'manager', 'admin')
      await tx.q(
        "update content set data=previous->'data',published=(previous->>'published')::boolean,previous=jsonb_build_object('data',data,'published',published) where id=$1 and previous is not null",
        [id]
      )
    } else if (action === 'request') {
      permit(
        u,
        'owner',
        'manager',
        'reception',
        'housekeeping',
        'maintenance',
        'restaurant'
      )
      const status = z
        .enum(['open', 'working', 'done', 'declined'])
        .parse(d.status)
      const r = await tx.one(
        "update requests set status=$2,reply=$3 where id=$1 and turnover_room is null and kind not in ('refund','dining') returning id",
        [id, status, text(d.reply || '', 0, 800)]
      )
      insist(r, 'Request unavailable', 404)
    } else if (action === 'moderate') {
      permit(u, 'owner', 'manager', 'admin', 'marketing')
      await tx.q('update reviews set published=$2 where id=$1', [
        id,
        d.published === true,
      ])
    } else if (action === 'inbox') {
      permit(u, 'owner', 'manager', 'admin', 'reception')
      await tx.q("update enquiries set status='closed' where id=$1", [id])
    } else if (action === 'note') {
      const category = z
        .enum([
          'housekeeping',
          'maintenance',
          'handover',
          'lost_found',
          'campaign',
          'night_audit',
        ])
        .parse(d.category)
      await tx.q('insert into journal (id,category,data) values($1,$2,$3)', [
        uid(),
        category,
        {
          title: text(d.title, 1, 100),
          body: text(d.body, 1, 1200),
          date: today(),
          by: u.id,
        },
      ])
    } else insist(false, 'Unknown staff action', 404)
    await tx.audit('admin.' + action, id || action)
    return { ok: true }
  })
}
