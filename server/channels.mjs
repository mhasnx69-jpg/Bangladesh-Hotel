import { createHash, timingSafeEqual } from 'node:crypto'
import { privileged } from './db.mjs'
import { addDays, day, days, hosted, insist, integer, permit, text, today, uid } from './validation.mjs'
import { nightlyStock } from './booking.mjs'
import { salesSettings } from './sales.mjs'

const vendors = ['booking', 'agoda']
const numericId = value => {
  const id = text(value, 1, 20)
  insist(/^\d+$/.test(id), 'Enter the numeric partner ID.')
  return id
}
function vendor(value) {
  insist(vendors.includes(value), 'Unknown channel.')
  return value
}
const deliveryMode = () => process.env.CHANNEL_MODE === 'partner' ? 'partner' : 'preview'

export function authorizeBridge(header, key) {
  const digest = s => createHash('sha256').update(s).digest()
  insist(typeof key === 'string' && key.length >= 32 && typeof header === 'string' &&
    timingSafeEqual(digest(header), digest('Bearer ' + key)), 'Invalid integration credentials', 403)
}

export async function channelBoard(user) {
  permit(user, 'owner', 'manager')
  return privileged(async tx => ({
    mode: deliveryMode(),
    maps: await tx.q('select * from channel_maps order by provider,room'),
    runs: await tx.q('select provider,last_at,message from channel_runs order by provider'),
    alerts: await tx.q("select created,target from audit where action='channel.shortfall' order by id desc limit 10"),
    arrivals: await tx.q('select provider,property,reference,revision,room,arrival::text,departure::text,units,cancelled from channel_stays order by arrival desc limit 60')
  }))
}
export async function mapRoom(user, d) {
  permit(user, 'owner', 'manager')
  const provider = vendor(d.provider), property = numericId(d.property), remote = numericId(d.remote)
  return privileged(async tx => {
    const room = await tx.one('select id from rooms where id=$1 for update', [text(d.room)])
    insist(room, 'Room type unavailable')
    const old = await tx.one('select * from channel_maps where provider=$1 and room=$2', [provider, room.id])
    if (old && (old.remote !== remote || old.property !== property)) {
      const used = await tx.one(`select 1 where exists(select 1 from channel_stock where provider=$1 and property=$2 and remote=$3 and mode='partner')
        or exists(select 1 from channel_stays where provider=$1 and property=$2 and room=$4 and not cancelled and departure>$5)`, [provider, old.property, old.remote, room.id, today()])
      insist(!used, 'Reconcile the linked partner inventory and active reservations before remapping.', 409)
    }
    await tx.q('insert into channel_maps values($1,$2,$3,$4) on conflict(provider,room) do update set property=excluded.property,remote=excluded.remote', [provider, room.id, property, remote])
    await tx.audit('channel.mapping.' + user.id, provider + ' ' + room.id)
    return { ok: true }
  })
}

// A channel manager submits one monotonically versioned full snapshot per external room line.
// No guest names, payment card data or provider credentials are stored in the inventory feed.
export async function importStay(provider, d) {
  vendor(provider)
  const property = numericId(d.property), remote = numericId(d.remote), ref = text(d.reference, 1, 100)
  const rev = integer(d.revision, 1, 2147483647), units = integer(d.units, 1, 999), arrival = day(d.arrival), departure = day(d.departure)
  insist(days(arrival, departure) > 0 && days(arrival, departure) <= 730 && typeof d.cancelled === 'boolean', 'Invalid reservation dates or status')
  return privileged(async tx => {
    const map = await tx.one('select room from channel_maps where provider=$1 and property=$2 and remote=$3 for share', [provider, property, remote])
    insist(map, 'Map this external room first.', 409)
    // Serialize amendments, even when an amendment moves the stay between room types.
    await tx.q('select pg_advisory_xact_lock(hashtext($1))', [JSON.stringify([provider, property, ref])])
    const old = await tx.one('select *,arrival::text,departure::text from channel_stays where provider=$1 and property=$2 and reference=$3', [provider, property, ref])
    if (old && Number(old.revision) >= rev) {
      if (Number(old.revision) === rev)
        insist(old.room === map.room && old.arrival === arrival && old.departure === departure && old.units === units && old.cancelled === d.cancelled, 'Conflicting payload for this revision', 409)
      return { ok: true, changed: false }
    }
    await tx.q('select id from rooms where id=$1 or id=$2 order by id for update', [map.room, old?.room ?? map.room])
    await tx.q(`insert into channel_stays values($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict(provider,property,reference)
      do update set revision=excluded.revision,room=excluded.room,arrival=excluded.arrival,departure=excluded.departure,units=excluded.units,cancelled=excluded.cancelled`,
      [provider, property, ref, rev, map.room, arrival, departure, units, d.cancelled])
    // An OTA may already have confirmed an oversold stay. Keep it and flag the specific nights for reception.
    let conflicts = []
    if (!d.cancelled && departure > today()) {
      const room = await tx.one('select * from rooms where id=$1', [map.room])
      conflicts = (await nightlyStock(tx, room, arrival > today() ? arrival : today(), departure)).filter(r => r.shortfall > 0)
      if (conflicts.length)
        await tx.audit('channel.shortfall', provider + ' ' + ref + ' · ' + room.id + ' · ' + conflicts[0].day + ' · ' + conflicts.length + ' affected nights')
    }
    await tx.audit('channel.import.' + provider, ref + ' rev ' + rev)
    return { ok: true, changed: true, conflicts }
  })
}

