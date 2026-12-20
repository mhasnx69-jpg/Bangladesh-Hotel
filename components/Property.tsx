import Link from 'next/link'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  MapPin,
  CalendarDays,
  Moon,
  TicketPercent,
  UsersRound,
  Search,
  Maximize,
  Wifi,
  Phone,
  Menu,
  X,
  ChevronDown,
  Globe,
  UserRound,
  Waves,
  UtensilsCrossed,
  BedDouble,
  Clock3,
  Mail,
  ArrowRight,
  ArrowUpRight,
  Compass,
  Check,
  Copy,
} from 'lucide-react'
import { api, displayRates, iso, price, readable, type Campaign, type Room, type Ui } from './types'
import { captureAttribution, rememberPromo, track } from './Ads'
import { Calendar } from './Calendar'
import { CoastalCover, GuestGallery } from './CoastalGallery'
export function Brand({ ui }: { ui: Ui }) {
  return (
    <Link prefetch={false} className="brand" href="/" aria-label={ui.site.settings.name}>
      {ui.site.appearance.brandImage ? (
        <img className="brandMark" src={ui.site.appearance.brandImage} alt="" />
      ) : (
        <span className="crest" aria-hidden="true">
          <Waves />
        </span>
      )}
      <span>
        {ui.t(ui.site.settings.name, ui.site.settings.nameBn)}
        <small>
          {ui.t(ui.site.appearance.group, ui.site.appearance.groupBn)}
        </small>
      </span>
    </Link>
  )
}
export function Header({
  ui,
  path,
  pref,
}: {
  ui: Ui
  path: string
  pref: (k: string, v: string) => void
}) {
  const [open, setOpen] = useState(false),
    [scrolled, setScrolled] = useState(false),
    { t } = ui
  // The header is see-through over the homepage photo and turns solid once the guest scrolls.
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 24)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])
  const toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const dismiss = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        toggle.current?.focus()
      }
    }
    const outside = (e: MouseEvent) => {
      if (e.target instanceof Element && !e.target.closest('.head')) setOpen(false)
    }
    document.addEventListener('keydown', dismiss)
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('keydown', dismiss)
      document.removeEventListener('pointerdown', outside)
    }
  }, [open])
  const nav = ui.site.appearance.menu.map((m) => ['/' + m.page, m.en, m.bn])
  return (
    <>
      <aside className="utility">
        <div className="wrap">
          <span>
            <MapPin size={14} />
            <span className="utilityAddress">{t(ui.site.appearance.tagline, ui.site.appearance.taglineBn)}</span>
            <span className="utilityCity">{t(ui.site.settings.locality, ui.site.settings.localityBn)}</span>
          </span>
          <div>
            <a className="receptionPhone" href={'tel:' + ui.site.settings.phone}>
              <Phone size={13} /> {localPhone(ui.site.settings.phone)}
            </a>
            {ui.site.demo && <span className="preview-label">{t('Local demo', 'লোকাল ডেমো')}</span>}
            <label>
              <Globe size={14} />
              <select
                aria-label="Language"
                value={ui.lang}
                onChange={(e) => pref('lang', e.target.value)}
              >
                <option value="en">English</option>
                <option value="bn">বাংলা</option>
              </select>
            </label>
            <label>
              <select
                aria-label="Currency"
                value={ui.currency}
                onChange={(e) => pref('currency', e.target.value)}
              >
                {Object.keys(displayRates(ui.site.settings)).map(code => <option key={code}>{code}</option>)}
              </select>
            </label>
          </div>
        </div>
      </aside>
      <header className={'head' + (scrolled || open || ui.site.content.some(c => c.section === 'banner') ? ' scrolled' : '')}>
        <div className="wrap headrow">
          <Brand ui={ui} />
          <nav id="hotel-navigation" className={open ? 'nav open' : 'nav'} onClick={() => setOpen(false)}>
            {nav.map(([href, en, bn]) => (
              <a
                key={href}
                className={path === href ? 'current' : ''}
                aria-current={path === href ? 'page' : undefined}
                href={href}
              >
                {t(en, bn)}
              </a>
            ))}
            {!nav.some(([href]) => href === '/account') && (
              <a href="/account" className="navAccount">{t('My stay', 'আমার বুকিং')}</a>
            )}
          </nav>
          <div className="headActions">
            <a href="/account" className="my-stay" aria-label={t('My stay', 'আমার বুকিং')}>
              <UserRound size={18} />
              <span>{t('My stay', 'আমার বুকিং')}</span>
            </a>
            <a className="button compact" href={!ui.site.channels.online ? '/contact' : path === '/' ? '#find-room' : '/rooms'}>
              {ui.site.channels.online ? t('Book a stay', 'বুক করুন') : t('Contact us', 'যোগাযোগ')}
            </a>
            <button
              ref={toggle} className="hamburger"
              aria-label={open ? t('Close navigation', 'মেনু বন্ধ করুন') : t('Open navigation', 'মেনু খুলুন')}
              aria-controls="hotel-navigation"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {open ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
    </>
  )
}
function moveDate(value: string, days: number) {
  const time = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(time) ? new Date(time + days * 86400000).toISOString().slice(0, 10) : ''
}

