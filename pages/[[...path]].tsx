import Head from 'next/head'
import type { GetServerSideProps } from 'next'
import { useEffect, useState } from 'react'
import {
  Header,
  Footer,
  Home,
  Rooms,
  Detail,
  PublicPage,
  CampaignPage,
} from '../components/Property'
import { GuestMarketing, hasTracking } from '../components/Ads'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { displayRates, type Lang, type Site, type Ui } from '../components/types'
import { catalog } from '../server/service.mjs'
import { checkHost } from '../server/http.mjs'
// Staff operations and payment screens load only on the routes that use them.
const Booking = dynamic(() => import('../components/Booking').then(m => m.Booking))
const Admin = dynamic(() => import('../components/Admin').then(m => m.Admin))
const Account = dynamic(() => import('../components/Account').then(m => m.Account))

type Props = {
  site: Site
  parts: string[]
  query: Record<string, string>
  initialLang: Lang
  initialCurrency: string
}
export const getServerSideProps: GetServerSideProps<Props> = async ({
  req,
  res,
  params,
  query,
}) => {
  // The local demo never trusts an arbitrary Host header. Private account data loads only via the session API.
  try {
    checkHost(req)
  } catch {
    return { notFound: true }
  }
  res.setHeader('Cache-Control', 'private, no-store')
  const parts = (params?.path || []) as string[],
    [page, slug] = parts
  if (
    parts.length > 2 ||
    (page &&
      ![
        'rooms',
        'offers',
        'gallery',
        'experiences',
        'blog',
        'about',
        'faq',
        'reviews',
        'contact',
        'dining',
        'booking',
        'admin',
        'account',
      ].includes(page))
  )
    return { notFound: true }
  const site = (await catalog()) as Site
  if (
    slug &&
    !(page === 'rooms'
      ? site.rooms.some((r) => r.id === slug)
      : page === 'offers'
      ? site.marketing.campaigns.some((c) => c.slug === slug)
      : ['blog', 'experiences'].includes(page) &&
        site.content.some((c) => c.section === page && c.slug === slug))
  )
    return { notFound: true }
  // _document reads this to allow the ad networks in the CSP, on guest pages only.
  if (hasTracking(site.marketing.tracking) && !['admin', 'account', 'booking'].includes(page))
    (res as unknown as { hotelTracking?: boolean }).hotelTracking = true
  const clean: Record<string, string> = {}
  for (const k of ['arrival', 'departure', 'guests', 'room', 'promo'])
    if (typeof query[k] === 'string') clean[k] = String(query[k]).slice(0, 80)
  // Keep malformed or impossible date strings out of the native pickers and calendar math.
  for (const key of ['arrival', 'departure']) {
    const date = clean[key]
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date))
      delete clean[key]
  }
  if (clean.guests && !/^([1-9]|1[0-2])$/.test(clean.guests)) delete clean.guests
  return {
    props: {
      site,
      parts,
      query: clean,
      initialLang: req.cookies.hotel_lang === 'bn' ? 'bn' : 'en',
      initialCurrency: Object.hasOwn(displayRates(site.settings), req.cookies.hotel_currency || '')
        ? req.cookies.hotel_currency! : 'BDT',
    },
  }
}
export default function Property({
  site,
  parts,
  query,
  initialLang,
  initialCurrency,
}: Props) {
  const [lang, setLang] = useState<Lang>(initialLang),
    [currency, setCurrency] = useState(initialCurrency)
  const [page = '', slug] = parts,
    t = (a: string, b: string) =>
      site.appearance.copy[a]?.[lang] ?? (lang === 'bn' ? b : a)
  const rates = displayRates(site.settings)
  const currentCurrency = Object.hasOwn(rates, currency) ? currency : 'BDT'
  const ui: Ui = {
    site,
    lang,
    currency: currentCurrency,
    t,
    money: (v) =>
      (currentCurrency === 'BDT' ? '' : '≈ ') + new Intl.NumberFormat(lang === 'bn' ? 'bn-BD' : 'en-BD', {
        style: 'currency',
        currency: currentCurrency,
        currencyDisplay: 'narrowSymbol',
        maximumFractionDigits: currentCurrency === 'BDT' ? 0 : 2,
        minimumFractionDigits: 0,
      }).format(v / rates[currentCurrency]),
  }
  const pref = (k: string, v: string) => {
    document.cookie =
      'hotel_' +
      k +
      '=' +
      encodeURIComponent(v) +
      '; Path=/; Max-Age=31536000; SameSite=Lax' + (site.demo ? '' : '; Secure')
    if (k === 'lang') {
      setLang(v as Lang)
      document.documentElement.lang = v
    } else setCurrency(v)
  }
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production')
      navigator.serviceWorker.register('/sw.js').catch(() => {})
  }, [])
  // Sections below the fold fade in once. Skipped entirely for reduced-motion users.
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return
    const items = [...document.querySelectorAll<HTMLElement>('.reveal:not(.inView)')]
      .filter((el) => el.getBoundingClientRect().top > innerHeight)
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) {
        e.target.classList.add('inView')
        seen.unobserve(e.target)
      }
    }, { rootMargin: '0px 0px -8% 0px' })
    for (const el of items) {
      el.classList.add('revealWait')
      seen.observe(el)
    }
    return () => seen.disconnect()
  }, [page, slug])
  // On the homepage the cover already has a date search, so the phone booking bar waits until it scrolls away.
  const [pastCover, setPastCover] = useState(false)
  useEffect(() => {
    if (page) return
    const update = () => setPastCover((document.getElementById('find-room')?.getBoundingClientRect().bottom ?? 0) < 70)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [page])
  const room = site.rooms.find((r) => r.id === slug)
  const campaign = page === 'offers' && slug ? site.marketing.campaigns.find((c) => c.slug === slug) : undefined
  const guest = !['admin', 'account'].includes(page)
  const title =
    (page
      ? (room ? t(room.en, room.bn) : campaign ? t(campaign.en, campaign.bn) : page[0].toUpperCase() + page.slice(1)) +
        ' · '
      : '') +
    site.settings.name +
    ' · ' +
    t(site.appearance.group, site.appearance.groupBn) +
    ' · ' +
    t(site.settings.locality, site.settings.localityBn)
  return (
    <>
      <Head>
        <title>{title}</title>
        <meta
          name="description"
          content={t(site.settings.intro, site.settings.introBn)}
        />
        <meta name="robots" content="noindex,nofollow" />
        <meta name="theme-color" content="#073f47" />
        <link rel="icon" href="/icon-192.png" />
        <link rel="apple-touch-icon" href="/icon-192.png" />
        <link rel="manifest" href="/manifest.webmanifest" />
        {!page && site.settings.hero === '/images/hero.webp' && (
          <>
            <link rel="preload" as="image" href="/images/hero-mobile.webp" media="(max-width: 700px)" fetchPriority="high" />
            <link rel="preload" as="image" href="/images/hero.webp" media="(min-width: 701px)" fetchPriority="high" />
          </>
        )}
      </Head>
      <a className="skip" href="#content">
        {t('Skip to content', 'মূল অংশে যান')}
      </a>
      <div className={page === 'admin' ? 'staffSite' : 'guestSite'} data-route={page || 'home'} style={{ '--deep': site.appearance.primary } as React.CSSProperties}>
        {guest && page !== 'booking' && <GuestMarketing ui={ui} page={page} path={'/' + parts.join('/')} />}
        {page !== 'admin' && <Header key={page} ui={ui} path={'/' + page} pref={pref} />}
        <div id="content" key={JSON.stringify([parts,query])}>
          {!page ? (
            <main>
              <Home ui={ui} />
            </main>
          ) : page === 'rooms' ? (
            room ? (
              <Detail ui={ui} r={room} q={query} />
            ) : (
              <Rooms ui={ui} q={query} />
            )
          ) : page === 'booking' ? (
            <Booking ui={ui} q={query} />
          ) : page === 'admin' ? (
            <Admin ui={ui} pref={pref} />
          ) : page === 'account' ? (
            <Account ui={ui} />
          ) : campaign ? (
            <CampaignPage ui={ui} c={campaign} />
          ) : (
            <PublicPage ui={ui} section={page} slug={slug} />
          )}
        </div>
        {page !== 'admin' && <Footer ui={ui} />}
        {guest && page !== 'booking' && ui.site.channels.online && (
          <div className="mobileBook" hidden={!page && !pastCover}>
            <a href={'tel:' + site.settings.phone} className="outline">{t('Call', 'ফোন')}</a>
            <Link prefetch={false} className="button" href={!page ? '#find-room' : '/rooms' + (query.promo ? '?promo=' + encodeURIComponent(query.promo) : '')}>{t('Book a stay', 'বুক করুন')}</Link>
          </div>
        )}
      </div>
    </>
  )
}
