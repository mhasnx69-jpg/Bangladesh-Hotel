// Guest-side advertising: consent, Meta Pixel / Google tags, campaign tags and promotions.
// Third-party tags load only after the guest accepts, and never on staff or account pages.
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { Promotion, Tracking, Ui } from './types'

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
    fbq?: ((...args: unknown[]) => void) & Record<string, unknown>
    _fbq?: unknown
  }
}

const CONSENT = 'hotel_consent'
const ATTRIBUTION = 'hotel_attribution'
const PROMO = 'hotel_promo'
const THIRTY_DAYS = 30 * 86400000

const store = {
  get(key: string, session = false) {
    try { return (session ? sessionStorage : localStorage).getItem(key) } catch { return null }
  },
  set(key: string, value: string, session = false) {
    try { (session ? sessionStorage : localStorage).setItem(key, value) } catch { /* private mode */ }
  },
}

export const hasTracking = (t?: Tracking) => Boolean(t && (t.metaPixel || t.ga4 || t.googleAds))
const consented = () => store.get(CONSENT) === 'yes'

let active: Tracking | null = null
function addScript(src: string) {
  const s = document.createElement('script')
  s.async = true
  s.src = src
  document.head.appendChild(s)
}
function start(t: Tracking) {
  if (active || !hasTracking(t)) return
  active = t
  if (t.ga4 || t.googleAds) {
    window.dataLayer = window.dataLayer || []
    // gtag must queue the arguments object itself, exactly as Google's snippet does.
    window.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments)
    }
    window.gtag('js', new Date())
    if (t.ga4) window.gtag('config', t.ga4, { send_page_view: false })
    if (t.googleAds) window.gtag('config', t.googleAds)
    addScript('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(t.ga4 || t.googleAds!))
  }
  if (t.metaPixel) {
    const f = function fbq() {
      // eslint-disable-next-line prefer-rest-params
      const args = arguments
      if (f.callMethod) (f.callMethod as (...a: unknown[]) => void).apply(f, args as unknown as unknown[])
      else (f.queue as unknown[]).push(args)
    } as unknown as NonNullable<Window['fbq']>
    Object.assign(f, { push: f, loaded: true, version: '2.0', queue: [] })
    window.fbq = window._fbq = f
    addScript('https://connect.facebook.net/en_US/fbevents.js')
    f('init', t.metaPixel)
  }
}

type Event =
  | { name: 'page_view'; path: string }
  | { name: 'view_room'; room: string; value: number }
  | { name: 'begin_checkout'; room: string; value: number }
  | { name: 'purchase'; id: string; value: number }
  | { name: 'lead' }

// One call site per event; each network gets its own standard event name.
export function track(e: Event) {
  const t = active
  if (!t || !consented()) return
  const g = window.gtag, f = window.fbq
  if (e.name === 'page_view') {
    g?.('event', 'page_view', { page_path: e.path })
    f?.('track', 'PageView')
  } else if (e.name === 'view_room') {
    g?.('event', 'view_item', { currency: 'BDT', value: e.value, items: [{ item_id: e.room }] })
    f?.('track', 'ViewContent', { content_ids: [e.room], content_type: 'hotel', currency: 'BDT', value: e.value })
  } else if (e.name === 'begin_checkout') {
    g?.('event', 'begin_checkout', { currency: 'BDT', value: e.value, items: [{ item_id: e.room }] })
    f?.('track', 'InitiateCheckout', { content_ids: [e.room], currency: 'BDT', value: e.value })
  } else if (e.name === 'purchase') {
    g?.('event', 'purchase', { transaction_id: e.id, currency: 'BDT', value: e.value })
    if (t.googleAds && t.googleAdsLabel)
      g?.('event', 'conversion', { send_to: t.googleAds + '/' + t.googleAdsLabel, transaction_id: e.id, currency: 'BDT', value: e.value })
    f?.('track', 'Purchase', { currency: 'BDT', value: e.value }, { eventID: e.id })
  } else if (e.name === 'lead') {
    g?.('event', 'generate_lead')
    f?.('track', 'Lead')
  }
}

// Remember where a guest came from (utm tags or an ad click) for 30 days, on this device only.
export function captureAttribution(campaign?: string) {
  const q = new URLSearchParams(location.search)
  const click = q.has('gclid') ? 'gclid' : q.has('fbclid') ? 'fbclid' : ''
  const source = q.get('utm_source') || (click === 'gclid' ? 'google' : click === 'fbclid' ? 'facebook' : '')
  const name = q.get('utm_campaign') || campaign || ''
  if (!source && !name) return
  const clean = (v: string | null) => (v || '').replace(/[^\w.\- +]/g, '').slice(0, 60)
  store.set(ATTRIBUTION, JSON.stringify({
    source: clean(source || 'landing-page'), medium: clean(q.get('utm_medium')),
    campaign: clean(name), click, at: Date.now(),
  }))
}
export function readAttribution() {
  try {
    const a = JSON.parse(store.get(ATTRIBUTION) || 'null')
    return a && Date.now() - a.at < THIRTY_DAYS ? { source: a.source, medium: a.medium, campaign: a.campaign, click: a.click } : undefined
  } catch { return undefined }
}
export const rememberPromo = (code: string) => code && store.set(PROMO, code, true)
export const rememberedPromo = () => store.get(PROMO, true) || ''

