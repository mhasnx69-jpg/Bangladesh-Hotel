import { useEffect, useState, type FormEvent } from 'react'
import {
  CalendarDays,
  Check,
  CircleCheck,
  Phone,
  LockKeyhole,
} from 'lucide-react'
import { RateChoice, chargeTotal, planName, policyText } from './RatePlans'
import { api, iso, readable, type Ui } from './types'
import { readAttribution, rememberedPromo, track } from './Ads'
type Query = Record<string, string>
function download(name: string, data: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type })),
    a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function BookingCopy({ b, ui }: { b: any; ui: Ui }) {
  const { t } = ui
  return (
    <div className="actions">
      <button
        className="outline"
        onClick={() =>
          download(
            b.id + '.txt',
            [
              ui.site.settings.name,
              ...(ui.site.demo ? ['LOCAL DEMO'] : []),
              b.id,
              b.quote.roomName,
              planName(ui, b.quote),
              policyText(ui, b.quote),
              b.arrival + ' — ' + b.departure,
              b.status,
              'Check-in code ' + b.code,
              'BDT ' + b.quote.total,
            ].join('\n'),
            'text/plain;charset=utf-8'
          )
        }
      >
        {t('Save offline copy', 'অফলাইন কপি রাখুন')}
      </button>
      <button
        className="outline"
        onClick={() => {
          const d = (s: string) => s.replaceAll('-', '')
          download(
            b.id + '.ics',
            [
              'BEGIN:VCALENDAR',
              'VERSION:2.0',
              'PRODID:-//Hotel Kollol//Stay//EN',
              'BEGIN:VEVENT',
              'UID:' + b.id + '@hotel.local',
              'DTSTAMP:' +
                new Date()
                  .toISOString()
                  .replace(/[-:]/g, '')
                  .replace(/\.\d{3}/, ''),
              'DTSTART;VALUE=DATE:' + d(b.arrival),
              'DTEND;VALUE=DATE:' + d(b.departure),
              ui.site.demo ? 'SUMMARY:Hotel Kollol (demo stay)' : 'SUMMARY:Hotel reservation',
              'END:VEVENT',
              'END:VCALENDAR',
              '',
            ].join('\r\n'),
            'text/calendar'
          )
        }}
      >
        {t('Add to calendar', 'ক্যালেন্ডারে রাখুন')}
      </button>
    </div>
  )
}
export function Booking({ ui, q }: { ui: Ui; q: Query }) {
  const { t, site } = ui,
    room = site.rooms.find((r) => r.id === q.room) || site.rooms[0]
  const [input, setInput] = useState({
    room: room?.id,
    arrival: q.arrival || iso(1),
    departure: q.departure || iso(2),
    guests: q.guests || '2',
    promo: q.promo || '',
    extras: [] as string[],
  })
  // A promo code from an ad landing page follows the guest into checkout.
  useEffect(() => {
    if (!q.promo) {
      const code = rememberedPromo()
      if (code) setInput((v) => (v.promo ? v : { ...v, promo: code }))
    }
  }, [])
  const [quote, setQuote] = useState<any>(null),
    [rateOptions, setRateOptions] = useState<any[]>([]),
    [step, setStep] = useState(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [id, setId] = useState(''),
    [finished, setFinished] = useState<any>(null),
    [method, setMethod] = useState(
      site.settings.payHotel ? 'hotel' : site.demo ? 'demo-bKash' : 'gateway'
    ),
    [expiry, setExpiry] = useState(0),
    [requestKey, setRequestKey] = useState(''),
    [codeSent, setCodeSent] = useState(false),
    [code, setCode] = useState(''),
    [verified, setVerified] = useState('')
  const [details, setDetails] = useState({
      name: '',
      phone: '',
      email: '',
      arrivalTime: '',
      requests: '',
      marketing: false,
    }),
    [address, setAddress] = useState({
      address: '',
      city: '',
      country: 'Bangladesh',
    })
  const current = site.rooms.find((r) => r.id === input.room) || room
  const set = (key: string, val: any) => setInput((s) => ({ ...s, [key]: val }))
  async function proceed(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (step === 1) {
        const options = await api('search', { ...input, compareRates: true })
        if (!options.length)
          throw Error(
            t('No availability for these dates.', 'এই তারিখে রুম খালি নেই।')
          )
        setRateOptions([options[0].quote, ...(options[0].alternatives || [])])
        setQuote(options[0].quote)
        setRequestKey(crypto.randomUUID())
        setStep(2)
      } else if (step === 2) {
        if (!site.demo && verified !== details.email) {
          if (!codeSent) {
            await api('otpSend', { email: details.email })
            setCodeSent(true)
            return
          }
          await api('otpVerify', { email: details.email, code })
          setCode('')
          setCodeSent(false)
          setVerified(details.email)
        }
        const h = await api('hold', {
          ...input, ...details, requestKey, ratePlan: quote.ratePlan.id, termsKey: quote.termsKey,
          attribution: readAttribution(),
        })
        track({ name: 'begin_checkout', room: input.room!, value: h.quote.total })
        if (!h.quote.payAtHotel && method === 'hotel') setMethod(site.demo ? 'demo-bKash' : 'gateway')
        setQuote(h.quote)
        setId(h.id)
        setExpiry(h.expires)
        setStep(3)
      } else {
        if (method === 'gateway') {
          const result = await api('gateway', { id, ...address })
          location.assign(result.url)
          return
        }
        const paid = await api('pay', { id, method })
        if (!paid.ok) {
          setRequestKey(crypto.randomUUID())
          setStep(2)
          throw Error(
            t(
              'Test payment declined. Your room hold was released. You can try again.',
              'পরীক্ষামূলক পেমেন্ট ব্যর্থ হয়েছে। আবার চেষ্টা করুন।'
            )
          )
        }
        const account = await api('account')
        const result = account.bookings.find((x: any) => x.id === id)
        if (result) {
          track({ name: 'purchase', id: result.id, value: result.quote.total })
          setFinished(result)
          setStep(4)
        } else location.assign('/account')
      }
    } catch (e) {
      if (e instanceof Error && 'reason' in e && e.reason === 'RATE_CHANGED') {
        setStep(1)
        setQuote(null)
        setError(t('Rates or terms changed. Review the latest options to continue.', 'রেট বা শর্ত বদলেছে। সর্বশেষ রেট দেখে আবার এগিয়ে যান।'))
      } else {
        if (readable(e) === 'Verify this email before placing a reservation.') setVerified('')
        setError(readable(e))
      }
    } finally {
      setBusy(false)
    }
  }
  if (!site.channels.online && step < 3)
    return (
      <main className="wrap page">
        <h1>{t('Online reservations are paused', 'অনলাইন বুকিং সাময়িক বন্ধ')}</h1>
        <a className="button" href="/contact">
          {t('Contact reception', 'রিসেপশনে যোগাযোগ')}
        </a>
      </main>
    )
  if (!current)
    return (
      <main className="wrap page">
        {t('No rooms are available.', 'এখন রুম নেই।')}
      </main>
    )
  if (finished)
    return (
      <main className="wrap page narrow">
        <div className="panel success">
          <CircleCheck size={44} />
          <div className="eyebrow">
            {site.demo ? t('DEMO CONFIRMATION', 'ডেমো নিশ্চিতকরণ') : t('Booking confirmed', 'বুকিং নিশ্চিত')}
          </div>
          <h1>{t('Your stay is booked', 'আপনার বুকিং নিশ্চিত')}</h1>
          <p>
            {t('Booking reference', 'বুকিং রেফারেন্স')} <strong>{id}</strong>
          </p>
          <p>
            {finished.arrival} — {finished.departure}
          </p>
          <p>
            {t('Check-in code', 'চেক-ইন কোড')} <b>{finished.code}</b>
          </p>
          <p><strong>{planName(ui, finished.quote)}</strong> · {chargeTotal(ui, finished.quote.total)}</p>
          <p>{policyText(ui, finished.quote)}</p>
          <BookingCopy b={finished} ui={ui} />
          <a className="button" href="/account">
            {t('Manage my stay', 'আমার বুকিং দেখুন')}
          </a>
        </div>
      </main>
    )
  return (
    <main className="wrap page">
      <div className="eyebrow">
        <span />
        {t('DIRECT RESERVATION', 'সরাসরি রিজার্ভেশন')}
      </div>
      <h1>{t('Book your stay', 'আপনার রুম বুক করুন')}</h1>
      <div className="steps">
        {[
          ['Search', 'খুঁজুন'],
          ['Choose', 'বাছুন'],
          ['Details', 'তথ্য'],
          ['Payment', 'পেমেন্ট'],
          ['Confirmed', 'নিশ্চিত'],
        ].map(([a, b], i) => (
          <span
            className={i === step ? 'active' : i < step ? 'done' : ''}
            aria-current={i === step ? 'step' : undefined}
            key={a}
          >
            {i < step ? <Check size={14} /> : i + 1} {t(a, b)}
          </span>
        ))}
      </div>
      <div className="checkout">
        <form className="panel form" onSubmit={proceed}>
          {step === 1 ? (
            <>
              <h2>{t('Room & extras', 'রুম ও অতিরিক্ত সেবা')}</h2>
              <label>
                {t('Room', 'রুম')}
                <select
                  value={input.room}
                  onChange={(e) => set('room', e.target.value)}
                >
                  {site.rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {t(r.en, r.bn)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="fields">
                <label>
                  {t('Check-in', 'চেক-ইন')}
                  <input
                    type="date"
                    required
                    min={iso()}
                    value={input.arrival}
                    onChange={(e) => set('arrival', e.target.value)}
                  />
                </label>
                <label>
                  {t('Check-out', 'চেক-আউট')}
                  <input
                    type="date"
                    required
                    min={input.arrival}
                    value={input.departure}
                    onChange={(e) => set('departure', e.target.value)}
                  />
                </label>
                <label>
                  {t('Guests', 'অতিথি')}
                  <input
                    type="number"
                    required
                    min="1"
                    max={current.capacity}
                    value={input.guests}
                    onChange={(e) => set('guests', e.target.value)}
                  />
                </label>
              </div>
              {[
                [
                  'breakfast',
                  'Breakfast per guest/night',
                  'জনপ্রতি প্রতি রাতের নাশতা',
                ],
                ['pickup', 'Airport pickup per stay', 'একবার বিমানবন্দর পিকআপ'],
                ['extraBed', 'Extra bed per night', 'প্রতি রাতে অতিরিক্ত বিছানা'],
              ].map(([key, en, bn]) => (
                <label className="option" key={key}>
                  <input
                    type="checkbox"
                    checked={input.extras.includes(key)}
                    onChange={(e) =>
                      set(
                        'extras',
                        e.target.checked
                          ? [...input.extras, key]
                          : input.extras.filter((x) => x !== key)
                      )
                    }
                  />
                  {t(en, bn)} <b>{ui.money(site.settings[key])}</b>
                </label>
              ))}
              <label>
                {t('Promo code (optional)', 'প্রোমো কোড (ঐচ্ছিক)')}
                <input
                  maxLength={32}
                  value={input.promo}
                  onChange={(e) => set('promo', e.target.value)}
                />
              </label>
            </>
          ) : step === 2 ? (
            <>
              <RateChoice ui={ui} options={rateOptions} selected={quote.ratePlan.id} choose={selected => {
                setQuote(selected)
                setRequestKey(crypto.randomUUID())
              }} />
              <h2>{t('Guest details', 'অতিথির তথ্য')}</h2>
              {[
                ['name', 'Full name', 'পুরো নাম', 'text'],
                ['phone', 'Phone', 'ফোন', 'tel'],
                ['email', 'Email', 'ইমেইল', 'email'],
                [
                  'arrivalTime',
                  'Arrival time (optional)',
                  'পৌঁছানোর সময় (ঐচ্ছিক)',
                  'time',
                ],
              ].map(([k, a, b, type]) => (
                <label key={k}>
                  {t(a, b)}
                  <input
                    type={type}
                    value={String(details[k as keyof typeof details])}
                    required={k !== 'arrivalTime'}
                    disabled={busy}
                    onChange={(e) => {
                      if (k === 'email') {
                        setCodeSent(false)
                        setCode('')
                        setVerified('')
                      }
                      setDetails({ ...details, [k]: e.target.value })
                    }}
                  />
                </label>
              ))}
              <label>
                {t('Special requests', 'বিশেষ অনুরোধ')}
                <textarea
                  maxLength={800}
                  value={details.requests}
                  onChange={(e) =>
                    setDetails({ ...details, requests: e.target.value })
                  }
                />
              </label>
              <label className="option">
                <input
                  type="checkbox"
                  checked={details.marketing}
                  onChange={(e) =>
                    setDetails({ ...details, marketing: e.target.checked })
                  }
                />
                {t(
                  'I would like to receive offers.',
                  'আমি হোটেলের অফার পেতে চাই।'
                )}
              </label>
              {!site.demo && !verified && (codeSent ? (
                <div className="notice">
                  <p role="status">{t('We sent a code to', 'কোড পাঠানো হয়েছে')} <b>{details.email}</b>. {t('It expires in 8 minutes.', '৮ মিনিটের মধ্যে কোডটি দিন।')}</p>
                  <label>{t('Email verification code', 'ইমেইলের যাচাই কোড')}
                    <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
                      maxLength={6} value={code} onChange={e => setCode(e.target.value)} />
                  </label>
                  <button type="button" className="textlink" disabled={busy} onClick={() => {
                    setCodeSent(false)
                    setCode('')
                  }}>{t('Request a new code', 'নতুন কোড নিন')}</button>
                </div>
              ) : <p>{t('Verify your email to sign in and hold this room for 15 minutes.', 'ইমেইল যাচাই করে লগইন করুন। রুমটি ১৫ মিনিটের জন্য রাখা হবে।')}</p>)}
            </>
          ) : (
            <>
              <h2>{t('Choose payment', 'পেমেন্ট পদ্ধতি')}</h2>
              <p>
                {t('Room held until', 'রুম ধরে রাখা হবে')}{' '}
                {new Date(expiry).toLocaleTimeString(
                  ui.lang === 'bn' ? 'bn-BD' : 'en-GB',
                  { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dhaka', hourCycle: 'h23' }
                )}
                {' '}{t('(Dhaka time)', '(ঢাকার সময়)')}
              </p>
              {[
                ...(quote.payAtHotel
                  ? [['hotel', 'Pay at hotel', 'হোটেলে পরিশোধ']]
                  : []),
                ...(site.demo
                  ? ['bKash', 'Nagad', 'Rocket', 'card', 'fail'].map((m) => [
                      'demo-' + m,
                      m === 'fail'
                        ? 'Test a declined payment'
                        : m + ' · test payment',
                      m === 'fail'
                        ? 'ব্যর্থ পেমেন্ট পরীক্ষা'
                        : m + ' · পরীক্ষামূলক পেমেন্ট',
                    ])
                  : []),
                ...(site.gateway
                  ? [
                      [
                        'gateway',
                        'SSLCommerz hosted checkout',
                        'SSLCommerz হোস্টেড চেকআউট',
                      ],
                    ]
                  : []),
              ].map(([v, a, b]) => (
                <label className="option" key={v}>
                  <input
                    type="radio"
                    name="payment"
                    checked={method === v}
                    onChange={() => setMethod(v)}
                  />
                  {t(a, b)}
                </label>
              ))}
              {method === 'gateway' &&
                (['address', 'city', 'country'] as const).map((k) => (
                  <label key={k}>
                    {k}
                    <input
                      value={address[k]}
                      required
                      onChange={(e) =>
                        setAddress({ ...address, [k]: e.target.value })
                      }
                    />
                  </label>
                ))}
              <p className="notice">
                {!site.demo ? t('Never share a card or wallet PIN with the hotel.', 'কার্ড বা ওয়ালেটের পিন হোটেলের কাউকে দেবেন না।') : t(
                  'Local test methods take no money and request no card number or wallet PIN.',
                  'লোকাল টেস্ট পদ্ধতিতে টাকা কাটা হয় না। কার্ড নম্বর বা ওয়ালেট পিন লাগবে না।'
                )}
              </p>
            </>
          )}
          <p role="alert" className="error">
            {error}
          </p>
          <div className="actions">
            {step === 2 && (
              <button
                type="button"
                className="outline"
                onClick={() => setStep(1)}
              >
                {t('Back', 'ফিরুন')}
              </button>
            )}
            <button className="button" disabled={busy}>
              {busy
                ? t('Please wait…', 'অপেক্ষা করুন…')
                : step === 1
                  ? t('See total & continue', 'মোট খরচ দেখে এগিয়ে যান')
                  : step === 2
                    ? !site.demo && !verified && !codeSent
                      ? t('Send email code', 'ইমেইলে কোড পাঠান')
                      : t('Hold room & continue', 'রুম ধরে এগিয়ে যান')
                    : t('Confirm reservation', 'বুকিং নিশ্চিত করুন')}
            </button>
          </div>
        </form>
        <aside className="panel summary">
          <img src={current.photo} alt={t('Sample room', 'নমুনা রুম')} />
          <div className="eyebrow">{t('YOUR STAY', 'আপনার বুকিং')}</div>
          <h2>{t(current.en, current.bn)}</h2>
          <p>
            {input.arrival} — {input.departure}
          </p>
          {quote && step > 1 && (
            <>
              <dl>
                <dt>{t('Room', 'রুম')}</dt>
                <dd>{ui.money(quote.roomTotal)}</dd>
                {quote.extras.map((x: any) => (
                  <div className="dlRow" key={x.key}>
                    <dt>{x.key}</dt>
                    <dd>{ui.money(x.amount)}</dd>
                  </div>
                ))}
                <dt>{t('Service', 'সার্ভিস')}</dt>
                <dd>{ui.money(quote.service)}</dd>
                <dt>{t('Tax', 'কর')}</dt>
                <dd>{ui.money(quote.tax)}</dd>
                <dt>
                  <strong>{t('Total', 'মোট')}</strong>
                </dt>
                <dd>
                  <strong>{ui.money(quote.total)}</strong>
                </dd>
              </dl>
            </>
          )}
          {quote && step > 1 && <div className="rateTerms"><strong>{planName(ui, quote)}</strong>
            {ui.currency !== 'BDT' && <p>{t('Amount billed', 'মূল বিল')} · {chargeTotal(ui, quote.total)}</p>}
            <p>{policyText(ui, quote)}</p></div>}
          <a className="textlink" href={'tel:' + site.settings.phone}>
            <Phone size={15} /> {site.settings.phone}
          </a>
        </aside>
      </div>
    </main>
  )
}
