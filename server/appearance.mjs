import defaults from '../content/appearance.json' with { type: 'json' }
import { z } from 'zod'
import { withIdentity } from './db.mjs'
import { permit, insist } from './validation.mjs'
const img = z
  .string()
  .regex(/^\/images\/[a-zA-Z0-9_-]+\.webp$|^\/api\/media\/[a-f0-9]{24}$/)
const label = z.string().trim().min(1).max(180),
  body = z.string().trim().min(1).max(2400)
const page = z.enum([
  'rooms',
  'dining',
  'experiences',
  'offers',
  'contact',
  'gallery',
  'reviews',
  'blog',
  'about',
  'faq',
  'account',
])
const schema = z.object({
  group: label,
  groupBn: label,
  tagline: label,
  taglineBn: label,
  brandImage: z.union([img, z.literal('')]),
  primary: z.string().regex(/^#[0-9a-f]{6}$/i),
  heroAlt: label,
  heroAltBn: label,
  portrait: img,
  portraitCaption: label,
  portraitCaptionBn: label,
  locationImage: img,
  diningImage: img,
  experienceImage: img,
  locationHeading: label,
  locationHeadingBn: label,
  locationBody: body,
  locationBodyBn: body,
  showRooms: z.boolean(),
  showOffers: z.boolean(),
  showLocation: z.boolean(),
  showPortrait: z.boolean(),
  featured: z.array(z.string().max(80)).max(12),
  menu: z.array(z.object({ page, en: label, bn: label })).max(8),
  gallery: z.array(z.object({ image: img, en: label, bn: label })).max(50),
  copy: z.record(z.string().min(1).max(400), z.object({ en: body, bn: body })),
  version: z.number().int().positive(),
})
export async function appearance(tx) {
  return {
    ...defaults,
    ...(await tx.one("select data from settings where id='appearance'"))?.data,
  }
}
export async function saveAppearance(user, input) {
  permit(user, 'owner', 'manager')
  const next = schema.parse(input)
  insist(
    new Set(next.menu.map((x) => x.page)).size === next.menu.length,
    'Use each navigation page only once'
  )
  insist(
    new Set(next.featured).size === next.featured.length,
    'Choose each featured room once'
  )
  insist(
    Object.keys(next.copy).length <= 400 &&
      !Object.keys(next.copy).some((k) =>
        ['__proto__', 'constructor', 'prototype'].includes(k)
      ),
    'Invalid page text dictionary'
  )
  return withIdentity(user, async (tx) => {
    await tx.q(
      "insert into settings values('appearance',$1) on conflict do nothing",
      [defaults]
    )
    const old = await tx.one(
      "select data from settings where id='appearance' for update"
    )
    insist(
      old.data.version === next.version,
      'Website changed in another session. Refresh before saving.',
      409
    )
    next.version++
    await tx.q("update settings set data=$1 where id='appearance'", [next])
    await tx.audit('website.publish', 'appearance')
    return { ok: true }
  })
}
