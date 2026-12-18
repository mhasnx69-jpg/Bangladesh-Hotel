import { privileged } from './db.mjs'
import { availability } from './booking.mjs'
import { dates, insist, integer, permit, text, today, uid } from './validation.mjs'

export const roomDeskRoles = ['owner', 'manager', 'reception', 'housekeeping', 'maintenance']

export async function roomBoard(user) {
  permit(user, ...roomDeskRoles)
  // Department staff need occupancy and work dates, without the guest's identity or bill.
  return privileged(tx => tx.q(
    `select p.id,p.label,p.room,p.state,p.version,r.data->>'en' as en,r.data->>'bn' as bn,
       exists(select 1 from bookings b where b.physical_id=p.id and b.status='in_house') as occupied,
       coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'from',w.arrival,'to',w.departure,'reason',w.reason) order by w.arrival)
         from blocks w where w.physical_id=p.id and w.departure>$1::date),'[]'::jsonb) as work
     from physical_rooms p join rooms r on r.id=p.room order by p.room,p.id`, [today()]))
}

export async function assignRoom(tx, booking, requested) {
  // Maintenance and check-in lock the same type first. The partial unique index is a second occupancy guard.
  await tx.q('select id from rooms where id=$1 for update', [booking.room])
  const chosen = await tx.one(
    `select id,label from physical_rooms p where p.room=$1 and p.state='ready'
      and ($2::int is null or p.id=$2) and not exists (
        select 1 from bookings b where b.physical_id=p.id and b.status='in_house')
      and not exists (select 1 from blocks w where w.physical_id=p.id and w.arrival<$4::date and w.departure>$3::date)
      order by id limit 1 for update`,
    [booking.room, requested == null ? null : integer(requested, 1, 2147483647), today(), booking.finish])
  insist(chosen, 'No inspected room is available for these dates. Check the room board.', 409)
  await tx.q('update bookings set physical_id=$2,assigned_number=$3 where id=$1', [booking.id, chosen.id, chosen.label])
  await tx.q('update physical_rooms set version=version+1 where id=$1', [chosen.id])
}

export async function releaseRoom(tx, b) {
  if (b.physical_id)
    await tx.q("update physical_rooms set state='dirty',version=version+1 where id=$1", [b.physical_id])
  await tx.q("insert into requests(id,booking,kind,message,status,turnover_room) values($1,$2,'housekeeping',$3,'open',$4)",
    [uid(), b.id, b.assigned_number ? 'Turnover clean · ' + b.assigned_number : 'Turnover clean', b.physical_id])
}

export async function updatePhysicalRoom(user, id, d) {
  if (d.task === 'rename')
    permit(user, 'owner', 'manager')
  else if (d.task === 'clean')
    permit(user, 'owner', 'manager', 'housekeeping')
  else permit(user, 'owner', 'manager', 'maintenance')
  const unitId = integer(id, 1, 2147483647)
  return privileged(async tx => {
    const type = await tx.one('select r.* from rooms r join physical_rooms p on r.id=p.room where p.id=$1 for update of r', [unitId])
    insist(type, 'Room unavailable', 404)
    const unit = await tx.one('select * from physical_rooms where id=$1 for update', [unitId])
    insist(unit.version === d.version, 'Room changed. Refresh the board and try again.', 409)
    const occupied = await tx.one("select id from bookings where physical_id=$1 and status='in_house'", [unitId])
    insist(!occupied, 'The room is occupied.', 409)
    let target = unit.label
    if (d.task === 'rename') {
      const label = text(d.label, 1, 24).toUpperCase()
      insist(/^[\p{L}\p{N}][\p{L}\p{N} -]*$/u.test(label), 'Enter a room number using letters, digits, spaces or hyphens.')
      insist(!/^D\d+$/.test(label) || label === 'D' + unit.id, 'D-prefixed numeric labels are reserved for demo rooms.')
      const other = await tx.one('select id from physical_rooms where label=$1 and id<>$2', [label, unitId])
      insist(!other, 'This number is already in use.', 409)
      await tx.q('update physical_rooms set label=$2 where id=$1', [unitId, label])
      target += ' → ' + label
    } else if (d.task === 'clean') {
      const next = {
        ready: 'dirty',
        dirty: 'cleaning',
        cleaning: 'inspection',
        inspection: 'ready'
      }[unit.state]
      insist(d.state === next, 'Invalid housekeeping transition.', 409)
      await tx.q('update physical_rooms set state=$2 where id=$1', [unitId, next])
      await tx.q("update requests set status=$2 where turnover_room=$1 and status in ('open','working')", [unitId, next === 'ready' ? 'done' : 'working'])
      target += ' → ' + next
    } else if (d.task === 'block') {
      const { arrival, departure } = dates(d.arrival, d.departure)
      const reason = text(d.reason, 3, 180)
      const overlap = await tx.one('select id from blocks where physical_id=$1 and arrival<$3 and departure>$2', [unitId, arrival, departure])
      insist(!overlap, 'Maintenance already covers these dates.', 409)
      insist(await availability(tx, type, arrival, departure) > 0, 'Existing reservations need this inventory.', 409)
      await tx.q('insert into blocks(id,room,arrival,departure,units,physical_id,reason) values($1,$2,$3,$4,1,$5,$6)',
        [uid(), type.id, arrival, departure, unitId, reason])
      target += ' · ' + arrival + '/' + departure + ' · ' + reason
    } else if (d.task === 'release') {
      const released = await tx.one('delete from blocks where id=$1 and physical_id=$2 returning id', [text(d.block), unitId])
      insist(released, 'Maintenance block unavailable.', 404)
      target += ' · ' + released.id
    } else insist(false, 'Unknown room action.')
    await tx.q('update physical_rooms set version=version+1 where id=$1', [unitId])
    await tx.audit('room.' + d.task + '.' + user.id, target)
    return { ok: true }
  })
}