// Mounted on every guest page. Handles consent, page views, banners and popups.
export function GuestMarketing({ ui, path, page }: { ui: Ui; path: string; page: string }) {
  const { tracking, promotions } = ui.site.marketing
  const [choice, setChoice] = useState<string | null>('pending')
  useEffect(() => {
    captureAttribution()
    setChoice(store.get(CONSENT))
  }, [])
  useEffect(() => {
    if (choice === 'yes') {
      start(tracking)
      track({ name: 'page_view', path })
    }
  }, [choice, path])
  const decide = (value: 'yes' | 'no') => {
    store.set(CONSENT, value)
    setChoice(value)
  }
  const fits = (p: Promotion) => p.scope === 'all' || page === ''
  const banner = promotions.find((p) => p.kind === 'banner' && fits(p))
  const popup = page === 'booking' ? undefined : promotions.find((p) => p.kind === 'popup' && fits(p))
  return <>
    {banner && <PromoBanner ui={ui} p={banner} />}
    {popup && <PromoPopup ui={ui} p={popup} />}
    {hasTracking(tracking) && choice === null && (
      <div className="consentBar" role="region" aria-label={ui.t('Cookie choice', 'কুকি পছন্দ')}>
        <p>{ui.t(
          'We use cookies from Google and Meta to see which ads bring guests to us. Nothing is shared unless you agree.',
          'কোন বিজ্ঞাপন দেখে অতিথিরা আসছেন তা বুঝতে আমরা Google ও Meta-র কুকি ব্যবহার করি। আপনি রাজি না হলে কিছুই শেয়ার হয় না।'
        )}</p>
        <div>
          <button className="outline" onClick={() => decide('no')}>{ui.t('No thanks', 'না, ধন্যবাদ')}</button>
          <button className="button" onClick={() => decide('yes')}>{ui.t('Accept', 'রাজি')}</button>
        </div>
      </div>
    )}
  </>
}

function Cta({ ui, p, className, onClick }: { ui: Ui; p: Promotion; className: string; onClick?: () => void }) {
  if (!p.link) return null
  return <a className={className} href={p.link} onClick={onClick}>
    {ui.t(p.ctaEn || 'See the offer', p.ctaBn || 'অফার দেখুন')}
  </a>
}

function PromoBanner({ ui, p }: { ui: Ui; p: Promotion }) {
  const key = 'hotel_banner_' + p.id
  const [hidden, setHidden] = useState(true)
  useEffect(() => setHidden(store.get(key, true) === 'closed'), [key])
  if (hidden) return null
  return <div className="promoBar">
    <div className="wrap">
      <p><strong>{ui.t(p.en, p.bn)}</strong>{(p.bodyEn || p.bodyBn) && <> {ui.t(p.bodyEn, p.bodyBn)}</>}</p>
      <Cta ui={ui} p={p} className="promoBarLink" />
      <button type="button" aria-label={ui.t('Close announcement', 'ঘোষণা বন্ধ করুন')} onClick={() => {
        store.set(key, 'closed', true)
        setHidden(true)
      }}><X size={16} /></button>
    </div>
  </div>
}

// Opens once per visit, a few seconds in, and never during checkout.
function PromoPopup({ ui, p }: { ui: Ui; p: Promotion }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const key = 'hotel_popup_' + p.id
  useEffect(() => {
    if (store.get(key, true)) return
    const timer = setTimeout(() => {
      // Wait for the cookie choice first: one question at a time.
      if (!dialog.current?.open && !document.querySelector('dialog[open]') && !document.querySelector('.consentBar')) {
        store.set(key, 'seen', true)
        dialog.current?.showModal()
      }
    }, 5000)
    return () => clearTimeout(timer)
  }, [key])
  const close = () => dialog.current?.close()
  return <dialog ref={dialog} className="promoPopup" aria-labelledby={'promo-' + p.id}
    onClick={(e) => { if (e.target === dialog.current) close() }}>
    {p.image && <img src={p.image} alt="" loading="lazy" decoding="async" />}
    <div className="promoPopupBody">
      <button type="button" className="promoClose" aria-label={ui.t('Close', 'বন্ধ করুন')} onClick={close}><X size={18} /></button>
      <h2 id={'promo-' + p.id}>{ui.t(p.en, p.bn)}</h2>
      {(p.bodyEn || p.bodyBn) && <p>{ui.t(p.bodyEn, p.bodyBn)}</p>}
      <div className="actions">
        <Cta ui={ui} p={p} className="button" onClick={close} />
        <button type="button" className="outline" onClick={close}>{ui.t('Maybe later', 'পরে দেখব')}</button>
      </div>
    </div>
  </dialog>
}
