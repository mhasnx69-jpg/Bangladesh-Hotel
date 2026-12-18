import { useState, type FormEvent } from 'react'
import { BedDouble, KeyRound, RefreshCw } from 'lucide-react'
import { api, iso, readable, type Ui } from './types'

type Row = Record<string, any>
const titles: Record<string, [string, string]> = {
  ready: ['Ready', 'প্রস্তুত'],
  dirty: ['Needs cleaning', 'পরিষ্কার করতে হবে'],
  cleaning: ['Cleaning', 'পরিষ্কার চলছে'],
  inspection: ['Awaiting inspection', 'পরিদর্শনের অপেক্ষায়'],
  occupied: ['Occupied', 'অতিথি আছেন'],
  blocked: ['Maintenance', 'মেরামত চলছে']
}
const nextState: Record<string, [string, string, string]> = {
  ready: ['dirty', 'Mark for cleaning', 'পরিষ্কারের জন্য দিন'],
  dirty: ['cleaning', 'Start cleaning', 'পরিষ্কার শুরু করুন'],
  cleaning: ['inspection', 'Send for inspection', 'পরিদর্শনে পাঠান'],
  inspection: ['ready', 'Mark inspected & ready', 'পরিদর্শন শেষে প্রস্তুত করুন']
}
// The overview and the room board must use the same precedence for work and occupancy.
export function physicalRoomStatus(r: Row) {
  if (r.occupied) return 'occupied'
  if (r.work.some((w: Row) => w.from <= iso() && iso() < w.to)) return 'blocked'
  return r.state
}
export function RoomBoard({ ui, rooms, role, reload }: { ui: Ui, rooms: Row[], role: string, reload: () => Promise<void> }) {
  const { t } = ui
  const [query, setQuery] = useState(''), [filter, setFilter] = useState('')
  const [selected, setSelected] = useState<number | null>(null), [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  const manager = ['owner', 'manager'].includes(role), cleaner = manager || role === 'housekeeping', engineer = manager || role === 'maintenance'
  const unit = rooms.find(r => r.id === selected)
  const visible = rooms.filter(r => (!filter || physicalRoomStatus(r) === filter) && [r.label, r.en, r.bn].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  async function save(d: Row) {
    if (busy || !unit) return
    setBusy(true)
    setMessage('')
    try {
      await api('admin', {
        action: 'physical',
        id: String(unit.id),
        data: { ...d, version: unit.version }
      })
      await reload()
      setMessage(t('Room updated', 'রুম আপডেট হয়েছে'))
    }
    catch (e) {
      setMessage(readable(e))
      await reload().catch(() => { })
    } finally {
      setBusy(false)
    }
  }
  async function refresh() {
    try {
      await reload()
      setMessage(t('Board refreshed', 'রুমের অবস্থা হালনাগাদ হয়েছে'))
    } catch (e) {
      setMessage(readable(e))
    }
  }
  function submit(e: FormEvent<HTMLFormElement>, task: string) {
    e.preventDefault()
    save({ ...Object.fromEntries(new FormData(e.currentTarget)), task })
  }
  return <section className="commerce roomBoard">
    <div className="areaTitle">
      <div>
        <h2>{t('Room board', 'রুম বোর্ড')}</h2>
        <p>
          {t('Select a room to see its housekeeping and maintenance schedule.', 'পরিচ্ছন্নতা এবং মেরামতের সময়সূচি দেখতে একটি রুম বেছে নিন।')}
        </p>
      </div>
      <button className="outline" onClick={refresh}>
        <RefreshCw size={16} />
        {t('Refresh', 'রিফ্রেশ')}
      </button>
    </div>
    <div className="roomFilters form">
      <label>
        {t('Find a room', 'রুম খুঁজুন')}
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={t('Number or type', 'নম্বর বা ধরন')} />
      </label>
      <label>
        {t('Room status', 'রুমের অবস্থা')}
        <select value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="">{t('All statuses', 'সব অবস্থা')}</option>
          {Object.entries(titles).map(([k, v]) => <option key={k} value={k}>{t(...v)} ({rooms.filter(r => physicalRoomStatus(r) === k).length})</option>)}
        </select>
      </label>
    </div>
    {message && <p role="status" className="notice">{message}</p>}
    {unit && <article className="panel unitDetail" key={unit.id}>
      <div className="areaTitle">
        <div>
          <div className="eyebrow">{t(unit.en, unit.bn)}</div>
          <h3>{t('Room', 'রুম')} {unit.label}</h3>
        </div>
        <button className="outline" onClick={() => setSelected(null)}>
          {t('Close', 'বন্ধ করুন')}
        </button>
      </div>
      <p><strong>{t(...titles[physicalRoomStatus(unit)])}</strong></p>
      {cleaner && !unit.occupied && <button
        className="button"
        disabled={busy}
        onClick={() => save({ task: 'clean', state: nextState[unit.state][0] })}>
        {t(nextState[unit.state][1], nextState[unit.state][2])}
      </button>}
      {unit.work.map((w: Row) => <div className="line" key={w.id}>
        <span>{w.from} — {w.to} · {w.reason}</span>
        {engineer && !unit.occupied && <button
          className="outline"
          disabled={busy}
          onClick={() => save({ task: 'release', block: w.id })}>
          {t('Release maintenance block', 'মেরামতের ব্লক খুলুন')}
        </button>}
      </div>)}
      {engineer && !unit.occupied && <details>
        <summary>{t('Schedule maintenance', 'মেরামতের সময় ঠিক করুন')}</summary>
        <form className="form roomFilters" onSubmit={e => submit(e, 'block')}>
          <label>
            {t('From', 'শুরু')}
            <input name="arrival" required type="date" min={iso()} defaultValue={iso()} />
          </label>
          <label>
            {t('Until (exclusive)', 'শেষ (এই তারিখ বাদ)')}
            <input
              name="departure"
              required
              type="date"
              min={iso(1)}
              defaultValue={iso(1)} />
          </label>
          <label>
            {t('Reason', 'কারণ')}
            <input name="reason" required minLength={3} maxLength={180} />
          </label>
          <button className="outline" disabled={busy}>
            {t('Block room', 'রুম ব্লক করুন')}
          </button>
        </form>
      </details>}
      {manager && !unit.occupied && <details>
        <summary>{t('Edit room number', 'রুম নম্বর বদলান')}</summary>
        <form className="form roomFilters" onSubmit={e => submit(e, 'rename')}>
          <label>
            {t('Room number', 'রুম নম্বর')}
            <input name="label" required maxLength={24} defaultValue={unit.label} />
          </label>
          <button className="outline" disabled={busy}>
            {t('Save number', 'নম্বর সংরক্ষণ করুন')}
          </button>
        </form>
      </details>}
    </article>}
    <div className="unitGrid">
      {visible.map(r => <button
        className={'unitTile state-' + physicalRoomStatus(r)}
        key={r.id}
        aria-pressed={r.id === selected}
        onClick={() => {
          setSelected(r.id)
          setMessage('')
        }}>
        {r.occupied ? <KeyRound size={17} /> : <BedDouble size={17} />}
        <strong>{r.label}</strong>
        <span>{t(r.en, r.bn)}</span>
        <small>{t(...titles[physicalRoomStatus(r)])}</small>
      </button>)}
    </div>
    {!visible.length && <p>{t('No matching rooms', 'কোনো রুম পাওয়া যায়নি')}</p>}
  </section>
}

export function CheckIn({ ui, booking, rooms, save }: { ui: Ui, booking: Row, rooms: Row[], save: (id: number) => void }) {
  const [selected, setSelected] = useState('')
  const { t } = ui
  if (iso() < booking.arrival || iso() >= booking.departure) return null
  const choices = rooms.filter(r => r.room === booking.room && r.state === 'ready' && !r.occupied && !r.work.some((w: Row) => w.from < booking.departure && w.to > iso()))
  const value = choices.find(r => String(r.id) === selected)?.id || choices[0]?.id
  return <div className="roomFilters form">
    <label>
      {t('Assign room', 'রুম বরাদ্দ')}
      <select
        disabled={!choices.length}
        value={value || ''}
        onChange={e => setSelected(e.target.value)}>
        {!choices.length && <option value="">{t('No ready room', 'প্রস্তুত রুম নেই')}</option>}
        {choices.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
      </select>
    </label>
    <button
      className="button"
      disabled={!value}
      onClick={() => {
        if (confirm(t('Check in to room', 'চেক-ইন করবেন, রুম') + ' ' + choices.find(r => r.id === value)?.label + '?'))
          save(value)
      }}>
      {t('Check in guest', 'অতিথির চেক-ইন')}
    </button>
  </div>
}

