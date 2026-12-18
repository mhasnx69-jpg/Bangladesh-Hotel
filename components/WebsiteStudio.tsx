import { useState } from 'react'
import { ArrowUp, ArrowDown, Plus, Trash2, Eye, Save } from 'lucide-react'
import {
  api,
  readable,
  type Appearance,
  type Site,
  type Ui,
  defaultImages,
} from './types'
import dictionary from '../content/website-copy.json'

const screens = [
  'Brand',
  'Homepage',
  'Navigation',
  'Gallery',
  'Page text',
] as const
const bilingual = ['ব্র্যান্ড', 'হোমপেজ', 'নেভিগেশন', 'গ্যালারি', 'পেজের লেখা']
const routes = [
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
]
export function WebsiteStudio({
  ui,
  site,
  desk,
  reload,
}: {
  ui: Ui
  site: Site
  desk: Record<string, any>
  reload: () => Promise<void>
}) {
  const { t } = ui,
    [v, setV] = useState<Appearance>(() => structuredClone(site.appearance)),
    [area, setArea] = useState<(typeof screens)[number]>('Brand'),
    [find, setFind] = useState(''),
    [key, setKey] = useState(''),
    [en, setEn] = useState(''),
    [bn, setBn] = useState(''),
    [msg, setMsg] = useState(''),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false)
  const photos = [
    ...new Set([
      ...defaultImages,
      '/images/lobby.webp',
      '/images/room-reference.webp',
      ...(desk.media || []).map((x: any) => '/api/media/' + x.id),
    ]),
  ]
  function set<K extends keyof Appearance>(k: K, value: Appearance[K]) {
    setV((old) => ({ ...old, [k]: value }))
    setDirty(true)
    setMsg('')
  }
  function field(k: keyof Appearance, label: string, type = 'text') {
    return (
      <label key={k}>
        {label}
        <input
          type={type}
          value={String(v[k])}
          required
          maxLength={type === 'color' ? 7 : 180}
          onChange={(e) => set(k, e.target.value)}
        />
      </label>
    )
  }
  function photo(k: keyof Appearance, label: string, optional = false) {
    return (
      <label>
        {label}
        <select value={String(v[k])} onChange={(e) => set(k, e.target.value)}>
          {optional && (
            <option value="">{t('Use default mark', 'ডিফল্ট লোগো')}</option>
          )}
          {photos.map((x) => (
            <option key={x} value={x}>
              {desk.media?.find((m: any) => '/api/media/' + m.id === x)
                ?.caption || x.split('/').pop()}
            </option>
          ))}
        </select>
      </label>
    )
  }
  function move<T>(xs: T[], i: number, delta: number) {
    const a = [...xs]
    ;[a[i], a[i + delta]] = [a[i + delta], a[i]]
    return a
  }
  function actions(
    i: number,
    length: number,
    reorder: (n: number) => void,
    remove: () => void
  ) {
    return (
      <div className="sortControls">
        <button
          type="button"
          aria-label={t('Move up', 'উপরে তুলুন')}
          disabled={!i}
          onClick={() => reorder(-1)}
        >
          <ArrowUp size={15} />
        </button>
        <button
          type="button"
          aria-label={t('Move down', 'নিচে নামান')}
          disabled={i === length - 1}
          onClick={() => reorder(1)}
        >
          <ArrowDown size={15} />
        </button>
        <button type="button" aria-label={t('Remove', 'সরান')} onClick={remove}>
          <Trash2 size={15} />
        </button>
      </div>
    )
  }
  async function publish() {
    setBusy(true)
    setMsg('')
    try {
      await api('admin', { action: 'appearance', data: v })
      await reload()
      setV((old) => ({ ...old, version: old.version + 1 }))
      setDirty(false)
      setMsg(
        t(
          'Published. The next page load uses these settings.',
          'প্রকাশিত হয়েছে। সাইট রিলোড করলে পরিবর্তন দেখা যাবে।'
        )
      )
    } catch (e) {
      setMsg(readable(e))
    } finally {
      setBusy(false)
    }
  }
  const keys = [
    ...new Set([...Object.keys(dictionary), ...Object.keys(v.copy)]),
  ].filter((k) => k.toLowerCase().includes(find.toLowerCase()))
  function choose(k: string) {
    setKey(k)
    setEn(v.copy[k]?.en || k)
    setBn(v.copy[k]?.bn || (dictionary as Record<string, string>)[k] || '')
  }
  return (
    <section className="commerce">
      <div className="areaTitle">
        <div>
          <h2>{t('Website editor', 'ওয়েবসাইট সম্পাদনা')}</h2>
          <p>
            {t(
              'Publish guest-facing content in Bangla and English.',
              'অতিথিদের জন্য বাংলা ও ইংরেজি কনটেন্ট প্রকাশ করুন।'
            )}
          </p>
        </div>
        <a className="outline" href="/" target="_blank" rel="noreferrer">
          <Eye size={16} />
          {t('View website', 'সাইট দেখুন')}
        </a>
      </div>
      <div className="studioTabs">
        {screens.map((x, i) => (
          <button
            type="button"
            className={area === x ? 'active' : ''}
            key={x}
            onClick={() => setArea(x)}
          >
            {t(x, bilingual[i])}
          </button>
        ))}
      </div>
      <div className="panel form">
        <h3>{t(area, bilingual[screens.indexOf(area)])}</h3>
        {area === 'Brand' && (
          <div className="fields editFields">
            {field('group', 'Brand line · English')}
            {field('groupBn', 'ব্র্যান্ড লাইন · বাংলা')}
            {field('tagline', 'Location line · English')}
            {field('taglineBn', 'ঠিকানার লাইন · বাংলা')}
            {field('primary', t('Brand colour', 'ব্র্যান্ডের রং'), 'color')}
            {photo('brandImage', t('Logo', 'লোগো'), true)}
          </div>
        )}
        {area === 'Homepage' && (
          <>
            <div className="fields editFields">
              {(
                [
                  ['showRooms', 'Featured rooms', 'ফিচার্ড রুম'],
                  ['showOffers', 'Offer section', 'অফার সেকশন'],
                  ['showLocation', 'Location section', 'ঠিকানা সেকশন'],
                  ['showPortrait', 'Property photo', 'হোটেলের ছবি'],
                ] as const
              ).map(([k, a, b]) => (
                <label className="option" key={k}>
                  <input
                    type="checkbox"
                    checked={v[k]}
                    onChange={(e) => set(k, e.target.checked)}
                  />
                  {t(a, b)}
                </label>
              ))}
            </div>
            <label>{t('Featured room order', 'ফিচার্ড রুমের ক্রম')}</label>
            {v.featured.map((id, i) => (
              <div className="recordLine" key={id}>
                <strong>
                  {desk.allRooms.find((x: any) => x.id === id)?.en || id}
                </strong>
                {actions(
                  i,
                  v.featured.length,
                  (n) => set('featured', move(v.featured, i, n)),
                  () =>
                    set(
                      'featured',
                      v.featured.filter((x) => x !== id)
                    )
                )}
              </div>
            ))}
            <select
              aria-label="Add featured room"
              value=""
              onChange={(e) => {
                if (e.target.value)
                  set('featured', [...v.featured, e.target.value])
              }}
            >
              <option value="">
                {t('Add featured room', 'ফিচার্ড রুম যোগ')}
              </option>
              {desk.allRooms
                .filter((r: any) => !v.featured.includes(r.id) && r.active)
                .map((r: any) => (
                  <option key={r.id} value={r.id}>
                    {r.en}
                  </option>
                ))}
            </select>
            <div className="fields editFields">
              {photo('portrait', t('Property photograph', 'হোটেলের ছবি'))}
              {field('portraitCaption', 'Photo caption · English')}
              {field('portraitCaptionBn', 'ছবির বিবরণ · বাংলা')}
              {field('heroAlt', 'Hero image description · English')}
              {field('heroAltBn', 'হিরো ছবির বিবরণ · বাংলা')}
              {photo('locationImage', t('Location photograph', 'ঠিকানার ছবি'))}
              {photo(
                'diningImage',
                t('Dining page photograph', 'খাবারের পেজের ছবি')
              )}
              {photo(
                'experienceImage',
                t('Experiences page photograph', 'অভিজ্ঞতার পেজের ছবি')
              )}
              {field('locationHeading', 'Location heading · English')}
              {field('locationHeadingBn', 'ঠিকানার শিরোনাম · বাংলা')}
              {(['locationBody', 'locationBodyBn'] as const).map((k) => (
                <label key={k}>
                  {k === 'locationBody'
                    ? 'Location description · English'
                    : 'ঠিকানার বিবরণ · বাংলা'}
                  <textarea
                    value={v[k]}
                    onChange={(e) => set(k, e.target.value)}
                    maxLength={2400}
                  />
                </label>
              ))}
            </div>
          </>
        )}
        {area === 'Navigation' && (
          <>
            {v.menu.map((m, i) => (
              <div className="studioRow" key={i}>
                <div className="fields">
                  <label>
                    Page
                    <select
                      value={m.page}
                      onChange={(e) =>
                        set(
                          'menu',
                          v.menu.map((x, j) =>
                            i === j ? { ...x, page: e.target.value } : x
                          )
                        )
                      }
                    >
                      {routes.map((r) => (
                        <option
                          key={r}
                          disabled={
                            r !== m.page && v.menu.some((x) => x.page === r)
                          }
                        >
                          {r}
                        </option>
                      ))}
                    </select>
                  </label>
                  {(['en', 'bn'] as const).map((k) => (
                    <label key={k}>
                      {k === 'en' ? 'English label' : 'বাংলা নাম'}
                      <input
                        value={m[k]}
                        onChange={(e) =>
                          set(
                            'menu',
                            v.menu.map((x, j) =>
                              i === j ? { ...x, [k]: e.target.value } : x
                            )
                          )
                        }
                      />
                    </label>
                  ))}
                </div>
                {actions(
                  i,
                  v.menu.length,
                  (n) => set('menu', move(v.menu, i, n)),
                  () =>
                    set(
                      'menu',
                      v.menu.filter((_, j) => j !== i)
                    )
                )}
              </div>
            ))}
            <button
              className="outline"
              disabled={v.menu.length >= 8}
              onClick={() => {
                const route = routes.find(
                  (r) => !v.menu.some((m) => m.page === r)
                )
                if (route)
                  set('menu', [
                    ...v.menu,
                    { page: route, en: route, bn: route },
                  ])
              }}
            >
              <Plus size={16} />
              {t('Add navigation link', 'মেনুতে লিঙ্ক যোগ')}
            </button>
          </>
        )}
        {area === 'Gallery' && (
          <>
            {v.gallery.map((g, i) => (
              <div className="galleryEditor" key={i}>
                <img src={g.image} alt={g.en} />
                <div className="fields">
                  <label>
                    Image
                    <select
                      value={g.image}
                      onChange={(e) =>
                        set(
                          'gallery',
                          v.gallery.map((x, j) =>
                            i === j ? { ...x, image: e.target.value } : x
                          )
                        )
                      }
                    >
                      {photos.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </label>
                  {(['en', 'bn'] as const).map((k) => (
                    <label key={k}>
                      {k === 'en' ? 'English caption' : 'বাংলা বিবরণ'}
                      <input
                        value={g[k]}
                        onChange={(e) =>
                          set(
                            'gallery',
                            v.gallery.map((x, j) =>
                              j === i ? { ...x, [k]: e.target.value } : x
                            )
                          )
                        }
                      />
                    </label>
                  ))}
                </div>
                {actions(
                  i,
                  v.gallery.length,
                  (n) => set('gallery', move(v.gallery, i, n)),
                  () =>
                    set(
                      'gallery',
                      v.gallery.filter((_, j) => j !== i)
                    )
                )}
              </div>
            ))}
            <button
              className="outline"
              disabled={v.gallery.length >= 50}
              onClick={() =>
                set('gallery', [
                  ...v.gallery,
                  { image: photos[0], en: '', bn: '' },
                ])
              }
            >
              <Plus size={16} />
              {t('Add photo', 'ছবি যোগ')}
            </button>
          </>
        )}
        {area === 'Page text' && (
          <>
            <label>
              {t('Find a site label', 'সাইটের লেখা খুঁজুন')}
              <input value={find} onChange={(e) => setFind(e.target.value)} />
            </label>
            <label>
              {t('Original English text', 'মূল ইংরেজি লেখা')}
              <select value={key} onChange={(e) => choose(e.target.value)}>
                <option value="">{t('Choose text', 'লেখা বাছুন')}</option>
                {keys.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            {key && (
              <>
                <label>
                  English
                  <textarea
                    value={en}
                    onChange={(e) => setEn(e.target.value)}
                  />
                </label>
                <label>
                  বাংলা
                  <textarea
                    value={bn}
                    onChange={(e) => setBn(e.target.value)}
                  />
                </label>
                <div className="actions">
                  <button
                    className="outline"
                    disabled={!en.trim() || !bn.trim()}
                    onClick={() =>
                      set('copy', { ...v.copy, [key]: { en, bn } })
                    }
                  >
                    {t('Apply text edit', 'লেখার পরিবর্তন রাখুন')}
                  </button>
                  <button
                    className="textlink"
                    onClick={() => {
                      const next = { ...v.copy }
                      delete next[key]
                      set('copy', next)
                      setEn(key)
                      setBn((dictionary as Record<string, string>)[key] || '')
                    }}
                  >
                    {t('Restore original text', 'মূল লেখা ফেরান')}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
      <div className="studioPublish">
        <span>
          {dirty
            ? t('Unpublished changes', 'পরিবর্তন প্রকাশের অপেক্ষায়')
            : t('Published version', 'প্রকাশিত সংস্করণ')}{' '}
          · {v.version}
        </span>
        <button className="button" disabled={!dirty || busy} onClick={publish}>
          <Save size={16} />
          {t('Publish website', 'সাইট প্রকাশ করুন')}
        </button>
        {dirty && (
          <button
            className="textlink"
            onClick={async () => {
              const latest = await api('catalog')
              setV(latest.appearance)
              setDirty(false)
              setMsg('')
            }}
          >
            {t('Reload published version', 'প্রকাশিত সংস্করণ ফেরান')}
          </button>
        )}
      </div>
      {msg && (
        <p className="notice" role="status">
          {msg}
        </p>
      )}
    </section>
  )
}
