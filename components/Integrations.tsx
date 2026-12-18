import { useEffect, useState, type FormEvent } from 'react'
import { api, iso, readable, type Ui } from './types'

type Row = Record<string, any>
const call = (action: string, data: Row = {}) => api('admin', { action, data })
export function Integrations({ ui, role, rooms }: { ui: Ui, role: string, rooms: Row[] }) {
  const { t } = ui
  const [board, setBoard] = useState<Row | null>(null), [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(''), [preview, setPreview] = useState<Row[]>([])
  const refresh = async () => setBoard(await call('integrations'))
  useEffect(() => {
    let live = true
    call('integrations').then(b => {
      if (live) setBoard(b)
    }).catch(e => {
      if (live) setNotice(readable(e))
    })
    return () => {
      live = false
    }
  }, [])
  async function act(action: string, data: Row = {}) {
    if (busy) return
    setBusy(true)
    setNotice('')
    try {
      const r = await call(action, data)
      if (action === 'syncStock') setPreview(r.sample || [])
      const msg = action === 'backup' ? t('Backup created', 'ব্যাকআপ তৈরি হয়েছে') + ' · ' + r.name :
        action === 'verifyBackup' ? t('Restore verified', 'রিস্টোর যাচাই হয়েছে') + ' · ' + r.bookings + ' bookings · ' + r.payments + ' payments · ' + r.staff + ' staff' :
          action === 'syncStock' ? r.mode + ' · ' + r.sent + ' ' + t('changed room nights', 'পরিবর্তিত রুম-রাত') : t('Saved', 'সংরক্ষিত')
      await refresh()
      setNotice(msg)
    } catch (e) {
      setNotice(readable(e))
    } finally {
      setBusy(false)
    }
  }
  const values = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
  }
  const provider = <label>
    {t('Channel', 'চ্যানেল')}
    <select name="provider">
      <option value="booking">Booking.com</option>
      <option value="agoda">Agoda</option>
    </select>
  </label>
  return <section className="commerce">
    <h2>{t('Channels & recovery', 'চ্যানেল ও ডেটা রিকভারি')}</h2>
    {notice && <p role="status" className="notice break">{notice}</p>}
    {board && <>
      <form className="panel form" onSubmit={e => act('mapRoom', values(e))}>
        <h3>{t('Map a room type', 'রুমের সঙ্গে চ্যানেল যুক্ত করুন')}</h3>
        <p>
          {board.mode === 'preview' ? t('Local preview records inventory changes on this computer.', 'লোকাল প্রিভিউতে স্টকের পরিবর্তন এই কম্পিউটারে সংরক্ষিত হয়।') : t('Partner delivery is enabled.', 'পার্টনার সংযোগ চালু।')}
        </p>
        <div className="fields">
          {provider}
          <label>
            {t('Hotel room type', 'হোটেলের রুম')}
            <select name="room">
              {rooms.map(r => <option key={r.id} value={r.id}>{t(r.en, r.bn)}</option>)}
            </select>
          </label>
          <label>
            {t('Partner property ID', 'পার্টনার প্রপার্টি আইডি')}
            <input name="property" required pattern="[0-9]{1,20}" />
          </label>
          <label>
            {t('Partner room ID', 'পার্টনার রুম আইডি')}
            <input name="remote" required pattern="[0-9]{1,20}" />
          </label>
        </div>
        <button className="button" disabled={busy}>
          {t('Save mapping', 'ম্যাপিং সংরক্ষণ')}
        </button>
      </form>
      {board.maps.map((m: Row) => <p key={m.provider + m.room}>{m.provider} · {m.room} → {m.property} / {m.remote}</p>)}
      <form
        className="panel form"
        onSubmit={e => {
          const d = values(e)
          if (board.mode === 'preview' || confirm('Send inventory changes to this partner?'))
            act('syncStock', d)
        }}>
        <h3>{t('Sync available stock', 'খালি রুমের স্টক সিঙ্ক')}</h3>
        <div className="fields">
          {provider}
          <label>
            {t('Start date', 'শুরুর তারিখ')}
            <input name="from" type="date" min={iso()} defaultValue={iso()} required />
          </label>
          <label>
            {t('Number of days', 'দিনের সংখ্যা')}
            <input name="days" type="number" min="1" max="31" defaultValue="14" required />
          </label>
        </div>
        <button disabled={busy || !board.maps.length} className="button">
          {t('Sync stock', 'স্টক সিঙ্ক করুন')}
        </button>
        {board.runs.map((r: Row) => <p key={r.provider}>{r.provider} · {r.message}</p>)}
        {preview.length > 0 && <div className="tableScroll">
          <table>
            <thead>
              <tr><th>Date</th><th>Partner room</th><th>Available</th></tr>
            </thead>
            <tbody>
              {preview.map(r => <tr key={r.property + r.remote + r.day}>
                <td>{r.day}</td>
                <td>{r.remote}</td>
                <td>{r.units}</td>
              </tr>)}
            </tbody>
          </table>
        </div>}
      </form>
      {board.mode === 'preview' && ui.site.demo && board.maps.length > 0 && <details className="panel">
        <summary>
          {t('Test a channel reservation', 'চ্যানেল বুকিং পরীক্ষা')}
        </summary>
        <form
          className="form"
          onSubmit={e => {
            const d = values(e), m = board.maps[Number(d.mapping)]
            act('sampleStay', { ...m, ...d, cancelled: d.cancelled === 'yes' })
          }}>
          <label>Mapped room<select name="mapping">
            {board.maps.map((m: Row, i: number) => <option key={m.provider + m.room} value={i}>{m.provider} · {m.room}</option>)}
          </select></label>
          <div className="fields">
            <label>Reservation line reference<input name="reference" required /></label>
            <label>Revision<input name="revision" type="number" min="1" defaultValue="1" required /></label>
            <label>Arrival<input name="arrival" type="date" defaultValue={iso()} required /></label>
            <label>Departure<input name="departure" type="date" defaultValue={iso(1)} required /></label>
            <label>Rooms<input name="units" type="number" min="1" max="999" defaultValue="1" required /></label>
            <label>Status<select name="cancelled">
              <option value="no">Reserved</option>
              <option value="yes">Cancelled</option>
            </select></label>
          </div>
          <button className="outline" disabled={busy}>Apply test reservation</button>
        </form>
      </details>}
      {board.alerts.length > 0 && <div className="panel">
        <h3>
          {t('Overbooked at import', 'চ্যানেল বুকিং আসার সময় স্টক ঘাটতি')}
        </h3>
        {board.alerts.map((a: Row, i: number) => <p key={i}>{new Date(a.created).toLocaleDateString()} · {a.target}</p>)}
      </div>}
      {board.arrivals.map((r: Row) => <p key={[r.provider, r.property, r.reference].join('/')}>{r.provider} · {r.reference} · {r.room} · {r.arrival} — {r.departure} · {r.units} · {r.cancelled ? 'Cancelled' : 'Reserved'}</p>)}
      {role === 'owner' && ui.site.demo && <div className="panel">
        <h3>{t('Encrypted backups', 'এনক্রিপ্টেড ব্যাকআপ')}</h3>
        <p>
          {t('Archives are saved under the private hotel data directory. Keep a separate safe copy of recovery.key.', 'হোটেলের ব্যক্তিগত ডেটা ফোল্ডারে আর্কাইভ রাখা হয়। recovery.key আলাদা নিরাপদ স্থানে রাখুন।')}
        </p>
        <button className="button" disabled={busy} onClick={() => act('backup')}>
          {t('Create backup', 'ব্যাকআপ তৈরি')}
        </button>
        {board.backups.map((name: string) => <div className="line" key={name}>
          <span className="break">{name}</span>
          <button
            className="outline"
            disabled={busy}
            onClick={() => act('verifyBackup', { name })}>
            {t('Verify restore', 'রিস্টোর যাচাই')}
          </button>
        </div>)}
      </div>}
    </>}
  </section>
}

