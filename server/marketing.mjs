// Advertising setup: tracking IDs, campaign landing pages and on-site promotions.
// Everything lives in one settings row so no schema migration is needed.
import { z } from 'zod'
import { privileged } from './db.mjs'
import { permit, today } from './validation.mjs'

const blank = { tracking: {}, campaigns: [], promotions: [] }
const opt = (re) => z.union([z.string().trim().regex(re), z.literal('')]).default('')
const label = z.string().trim().min(1).max(160)
const body = z.string().trim().max(1200).default('')
const image = z
  .string()
  .regex(/^\/images\/[a-zA-Z0-9_-]+\.webp$|^\/api\/media\/[a-f0-9]{24}$/)
const day = z.union([z.iso.date(), z.literal('')]).default('')
// Links stay on this site; no javascript:, data: or third-party redirects.
const internalLink = z.union([
  z.string().trim().max(200).regex(/^\/(?!\/)[a-zA-Z0-9\-_/?=&.%]*$/),
  z.literal(''),
]).default('')
const windowed = (o) => !o.from || !o.to || o.from <= o.to

const tracking = z.object({
  metaPixel: opt(/^\d{6,20}$/),
  ga4: opt(/^G-[A-Z0-9]{4,16}$/),
  googleAds: opt(/^AW-\d{6,14}$/),
  googleAdsLabel: opt(/^[A-Za-z0-9_-]{1,40}$/),
})
const campaign = z
  .object({
    slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,39}$/),
    en: label,
    bn: label,
    bodyEn: body,
    bodyBn: body,
    image,
    promo: opt(/^[A-Z0-9_-]{2,24}$/),
    from: day,
    to: day,
    active: z.boolean(),
  })
  .refine(windowed, 'End date must be after the start date')
const promotion = z
  .object({
    id: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,39}$/),
    kind: z.enum(['banner', 'popup']),
    en: label,
    bn: label,
    bodyEn: body,
    bodyBn: body,
    ctaEn: z.string().trim().max(40).default(''),
    ctaBn: z.string().trim().max(40).default(''),
    link: internalLink,
    image: z.union([image, z.literal('')]).default(''),
    scope: z.enum(['all', 'home']).default('all'),
    from: day,
    to: day,
    active: z.boolean(),
  })
  .refine(windowed, 'End date must be after the start date')
const unique = (rows, key) => new Set(rows.map((r) => r[key])).size === rows.length
const schema = z.object({
  tracking,
  campaigns: z.array(campaign).max(40).refine((r) => unique(r, 'slug'), 'Each campaign needs its own web address'),
  promotions: z.array(promotion).max(30).refine((r) => unique(r, 'id'), 'Each promotion needs its own ID'),
})

export async function readMarketing(tx) {
  const row = await tx.one("select data from settings where id='marketing'")
  return { ...blank, ...(row?.data || {}) }
}

const live = (o, date) => o.active && (!o.from || o.from <= date) && (!o.to || o.to >= date)

// What guests may see: only active items inside their date window.
export async function publicMarketing(tx) {
  const m = await readMarketing(tx),
    date = today()
  return {
    tracking: m.tracking,
    campaigns: m.campaigns.filter((c) => live(c, date)),
    promotions: m.promotions.filter((p) => live(p, date)),
  }
}

export async function saveMarketing(u, d) {
  permit(u, 'owner', 'manager', 'marketing')
  const data = schema.parse(d)
  return privileged(async (tx) => {
    await tx.q(
      "insert into settings(id,data) values('marketing',$1) on conflict(id) do update set data=excluded.data",
      [data]
    )
    await tx.audit('marketing.save.' + u.id, data.campaigns.length + ' campaigns, ' + data.promotions.length + ' promotions')
    return { ok: true }
  })
}

// Aggregated only: marketing staff see campaign totals, never guest names or contacts.
export async function marketingBoard(u) {
  permit(u, 'owner', 'manager', 'marketing')
  return privileged(async (tx) => ({
    marketing: await readMarketing(tx),
    report: await tx.q(
      `select coalesce(nullif(details->'attribution'->>'campaign',''),'(none)') as campaign,
        coalesce(nullif(details->'attribution'->>'source',''),'direct') as source,
        count(*)::int as bookings,
        coalesce(sum((quote->>'total')::int),0)::int as revenue,
        coalesce(sum(departure-arrival),0)::int as nights
      from bookings where status in ('confirmed','in_house','departed') and created > now() - interval '180 days'
      group by 1,2 order by revenue desc limit 60`
    ),
  }))
}

// First-party campaign tags arrive with a booking. Anything unexpected is dropped, not stored.
export function attribution(input) {
  if (!input || typeof input !== 'object') return undefined
  const clean = (v) =>
    typeof v === 'string' && /^[\w.\- +]{1,60}$/.test(v.trim()) ? v.trim().toLowerCase() : ''
  const out = {
    source: clean(input.source),
    medium: clean(input.medium),
    campaign: clean(input.campaign),
    click: ['gclid', 'fbclid', ''].includes(input.click) ? input.click : '',
  }
  return Object.values(out).some(Boolean) ? out : undefined
}