export function stockXml(provider, property, rows) {
  // All identifiers and dates in these protocol fields are validated before storage.
  if (provider === 'booking')
    return '<OTA_HotelAvailNotifRQ><AvailStatusMessages HotelCode="' + property + '">' + rows.map(r =>
      '<AvailStatusMessage BookingLimit="' + r.units + '"><StatusApplicationControl Start="' + r.day + '" End="' + r.day + '" InvTypeCode="' + r.remote + '"/></AvailStatusMessage>'
    ).join('') + '</AvailStatusMessages></OTA_HotelAvailNotifRQ>'
  return '<request timestamp="' + Date.now() + '" type="10"><criteria property_id="' + property + '"><inventory>' + rows.map(r =>
    '<update room_id="' + r.remote + '"><date_values><value>' + r.day + '</value></date_values><allotment>' + r.units + '</allotment></update>'
  ).join('') + '</inventory></criteria></request>'
}
const tokenCache = new Map()
async function partnerToken(provider) {
  const prefix = provider.toUpperCase()
  const client_id = process.env[prefix + '_CLIENT_ID'], client_secret = process.env[prefix + '_CLIENT_SECRET']
  insist(client_id && client_secret, 'Configure the partner machine account credentials.', 409)
  const old = tokenCache.get(provider)
  if (old?.client === client_id && old.expires > Date.now()) return old.token
  const booking = provider === 'booking'
  const endpoint = booking ? 'https://connectivity-authentication.booking.com/token-based-authentication/exchange' : 'https://supply.agoda.com/token-based-authentication/v2/exchange'
  const response = await fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    cache: 'no-store',
    headers: { 'content-type': booking ? 'application/json' : 'application/x-www-form-urlencoded' },
    body: booking ? JSON.stringify({ client_id, client_secret }) : new URLSearchParams({ grant_type: 'client_credentials', client_id, client_secret })
  })
  insist(response.ok, 'Partner authentication failed.', 502)
  const data = await response.json(), token = booking ? data.jwt : data.access_token
  insist(typeof token === 'string' && token.length > 16, 'Partner token unavailable.', 502)
  const lifetime = Math.max(1, Math.min(Number(data.expires_in) || 3600, 3600) - 60)
  tokenCache.set(provider, { client: client_id, token, expires: Date.now() + lifetime * 1000 })
  return token
}
async function transmit(provider, property, rows) {
  const prefix = provider.toUpperCase()
  insist(hosted() && process.env[prefix + '_PROPERTY_ID'] === property, 'Configure approved partner credentials and mapped property ID.', 409)
  const url = provider === 'booking' ? 'https://supply-xml.booking.com/hotels/ota/OTA_HotelAvailNotif' : 'https://supply.agoda.com/api'
  const token = await partnerToken(provider)
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + token,
      'content-type': 'application/xml',
      'accept-version': '1.1'
    },
    body: stockXml(provider, property, rows),
    redirect: 'error',
    signal: AbortSignal.timeout(8000)
  })
  if (response.status === 401 || response.status === 403) tokenCache.delete(provider)
  const xml = (await response.text()).trim().replace(/^<\?xml[^?]*\?>\s*/, '').replace(/\s*<!--\s*RUID:[\s\S]*?-->\s*$/, '')
  const ok = provider === 'booking' ? /^<OTA_HotelAvailNotifRS\b[^>]*>\s*<Success\s*\/\s*>\s*<\/OTA_HotelAvailNotifRS>$/.test(xml)
    : /^<result\b[^<>]*\/>$/.test(xml) || /^<result\b[^<>]*>\s*<\/result>$/.test(xml)
  insist(response.status === 200 && ok, 'Partner did not acknowledge the inventory update.', 502)
}
export async function syncStock(provider, from = today(), span = 14) {
  vendor(provider)
  day(from)
  insist(from >= today() && from <= addDays(today(), 730), 'Invalid stock window')
  const end = addDays(from, integer(span, 1, 31)), mode = deliveryMode(), lease = uid()
  await privileged(async tx => {
    const row = await tx.one(`insert into channel_runs(provider,lease,until_at) values($1,$2,now()+interval '60 seconds')
      on conflict(provider) do update set lease=excluded.lease,until_at=excluded.until_at
      where channel_runs.lease is null or channel_runs.until_at<now() returning provider`, [provider, lease])
    insist(row, 'A channel sync is already running.', 409)
  })
  let sent = 0
  try {
    const delta = await privileged(async tx => {
      const maps = await tx.q('select m.*,r.data from channel_maps m join rooms r on r.id=m.room where provider=$1 order by property,remote', [provider])
      const sales = await salesSettings(tx), changed = []
      const previous = await tx.q('select property,remote,day::text,units from channel_stock where provider=$1 and mode=$2 and day>=$3 and day<$4', [provider, mode, from, end])
      const seen = new Map(previous.map(r => [[r.property, r.remote, r.day].join('/'), r.units]))
      for (const m of maps) {
        const rows = await nightlyStock(tx, { id: m.room, data: m.data }, from, end)
        for (const row of rows) {
          const closed = !m.data.active || sales.rules.some(r => r.channel === 'all' && r.closed && (r.room === '*' || r.room === m.room) && r.from <= row.day && r.to >= row.day)
          const units = closed ? 0 : Math.min(row.available, provider === 'booking' ? 254 : 999)
          if (seen.get([m.property, m.remote, row.day].join('/')) !== units)
            changed.push({ property: m.property, remote: m.remote, day: row.day, units })
        }
      }
      return changed
    })
    // Bound each message to a single property/month. An absolute count can be retried after a lost acknowledgement.
    const groups = Map.groupBy(delta, r => r.property + '/' + r.day.slice(0, 7))
    for (const group of groups.values()) {
      for (let i = 0; i < group.length; i += 150) {
        const batch = group.slice(i, i + 150)
        const current = await privileged(tx => tx.one("update channel_runs set until_at=now()+interval '60 seconds' where provider=$1 and lease=$2 returning provider", [provider, lease]))
        insist(current, 'Channel sync lease expired.', 409)
        if (mode === 'partner') await transmit(provider, batch[0].property, batch)
        await privileged(async tx => {
          const owner = await tx.one('select provider from channel_runs where provider=$1 and lease=$2 for update', [provider, lease])
          insist(owner, 'Channel sync lease expired.', 409)
          await tx.q(`insert into channel_stock(provider,property,remote,mode,day,units)
            select $1,x.property,x.remote,$2,x.day,x.units from jsonb_to_recordset($3::jsonb) x(property text,remote text,day date,units int)
            on conflict(provider,property,remote,mode,day) do update set units=excluded.units`, [provider, mode, JSON.stringify(batch)])
        })
        sent += batch.length
      }
    }
    const message = mode + ' · ' + sent + ' changed room nights'
    await privileged(tx => tx.q('update channel_runs set lease=null,last_at=now(),message=$3 where provider=$1 and lease=$2', [provider, lease, message]))
    return { ok: true, sent, mode, sample: delta.slice(0, 12) }
  } catch (e) {
    await privileged(tx => tx.q("update channel_runs set lease=null,last_at=now(),message='Sync incomplete. Retry after checking settings.' where provider=$1 and lease=$2", [provider, lease]))
    throw e
  }
}

