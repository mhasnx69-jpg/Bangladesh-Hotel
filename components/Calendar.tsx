import { useState, useEffect } from 'react'
import { api, iso, readable, type Room, type Ui } from './types'
export function Calendar({ ui, r }: { ui: Ui; r: Room }) {
  const [start, setStart] = useState(iso(1)),
    [rows, setRows] = useState<any[]>([]),
    [error, setError] = useState(''),
    { t } = ui
  useEffect(() => {
    let active = true
    if (!start) return
    setError('')
    const refresh = () =>
      api('calendar', { start, room: r.id })
        .then((x) => {
          if (active) setRows(x)
        })
        .catch((e) => {
          if (active) setError(readable(e))
        })
    refresh()
    const timer = setInterval(refresh, 60000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [start, r.id])
  return (
    <section className="panel calendar">
      <h2>{t('Availability calendar', 'খালি রুমের ক্যালেন্ডার')}</h2>
      <label>
        {t('Week starting', 'সপ্তাহের শুরু')}{' '}
        <input
          type="date"
          aria-label="Calendar week"
          min={iso()}
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </label>
      <p className="caption">
        {t(
          'One-night totals include tax and service. Select a date to book.',
          'প্রতি রাতের দরে কর ও সার্ভিস চার্জ অন্তর্ভুক্ত। বুক করতে তারিখ বাছুন।'
        )}
      </p>
      <p role="alert">{error}</p>
      <div className="calendarGrid">
        {rows.map((x) => (
          <a
            key={x.arrival}
            aria-disabled={!x.available}
            href={
              x.available
                ? '/booking?' +
                  new URLSearchParams({
                    room: r.id,
                    arrival: x.arrival,
                    departure: x.departure,
                    guests: String(Math.min(r.capacity, 2)),
                  })
                : undefined
            }
          >
            <small>
              {new Date(x.arrival + 'T12:00:00').toLocaleDateString(
                ui.lang === 'bn' ? 'bn-BD' : 'en-GB',
                { weekday: 'short', day: 'numeric', month: 'short' }
              )}
            </small>
            <strong>{ui.money(x.total)}</strong>
            <small>
              {x.available} {t('available', 'খালি')}
            </small>
          </a>
        ))}
      </div>
    </section>
  )
}
