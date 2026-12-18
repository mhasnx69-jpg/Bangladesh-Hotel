import { addDays, day, insist, integer, today } from './validation.mjs'
import { salesSettings, saleAllowed, applicableRules } from './sales.mjs'
import { availability, quote } from './booking.mjs'
import { privileged } from './db.mjs'
export async function roomCalendar(p) {
  const start = day(p.start || today()),
    guests = integer(p.guests || 1, 1, 12)
  insist(
    start >= today() && start <= addDays(today(), 700),
    'Date outside search window'
  )
  return privileged(async (tx) => {
    const room = await tx.one('select * from rooms where id=$1', [p.room])
    insist(room?.data.active, 'Room unavailable', 404)
    const settings = (
        await tx.one("select data from settings where id='property'")
      ).data,
      sales = await salesSettings(tx),
      rows = []
    for (let i = 0; i < 7; i++) {
      const arrival = addDays(start, i),
        departure = addDays(arrival, 1)
      const available = saleAllowed(
          sales,
          room.id,
          'online',
          arrival,
          departure,
          1
        )
          ? await availability(tx, room, arrival, departure)
          : 0,
        price = await quote(
          tx,
          { arrival, departure, guests },
          room,
          settings,
          applicableRules(sales, room.id, 'online', arrival, departure)
        )
      rows.push({ arrival, departure, available, total: price.total })
    }
    return rows
  })
}
