import { privileged } from './db.mjs'
import { insist, integer, permit, text, uid } from './validation.mjs'

const cleared = new Set(['received', 'verified', 'simulated', 'refunded'])
// Caller holds the booking lock. The same calculation drives the printable bill, cash collection and checkout.
export async function stayBill(tx, b) {
  const dining = await tx.q("select id,message,charge from requests where booking=$1 and kind='dining' and status='done' order by created,id", [b.id])
  const payments = await tx.q('select id,method,status,amount,created from payments where booking=$1 order by created,id', [b.id])
  const paid = payments.reduce((sum, p) => sum + (cleared.has(p.status) ? p.amount : 0), 0)
  const total = b.quote.total + dining.reduce((sum, r) => sum + r.charge, 0)
  return { dining, payments, total, paid, balance: total - paid }
}
export async function getFolio(user, id) {
  permit(user, 'owner', 'manager', 'accounts', 'reception', 'guest', 'visitor')
  const guest = ['guest', 'visitor'].includes(user.role)
  return privileged(async tx => {
    // Scope the lookup itself to the signed-in guest, including anonymous guest sessions.
    const b = await tx.one(`select id,quote,assigned_number,details->>'name' as name,status from bookings
      where id=$1 and (not $2::boolean or owner_id=$3) and status in ('confirmed','in_house','departed') for share`, [text(id), guest, user.id])
    insist(b, 'Stay bill unavailable.', 404)
    return { ...b, ...await stayBill(tx, b) }
  })
}
export async function settle(user, id, d) {
  permit(user, 'owner', 'accounts')
  const method = d.method || 'desk'
  insist(['desk', 'cash', 'card', 'wallet'].includes(method), 'Select a payment method.')
  const ref = 'desk:' + (d.requestKey ? text(d.requestKey, 20, 80) : uid())
  const amount = integer(d.amount, 1, 2147483647)
  return privileged(async tx => {
    const b = await tx.one('select * from bookings where id=$1 for update', [text(id)])
    insist(b && ['confirmed', 'in_house', 'departed'].includes(b.status), 'Booking unavailable.')
    const existing = await tx.one('select id,booking,amount,method from payments where ref=$1', [ref])
    if (existing) {
      insist(existing.booking === id && existing.amount === amount && existing.method === method, 'Receipt reference already used.', 409)
      return { id: existing.id }
    }
    const bill = await stayBill(tx, b)
    insist(amount <= bill.balance, 'Amount exceeds the outstanding balance.', 409)
    const receipt = uid('RC-').toUpperCase()
    await tx.q("insert into payments(id,booking,amount,method,status,ref) values($1,$2,$3,$4,'received',$5)", [receipt, id, amount, method, ref])
    await tx.audit('desk.receipt.' + user.id, id + ' · ' + receipt + ' · ' + amount + ' ' + method)
    return { id: receipt }
  })
}

