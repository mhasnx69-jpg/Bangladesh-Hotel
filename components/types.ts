export type Lang = 'en' | 'bn'
export type Room = {
  id: string
  en: string
  bn: string
  bodyEn: string
  bodyBn: string
  photo: string
  size: number
  capacity: number
  units: number
  base: number
  weekend: number
  floor: number
  ceiling: number
  bed: string
  bedBn: string
  active: boolean
  seasonRate: number
  seasonFrom: string
  seasonTo: string;amenities?:string[];amenitiesBn?:string[]
}
export type Article = {
  slug: string
  section: string
  en: string
  bn: string
  bodyEn: string
  bodyBn: string
  price: number
}
export type Offer = {
  id: string
  en: string
  bn: string
  percent: number
  minNights: number
  from: string
  to: string
  active: boolean
}
export type Appearance = Omit<
  typeof import('../content/appearance.json'),
  'copy'
> & { copy: Record<string, { en: string; bn: string }> }
export type Tracking = { metaPixel?: string; ga4?: string; googleAds?: string; googleAdsLabel?: string }
export type Campaign = {
  slug: string; en: string; bn: string; bodyEn: string; bodyBn: string
  image: string; promo: string; from: string; to: string; active: boolean
}
export type Promotion = {
  id: string; kind: 'banner' | 'popup'; en: string; bn: string; bodyEn: string; bodyBn: string
  ctaEn: string; ctaBn: string; link: string; image: string; scope: 'all' | 'home'
  from: string; to: string; active: boolean
}
export type Marketing = { tracking: Tracking; campaigns: Campaign[]; promotions: Promotion[] }
export type Site = {
  marketing: Marketing
  appearance: Appearance
  settings: Record<string, any>
  rooms: Room[]
  offers: Offer[]
  content: Article[]
  reviews: { author: string; score: number; message: string }[]
  channels: { online: boolean; desk: boolean; dining: boolean }
  demo: boolean
  gateway: boolean
}
export type Ui = {
  site: Site
  lang: Lang
  currency: string
  t: (en: string, bn: string) => string
  money: (v: number) => string
}
export async function api(op: string, p: Record<string, unknown> = {}) {
  const r = await fetch('/api/hotel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...p, op }),
  })
  const body = await r.json().catch(() => ({ error: 'Service unavailable' }))
  if (!r.ok) throw Object.assign(Error(body.error || 'Please try again'), { reason: body.reason })
  if (window.location.pathname === '/admin' && !['calendar', 'catalog', 'search'].includes(op))
    window.dispatchEvent(new Event('hotel:activity'))
  return body
}
export function iso(offset = 0) {
  return new Date(Date.now() + 6 * 3600000 + offset * 86400000)
    .toISOString()
    .slice(0, 10)
}
export function displayRates(settings: Site['settings']): Record<string, number> {
  const rates: Record<string, number> = { BDT: 1 }
  for (const code of ['USD', 'EUR', 'GBP']) {
    const rate = settings[code.toLowerCase()]
    if (Number.isFinite(rate) && rate > 0) rates[code] = rate
  }
  return rates
}
export function price(room: Room, s: Site) {
  const rate = room.base,
    service = Math.round((rate * s.settings.service) / 100)
  return rate + service + Math.round(((rate + service) * s.settings.tax) / 100)
}
export function readable(error: unknown) {
  return error instanceof Error ? error.message : 'Please try again'
}
export const defaultImages = [
  '/images/hero.webp',
  '/images/facade.webp',
  '/images/experience.webp',
  '/images/room-garden.webp',
  '/images/room-deluxe.webp',
  '/images/room-suite.webp',
  '/images/dining.webp',
]
