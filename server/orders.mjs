import { z } from 'zod'
import { privileged, withIdentity } from './db.mjs'
import { insist, permit, text, integer, uid } from './validation.mjs'
import { salesSettings } from './sales.mjs'

const orderRoles = ['owner', 'manager', 'restaurant', 'reception']
const permissions = [...orderRoles, 'accounts']
const transitions = {
  open: ['working', 'declined'],
  working: ['ready', 'declined'],
  ready: ['done', 'declined'],
  done: [],
  declined: [],
}
const cleared = "('received','verified','simulated','refunded')"
const key = (v) => z.uuid().parse(v)

async function priceCart(tx, items) {
  insist(
    Array.isArray(items) && items.length > 0 && items.length <= 30,
    'Choose 1–30 menu items'
  )
  const unique = new Set(),
    lines = []
  for (const entry of items) {
    const item = text(entry.item, 1, 80),
      quantity = integer(entry.quantity, 1, 50)
    insist(!unique.has(item), 'Combine duplicate menu items')
    unique.add(item)
    const row = await tx.one(
      "select data from content where id=$1 and section='dining' and published for share",
      [item]
    )
    insist(row, 'Menu item unavailable', 409)
    lines.push({
      item,
      name: row.data.en,
      nameBn: row.data.bn,
      quantity,
      unit: row.data.price,
    })
  }
  const subtotal = lines.reduce(
    (sum, line) => sum + line.unit * line.quantity,
    0
  )
  const s = (await tx.one("select data from settings where id='property'")).data
  const service = Math.round((subtotal * s.service) / 100),
    tax = Math.round(((subtotal + service) * s.tax) / 100)
  insist(subtotal + service + tax <= 2000000000, 'Order exceeds register limit')
  return { lines, subtotal, service, tax, total: subtotal + service + tax }
}
const description = (lines) =>
  lines.map((x) => x.quantity + ' × ' + x.name).join(', ')
