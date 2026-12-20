import { useState, useEffect, useRef, type FormEvent } from 'react'
import { SalesControl, Orders, SalesLedger } from './Commerce'
import { Integrations } from './Integrations'
import { RoomBoard, CheckIn } from './RoomBoard'
import { StayBill } from './StayBill'
import { WebsiteStudio } from './WebsiteStudio'
import { StaffOverview } from './StaffOverview';import ManageTools from './ManageTools'
import { ArrivalsToday, OccupancyChart } from './DeskCharts'
import { MarketingStudio } from './MarketingStudio'
import { Brand } from './Property'
import Link from 'next/link'
import {
  LayoutDashboard,
  CalendarDays,
  SlidersHorizontal,
  TicketPercent,
  Settings,
  UsersRound,
  PencilLine,
  ConciergeBell,
  CreditCard,
  ChartColumn,
  Star,
  NotebookPen,
  ClipboardList,
  ShoppingBag,
  Monitor,
  ShieldCheck,
  Download,
  KeyRound,
  ArrowUpRight,
  Menu,
  LogOut,
  Globe,
  MapPin,
  Megaphone,
  Search,
} from 'lucide-react'
import { api, defaultImages, displayRates, iso, readable, type Ui } from './types'
type Row = Record<string, any>
const sections: Record<string, [string, typeof ShieldCheck]> = {
  Integrations: ['চ্যানেল ও ব্যাকআপ', SlidersHorizontal],
  Overview: ['সারসংক্ষেপ', LayoutDashboard],
  'Sales control': ['বিক্রি নিয়ন্ত্রণ', SlidersHorizontal],
  Orders: ['অর্ডার ও কাউন্টার', ShoppingBag],
  'Room board': ['রুম বোর্ড', KeyRound],
  Reservations: ['রিজার্ভেশন', CalendarDays],
  Inventory: ['রুম ও স্টক', ClipboardList],
  Offers: ['অফার', TicketPercent],
  Marketing: ['মার্কেটিং ও বিজ্ঞাপন', Megaphone],
  Website: ['ওয়েবসাইট', Monitor],
  Settings: ['সেটিংস', Settings],
  Staff: ['স্টাফ', UsersRound],
  Content: ['কনটেন্ট', PencilLine],
  'Service desk': ['অতিথি সেবা', ConciergeBell],
  Payments: ['পেমেন্ট', CreditCard],
  Reports: ['রিপোর্ট', ChartColumn],
  Reviews: ['পর্যালোচনা', Star],
  Operations: ['অপারেশনস', NotebookPen],
  Audit: ['অডিট', ShieldCheck],
}
type Field = [string, string, string?, string[]?]
const navigationGroups = [
  { en: 'Front office', bn: 'ফ্রন্ট অফিস', items: ['Overview', 'Reservations', 'Room board', 'Service desk', 'Operations'] },
  { en: 'Commerce', bn: 'বিক্রয়', items: ['Orders', 'Sales control', 'Payments', 'Reports', 'Offers', 'Marketing'] },
  { en: 'Property', bn: 'হোটেল', items: ['Inventory', 'Website', 'Content', 'Reviews'] },
  { en: 'Administration', bn: 'প্রশাসন', items: ['Staff', 'Integrations', 'Audit', 'Settings'] },
]
type Do = (action: string, id?: string, data?: Row) => Promise<void>
const blankRoom = {
  en: '',
  bn: '',
  bodyEn: '',
  bodyBn: '',
  base: 6000,
  weekend: 6500,
  floor: 3000,
  ceiling: 15000,
  seasonRate: 6000,
  seasonFrom: '',
  seasonTo: '',
  units: 2,
  capacity: 2,
  size: 30,
  bed: 'Double',
  bedBn: 'ডাবল',
  photo: '/images/room-garden.webp',
  active: true,
}
const roomFields: Field[] = [
  ['en', 'English name'],
  ['bn', 'বাংলা নাম'],
  ['bodyEn', 'English description', 'long'],
  ['bodyBn', 'বাংলা বিবরণ', 'long'],
  ['base', 'Base nightly rate', 'number'],
  ['weekend', 'Fri / Sat rate', 'number'],
  ['floor', 'Rate floor · owner', 'number'],
  ['ceiling', 'Rate ceiling · owner', 'number'],
  ['seasonRate', 'Seasonal rate', 'number'],
  ['seasonFrom', 'Season begins', 'date?'],
  ['seasonTo', 'Season ends', 'date?'],
  ['units', 'Number of rooms', 'number'],
  ['capacity', 'Max guests', 'number'],
  ['size', 'Size (m²)', 'number'],
  ['bed', 'Bed type'],
  ['bedBn', 'বিছানার ধরন'],
  ['photo', 'Room photograph', 'select', defaultImages],
  ['active', 'Available to guests', 'check'],
]
const contentFields: Field[] = [
  [
    'section',
    'Section',
    'select',
    ['dining', 'experiences', 'blog', 'about', 'faq', 'banner'],
  ],
  ['en', 'English title'],
  ['bn', 'বাংলা শিরোনাম'],
  ['bodyEn', 'English text', 'long'],
  ['bodyBn', 'বাংলা লেখা', 'long'],
  ['price', 'Menu price (BDT)', 'number'],
  ['published', 'Publish to guests', 'check'],
]
const settingFields: Field[] = [
  ['name', 'Hotel name'],
  ['nameBn', 'হোটেলের নাম'],
  ['welcome', 'Homepage headline'],
  ['welcomeBn', 'হোমপেজ শিরোনাম'],
  ['intro', 'Homepage description', 'long'],
  ['introBn', 'হোমপেজ পরিচিতি', 'long'],
  ['hero', 'Homepage photograph', 'select', defaultImages],
  ['address', 'Address'],
  ['locality', 'Town · English'],
  ['localityBn', 'শহর · বাংলা'],
  ['map', 'Directions HTTPS URL', 'url?'],
  ['whatsapp', 'WhatsApp number', 'tel?'],
  ['phone', 'Phone'],
  ['email', 'Reservation email', 'email'],
  ['checkin', 'Check-in', 'time'],
  ['checkout', 'Check-out', 'time'],
  ['tax', 'Tax %', 'number'],
  ['service', 'Service %', 'number'],
  ['cutoff', 'Free cancellation hours', 'number'],
  ['usd', 'BDT per USD (display)', 'decimal'],
  ['eur', 'BDT per EUR (0 to hide)', 'decimal'],
  ['gbp', 'BDT per GBP (0 to hide)', 'decimal'],
  ['breakfast', 'Breakfast BDT', 'number'],
  ['pickup', 'Pickup BDT', 'number'],
  ['extraBed', 'Extra bed BDT', 'number'],
  ['pointsPer', 'Spend BDT per point', 'number'],
  ['payHotel', 'Allow pay at hotel', 'check'],
]
function Editor({
  title,
  fields,
  initial,
  save,
  children,
}: {
  title: string
  fields: Field[]
  initial: Row
  save: (r: Row) => Promise<void>
  children?: React.ReactNode
}) {
  const [v, setV] = useState<Row>(initial),
    [busy, setBusy] = useState(false)
  useEffect(() => setV(initial), [JSON.stringify(initial)])
  return (
    <form
      className="panel form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!confirm('Save these changes? / পরিবর্তন সংরক্ষণ করবেন?')) return
        setBusy(true)
        try {
          await save(v)
        } finally {
          setBusy(false)
        }
      }}
    >
      <h3>{title}</h3>
      <div className="fields editFields">
        {fields.map(([key, label, type, options]) =>
          type === 'check' ? (
            <label className="option" key={key}>
              <input
                type="checkbox"
                checked={!!v[key]}
                onChange={(e) => setV({ ...v, [key]: e.target.checked })}
              />
              {label}
            </label>
          ) : (
            <label key={key}>
              {label}
              {type === 'select' ? (
                <select
                  aria-label={label}
                  value={String(v[key] ?? options?.[0] ?? '')}
                  onChange={(e) => setV({ ...v, [key]: e.target.value })}
                >
                  {(options || []).map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : type === 'long' ? (
                <textarea
                  required
                  value={v[key] ?? ''}
                  onChange={(e) => setV({ ...v, [key]: e.target.value })}
                />
              ) : (
                <input
                  type={type === 'decimal' ? 'number' : (type || 'text').replace('?', '')}
                  step={type === 'decimal' ? '0.0001' : undefined}
                  required={!type?.endsWith('?')}
                  value={v[key] ?? ''}
                  onChange={(e) =>
                    setV({
                      ...v,
                      [key]:
                        type === 'number'
                          ? Number(e.target.value)
                          : e.target.value,
                    })
                  }
                />
              )}
            </label>
          )
        )}
      </div>
      {v.en && v.bodyEn && (
        <details>
          <summary>Preview · প্রিভিউ</summary>
          <h3>{v.en}</h3>
          <p>{v.bodyEn}</p>
          <h3>{v.bn}</h3>
          <p>{v.bodyBn}</p>
        </details>
      )}
      {children}
      <button className="button" disabled={busy}>
        Save · সংরক্ষণ
      </button>
    </form>
  )
}
function FactorSetup({ ui }: { ui: Ui }) {
  const { t } = ui,
    [state, setState] = useState('loading'),
    [qr, setQr] = useState(''),
    [secret, setSecret] = useState(''),
    [msg, setMsg] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    api('factorSetupStart', { check: true })
      .then((r: any) => setState(r.enabled ? 'hidden' : 'needed'))
      .catch(() => setState('hidden'))
  }, [])
  if (state === 'loading' || state === 'hidden') return null
  async function start() {
    setBusy(true)
    setMsg('')
    try {
      const r: any = await api('factorSetupStart', {})
      setQr(r.qr || '')
      setSecret(r.secret || '')
      setState('setup')
    } catch (e) {
      setMsg(readable(e))
    } finally {
      setBusy(false)
    }
  }
  async function finish(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    const d = Object.fromEntries(new FormData(e.currentTarget))
    try {
      await api('factorSetupFinish', { code: d.code })
      setState('done')
      setQr('')
      setSecret('')
    } catch (err) {
      setMsg(readable(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <h2>{t('Authenticator security', 'অথেন্টিকেটর নিরাপত্তা')}</h2>
      {state === 'done' ? (
        <p>{t('Authenticator enabled. Future sign-ins need your password and a 6-digit code.', 'অথেন্টিকেটর চালু হয়েছে। এখন থেকে লগইনে পাসওয়ার্ড ও ৬ অঙ্কের কোড লাগবে।')}</p>
      ) : state === 'needed' ? (
        <>
          <p>{t('Set up an authenticator app so sign-in needs a 6-digit code as well as your password.', 'অথেন্টিকেটর অ্যাপ সেট আপ করুন, যাতে লগইনে পাসওয়ার্ডের পাশাপাশি ৬ অঙ্কের কোড লাগে।')}</p>
          <button className="button" disabled={busy} onClick={start}>{t('Set up authenticator', 'অথেন্টিকেটর সেট আপ করুন')}</button>
        </>
      ) : (
        <form onSubmit={finish}>
          <p>{t('Scan this QR code with your authenticator app, then enter the 6-digit code.', 'অথেন্টিকেটর অ্যাপ দিয়ে এই QR কোড স্ক্যান করুন, তারপর ৬ অঙ্কের কোড দিন।')}</p>
          {qr && <img src={qr} alt={t('Authenticator QR code', 'অথেন্টিকেটর QR কোড')} width={240} height={240} />}
          <p>{t('Or enter this setup key manually:', 'অথবা এই সেটআপ কী ম্যানুয়ালি দিন:')} <strong>{secret}</strong></p>
          <label>{t('Authenticator code', 'অথেন্টিকেটর কোড')}<input name="code" inputMode="numeric" autoComplete="one-time-code" required /></label>
          <button className="button" disabled={busy}>{t('Enable authenticator', 'অথেন্টিকেটর চালু করুন')}</button>
        </form>
      )}
      {msg && <p role="alert">{msg}</p>}
    </section>
  )
}
function Login({ ui, on }: { ui: Ui; on: () => Promise<void> }) {
  const { t } = ui,
    [enroll, setEnroll] = useState(()=>typeof location!=='undefined'&&new URLSearchParams(location.search).has('ticket')),
    [ticket, setTicket] = useState(()=>typeof location==='undefined'?'':new URLSearchParams(location.search).get('ticket')||''),
    [factor, setFactor] = useState(''),
    [email, setEmail] = useState(''),
    [boundEmail, setBoundEmail] = useState(false),
    [msg, setMsg] = useState(''),
    [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    const d = Object.fromEntries(new FormData(e.currentTarget))
    try {
      if (enroll && !factor) {
        const r = await api('enrollStart', { ticket: ticket.trim() })
        setFactor('ready')
        setEmail(r.email || '')
        setBoundEmail(Boolean(r.email))
      } else {
        const result = await api(enroll ? 'enrollFinish' : 'staffLogin', {
          ...d,
          email,
          ticket: ticket.trim(),
        })
        if (result.setup) {
          setEnroll(true)
          setTicket(result.ticket)
          setFactor('ready')
        } else await on()
      }
    } catch (e) {
      setMsg(readable(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="authCenter">
      <div className="staffPortrait">
        <picture>
          {ui.site.settings.hero === '/images/hero.webp' && <source media="(max-width: 700px)" srcSet="/images/hero-mobile.webp" />}
          <img src={ui.site.settings.hero} alt={t(ui.site.appearance.heroAlt, ui.site.appearance.heroAltBn)} />
        </picture>
        <div className="staffPortraitCaption"><span><MapPin size={14} />{t(ui.site.appearance.tagline, ui.site.appearance.taglineBn)}</span>
          <strong>{t(ui.site.settings.name, ui.site.settings.nameBn)}</strong>
        </div>
      </div>
      <div className="panel form">
        <div className="eyebrow">
          <ShieldCheck />
          {t('STAFF ACCESS', 'স্টাফ প্যানেল')}
        </div>
        <h1>
          {enroll
            ? t('Set up staff access', 'স্টাফ অ্যাকাউন্ট চালু করুন')
            : t('Staff sign in', 'স্টাফ লগইন')}
        </h1>
        {!enroll && <p>{ui.site.demo
          ? t('First Super Admin sign-in? Enter the configured email and password.', 'প্রথম লগইনে ইমেইল ও পাসওয়ার্ড দিন। এরপর আপনার অথেন্টিকেটর যুক্ত করুন।')
          : t('Enter your email, password and authenticator code. For a new invitation, select Set up staff access.', 'ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন। নতুন আমন্ত্রণ থাকলে স্টাফ অ্যাকাউন্ট চালু করুন বেছে নিন।')}</p>}
        <form className="form" onSubmit={submit}>
          {enroll && !factor ? (
            <>
              <p>
                {!ui.site.demo ? t('Use the one-time invitation from your administrator.', 'অ্যাডমিনের দেওয়া একবার ব্যবহারযোগ্য আমন্ত্রণ কোড দিন।') : t(
                  'First owner? Run npm run owner in the project terminal. Other staff receive an invitation from management.',
                  'প্রথম মালিক হলে প্রজেক্ট টার্মিনালে npm run owner চালান। অন্য স্টাফকে ম্যানেজমেন্ট আমন্ত্রণ দেবে।'
                )}
              </p>
              <label>
                {t('Invitation', 'আমন্ত্রণ কোড')}
                <input
                  required
                  value={ticket}
                  onChange={(e) => setTicket(e.target.value)}
                  autoComplete="off"
                />
              </label>
            </>
          ) : (
            <>
              <label>
                {t('Staff email', 'স্টাফ ইমেইল')}
                <input
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  readOnly={boundEmail}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label>
                {t('Password', 'পাসওয়ার্ড')}
                <input
                  name="password"
                  type="password"
                  minLength={enroll ? 12 : 1}
                  autoComplete={enroll ? 'new-password' : 'current-password'}
                  required
                />
              </label>
              {!enroll && (
                <label>
                  {t('Authenticator code', 'অথেন্টিকেটর কোড')}
                  <input
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                  />
                </label>
              )}
              </>
          )}
          <button className="button" disabled={busy}>
            {enroll ? t('Continue', 'এগিয়ে যান') : t('Sign in', 'লগইন')}
          </button>
        </form>
        <p className="error" role="alert">
          {msg}
        </p>
        <button
          className="textlink"
          onClick={() => {
            setEnroll(!enroll)
            setMsg('')
            setFactor('')
            setTicket('')
            setBoundEmail(false)
          }}
        >
          {enroll
            ? t('Back to sign in', 'লগইনে ফিরুন')
            : t('Set up staff access', 'স্টাফ অ্যাকাউন্ট চালু করুন')}
        </button>
      </div>
    </div>
  )
}
function csv(rows: Row[]) {
  const columns = [
    'id',
    'room',
    'arrival',
    'departure',
    'guests',
    'status',
    'source',
    'total_bdt',
  ]
  const esc = (s: unknown) => {
    let v = String(s ?? '')
    if (/^[=+@\-\t\r]/.test(v)) v = "'" + v
    return '"' + v.replaceAll('"', '""') + '"'
  }
  const lines = [
    columns,
    ...rows.map((r) =>
      columns.map((k) => (k === 'total_bdt' ? r.quote.total : r[k]))
    ),
  ]
  const url = URL.createObjectURL(
    new Blob(['\uFEFF' + lines.map((a) => a.map(esc).join(',')).join('\r\n')], {
      type: 'text/csv',
    })
  )
  const a = document.createElement('a')
  a.href = url
  a.download = 'hotel-kollol-reservations.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function Admin({ ui, pref }: { ui: Ui; pref: (name: string, value: string) => void }) {
  return <>
    <header className="staffMast">
      <Brand ui={ui} />
      <div className="staffMastTools">
        <label><Globe size={15} /><select aria-label="Language" value={ui.lang} onChange={e => pref('lang', e.target.value)}>
          <option value="en">English</option><option value="bn">বাংলা</option>
        </select></label>
        <select aria-label="Currency" value={ui.currency} onChange={e => pref('currency', e.target.value)}>
          {Object.keys(displayRates(ui.site.settings)).map(currency => <option key={currency}>{currency}</option>)}
        </select>
        <Link prefetch={false} className="staffGuestLink" href="/">{ui.t('View hotel', 'হোটেল দেখুন')}<ArrowUpRight size={16} /></Link>
      </div>
    </header>
    <StaffDesk ui={ui} />
  </>
}

function StaffDesk({ ui }: { ui: Ui }) {
  const [role, setRole] = useState('loading'),
    [desk, setDesk] = useState<Row | null>(null),
    [site, setSite] = useState(ui.site),
    [tab, setTab] = useState('Overview'),
    [msg, setMsg] = useState(''),
    [sel, setSel] = useState(''),
    [filter, setFilter] = useState(''),
    [registerPage, setRegisterPage] = useState(1),
    [registerState, setRegisterState] = useState<'loading' | 'ready' | 'error'>('loading'),
    [register, setRegister] = useState<{ rows: Row[]; total: number }>({
      rows: [],
      total: 0,
    })
  useEffect(() => {
    let live = true
    if (tab !== 'Reservations' || !desk) return
    setRegisterState('loading')
    const timer = setTimeout(() => {
      api('reservations', { query: filter, page: registerPage })
        .then((result) => {
          if (live) { setRegister(result); setRegisterState('ready') }
        })
        .catch((e) => {
          if (live) { setRegisterState('error'); setMsg(readable(e)) }
        })
    }, 120)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [tab, desk, filter, registerPage])
  const refreshVersion = useRef(0)
  const actionVersion = useRef(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuToggle = useRef<HTMLButtonElement>(null)
  const [find, setFind] = useState('')
  const findBox = useRef<HTMLInputElement>(null)
  // Ctrl+K (or Cmd+K) jumps to the section search from anywhere in the desk.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setMenuOpen(true)
        findBox.current?.focus()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  function openSection(name: string) {
    setFind('')
    setTab(name)
    setSel('')
    setMsg('')
    if (menuOpen) menuToggle.current?.focus()
    setMenuOpen(false)
  }
  async function load() {
    const version = ++refreshVersion.current
    const me = await api('me')
    if (version !== refreshVersion.current) return
    if (!['public', 'visitor', 'guest'].includes(me.role)) {
      const [nextDesk, nextSite] = await Promise.all([api('desk'), api('catalog')])
      if (version !== refreshVersion.current) return
      setDesk(nextDesk)
      setSite({ ...nextSite, settings: { ...nextSite.settings, ...nextDesk.propertySettings } })
    } else setDesk(null)
    setRole(me.role)
  }
  useEffect(() => {
    load().catch((e) => {
      setRole('public')
      setMsg(readable(e))
    })
  }, [])
  // Clear the desk (including loaded guest details) after the last successful API call.
  // Authorization and both time limits are enforced independently by the server.
  useEffect(() => {
    if (!desk) return
    let last = Date.now()
    const active = () => { last = Date.now() }
    const check = () => {
      if (Date.now() - last >= 20 * 60 * 1000) window.location.replace('/admin')
    }
    const timer = window.setInterval(check, 10000)
    window.addEventListener('hotel:activity', active)
    window.addEventListener('pageshow', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('hotel:activity', active)
      window.removeEventListener('pageshow', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [desk])
  const manage = ['owner', 'manager', 'admin'].includes(role),
    front = manage || role === 'reception',
    money = role === 'owner' || role === 'accounts'
  const perform: Do = async (action, id = '', data = {}) => {
    // A slow refresh from a previous action must not replace a newer checkout error.
    const sequence = ++actionVersion.current
    setMsg('')
    try {
      const r = await api('admin', { action, id, data })
      await load()
      if (sequence !== actionVersion.current) return
      setMsg(
        r.ticket
          ? 'Staff invitation (24h) · ' + r.ticket
          : r.id
            ? 'Saved · ' + r.id
            : 'Saved · সংরক্ষিত'
      )
    } catch (e) {
      if (sequence === actionVersion.current) setMsg(readable(e))
    }
  }
  if (role === 'loading') return <main className="wrap page staffLoading" role="status">{ui.t('Loading the staff desk…', 'স্টাফ প্যানেল খুলছে…')}</main>
  if (!desk)
    return (
      <main className="wrap staffEntry">
        <Login ui={ui} on={load} />
        {msg && <p>{msg}</p>}
      </main>
    )
  const tabs = [
    'Overview',
    ...(manage ? ['Sales control','Integrations'] : []),
    ...(['owner', 'manager', 'accounts', 'restaurant', 'reception'].includes(
      role
    )
      ? ['Orders']
      : []),
    ...(front || money ? ['Reservations'] : []),
    ...(desk.physicalRooms ? ['Room board'] : []),
    ...(manage ? ['Inventory', 'Offers', 'Website'] : []),...(['owner','manager'].includes(role) ? ['Settings', 'Staff'] : []),
    ...(manage || ['marketing', 'restaurant'].includes(role)
      ? ['Content']
      : []),
    'Service desk',
    ...(money || manage ? ['Payments', 'Reports'] : []),
    ...(manage || role === 'marketing' ? ['Reviews', 'Marketing'] : []),
    'Operations',
    ...(role === 'owner' ? ['Audit'] : []),
  ]
  const photoChoices = [
    ...defaultImages,
    ...(desk.media || []).map((m: Row) => '/api/media/' + m.id),
  ]
  const photos = (fields: Field[]) =>
    fields.map((f): Field =>
      ['hero', 'photo'].includes(f[0])
        ? [f[0], f[1], 'select', photoChoices]
        : f
    )
  const upload = async (file: File | undefined) => {
    if (!file) return
    if (file.size > 1500000) {
      setMsg('Choose an image under 1.5 MB')
      return
    }
    try {
      const raw = await new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result).split(',')[1])
        r.onerror = reject
        r.readAsDataURL(file)
      })
      const x = await api('photo', {
        encoded: raw,
        caption: file.name.slice(0, 90),
      })
      await load()
      setMsg('Uploaded. Select ' + x.url + ' in the photograph field and save.')
    } catch (e) {
      setMsg(readable(e))
    }
  }
  const rooms: Row[] = desk.allRooms || site.rooms,
    offers: Row[] = desk.allOffers || site.offers,
    bookings: Row[] = desk.bookings
  const room = rooms.find((r) => r.id === sel),
    article = desk.content.find((r: Row) => r.id === sel),
    offer = offers.find((r) => r.id === sel)
  const selector = (rows: Row[], label: string) => (
    <label className="pick">
      {label}
      <select value={sel} onChange={(e) => setSel(e.target.value)}>
        <option value="">+ New · নতুন</option>
        {rows.map((r) => (
          <option key={r.id} value={r.id}>
            {r.en || r.data?.en || r.id}
          </option>
        ))}
      </select>
    </label>
  )
  const commerceProps = { ui, desk, site, role, reload: load }
  const date = iso(),
    active = bookings.filter((b) =>
      ['confirmed', 'in_house', 'departed'].includes(b.status)
    ),
    occupied = active.filter((b) => b.arrival <= date && b.departure > date)
  const available =
    rooms.reduce((n, r) => n + r.units, 0) -
    desk.blocks
      .filter((r: Row) => r.arrival <= date && r.departure > date)
      .reduce((n: number, r: Row) => n + r.units, 0)
  const revenue = occupied.reduce(
    (n, b) =>
      n + (b.quote.nightly.find((x: Row) => x.date === date)?.rate || 0),
    0
  )
  const kpis = [
    ['Arrivals today', active.filter((b) => b.arrival === date).length],
    ['Departures today', active.filter((b) => b.departure === date).length],
    ['Occupancy', Math.round((occupied.length * 100) / (available || 1)) + '%'],
    ['ADR', ui.money(occupied.length ? revenue / occupied.length : 0)],
    ['RevPAR', ui.money(available ? revenue / available : 0)],
  ]
  return (
    <main className="wrap page desk">
      <div className={'sectionHead deskTitle' + (tab === 'Overview' ? ' overviewTitle' : '')}>
        <div>
          <div className="deskRole"><ShieldCheck size={15}/>{role === 'owner' ? 'Super Admin' : role}</div>
          <h1>{tab === 'Overview' ? ui.t('Staff desk', 'স্টাফ প্যানেল') : ui.t(tab, sections[tab][0])}</h1>
          <time dateTime={date}><CalendarDays size={15} />{new Intl.DateTimeFormat(ui.lang === 'bn' ? 'bn-BD' : 'en-GB', {
            weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dhaka',
          }).format(new Date(date + 'T12:00:00Z'))}</time>
        </div>
        {tab === 'Overview' && <img className="shiftCoast" src={site.settings.hero} alt="" />}
        <button
          className="outline signOut"
          onClick={async () => {
            try {
              await api('logout')
              setRole('public')
              setDesk(null)
              setFilter('')
              setRegisterPage(1)
              setRegister({ rows: [], total: 0 })
              openSection('Overview')
              await load()
            } catch (e) {
              setMsg(readable(e))
            }
          }}
        >
          <LogOut size={15}/>{ui.t('Sign out', 'লগআউট')}
        </button>
      </div>
      <button ref={menuToggle} className="staffMenuToggle" aria-expanded={menuOpen} aria-controls="staff-sections" onClick={() => setMenuOpen(!menuOpen)}>
        <Menu size={18} />{ui.t('Desk menu', 'ডেস্ক মেনু')}
        <span>{ui.t(tab, sections[tab][0])}</span>
      </button>
      <nav id="staff-sections" className={'deskNav' + (menuOpen ? ' expanded' : '')} aria-label="Staff navigation"
        onKeyDown={e => { if (e.key === 'Escape' && menuOpen) { setMenuOpen(false); menuToggle.current?.focus() } }}>
        <label className="deskFind">
          <Search size={15} aria-hidden="true" />
          <input ref={findBox} type="search" value={find} placeholder={ui.t('Search · Ctrl K', 'খুঁজুন · Ctrl K')}
            aria-label={ui.t('Find a section', 'সেকশন খুঁজুন')} onChange={e => setFind(e.target.value)}
            onKeyDown={e => {
              if (e.key !== 'Enter') return
              const hit = tabs.find(n => (n + ' ' + sections[n][0]).toLowerCase().includes(find.trim().toLowerCase()))
              if (hit && find.trim()) openSection(hit)
            }} />
        </label>
        {navigationGroups.map(group => {
          const needle = find.trim().toLowerCase()
          const visible = group.items.filter(name => tabs.includes(name) &&
            (!needle || (name + ' ' + sections[name][0]).toLowerCase().includes(needle)))
          if (!visible.length) return null
          return <div className="staffNavGroup" key={group.en}>
            <div className="staffNavLabel">{ui.t(group.en, group.bn)}</div>
            {visible.map(name => {
              const [bn, Icon] = sections[name]
              return <button key={name} className={tab === name ? 'active' : ''} aria-current={tab === name ? 'page' : undefined} onClick={() => openSection(name)}>
                <Icon size={16} />{ui.t(name, bn)}
              </button>
            })}
          </div>
        })}
      </nav>
      {msg && (
        <p className="notice break" role="status">
          {msg}
        </p>
      )}
      <div className="deskWorkspace">
          <FactorSetup ui={ui} /><ManageTools tab={tab} role={role} rooms={desk.allRooms||site.rooms} desk={desk} perform={async(a:string,d:any)=>{const r=await api('admin',{action:a,data:d});await load();return r}} upload={upload} setRoom={(id:string)=>setSel(id)} />
        {tab === 'Sales control' && <SalesControl {...commerceProps} />}
        {tab === 'Orders' && <Orders {...commerceProps} />}
        {tab === 'Website' && <WebsiteStudio {...commerceProps} />}
        {tab === 'Marketing' && <MarketingStudio ui={ui} images={photoChoices} offers={offers} />}
        {tab === 'Integrations' && <Integrations ui={ui} role={role} rooms={desk.allRooms || site.rooms} />}
        {tab === 'Overview' && (
          <>
            <StaffOverview ui={ui} desk={desk} kpis={kpis} financialView={manage || money || front} open={openSection} />
            {(manage || money || front) && <div className="deskInsights">
              <OccupancyChart ui={ui} bookings={bookings} rooms={rooms} blocks={desk.blocks} start={date} />
              {(manage || front) && <ArrivalsToday ui={ui} bookings={bookings} rooms={rooms} date={date} open={() => openSection('Reservations')} />}
            </div>}
            <div className="deskQuick">
              {(manage ? ['Reservations', 'Orders', 'Website'] : tabs.filter(x =>
                ['Orders', 'Reservations', 'Operations'].includes(x)
              )).map(name => {
                const [bn, Icon] = sections[name]
                return <button key={name} onClick={() => openSection(name)}>
                  <Icon size={18} /><strong>{ui.t(name, bn)}</strong><ArrowUpRight size={15} />
                </button>
              })}
            </div>
          </>
        )}
        {tab === 'Inventory' && (
          <>
            {selector(rooms, 'Room type')}
            <Editor
              title={room ? 'Edit room & rates' : 'Add room type'}
              fields={photos(roomFields)}
              initial={room || blankRoom}
              save={(v) => perform('room', sel, v)}
            />
            <Editor
              title="Block rooms for maintenance"
              initial={{
                room: rooms[0]?.id,
                arrival: iso(),
                departure: iso(1),
                units: 1,
              }}
              fields={[
                ['room', 'Room type', 'select', rooms.map((r) => r.id)],
                ['arrival', 'From', 'date'],
                ['departure', 'Until (exclusive)', 'date'],
                ['units', 'Rooms to block', 'number'],
              ]}
              save={(v) => perform('block', '', v)}
            />
            {desk.blocks.filter((r:Row)=>!r.physical_id).map((r: Row) => (
              <div className="line" key={r.id}>
                {r.room} · {r.arrival} — {r.departure} · {r.units}
                <button
                  className="textlink"
                  onClick={() => perform('unblock', r.id)}
                >
                  Release block
                </button>
              </div>
            ))}
          </>
        )}
        {tab === 'Offers' && (
          <>
            {selector(offers, 'Offer')}
            <Editor
              title="Offer & promo code"
              initial={
                offer
                  ? { ...offer, code: offer.id }
                  : {
                      code: '',
                      en: '',
                      bn: '',
                      percent: 10,
                      minNights: 1,
                      active: false,
                      from: '',
                      to: '',
                    }
              }
              fields={[
                ['code', 'Promotion code'],
                ['en', 'English title'],
                ['bn', 'বাংলা শিরোনাম'],
                ['percent', 'Discount %', 'number'],
                ['minNights', 'Minimum nights', 'number'],
                ['from', 'Valid from', 'date?'],
                ['to', 'Valid through', 'date?'],
                ['active', 'Active', 'check'],
              ]}
              save={(v) => perform('offer', v.code, v)}
            />
          </>
        )}
        {tab === 'Content' && (
          <>
            {selector(desk.content, 'Article or menu item')}
            <Editor
              title="Edit, preview & publish"
              initial={
                article
                  ? { ...article.data, published: article.published }
                  : {
                      section: 'blog',
                      en: '',
                      bn: '',
                      bodyEn: '',
                      bodyBn: '',
                      price: 0,
                      published: false,
                    }
              }
              fields={contentFields}
              save={(v) => perform('content', sel, v)}
            >
              {article?.previous && (
                <button
                  type="button"
                  className="outline"
                  onClick={() => perform('restore', sel)}
                >
                  Restore previous version
                </button>
              )}
            </Editor>
          </>
        )}
        {tab === 'Settings' && (
          <>
            <label className="pick">
              Upload a hotel photograph (JPEG, PNG or WebP, ≤1.5 MB)
              <input
                type="file"
                accept="image/jpeg,image/webp,image/png"
                onChange={(e) => upload(e.target.files?.[0])}
              />
            </label>
            <Editor
              title="Property, homepage & booking policies"
              initial={site.settings}
              fields={photos(settingFields)}
              save={(v) => perform('settings', 'property', v)}
            />
          </>
        )}
        {tab === 'Staff' && (
          <>
            <Editor
              title="Invite a team member"
              initial={{ email: '', role: 'reception' }}
              fields={[
                ['email', 'Staff email', 'email'],
                [
                  'role',
                  'Role',
                  'select',
                  [
                    'reception',
                    'housekeeping',
                    'maintenance',
                    'restaurant',
                    'marketing',
                    ...(role === 'owner' ? ['admin', 'accounts', 'manager'] : []),
                  ],
                ],
              ]}
              save={(v) => perform('invite', '', v)}
            />
            {desk.staff.map((r: Row) => (
              <div className="line" key={r.id}>
                <span>
                  {r.email} · {r.role} ·{' '}
                  {r.active ? (r.enrolled ? 'Active' : 'Invited') : 'Disabled'}
                </span>
                {role === 'owner' && r.role !== 'owner' && (
                  <details>
                    <summary>Edit access</summary>
                    <Editor
                      title="Staff access"
                      initial={{ role: r.role, active: r.active }}
                      fields={[
                        [
                          'role',
                          'Staff role',
                          'select',
                          [
                            'manager',
                            'reception',
                            'accounts',
                            'housekeeping',
                            'maintenance',
                            'restaurant',
                            'marketing',
                          ],
                        ],
                        ['active', 'Access enabled', 'check'],
                      ]}
                      save={(v) => perform('staffAccess', r.id, v)}
                    />
                  </details>
                )}
                {role === 'owner' && r.active && r.role !== 'owner' && (
                  <button
                    className="textlink"
                    onClick={() => {
                      if (confirm('Disable staff access?'))
                        perform('disable', r.id)
                    }}
                  >
                    Disable
                  </button>
                )}
              </div>
            ))}
          </>
        )}
        {tab === 'Room board' && <RoomBoard ui={ui} rooms={desk.physicalRooms} role={role} reload={load} />}
        {tab === 'Reservations' && (
          <>
            {front && <details className="phoneReservation">
              <summary>{ui.t('Add a phone booking', 'ফোন বুকিং যোগ করুন')}</summary>
              <Editor
                title="Phone reservation"
                fields={[
                  ['name', 'Guest name'],
                  ['email', 'Guest email', 'email'],
                  ['phone', 'Phone'],
                  ['room', 'Room type', 'select', rooms.map((r) => r.id)],
                  ['arrival', 'Check-in', 'date'],
                  ['departure', 'Check-out', 'date'],
                  ['guests', 'Guests', 'number'],
                ]}
                initial={{
                  name: '',
                  email: '',
                  phone: '',
                  room: rooms[0]?.id,
                  arrival: iso(),
                  departure: iso(1),
                  guests: 2,
                }}
                save={(v) => perform('manual', '', v)}
              />
            </details>}
            <input
              className="filter"
              aria-label="Search bookings"
              placeholder={ui.t('Search name, email or reference', 'নাম, ইমেইল বা রেফারেন্স দিয়ে খুঁজুন')}
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value)
                setRegisterPage(1)
              }}
            />
            <div className="pagination">
              <button
                className="outline"
                disabled={registerPage === 1}
                onClick={() => setRegisterPage(registerPage - 1)}
              >
                {ui.t('Previous', 'আগের পৃষ্ঠা')}
              </button>
              <span>
                {registerPage} /{' '}
                {Math.max(registerPage, Math.ceil(register.total / 25))}
              </span>
              <button
                className="outline"
                disabled={registerPage * 25 >= register.total}
                onClick={() => setRegisterPage(registerPage + 1)}
              >
                {ui.t('Next', 'পরের পৃষ্ঠা')}
              </button>
            </div>
            {registerState === 'ready' && !register.rows.length && (
              <div className="registerEmpty"><CalendarDays size={25} /><p>{filter
                ? ui.t('No matching reservations.', 'মিলে যাওয়া বুকিং নেই।')
                : ui.t('No reservations yet.', 'এখনও কোনো বুকিং নেই।')}</p></div>
            )}
            {registerState !== 'error' && register.rows.map((b) => (
              <article className="panel reservationSlip" key={b.id}>
                <div className="slipTop"><div className="eyebrow">{b.id}</div>
                  <span className={'slipStatus state-' + b.status}>{String(b.status).replace(/_/g,' ')}</span>
                </div>
                <h3>
                  {b.details.name} · {b.quote.roomName}
                </h3>
                <div className="slipFacts"><span>{b.email}</span><span><CalendarDays size={15}/>{b.arrival} — {b.departure}</span>
                  <strong>{ui.money(b.quote.total)}</strong></div>
                {b.quote.ratePlan && <p>{ui.t(b.quote.ratePlan.en, b.quote.ratePlan.bn)}</p>}
                {b.assigned_number && <p>{ui.t('Room number','রুম নম্বর')} <strong>{b.assigned_number}</strong></p>}
                {front && ['confirmed', 'in_house'].includes(b.status) && (
                  <details>
                    <summary>
                      {ui.t('Amend reservation', 'বুকিং সম্পাদনা')}
                    </summary>
                    <Editor
                      title="Amend reservation"
                      initial={{
                        name: b.details.name,
                        email: b.email,
                        phone: b.details.phone,
                        room: b.room,
                        arrival: b.arrival,
                        departure: b.departure,
                        guests: b.guests,
                        requests: b.details.requests,
                        reason: '',
                        revision: b.details.revision || 0,
                      }}
                      fields={[
                        ['name', 'Guest name'],
                        ['email', 'Guest email', 'email'],
                        ['phone', 'Guest phone'],
                        ...(b.status === 'confirmed'
                          ? ([
                              [
                                'room',
                                'Room type',
                                'select',
                                rooms.map((r) => r.id),
                              ],
                              ['arrival', 'Check-in', 'date'],
                              ['departure', 'Check-out', 'date'],
                              ['guests', 'Guests', 'number'],
                            ] as Field[])
                          : []),
                        ['requests', 'Special requests', 'text?'],
                        ['reason', 'Reason for change'],
                      ]}
                      save={(v) => perform('amend', b.id, v)}
                    >
                      <p>
                        Changing dates, room or party size recalculates the
                        total at current rates. Correcting an email transfers
                        guest access after verification.
                      </p>
                    </Editor>
                  </details>
                )}
                <div className="actions">
                  {front && b.status==='confirmed' && <CheckIn ui={ui} booking={b} rooms={desk.physicalRooms} save={physicalId=>perform('status','',{id:b.id,status:'in_house',physicalId})} />}
                  {['confirmed','in_house','departed'].includes(b.status) && <StayBill ui={ui} booking={b.id} collect={money} reload={load}/>}
                  {front && (b.status === 'confirmed'
                    ? ['cancelled', 'no_show']
                    : b.status === 'in_house'
                      ? ['departed']
                      : []
                  ).map((status) => (
                    <button
                      key={status}
                      className="outline"
                      onClick={() => {
                        if (confirm('Change booking to ' + status + '?'))
                          perform('status', '', { id: b.id, status })
                      }}
                    >
                      {status==='departed' ? ui.t('Check out guest','অতিথির চেক-আউট') : status.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </article>
            ))}
          </>
        )}
        {tab === 'Service desk' && (
          <>
            <h2>Guest requests</h2>
            {desk.requests.length === 0 && <p>No service requests yet.</p>}
            {desk.requests.map((r: Row) => (
              <details key={r.id}>
                <summary>
                  {r.kind} · {r.status} · {r.booking}
                </summary>
                <p>
                  {r.message} · {ui.money(r.charge)}
                </p>
                {r.kind === 'dining' && tabs.includes('Orders') && (
                  <button className="outline" onClick={() => setTab('Orders')}>
                    {ui.t('Open order register', 'অর্ডার রেজিস্টার খুলুন')}
                  </button>
                )}
                {r.turnover_room && tabs.includes('Room board') && <button className="outline" onClick={()=>setTab('Room board')}>{ui.t('Open room board','রুম বোর্ড খুলুন')}</button>}
                {!r.turnover_room && !['dining', 'refund'].includes(r.kind) && (
                  <Editor
                    title="Respond"
                    fields={[
                      ['reply', 'Reply', 'text?'],
                      [
                        'status',
                        'Status',
                        'select',
                        ['open', 'working', 'done', 'declined'],
                      ],
                    ]}
                    initial={{ reply: r.reply, status: r.status }}
                    save={(v) => perform('request', r.id, v)}
                  />
                )}
              </details>
            ))}
            {front && (
              <>
                <h2>Enquiries</h2>
                {desk.enquiries.map((r: Row) => (
                  <div className="line" key={r.id}>
                    <span>
                      {r.email} · {r.message} · {r.status}
                    </span>
                    {r.status === 'open' && (
                      <button
                        className="textlink"
                        onClick={() => perform('inbox', r.id)}
                      >
                        Resolve
                      </button>
                    )}
                  </div>
                ))}
              </>
            )}
          </>
        )}
        {tab === 'Payments' && (
          <>
            <h2>Payment ledger</h2>
            {money &&
              desk.requests
                .filter((r: Row) => r.kind === 'refund' && ['open','second_approval'].includes(r.status))
                .map((r: Row) => (
                  <div className="line" key={r.id}>
                    Refund · {r.booking} · {ui.money(r.charge)} · {r.status}
                    <button
                      className="outline"
                      onClick={() => {
                        if (confirm('Approve this refund of BDT '+r.charge+' to the original payment method?'))
                          perform('refund', r.id)
                      }}
                    >
                      Approve refund
                    </button>
                  </div>
                ))}
            {money && (desk.gatewayRefunds || []).map((g:Row)=><div className="line" key={g.id}><span>{g.id} · {g.state} {g.reference}</span>{g.state!=='refunded' && <button className="outline" onClick={()=>{
              const reference=g.reference || prompt('Merchant refund reference')
              if(reference) {
                const confirmedAmount=g.reference ? undefined : prompt('Refund amount shown for this reference in the merchant dashboard (BDT)')
                if(g.reference || confirmedAmount) perform('checkRefund',g.id,{reference,confirmedAmount})
              }
            }}>Check merchant status</button>}</div>)}
            {money && <button className="outline" onClick={()=>setTab('Reservations')}>{ui.t('Open a stay bill to record payment','টাকা আদায়ের জন্য বুকিংয়ের বিল খুলুন')}</button>}
            <div className="tableScroll">
              <table>
                <thead>
                  <tr>
                    <th>Booking</th>
                    <th>Method</th>
                    <th>Status</th>
                    <th>BDT</th>
                  </tr>
                </thead>
                <tbody>
                  {desk.payments.map((r: Row) => (
                    <tr key={r.id}>
                      <td>{r.booking}</td>
                      <td>{r.method}</td>
                      <td>{r.status}</td>
                      <td>{r.amount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {tab === 'Reports' && (
          <>
            <SalesLedger ui={ui} />
            <div className="kpis">
              {kpis.map(([k, v]) => (
                <div key={k} className="panel">
                  <small>{k}</small>
                  <h3>{v}</h3>
                </div>
              ))}
            </div>
            <p>
              Direct reservations ·{' '}
              {active.filter((b) => b.source === 'direct').length} /{' '}
              {active.length}
            </p>
            <p>
              Cancelled ·{' '}
              {bookings.filter((b) => b.status === 'cancelled').length}
            </p>
            <button className="outline" onClick={() => csv(bookings)}>
              <Download size={16} /> Export bookings CSV
            </button>
          </>
        )}
        {tab === 'Reviews' && (
          <>
            <h2>Review moderation</h2>
            {!desk.reviews.length && <p>No guest reviews yet.</p>}
            {desk.reviews.map((r: Row) => (
              <div className="line" key={r.id}>
                {r.score}/5 · {r.author} · {r.message}
                <button
                  className="outline"
                  onClick={() =>
                    perform('moderate', r.id, { published: !r.published })
                  }
                >
                  {r.published ? 'Hide' : 'Publish'}
                </button>
              </div>
            ))}
          </>
        )}
        {tab === 'Operations' && (
          <>
            <Editor
              title="Operations log"
              initial={{
                category:
                  role === 'housekeeping'
                    ? 'housekeeping'
                    : role === 'maintenance'
                      ? 'maintenance'
                      : role === 'marketing'
                        ? 'campaign'
                        : 'handover',
                title: '',
                body: '',
              }}
              fields={[
                [
                  'category',
                  'Category',
                  'select',
                  [
                    'handover',
                    'housekeeping',
                    'maintenance',
                    'lost_found',
                    'campaign',
                    'night_audit',
                  ],
                ],
                ['title', 'Title'],
                ['body', 'Notes', 'long'],
              ]}
              save={(v) => perform('note', '', v)}
            />
            {desk.journal.map((r: Row) => (
              <p className="notice" key={r.id}>
                {r.category} · {r.data.title}
                <br />
                {r.data.body}
              </p>
            ))}
          </>
        )}
        {tab === 'Audit' && (
          <div className="tableScroll">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Target</th>
                </tr>
              </thead>
              <tbody>
                {desk.audit.map((r: Row) => (
                  <tr key={r.id}>
                    <td>{new Date(r.created).toLocaleString()}</td>
                    <td>{r.actor_id}</td>
                    <td>{r.action}</td>
                    <td>{r.target}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  )
}