export function SearchBar({ ui, initial, home = false }: {
  ui: Ui
  initial?: Record<string, string>
  home?: boolean
}) {
  const { t, site, lang } = ui
  const [arrival, setArrival] = useState(initial?.arrival || iso(1))
  const [departure, setDeparture] = useState(initial?.departure || iso(2))
  const max = Math.min(12, Math.max(1, ...site.rooms.map(r => r.capacity)))
  const [guests, setGuests] = useState(String(Math.min(max, Number(initial?.guests || 2))))
  const [promo, setPromo] = useState(initial?.promo || '')
  const total = Math.round((Date.parse(departure) - Date.parse(arrival)) / 86400000)
  const nights = Number.isFinite(total) && total > 0 ? total : 0
  const locale = lang === 'bn' ? 'bn-BD' : 'en-GB'
  const offer = home && site.appearance.showOffers ? site.offers.find(o =>
    o.percent > 0 && o.minNights <= 30 && (!o.from || arrival >= o.from) &&
    (!o.to || moveDate(arrival, o.minNights - 1) <= o.to)) : undefined
  const validOffer = offer && (!offer.to || moveDate(departure, -1) <= offer.to) && nights >= offer.minNights
  const applied = home && !(validOffer && promo === offer?.id) ? '' : promo
  if (!site.channels.online)
    return (
      <div className="searchbar pauseBar">
        <strong>{t('Online reservations are paused', 'অনলাইন বুকিং সাময়িক বন্ধ')}</strong>
        <a className="button" href={'tel:' + site.settings.phone}>
          <Phone size={17} /> {t('Call reception', 'রিসেপশনে ফোন করুন')}
        </a>
      </div>
    )
  function dateField(checkIn: boolean) {
    const value = checkIn ? arrival : departure
    const label = checkIn ? t('Check-in', 'চেক-ইন') : t('Check-out', 'চেক-আউট')
    const pretty = value && moveDate(value, 0) ? new Intl.DateTimeFormat(locale, {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
    }).format(new Date(value + 'T00:00:00Z')) : t('Choose date', 'তারিখ বাছুন')
    return (
      <label className="stayField">
        <CalendarDays aria-hidden="true" />
        <span>
          {label}
          <span className="dateDisplay" aria-hidden="true">{pretty}</span>
          <input type="date" name={checkIn ? 'arrival' : 'departure'} aria-label={label}
            min={checkIn ? iso() : moveDate(arrival, 1) || iso(1)}
            max={checkIn ? iso(730) : moveDate(arrival, 30) || iso(760)}
            required value={value}
            onClick={e => {
              if (e.detail) {
                try { e.currentTarget.showPicker?.() } catch { /* native picker fallback */ }
              }
            }}
            onChange={e => {
              const next = e.target.value
              if (checkIn) {
                setArrival(next)
                if (next && (next >= departure || departure > moveDate(next, 30)))
                  setDeparture(moveDate(next, Math.min(30, nights || 1)))
              } else setDeparture(next)
              if (home) setPromo('')
            }} />
        </span>
        <ChevronDown aria-hidden="true" />
      </label>
    )
  }
  return (
    <>
      <form className="searchbar staySearch" action="/rooms" aria-label={t('Find a room', 'রুম খুঁজুন')}>
        {dateField(true)}
        {dateField(false)}
        <label className="stayField">
          <UsersRound aria-hidden="true" />
          <span>
            {t('Guests', 'অতিথি')}
            <select aria-label={t('Guests', 'অতিথি')} name="guests" value={guests} onChange={e => setGuests(e.target.value)}>
              {Array.from({ length: max }, (_, i) => i + 1).map(n => (
                <option key={n} value={n}>
                  {n.toLocaleString(locale)} {t(n === 1 ? 'guest' : 'guests', 'জন অতিথি')}
                </option>
              ))}
            </select>
          </span>
          <ChevronDown aria-hidden="true" />
        </label>
        {applied && <input type="hidden" name="promo" value={applied} />}
        <button className="button search">
          <Search size={19} /> {t('Check availability', 'রুম খুঁজুন')}
        </button>
      </form>
      {home && <div className="staySummary">
        <span aria-live="polite"><Moon size={15} />
          {nights ? t(nights + (nights === 1 ? ' night' : ' nights'), nights.toLocaleString(locale) + ' রাত') : t('Select dates', 'তারিখ বাছুন')}
          <i aria-hidden="true">·</i> {t('Tax & service included', 'কর ও সার্ভিস চার্জসহ')}
        </span>
        {offer && arrival && departure && (validOffer || nights < offer.minNights) && (
          <button type="button" aria-pressed={Boolean(applied)} className="stayDeal" onClick={() => {
            if (nights < offer.minNights) setDeparture(moveDate(arrival, offer.minNights))
            setPromo(applied ? '' : offer.id)
          }}>
            {applied ? <Check size={16} /> : <TicketPercent size={17} />}
            {applied ? t(offer.id + ' applied · Remove', offer.id + ' যোগ হয়েছে · সরান')
              : nights < offer.minNights
                ? t('Stay ' + offer.minNights + ' nights for ' + offer.percent + '% off', offer.minNights.toLocaleString(locale) + ' রাত থাকলে ' + offer.percent.toLocaleString(locale) + '% ছাড়')
                : t('Apply ' + offer.percent + '% off', offer.percent.toLocaleString(locale) + '% ছাড় নিন')}
            {!applied && <ArrowRight size={14} />}
          </button>
        )}
      </div>}
      {!home && applied && <div className="appliedCode">
        <TicketPercent size={16} />{applied}
        <a href={'/rooms?' + new URLSearchParams({arrival, departure, guests})}>{t('Remove code', 'কোড সরান')}</a>
      </div>}
    </>
  )
}
export function RoomCard({
  ui,
  room,
  query = '',
  amount,
  nights,
}: {
  ui: Ui
  room: Room
  query?: string
  amount?: number
  nights?: number
}) {
  const { t } = ui
  return (
    <article className="roomcard">
      <Link prefetch={false} className="roomPhoto" href={'/rooms/' + room.id + query} aria-label={t(room.en, room.bn)}>
        <img
          src={room.photo}
          alt={t('Illustrative guest room', 'ঘরের নমুনা ছবি')}
          loading="lazy"
          decoding="async"
          width={640}
          height={421}
        />
      </Link>
      <div className="roomInfo">
        <div className="metrics">
          <span>
            <UsersRound />
            {room.capacity} {t('guests', 'জন')}
          </span>
          <span>
            <Maximize />
            {room.size} m²
          </span>
        </div>
        <h3>
          <Link prefetch={false} href={'/rooms/' + room.id + query}>{t(room.en, room.bn)}</Link>
        </h3>
        <div className="rate">
          <span>
            {amount === undefined ? t('From', 'শুরু') : ''}{' '}
            <strong>{ui.money(amount ?? price(room, ui.site))}</strong>{' '}
            <small>
              /{' '}
              {nights
                ? t(nights + (nights === 1 ? ' night' : ' nights'), nights + ' রাত')
                : t('night', 'রাত')}
            </small>
          </span>
          <Link prefetch={false} className="textlink" href={'/rooms/' + room.id + query}>
            <span>{ui.site.channels.online?t('Check availability for your dates','তারিখ অনুযায়ী availability দেখুন'):t('Call reception to book this room','বুক করতে রিসেপশনে কল করুন')}{(room.amenities?.length||room.amenitiesBn?.length)?' · '+t((room.amenities||[]).slice(0,3).join(', '),(room.amenitiesBn||[]).slice(0,3).join(', ')):''}</span>{t('View room', 'রুম দেখুন')} <ArrowUpRight size={15} />
          </Link>
        </div>
      </div>
    </article>
  )
}
export function Home({ ui }: { ui: Ui }) {
  const { t, site } = ui
  const a = site.appearance
  const features = a.featured
    .map((id) => site.rooms.find((r) => r.id === id))
    .filter(Boolean) as Room[]
  const story = site.content.find((c) => c.section === 'about')
  const offer = site.offers.find(o => (!o.to || o.to >= iso()) && (!o.from || o.from <= iso()))
  const [group, setGroup] = useState('all')
  const picks = features.filter(r => group === 'all' || (group === 'couple' ? r.capacity === 2 : r.capacity >= 3))
  return (
    <>
      {site.content
        .filter((c) => c.section === 'banner')
        .map((c) => (
          <div className="hotelAnnouncement" key={c.slug}>
            <strong>{t(c.en, c.bn)}</strong> {t(c.bodyEn, c.bodyBn)}
          </div>
        ))}
      <CoastalCover ui={ui} /><div className='wrap' style={{display:'flex',gap:12,flexWrap:'wrap',padding:'16px 0'}}><a className='button' href='#find-room'>{t(site.channels.online?'Book a room':'Check rooms and call to book','রুম বুক করুন')}</a><a className='outline' href={'tel:'+site.settings.phone}>{t('Call reception','রিসেপশনে কল করুন')} {site.settings.phone}</a></div>
      <div id="find-room" className="reservationBand" tabIndex={-1}><div className="wrap reservationRow">
        <SearchBar ui={ui} home />
      </div></div>
      {a.showRooms && features.length > 0 && (
        <section className="wrap section homeRooms reveal" id="featured-rooms">
          <div className="sectionHead">
            <div>
              <div className="eyebrow">{t('Stay at', 'থাকুন')} {t(site.settings.name, site.settings.nameBn)}</div>
              <h2>{t('Rooms & suites', 'রুম ও স্যুইট')}</h2>
            </div>
            {features.some(r => r.capacity === 2) && features.some(r => r.capacity >= 3) &&
              <div role="group" aria-label={t('Room size', 'রুমের ধরন')} className="roomFilters">
                {[['all', 'All', 'সব'], ['couple', 'For two', 'দুজনের জন্য'], ['family', 'Family', 'পরিবার']].map(([key,en,bn]) =>
                  <button key={key} aria-pressed={group === key} type="button" onClick={() => setGroup(key)}>{t(en, bn)}</button>)}
              </div>}
            <Link prefetch={false} className="outline" href="/rooms">
              {t('All rooms and rates', 'সব রুম ও ভাড়া')} <ArrowRight size={16} />
            </Link>
          </div>
          <div className="cardGrid roomRail" aria-live="polite" key={group}>
            {picks.map((r) => (
              <RoomCard key={r.id} room={r} ui={ui} />
            ))}
          </div>
          <p className="caption">
            {t(
              'Prices include tax and service. Photos are for reference. Ask reception for a photo of your room.',
              'ভাড়ায় কর ও সার্ভিস চার্জ অন্তর্ভুক্ত। ছবিগুলো নমুনা। নির্দিষ্ট রুমের ছবির জন্য রিসেপশনে যোগাযোগ করুন।'
            )}
          </p>
        </section>
      )}
      {story && (
        <section className="introStatement reveal" aria-labelledby="intro-statement">
          <div className="wrap">
            <div className="eyebrow">{t('The hotel', 'হোটেল')}</div>
            <h2 id="intro-statement">{t(story.bodyEn, story.bodyBn)}</h2>
            <Link prefetch={false} className="coverLink" href="/about">
              {t('More about the hotel', 'হোটেল সম্পর্কে আরও')} <ArrowUpRight size={16} />
            </Link>
          </div>
        </section>
      )}
      <section className="mosaic reveal" aria-label={t('At the hotel', 'হোটেলে')}>
        <div className="wrap mosaicGrid">
          <Link prefetch={false} href="/dining" className="mosaicTile tall">
            <img src={a.diningImage} alt="" loading="lazy" decoding="async" />
            <span><small>{t('Dining', 'খাবার')}</small>{t('Paratha breakfasts and fish lunches', 'পরোটার নাশতা আর দুপুরে মাছভাত')}</span>
          </Link>
          <Link prefetch={false} href="/experiences" className="mosaicTile">
            <img src={a.experienceImage} alt="" loading="lazy" decoding="async" />
            <span><small>{t('Experiences', 'অভিজ্ঞতা')}</small>{t('The pool, the beach path and the evening tide', 'সুইমিংপুল, সৈকতের পথ আর সন্ধ্যার জোয়ার')}</span>
          </Link>
          <Link prefetch={false} href="/gallery" className="mosaicTile note">
            <span><small>{t('Gallery', 'গ্যালারি')}</small>{t('See the lobby, rooms and the walk to the water', 'লবি, রুম আর সৈকতে যাওয়ার পথ দেখুন')}</span>
            <ArrowUpRight size={22} />
          </Link>
        </div>
      </section>
      {a.showOffers && offer && (
        <section className="offerBand reveal">
          <div className="wrap">
            <span className="offerFigure" aria-hidden="true">{offer.percent}%</span>
            <div>
              <div className="eyebrow">
                {t('Booking with us directly', 'সরাসরি বুক করলে')}
              </div>
              <h2>{t(offer.en, offer.bn)}</h2>
              <p>
                {t('Use code', 'চেকআউটে')} <strong>{offer.id}</strong>{' '}
                {t('at checkout. It comes off the room rate, not extras.', 'কোডটি দিন। ছাড় শুধু রুম ভাড়ায়, অতিরিক্ত সেবায় নয়।')}
              </p>
            </div>
            <Link prefetch={false} className="outline" href="/offers">
              {t('View offer', 'অফার দেখুন')}
            </Link>
          </div>
        </section>
      )}
      {a.showLocation && (
        <section className="wrap section split destination reveal">
          <img
            className="featureImage"
            src={a.locationImage}
            alt={t(a.locationHeading, a.locationHeadingBn)}
            loading="lazy"
            decoding="async"
          />
          <div>
            <div className="eyebrow">{t('Getting here', 'কীভাবে আসবেন')}</div>
            <h2>{t(a.locationHeading, a.locationHeadingBn)}</h2>
            <p>{t(a.locationBody, a.locationBodyBn)}</p>
            <Link prefetch={false} className="textlink" href="/contact">
              {t('Location & directions', 'ঠিকানা ও দিকনির্দেশনা')}
            </Link>
          </div>
        </section>
      )}
      <GoodToKnow ui={ui} />
    </>
  )
}
// A landing page per ad campaign: /offers/<slug>. It carries the promo code into booking.
export function CampaignPage({ ui, c }: { ui: Ui; c: Campaign }) {
  const { t, site } = ui
  useEffect(() => {
    captureAttribution(c.slug)
    if (c.promo) rememberPromo(c.promo)
  }, [c.slug, c.promo])
  const offer = site.offers.find((o) => o.id === c.promo)
  const query = c.promo ? '?promo=' + encodeURIComponent(c.promo) : ''
  return (
    <main className="campaign">
      <section className="campaignHero">
        <img src={c.image} alt="" fetchPriority="high" />
        <div className="wrap">
          <div className="eyebrow">{t(site.settings.name, site.settings.nameBn)}</div>
          <h1>{t(c.en, c.bn)}</h1>
          {(c.bodyEn || c.bodyBn) && <p>{t(c.bodyEn, c.bodyBn)}</p>}
          {offer && (
            <p className="campaignCode">
              {t('Your code', 'আপনার কোড')} <strong>{offer.id}</strong> · {offer.percent}% {t('off the room rate', 'রুম ভাড়ায় ছাড়')}
              {c.to && <> · {t('until ' + c.to, c.to + ' পর্যন্ত')}</>}
            </p>
          )}
        </div>
      </section>
      <div className="wrap campaignSearch">
        <SearchBar ui={ui} initial={c.promo ? { promo: c.promo } : undefined} />
      </div>
      <section className="wrap section">
        <div className="cardGrid">
          {site.rooms.map((r) => <RoomCard key={r.id} ui={ui} room={r} query={query} />)}
        </div>
      </section>
    </main>
  )
}
// +8801886777711 -> 01886-777711, the way the number is written locally.
const localPhone = (n: string) => n.replace(/^\+880/, '0').replace(/^(0\d{4})(\d{6})$/, '$1-$2')
// Practical details a guest asks the front desk about most, read straight from Settings.
function GoodToKnow({ ui }: { ui: Ui }) {
  const { t, site } = ui
  const s = site.settings
  const phone = localPhone(s.phone)
  return (
    <section className="goodToKnow" aria-labelledby="good-to-know">
      <div className="wrap">
        <h2 id="good-to-know">{t('Before you travel', 'রওনা দেওয়ার আগে')}</h2>
        <dl>
          <div>
            <dt>{t('Check-in', 'চেক-ইন')}</dt>
            <dd>{t('from ' + s.checkin, s.checkin + ' থেকে')}</dd>
          </div>
          <div>
            <dt>{t('Check-out', 'চেক-আউট')}</dt>
            <dd>{t('by ' + s.checkout, s.checkout + ' এর মধ্যে')}</dd>
          </div>
          <div>
            <dt>{t('Cancellation', 'বাতিল')}</dt>
            <dd>{t(`free up to ${s.cutoff} hours before`, `চেক-ইনের ${s.cutoff} ঘণ্টা আগে পর্যন্ত বিনামূল্যে`)}</dd>
          </div>
          <div>
            <dt>{t('Reservations', 'বুকিং')}</dt>
            <dd><a href={'tel:' + s.phone}>{phone}</a></dd>
          </div>
        </dl>
      </div>
    </section>
  )
}
export function Rooms({ ui, q }: { ui: Ui; q: Record<string, string> }) {
  const [found, setFound] = useState<any[] | null>(null),
    [error, setError] = useState('')
  const { t } = ui,
    filter = !!q.arrival
  useEffect(() => {
    let active = true
    if (filter)
      api('search', q)
        .then((x) => {
          if (active) setFound(x)
        })
        .catch((e) => {
          if (active) setError(readable(e))
        })
    return () => {
      active = false
    }
  }, [filter, q.arrival, q.departure, q.guests])
  const query = filter ? '?' + new URLSearchParams(q) : q.promo ? '?promo=' + encodeURIComponent(q.promo) : ''
  return (
    <main className="wrap page roomSelection">
      <div className="selectionIntro">
        <div>
          <div className="eyebrow">{t('Rooms', 'রুম')}</div>
          <h1>{t('Rooms & suites', 'রুম ও স্যুইট')}</h1>
          <p>{t(
            'Choose your dates to see available rooms and the full stay price.',
            'তারিখ বেছে নিয়ে খালি রুম ও পুরো থাকার খরচ দেখুন।'
          )}</p>
        </div>
        {ui.site.appearance.showLocation && <figure className="selectionImage">
          <img src={ui.site.appearance.locationImage} alt={t(ui.site.appearance.locationHeading, ui.site.appearance.locationHeadingBn)} decoding="async" />
          <figcaption>{t(ui.site.appearance.locationHeading, ui.site.appearance.locationHeadingBn)}</figcaption>
        </figure>}
      </div>
      <SearchBar ui={ui} initial={q} />
      {error && <p role="alert">{error}</p>}
      {filter && !found && !error && (
        <p role="status">{t('Checking rooms…', 'রুম খোঁজা হচ্ছে…')}</p>
      )}
      {found?.length === 0 && (
        <p>
          {t(
            'No rooms available for this search. Try another date or a smaller party.',
            'এই তারিখে রুম নেই। তারিখ বা অতিথির সংখ্যা বদলে দেখুন।'
          )}
        </p>
      )}
      <div className="cardGrid">
        {ui.site.rooms
          .filter((r) => !filter || found?.some((f) => f.id === r.id))
          .map((r) => {
            const f = found?.find((x) => x.id === r.id)
            return (
              <RoomCard
                ui={ui}
                key={r.id}
                room={r}
                query={query}
                amount={f?.quote.total}
                nights={f?.quote.nights}
              />
            )
          })}
      </div>
    </main>
  )
}
export function Detail({
  ui,
  r,
  q,
}: {
  ui: Ui
  r: Room
  q: Record<string, string>
}) {
  const { t } = ui,
    params = new URLSearchParams({
      arrival: q.arrival || iso(1),
      departure: q.departure || iso(2),
      guests: q.guests || '2',
      room: r.id,
      ...(q.promo ? { promo: q.promo } : {}),
    })
  useEffect(() => {
    track({ name: 'view_room', room: r.id, value: price(r, ui.site) })
  }, [r.id])
  return (
    <main className="wrap page roomDetail">
      <Link prefetch={false} className="textlink" href="/rooms">
        {t('All rooms', 'সব রুম')}
      </Link>
      <h1>{t(r.en, r.bn)}</h1>
      <div className="split alignStart">
        <div>
          <img
            className="featureImage"
            src={r.photo}
            alt={t('Illustrative room interior', 'ঘরের নমুনা ছবি')}
          />
          <p className="caption">
            {t(
              'Illustrative photograph and room specifications.',
              'ছবি ও রুমের মাপ নমুনা।'
            )}
          </p>
          <p>{t(r.bodyEn, r.bodyBn)}</p>
          <div className="metrics big">
            <span>
              <BedDouble />
              {t(r.bed, r.bedBn)}
            </span>
            <span>
              <Maximize />
              {r.size} m²
            </span>
            <span>
              <UsersRound />
              {r.capacity}
            </span>
            <span>
              <Wifi />
              Wi-Fi
            </span>
          </div>
        </div>
        <div className="panel">
          <div className="eyebrow">{t('Book direct', 'সরাসরি বুকিং')}</div>
          <h2>
            {ui.money(price(r, ui.site))}
            <small> / {t('night', 'রাত')}</small>
          </h2>
          <p>
            {t(
              'Sample starting rate, including tax and service. Final total depends on your dates.',
              'কর ও সার্ভিস চার্জসহ নমুনা দর। তারিখ অনুযায়ী মোট খরচ দেখানো হবে।'
            )}
          </p>
          <p>
            <Clock3 size={17} /> {ui.site.settings.checkin} /{' '}
            {ui.site.settings.checkout}
          </p>
          <p>
            {t('Flexible rate · Free cancellation up to', 'ফ্লেক্সিবল রেট · বিনামূল্যে বাতিল করা যায় চেক-ইনের')}{' '}
            {ui.site.settings.cutoff}{' '}
            {t('hours before check-in.', 'ঘণ্টা আগে পর্যন্ত।')}
          </p>
          <a className="button" href={ui.site.channels.online ? '/booking?' + params : '/contact'}>
            {ui.site.channels.online ? t('Choose dates & book', 'তারিখ বেছে বুক করুন') : t('Contact reception', 'রিসেপশনে যোগাযোগ')}
          </a>
        </div>
      </div>
      <Calendar ui={ui} r={r} />
    </main>
  )
}
export function Contact({ ui }: { ui: Ui }) {
  const { t, site } = ui,
    [msg, setMsg] = useState(''),
    [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = e.currentTarget
    setBusy(true)
    try {
      await api('enquiry', Object.fromEntries(new FormData(f)))
      track({ name: 'lead' })
      setMsg(
        t(
          'Your message reached reception.',
          'আপনার বার্তা রিসেপশনে পৌঁছেছে।'
        )
      )
      f.reset()
    } catch (err) {
      setMsg(readable(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="split alignStart">
      <div className="panel">
        <h2>{t('Visit or call', 'ঠিকানা ও যোগাযোগ')}</h2>
        <p>
          <MapPin /> {site.settings.address}
        </p>
        <p>
          <Phone />{' '}
          <a href={'tel:' + site.settings.phone}>{site.settings.phone}</a>
        </p>
        <p>
          <Mail />{' '}
          <a href={'mailto:' + site.settings.email}>{site.settings.email}</a>
        </p>
        {site.settings.whatsapp && (
          <p>
            <a
              className="textlink"
              href={
                'https://wa.me/' + site.settings.whatsapp.replace(/[^0-9]/g, '')
              }
            >
              WhatsApp
            </a>
          </p>
        )}
        <a
          className="textlink"
          href={
            site.settings.map ||
            'https://www.google.com/maps/search/?api=1&query=' +
              encodeURIComponent(
                site.settings.name + ' ' + site.settings.address
              )
          }
          target="_blank"
          rel="noreferrer"
        >
          {t('Open directions in Maps', 'মানচিত্রে পথ দেখুন')}
        </a>
      </div>
      <form className="form panel" onSubmit={submit}>
        <h2>{t('Send an enquiry', 'বার্তা দিন')}</h2>
        <label>
          {t('Email', 'ইমেইল')}
          <input name="email" type="email" required />
        </label>
        <label>
          {t('How can we help?', 'কী জানতে চান?')}
          <textarea name="message" required minLength={5} maxLength={1000} />
        </label>
        <button className="button" disabled={busy}>
          {t('Send to reception', 'রিসেপশনে পাঠান')}
        </button>
        <p role="status">{msg}</p>
      </form>
    </div>
  )
}
export function PublicPage({
  ui,
  section,
  slug,
}: {
  ui: Ui
  section: string
  slug?: string
}) {
  const { t, site } = ui
  const names: Record<string, [string, string]> = {
    dining: ['Dining', 'খাবার'],
    experiences: ['Experiences', 'অভিজ্ঞতা'],
    blog: ['Travel journal', 'ভ্রমণদিনলিপি'],
    about: ['About ' + site.settings.name, 'হোটেল পরিচিতি'],
    faq: ['Guest questions', 'সাধারণ প্রশ্ন'],
    gallery: ['Photo gallery', 'ফটো গ্যালারি'],
    reviews: ['Guest reviews', 'অতিথি পর্যালোচনা'],
    contact: ['Contact & directions', 'যোগাযোগ ও ঠিকানা'],
    offers: ['Offers', 'অফার'],
  }
  const title = names[section] || ['Page', 'পৃষ্ঠা'],
    rows = site.content.filter(
      (x) => x.section === section && (!slug || x.slug === slug)
    )
  return (
    <main className="wrap page">
      <div className="eyebrow">
        {t(site.settings.name, site.settings.nameBn)},{' '}
        {t(site.settings.locality, site.settings.localityBn)}
      </div>
      <h1>{slug && rows[0] ? t(rows[0].en, rows[0].bn) : t(...title)}</h1>
      {section === 'contact' ? (
        <Contact ui={ui} />
      ) : section === 'offers' ? (
        <div className="tileGrid">
          {site.offers.map((o) => (
            <div className="panel" key={o.id}>
              <div className="eyebrow">
                {t('Direct booking offer', 'সরাসরি বুকিং অফার')}
              </div>
              <h2>{t(o.en, o.bn)}</h2>
              <p>
                {o.percent}%{' '}
                {t('discount on eligible room rates', 'প্রযোজ্য রুম রেটে ছাড়')} ·{' '}
                {t('Minimum nights', 'সর্বনিম্ন রাত')} {o.minNights}
              </p>
              <p>
                {t('Promo code', 'প্রোমো কোড')} <strong>{o.id}</strong>
              </p>
              <Link prefetch={false} className="button" href={'/rooms?promo=' + encodeURIComponent(o.id)}>
                {t('Choose a room', 'রুম বাছুন')}
              </Link>
            </div>
          ))}
        </div>
      ) : section === 'gallery' ? (
        <GuestGallery ui={ui} />
      ) : section === 'reviews' ? (
        <div className="panel">
          {site.reviews.length ? (
            site.reviews.map((r, i) => (
              <p key={i}>
                {r.score}/5 · {r.author}
                <br />
                {r.message}
              </p>
            ))
          ) : (
            <p>
              {t(
                'Guest reviews appear here after checkout and staff approval.',
                'চেক-আউটের পর অনুমোদিত অতিথি পর্যালোচনা এখানে দেখা যাবে।'
              )}
            </p>
          )}
        </div>
      ) : (
        <>
          {['dining', 'experiences'].includes(section) && !slug && (
            <img
              className="wideImage"
              src={
                section === 'dining'
                  ? site.appearance.diningImage
                  : site.appearance.experienceImage
              }
              alt={t(
                section === 'dining'
                  ? 'Illustrative dining space'
                  : 'Laboni Beach',
                section === 'dining' ? 'ডাইনিংয়ের নমুনা ছবি' : 'লাবণী সৈকত'
              )}
            />
          )}
          <div className="tileGrid">
            {rows.map((r) => (
              <article className="panel" key={r.slug}>
                {!slug && (
                  <h2>
                    {['experiences', 'blog'].includes(section) ? (
                      <Link prefetch={false} href={'/' + section + '/' + r.slug}>{t(r.en, r.bn)}</Link>
                    ) : (
                      t(r.en, r.bn)
                    )}
                  </h2>
                )}
                <p>{t(r.bodyEn, r.bodyBn)}</p>
                {r.price > 0 && <strong>{ui.money(r.price)}</strong>}
              </article>
            ))}
          </div>
          {section === 'experiences' && (
            <Link prefetch={false} className="button" href="/contact">
              {t('Enquire about an experience', 'অভিজ্ঞতা সম্পর্কে জানুন')}
            </Link>
          )}
        </>
      )}
    </main>
  )
}
export function Footer({ ui }: { ui: Ui }) {
  const { t } = ui
  return (
    <footer>
      <div className="wrap footerGrid">
        <div>
          <Brand ui={ui} />
          <p>{t(ui.site.appearance.tagline, ui.site.appearance.taglineBn)}</p>
          <a href={'tel:' + ui.site.settings.phone}>{localPhone(ui.site.settings.phone)}</a>
        </div>
        <div>
          <strong>{t('Explore', 'ঘুরে দেখুন')}</strong>
          {[
            ['/rooms', 'Rooms', 'রুম'],
            ['/offers', 'Offers', 'অফার'],
            ['/gallery', 'Gallery', 'গ্যালারি'],
            ['/blog', 'Travel journal', 'ভ্রমণদিনলিপি'],
          ].map(([h, a, b]) => (
            <Link prefetch={false} href={h} key={h}>
              {t(a, b)}
            </Link>
          ))}
        </div>
        <div>
          <strong>{t('Guest services', 'অতিথি সেবা')}</strong>
          {[
            ['/account', 'My stay', 'আমার বুকিং'],
            ['/about', 'Our hotel', 'হোটেল পরিচিতি'],
            ['/reviews', 'Reviews', 'পর্যালোচনা'],
            ['/faq', 'FAQs', 'সাধারণ প্রশ্ন'],
            ...(ui.site.demo ? [['/admin', 'Staff access', 'স্টাফ প্যানেল']] : []),
          ].map(([h, a, b]) => (
            <a href={h} key={h}>{t(a, b)}</a>
          ))}
        </div>
      </div>
      <div className="wrap footnote">
        {ui.site.demo ? t(
          'This is a test copy of the website. Bookings made here are not sent to the hotel.',
          'এটি ওয়েবসাইটের পরীক্ষামূলক কপি। এখানে করা বুকিং হোটেলে যায় না।'
        ) : '© ' + t(ui.site.settings.name, ui.site.settings.nameBn)}{' '}
        <a href="/images/CREDITS.md">{t('Photo credits', 'ছবির উৎস')}</a>
      </div>
    </footer>
  )
}
