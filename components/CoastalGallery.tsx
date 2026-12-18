import { useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, ArrowUpRight, Expand, Images, MapPin, X } from 'lucide-react'
import type { Ui } from './types'

type Photograph = { src: string; caption: string; reference?: boolean }

function PhotoControls({ ui, index, count, move }: {
  ui: Ui; index: number; count: number; move: (direction: number) => void
}) {
  const number = (n: number) => n.toLocaleString(ui.lang === 'bn' ? 'bn-BD' : 'en', { minimumIntegerDigits: 2 })
  return (
    <div className="photoControls">
      <span className="photoCount">{number(index + 1)} <i>/</i> {number(count)}</span>
      {count > 1 && <>
        <button type="button" aria-label={ui.t('Previous photo', 'আগের ছবি')} onClick={() => move(-1)}><ArrowLeft size={17} /></button>
        <button type="button" aria-label={ui.t('Next photo', 'পরের ছবি')} onClick={() => move(1)}><ArrowRight size={17} /></button>
      </>}
    </div>
  )
}

export function CoastalCover({ ui }: { ui: Ui }) {
  const { settings, appearance } = ui.site
  const { t } = ui
  const [index, setIndex] = useState(0)
  const scenes: Photograph[] = [{ src: settings.hero, caption: t(appearance.heroAlt, appearance.heroAltBn) }]
  if (appearance.showLocation)
    scenes.push({ src: appearance.locationImage, caption: t(appearance.locationHeading, appearance.locationHeadingBn) })
  if (appearance.showPortrait)
    scenes.push({ src: appearance.portrait, caption: t(appearance.portraitCaption, appearance.portraitCaptionBn), reference: appearance.portrait === '/images/facade.webp' })
  const current = index % scenes.length
  const scene = scenes[current]
  const heading = t(settings.welcome, settings.welcomeBn)
  // Keep the administrator's complete bilingual headline, including custom wording.
  const signatures: Record<string, [string, string]> = {
    'A short walk from Laboni Beach.': ['A short walk from', 'Laboni Beach.'],
    'লাবণী সৈকত থেকে কয়েক পা।': ['লাবণী সৈকত', 'থেকে কয়েক পা।'],
    'Stay by the sea.': ['Stay by', 'the sea.'],
    'সাগরপাড়ে অবকাশ।': ['সাগরপাড়ে', 'অবকাশ।'],
  }
  const signature = signatures[heading] ?? null
  return (
    <section className="coastalCover" aria-labelledby="coastal-title">
      <div className="wrap coverGrid">
        <div className="coverStory">
          <div className="coverPlace"><MapPin size={14} /> {t(settings.locality, settings.localityBn)} <b aria-hidden="true">/</b> {t('Bangladesh', 'বাংলাদেশ')}</div>
          <h1 id="coastal-title">{signature ? <>{signature[0]}{' '}<em>{signature[1]}</em></> : heading}</h1>
          <p>{t(settings.intro, settings.introBn)}</p>
          <div className="coverActions">
            <a href={appearance.showRooms && appearance.featured.some(id => ui.site.rooms.some(r => r.id === id)) ? '#featured-rooms' : '/rooms'} className="viewRooms">
              {t('Explore rooms', 'রুম দেখুন')} <ArrowUpRight size={17} />
            </a>
            <Link prefetch={false} href="/gallery" className="coverLink"><Images size={17} />{t('View gallery', 'গ্যালারি দেখুন')}</Link>
          </div>
        </div>
        <figure className="coverScene">
          <div className="archFrame">
            <picture key={scene.src} className={scene.reference ? 'coverImage referenceImage' : 'coverImage'}>
              {scene.src === '/images/hero.webp' && <source media="(max-width: 700px)" srcSet="/images/hero-mobile.webp" />}
              <img src={scene.src} alt={scene.caption} fetchPriority={current === 0 ? 'high' : 'auto'} decoding={current === 0 ? 'sync' : 'async'} />
            </picture>
          </div>
          <figcaption>
            <span className="sceneCaption" aria-live="polite">{scene.caption}</span>
            <PhotoControls ui={ui} index={current} count={scenes.length} move={d => setIndex(i => (i + d + scenes.length) % scenes.length)} />
          </figcaption>
        </figure>
      </div>
    </section>
  )
}

export function GuestGallery({ ui }: { ui: Ui }) {
  const items = ui.site.appearance.gallery
  const [index, setIndex] = useState<number | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const current = index === null ? null : items[index]
  if (!items.length) return <p>{ui.t('Photos will appear here when available.', 'ছবি যুক্ত হলে এখানে দেখা যাবে।')}</p>
  const move = (d: number) => setIndex(i => ((i ?? 0) + d + items.length) % items.length)
  return <>
    <div className="guestGallery">{items.map((item, i) => (
      <figure key={item.image + i}>
        <button type="button" aria-haspopup="dialog" aria-label={ui.t(item.en, item.bn)} onClick={() => {
          setIndex(i)
          dialog.current?.showModal()
        }}>
          <img src={item.image} alt="" loading="lazy" /><span aria-hidden="true"><Expand size={17} /></span>
        </button>
        <figcaption>{ui.t(item.en, item.bn)}</figcaption>
      </figure>
    ))}</div>
    {/* Native modal contains keyboard focus and returns it to the selected photograph. */}
    <dialog ref={dialog} className="photoViewer" aria-label={ui.t('Photo gallery', 'ফটো গ্যালারি')} onClose={() => setIndex(null)}
      onKeyDown={e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          move(e.key === 'ArrowLeft' ? -1 : 1)
        }
      }}>
      <div className="viewerBar"><span>{ui.t('Photo gallery', 'ফটো গ্যালারি')}</span>
        <button type="button" aria-label={ui.t('Close gallery', 'গ্যালারি বন্ধ করুন')} onClick={() => dialog.current?.close()}><X size={20} /></button>
      </div>
      {/* Load the full-size selection only when the guest opens the viewer. */}
      {current && index !== null && <figure>
        <div className="viewerImage"><img loading="lazy" src={current.image} alt={ui.t(current.en, current.bn)} /></div>
        <figcaption><span aria-live="polite">{ui.t(current.en, current.bn)}</span><PhotoControls ui={ui} index={index} count={items.length} move={move} /></figcaption>
      </figure>}
    </dialog>
  </>
}