export async function createOrder(user, p, guest = false) {
  if (!guest) permit(user, ...orderRoles)
  else permit(user, 'visitor', 'guest')
  const channel = guest
    ? 'room'
    : z.enum(['table', 'takeaway', 'room']).parse(p.channel)
  const requestKey = user.id + ':' + key(p.requestKey)
  return privileged(async (tx) => {
    const previous = await tx.one(
      'select id from requests where register_key=$1',
      [requestKey]
    )
    if (previous) return previous
    insist(
      (await salesSettings(tx, true)).dining,
      'Dining sales are paused',
      409
    )
    let booking = null
    if (channel === 'room') {
      const b = await tx.one(
        'select owner_id,status from bookings where id=$1 for update',
        [text(p.booking)]
      )
      insist(
        b?.status === 'in_house' && (!guest || b.owner_id === user.id),
        'An in-house booking is required',
        403
      )
      booking = p.booking
    }
    const prices = await priceCart(tx, p.items)
    const data = {
      ...prices,
      channel,
      customer: channel === 'room' ? '' : text(p.customer, 1, 90),
      note: text(p.note || '', 0, 300),
      version: 1,
    }
    const id = uid('ORD-')
    // একটি অর্ডারের গৃহীত দাম ও কর সংরক্ষিত থাকে। মেনুর পরের সম্পাদনা এই বিল পাল্টায় না।
    const result = await tx.one(
      `insert into requests(id,booking,kind,message,status,charge,order_data,register_key)
      values($1,$2,'dining',$3,'open',$4,$5,$6) on conflict(register_key) where register_key is not null do nothing returning id`,
      [id, booking, description(data.lines), data.total, data, requestKey]
    )
    if (!result)
      return tx.one('select id from requests where register_key=$1', [
        requestKey,
      ])
    await tx.audit('order.create.' + user.id, id)
    return result
  })
}
export async function updateOrder(user, id, p) {
  permit(user, ...permissions)
  return privileged(async (tx) => {
    const r = await tx.one(
      "select * from requests where id=$1 and kind='dining' for update",
      [text(id)]
    )
    insist(r, 'Order unavailable', 404)
    const d = r.order_data
    if (p.task === 'collect') {
      permit(user, 'owner', 'manager', 'accounts', 'restaurant', 'reception')
      const token = user.id + ':' + key(p.requestKey)
      const receipt = await tx.one(
        'select order_id,amount,method from order_receipts where request_key=$1',
        [token]
      )
      if (receipt) {
        insist(
          receipt.order_id === id &&
            receipt.amount === Number(p.amount) &&
            receipt.method === p.method,
          'Receipt key already used',
          409
        )
        return { ok: true }
      }
      insist(
        !r.booking && r.status === 'done',
        'Collect a served counter order here. Room orders are payable on the stay bill.',
        409
      )
      const paid = await tx.one(
        'select coalesce(sum(amount),0)::int as n from order_receipts where order_id=$1',
        [id]
      )
      const amount = integer(p.amount, 1, r.charge - paid.n),
        method = z.enum(['cash', 'wallet', 'card']).parse(p.method)
      await tx.q(
        'insert into order_receipts(id,order_id,amount,method,actor_id,request_key) values($1,$2,$3,$4,$5,$6)',
        [uid('RC-'), id, amount, method, user.id, token]
      )
    } else {
      permit(user, ...orderRoles)
      insist(
        integer(p.version, 1, 2147483647) === d.version,
        'Order changed. Refresh and try again.',
        409
      )
      if (p.task === 'edit') {
        insist(
          r.status === 'open',
          'Edit items before kitchen preparation',
          409
        )
        insist(
          (await salesSettings(tx, true)).dining,
          'Dining sales are paused',
          409
        )
        Object.assign(d, await priceCart(tx, p.items), {
          note: text(p.note || '', 0, 300),
        })
        if (d.channel !== 'room') d.customer = text(p.customer, 1, 90)
      } else {
        insist(
          p.task === 'status' && transitions[r.status]?.includes(p.status),
          'Invalid order transition',
          409
        )
        if (p.status === 'declined') d.reason = text(p.reason, 2, 300)
        if (p.status === 'done' && r.booking) {
          const b = await tx.one(
            'select status from bookings where id=$1 for update',
            [r.booking]
          )
          insist(
            b?.status === 'in_house',
            'Resolve this order before checking out the room',
            409
          )
        }
        if (p.status === 'done') d.servedAt = new Date().toISOString()
        r.status = p.status
      }
      d.version++
      await tx.q(
        'update requests set status=$2,order_data=$3,charge=$4,message=$5 where id=$1',
        [id, r.status, d, d.total, description(d.lines)]
      )
    }
    await tx.audit('order.' + (p.status || p.task) + '.' + user.id, id)
    return { ok: true }
  })
}
export async function orderList(user, p = {}) {
  permit(user, ...permissions)
  const page = integer(p.page || 1, 1, 100000),
    query = text(p.query || '', 0, 90),
    status = z
      .enum(['all', 'open', 'working', 'ready', 'done', 'declined', 'due'])
      .parse(p.status || 'all')
  return withIdentity(user, async (tx) => {
    const rows = await tx.q(
      `select r.id,r.booking,r.status,r.charge,r.order_data,r.created,coalesce(pay.paid,0)::int as paid,coalesce(pay.receipts,'[]'::jsonb) as receipts,count(*) over()::int as matches
      from requests r left join lateral (select sum(amount) as paid,jsonb_agg(jsonb_build_object('id',id,'amount',amount,'method',method,'created',created) order by created) as receipts from order_receipts where order_id=r.id) pay on true
      where r.kind='dining' and ($1='' or position(lower($1) in lower(concat_ws(' ',r.id,r.booking,r.order_data->>'customer',r.message)))>0)
      and ($2='all' or r.status=$2 or ($2='due' and r.status='done' and r.booking is null and coalesce(pay.paid,0)<r.charge))
      order by r.created desc,r.id limit 25 offset $3`,
      [query, status, (page - 1) * 25]
    )
    return { rows, page, total: rows[0]?.matches || 0 }
  })
}
export async function salesReport(user, from, to) {
  permit(user, 'owner', 'manager', 'accounts')
  const first = z.iso.date().parse(from),
    last = z.iso.date().parse(to)
  insist(
    first <= last && (Date.parse(last) - Date.parse(first)) / 86400000 <= 365,
    'Use a period of up to one year'
  )
  return privileged(async (tx) => {
    // Group by Dhaka business date. Room-posted meals and counter receipts are different measures.
    const rows = await tx.q(
      `with dates as (select generate_series($1::date,$2::date,interval '1 day')::date d),
      stay as (select (n->>'date')::date d,sum((n->>'rate')::bigint) rooms from bookings cross join lateral jsonb_array_elements(quote->'nightly') n where status in ('confirmed','in_house','departed') and arrival<=$2 and departure>$1 group by 1),
      meals as (select (coalesce((order_data->>'servedAt')::timestamptz,created) at time zone 'Asia/Dhaka')::date d, sum(charge) dining,count(*) orders from requests where kind='dining' and status='done' group by 1),
      collections as (select (created at time zone 'Asia/Dhaka')::date d,amount from payments where status in ${cleared} union all select (created at time zone 'Asia/Dhaka')::date,amount from order_receipts)
      select dates.d::text as "day",coalesce(rooms,0)::float8 rooms,coalesce(dining,0)::float8 dining,coalesce(orders,0)::int orders,
      coalesce((select sum(amount) from collections c where c.d=dates.d),0)::float8 collected from dates left join stay using(d) left join meals using(d) order by dates.d`,
      [first, last]
    )
    return rows
  })
}
