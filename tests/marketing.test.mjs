import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { admin } from '../server/admin.mjs'
import { catalog } from '../server/service.mjs'
import { hold } from '../server/booking.mjs'
import { attribution } from '../server/marketing.mjs'
import { privileged } from '../server/db.mjs'
import { today, addDays } from '../server/validation.mjs'

const owner = { role: 'owner', id: 'test-owner' },
  marketer = { role: 'marketing', id: 'ads-team' },
  reception = { role: 'reception', id: 'front-desk' },
  visitor = { role: 'visitor', id: 'visitor-ads' }
const base = {
  tracking: { metaPixel: '123456789012345', ga4: 'G-ABC123XYZ', googleAds: '', googleAdsLabel: '' },
  campaigns: [{
    slug: 'eid-break', en: 'Eid by the sea', bn: 'সমুদ্রের পাশে ঈদ', bodyEn: '', bodyBn: '',
    image: '/images/hero.webp', promo: 'COAST10', from: '', to: '', active: true,
  }, {
    slug: 'draft-one', en: 'Draft', bn: 'খসড়া', bodyEn: '', bodyBn: '',
    image: '/images/hero.webp', promo: '', from: '', to: '', active: false,
  }],
  promotions: [{
    id: 'old-banner', kind: 'banner', en: 'Expired', bn: 'মেয়াদোত্তীর্ণ', bodyEn: '', bodyBn: '', ctaEn: '', ctaBn: '',
    link: '/offers', image: '', scope: 'all', from: '2020-01-01', to: '2020-01-31', active: true,
  }],
}
let dir
before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'kollol-marketing-'))
  process.env.HOTEL_DATA_DIR = dir
  process.env.HOTEL_MODE = 'local'
})
after(async () => {
  await globalThis[Symbol.for('kollol.closeDatabase')]?.()
  if (dir && path.basename(dir).startsWith('kollol-marketing-')) await rm(dir, { recursive: true, force: true })
})

test('marketing staff save campaigns; guests see only live items', async () => {
  await assert.rejects(admin(reception, { action: 'marketing', data: base }), /Access denied/)
  await admin(marketer, { action: 'marketing', data: base })
  const site = await catalog()
  assert.deepEqual(site.marketing.campaigns.map((c) => c.slug), ['eid-break'])
  assert.equal(site.marketing.promotions.length, 0, 'expired banner stays hidden')
  assert.equal(site.marketing.tracking.metaPixel, '123456789012345')
  const board = await admin(marketer, { action: 'marketingBoard' })
  assert.equal(board.marketing.campaigns.length, 2)
  await assert.rejects(admin(reception, { action: 'marketingBoard' }), /Access denied/)
})

test('unsafe links, tag IDs and duplicate addresses are refused', async () => {
  const bad = (patch) => admin(owner, { action: 'marketing', data: { ...base, ...patch } })
  const promo = base.promotions[0]
  for (const link of ['javascript:alert(1)', '//evil.example', 'https://evil.example', '/"><script>'])
    await assert.rejects(bad({ promotions: [{ ...promo, link }] }), undefined, link)
  await assert.rejects(bad({ tracking: { ...base.tracking, metaPixel: '123"onload' } }))
  await assert.rejects(bad({ tracking: { ...base.tracking, ga4: 'UA-1234' } }))
  await assert.rejects(bad({ campaigns: [base.campaigns[0], base.campaigns[0]] }))
  await assert.rejects(bad({ campaigns: [{ ...base.campaigns[0], image: 'https://evil.example/x.webp' }] }))
  await assert.rejects(bad({ campaigns: [{ ...base.campaigns[0], from: '2030-02-01', to: '2030-01-01' }] }))
})

test('booking keeps clean campaign tags and drops anything else', async () => {
  assert.equal(attribution({ source: '<img>', campaign: 'x'.repeat(80) }), undefined)
  assert.deepEqual(attribution({ source: 'Facebook', medium: 'paid-social', campaign: 'eid-break', click: 'evil' }),
    { source: 'facebook', medium: 'paid-social', campaign: 'eid-break', click: '' })
  const arrival = addDays(today(), 5)
  const h = await hold(visitor, {
    name: 'Ad guest', email: 'ads@example.test', phone: '01000000000', room: 'executive-couple', guests: 2,
    arrival, departure: addDays(arrival, 2), attribution: { source: 'google', medium: 'cpc', campaign: 'eid-break', click: 'gclid' },
  })
  const row = await privileged((tx) => tx.one('select details from bookings where id=$1', [h.id]))
  assert.deepEqual(row.details.attribution, { source: 'google', medium: 'cpc', campaign: 'eid-break', click: 'gclid' })
})
