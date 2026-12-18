import { useEffect, useState, type FormEvent } from 'react'
import { api, readable, type Ui } from './types'
import { planName, policyText } from './RatePlans'
import { StayBill } from './StayBill'
import { BookingCopy } from './Booking'
export function Account({ ui }: { ui: Ui }) {
  const { t } = ui,
    [data, setData] = useState<any>(null),
    [email, setEmail] = useState(''),
    [sent, setSent] = useState(false),
    [local, setLocal] = useState(false),
    [code, setCode] = useState(''),
    [msg, setMsg] = useState(''),
    [busy, setBusy] = useState(false)
  const refresh = async () => setData(await api('account'))
  useEffect(() => {
    refresh().catch((e) => setMsg(readable(e)))
  }, [])
  async function act(fn: () => Promise<any>, after?: () => void) {
    setBusy(true)
    setMsg('')
    try {
      await fn()
      await refresh()
      after?.()
    } catch (e) {
      setMsg(readable(e))
    } finally {
      setBusy(false)
    }
  }
  function sign(e: FormEvent) {
    e.preventDefault()
    act(
      async () => {
        if (sent) await api('otpVerify', { email, code })
        else {
          const x = await api('otpSend', { email })
          setLocal(x.local)
          setSent(true)
        }
      },
      () => setCode('')
    )
  }
  return (
    <main className="wrap page">
      <div className="eyebrow">
        <span />
        {t('GUEST PORTAL', 'অতিথি পোর্টাল')}
      </div>
      <h1>{t('My stay', 'আমার বুকিং')}</h1>
      <p role="alert" className="error">
        {msg}
      </p>
      {!data ? (
        <p>{t('Loading your stay…', 'বুকিং লোড হচ্ছে…')}</p>
      ) : (
        <>
          {data.role !== 'guest' && (
            <form className="panel form narrow" onSubmit={sign}>
              <h2>{t('Find bookings by email', 'ইমেইল দিয়ে বুকিং দেখুন')}</h2>
              <label>
                {t('Booking email', 'বুকিংয়ের ইমেইল')}
                <input
                  type="email"
                  required
                  value={email}
                  disabled={sent}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {sent && (
                <>
                  <p>
                    {local
                      ? t(
                          'The local code is in the VS Code terminal running the server.',
                          'লোকাল কোডটি সার্ভার চালু থাকা VS Code টার্মিনালে দেখুন।'
                        )
                      : t(
                          'Check your email for the code.',
                          'ইমেইলে পাঠানো কোড দেখুন।'
                        )}
                  </p>
                  <label>
                    {t('One-time code', 'একবার ব্যবহারযোগ্য কোড')}
                    <input
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      required
                    />
                  </label>
                </>
              )}
              <div className="actions">
                <button disabled={busy} className="button">
                  {sent
                    ? t('Verify code', 'কোড যাচাই')
                    : t('Get sign-in code', 'কোড নিন')}
                </button>
                {sent && (
                  <button
                    type="button"
                    className="outline"
                    onClick={() => setSent(false)}
                  >
                    {t('Change email or resend', 'ইমেইল বদলান বা আবার পাঠান')}
                  </button>
                )}
              </div>
            </form>
          )}
          {['guest', 'visitor'].includes(data.role) && (
            <>
              <div className="sectionHead">
                <h2>{t('Reservations', 'রিজার্ভেশন')}</h2>
                <button
                  className="outline"
                  disabled={busy}
                  onClick={() =>
                    act(
                      () => api('logout'),
                      () => setSent(false)
                    )
                  }
                >
                  {t('Sign out', 'সাইন আউট')}
                </button>
              </div>
              {data.bookings.length === 0 && (
                <p>
                  {t('No bookings yet.', 'এখনো বুকিং নেই।')}{' '}
                  <a className="textlink" href="/rooms">
                    {t('Explore rooms', 'রুম দেখুন')}
                  </a>
                </p>
              )}
              {data.bookings.map((b: any) => (
                <Stay
                  key={b.id}
                  b={b}
                  ui={ui}
                  data={data}
                  busy={busy}
                  act={act}
                />
              ))}
            </>
          )}
          {data.role === 'guest' && (
            <form
              className="panel form narrow"
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                act(
                  () =>
                    api('profile', {
                      name: f.get('name'),
                      phone: f.get('phone'),
                      marketing: f.has('marketing'),
                    }),
                  () => setMsg(t('Profile saved', 'প্রোফাইল সংরক্ষিত'))
                )
              }}
            >
              <h2>{t('Guest profile', 'অতিথির প্রোফাইল')}</h2>
              <p>
                {t(
                  'Loyalty points earned after checkout',
                  'চেক-আউটের পর অর্জিত পয়েন্ট'
                )}{' '}
                · {data.points}
              </p>
              <label>
                {t('Name', 'নাম')}
                <input name="name" defaultValue={data.profile.name} required />
              </label>
              <label>
                {t('Phone', 'ফোন')}
                <input
                  name="phone"
                  defaultValue={data.profile.phone}
                  required
                />
              </label>
              <label className="option">
                <input
                  type="checkbox"
                  name="marketing"
                  defaultChecked={data.profile.marketing}
                />
                {t('Receive marketing offers', 'বিপণন অফার পেতে চাই')}
              </label>
              <button className="button" disabled={busy}>
                {t('Save profile', 'প্রোফাইল সংরক্ষণ')}
              </button>
            </form>
          )}
        </>
      )}
    </main>
  )
}
function Stay({
  ui,
  b,
  data,
  busy,
  act,
}: {
  ui: Ui
  b: any
  data: any
  busy: boolean
  act: (fn: () => Promise<any>, after?: () => void) => void
}) {
  const { t } = ui,
    [kind, setKind] = useState('chat'),
    [requestKey, setRequestKey] = useState(() => crypto.randomUUID())
  const requests = data.requests.filter((r: any) => r.booking === b.id),
    payments = data.payments.filter((r: any) => r.booking === b.id)
  return (
    <article className="panel stay">
      <div className="sectionHead">
        <div>
          <div className="eyebrow">{b.id}</div>
          <h2>{t(b.quote.roomName, b.quote.roomNameBn)}</h2>
        </div>
        <span className="pill">{b.status}</span>
      </div>
      <p>
        {b.arrival} — {b.departure} · {b.guests} {t('guests', 'অতিথি')}
      </p>
      {['confirmed', 'in_house'].includes(b.status) && (
        <p>
          {t('Check-in code', 'চেক-ইন কোড')} <strong>{b.code}</strong>
        </p>
      )}
      <p className="rateTerms"><strong>{planName(ui, b.quote)}</strong><br />{policyText(ui, b.quote)}</p>
      {b.assigned_number && <p>{t('Room number','রুম নম্বর')} <strong>{b.assigned_number}</strong></p>}
      {['confirmed','in_house','departed'].includes(b.status) ? <StayBill ui={ui} booking={b.id}/> : payments.length>0 && <details><summary>{t('Payment history','লেনদেনের ইতিহাস')}</summary>{payments.map((p:any)=><p key={p.id}>{p.method} · {p.status} · {ui.money(p.amount)}</p>)}</details>}
      {['confirmed', 'in_house', 'departed'].includes(b.status) && (
        <BookingCopy b={b} ui={ui} />
      )}
      <div className="actions">
        <a className="textlink" href={'/booking?room=' + b.room}>
          {t('Book again', 'আবার বুক করুন')}
        </a>
        {['confirmed', 'hold'].includes(b.status) && (
          <button
            disabled={busy}
            className="textlink danger"
            onClick={() => {
              if (
                confirm(
                  t(
                    'Cancel this reservation? Eligible refunds require staff approval.',
                    'বুকিং বাতিল করবেন? ফেরতযোগ্য অর্থ স্টাফ অনুমোদন করবেন।'
                  ) + '\n\n' + policyText(ui, b.quote)
                )
              )
                act(() => api('stay', { id: b.id, kind: 'cancel' }))
            }}
          >
            {t('Cancel reservation', 'বুকিং বাতিল')}
          </button>
        )}
      </div>
      {['in_house', 'confirmed', 'departed'].includes(b.status) && (
        <details>
          <summary>
            {t('Requests, check-in & feedback', 'অনুরোধ, চেক-ইন ও মতামত')}
          </summary>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              const f = e.currentTarget
              const d = Object.fromEntries(new FormData(f))
              act(
                () =>
                  api('stay', {
                    requestKey,
                    ...d,
                    id: b.id,
                    kind: b.status === 'departed' ? 'review' : kind,
                  }),
                () => {
                  f.reset()
                  setRequestKey(crypto.randomUUID())
                }
              )
            }}
          >
            {b.status === 'departed' ? (
              <label>
                {t('Review score', 'পর্যালোচনার স্কোর')}
                <input name="score" type="number" min={1} max={5} required />
              </label>
            ) : (
              <label>
                {t('Service', 'সেবা')}
                <select value={kind} onChange={(e) => setKind(e.target.value)}>
                  {[
                    ['chat', 'Message reception', 'রিসেপশনে বার্তা'],
                    ['checkin', 'Pre-arrival details', 'আগমনের তথ্য'],
                    ['date_change', 'Request date change', 'তারিখ বদল'],
                    ['feedback', 'Stay feedback', 'মতামত'],
                    ...(b.status === 'in_house'
                      ? [
                          ...(ui.site.channels.dining
                            ? [['dining', 'Order food', 'খাবার অর্ডার']]
                            : []),
                          ['housekeeping', 'Housekeeping', 'হাউসকিপিং'],
                          ['maintenance', 'Maintenance', 'রক্ষণাবেক্ষণ'],
                          [
                            'checkout',
                            'Express checkout request',
                            'চেক-আউট অনুরোধ',
                          ],
                        ]
                      : []),
                  ].map(([v, a, c]) => (
                    <option key={v} value={v}>
                      {t(a, c)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {kind === 'dining' && b.status === 'in_house' ? (
              <>
                <label>
                  {t('Menu item', 'খাবার')}
                  <select name="item">
                    {ui.site.content
                      .filter((x) => x.section === 'dining')
                      .map((x) => (
                        <option key={x.slug} value={x.slug}>
                          {t(x.en, x.bn)} · {ui.money(x.price)}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  {t('Quantity', 'সংখ্যা')}
                  <input
                    type="number"
                    name="quantity"
                    min="1"
                    max="12"
                    defaultValue="1"
                  />
                </label>
              </>
            ) : (
              <label>
                {t('Message', 'বার্তা')}
                <textarea name="message" required maxLength={800} />
              </label>
            )}
            <button disabled={busy} className="button">
              {t('Submit', 'জমা দিন')}
            </button>
          </form>
          {requests.map((r: any) => (
            <p className="notice" key={r.id}>
              {r.kind} · {r.status}
              <br />
              {r.message}
              {r.reply && (
                <>
                  <br />
                  {t('Reception', 'রিসেপশন')} · {r.reply}
                </>
              )}
            </p>
          ))}
        </details>
      )}
    </article>
  )
}
