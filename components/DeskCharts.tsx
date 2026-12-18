// Forward look for the front office: 14-day occupancy bars, booked revenue and today's arrivals.
import { useState } from 'react'
import type { Ui } from './types'

type Row = Record<string, any>
const DAYS = 14
const addDays = (d: string, n: number) =>
  new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)

export function forwardLook(bookings: Row[], rooms: Row[], blocks: Row[], start: string) {
  const live = bookings.filter((b) => ['confirmed', 'in_house'].includes(b.status))
  const total = rooms.filter((r) => r.active !== false).reduce((n, r) => n + (r.units || 0), 0)
  return Array.from({ length: DAYS }, (_, i) => {
    const date = addDays(start, i)
    const staying = live.filter((b) => b.arrival <= date && b.departure > date)
    const blocked = blocks.filter((x) => x.arrival <= date && x.departure > date).reduce((n, x) => n + x.units, 0)
    const sellable = Math.max(total - blocked, 0)
    const revenue = staying.reduce((n, b) => n + (b.quote?.nightly?.find((x: Row) => x.date === date)?.rate || 0), 0)
    return { date, rooms: staying.length, sellable, pct: sellable ? Math.min(100, Math.round((staying.length * 100) / sellable)) : 0, revenue }
  })
}

export function OccupancyChart({ ui, bookings, rooms, blocks, start }: {
  ui: Ui; bookings: Row[]; rooms: Row[]; blocks: Row[]; start: string
}) {
  const days = forwardLook(bookings, rooms, blocks, start)
  const [hover, setHover] = useState<number | null>(null)
  const locale = ui.lang === 'bn' ? 'bn-BD' : 'en-GB'
  const dayName = (d: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...opts }).format(new Date(d + 'T00:00:00Z'))
  const revenue = days.reduce((n, d) => n + d.revenue, 0)
  const average = Math.round(days.reduce((n, d) => n + d.pct, 0) / DAYS)
  const W = 700, H = 220, top = 14, bottom = 34, left = 34
  const plot = H - top - bottom, step = (W - left) / DAYS, bar = Math.max(step - 10, 8)
  const y = (pct: number) => top + plot - (plot * pct) / 100
  const shown = hover === null ? null : days[hover]
  return (
    <section className="opsCard deskChart" aria-labelledby="occupancy-title">
      <div className="opsCardHeading">
        <h2 id="occupancy-title">{ui.t('Occupancy, next 14 days', 'আগামী ১৪ দিনের রুম দখল')}</h2>
      </div>
      <div className="chartStats">
        <div><span>{ui.t('Average', 'গড়')}</span><strong>{average.toLocaleString(locale)}%</strong></div>
        <div><span>{ui.t('Room revenue on the books', 'বুক হওয়া রুম আয়')}</span><strong>{ui.money(revenue)}</strong></div>
      </div>
      <div className="chartFrame" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby="occupancy-title" preserveAspectRatio="none">
          {[0, 50, 100].map((g) => (
            <g key={g} className="chartGrid">
              <line x1={left} x2={W} y1={y(g)} y2={y(g)} />
              <text x={left - 6} y={y(g) + 4} textAnchor="end">{g}%</text>
            </g>
          ))}
          {days.map((d, i) => {
            const x = left + i * step + (step - bar) / 2
            const h = Math.max((plot * d.pct) / 100, d.pct ? 3 : 0)
            const weekend = [5, 6].includes(new Date(d.date + 'T00:00:00Z').getUTCDay())
            return (
              <g key={d.date} className={'chartBar' + (hover === i ? ' active' : '')}
                onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0}
                aria-label={dayName(d.date, { weekday: 'long', day: 'numeric', month: 'short' }) + ': ' + d.pct + '%, ' + d.rooms + ' / ' + d.sellable}>
                <rect className="hit" x={left + i * step} y={top} width={step} height={plot} />
                {h > 0 && <path d={`M${x},${y(0)} V${y(0) - h + 4} q0,-4 4,-4 h${bar - 8} q4,0 4,4 V${y(0)} Z`} />}
                <text x={x + bar / 2} y={H - 18} textAnchor="middle" className={weekend ? 'weekend' : ''}>
                  {dayName(d.date, { day: 'numeric' })}
                </text>
                <text x={x + bar / 2} y={H - 4} textAnchor="middle" className="chartDow">{dayName(d.date, { weekday: 'narrow' })}</text>
              </g>
            )
          })}
        </svg>
        {shown && (
          <div className="chartTip" role="status" style={{ left: `${((left + hover! * step + step / 2) / W) * 100}%` }}>
            <strong>{dayName(shown.date, { weekday: 'short', day: 'numeric', month: 'short' })}</strong>
            <span>{shown.pct}% · {shown.rooms}/{shown.sellable} {ui.t('rooms', 'রুম')}</span>
            <span>{ui.money(shown.revenue)}</span>
          </div>
        )}
      </div>
      <details className="chartTable">
        <summary>{ui.t('Show as table', 'টেবিলে দেখুন')}</summary>
        <table>
          <thead><tr><th>{ui.t('Date', 'তারিখ')}</th><th>{ui.t('Occupied', 'দখল')}</th><th>%</th><th>{ui.t('Revenue', 'আয়')}</th></tr></thead>
          <tbody>{days.map((d) => (
            <tr key={d.date}><td>{d.date}</td><td>{d.rooms}/{d.sellable}</td><td>{d.pct}%</td><td>{ui.money(d.revenue)}</td></tr>
          ))}</tbody>
        </table>
      </details>
    </section>
  )
}

export function ArrivalsToday({ ui, bookings, rooms, date, open }: {
  ui: Ui; bookings: Row[]; rooms: Row[]; date: string; open: () => void
}) {
  const list = bookings.filter((b) => b.arrival === date && ['confirmed', 'in_house'].includes(b.status))
  const name = (id: string) => {
    const r = rooms.find((x) => x.id === id)
    return r ? ui.t(r.en, r.bn) : id
  }
  return (
    <section className="opsCard arrivalsCard">
      <div className="opsCardHeading"><h2>{ui.t("Today's arrivals", 'আজ যাঁরা আসছেন')}</h2></div>
      {list.length ? (
        <ul>{list.slice(0, 8).map((b) => (
          <li key={b.id}>
            <strong>{b.details?.name || b.email}</strong>
            <span>{name(b.room)} · {b.guests} {ui.t('guests', 'জন')}{b.details?.arrivalTime ? ' · ' + b.details.arrivalTime : ''}</span>
            <b className={'pill ' + b.status}>{b.status === 'in_house' ? ui.t('Checked in', 'চেক-ইন হয়েছে') : ui.t('Expected', 'আসবেন')}</b>
          </li>
        ))}</ul>
      ) : <p className="caption">{ui.t('No arrivals booked for today.', 'আজ কোনো আগমন বুক করা নেই।')}</p>}
      <button className="opsCardLink" onClick={open}>{ui.t('Open reservations', 'রিজার্ভেশন খুলুন')}</button>
    </section>
  )
}
