// Staff screen for running ads: tracking IDs, campaign landing pages, banners/popups and results.
import { useEffect, useState } from 'react'
import { Copy, Megaphone, Plus, Trash2 } from 'lucide-react'
import { api, readable, type Campaign, type Marketing, type Promotion, type Ui } from './types'

type Row = Record<string, any>
const blankCampaign = (): Campaign => ({
  slug: 'new-campaign', en: 'New campaign', bn: 'নতুন ক্যাম্পেইন', bodyEn: '', bodyBn: '',
  image: '/images/hero.webp', promo: '', from: '', to: '', active: false,
})
const blankPromotion = (kind: 'banner' | 'popup'): Promotion => ({
  id: kind + '-' + Math.random().toString(36).slice(2, 7), kind,
  en: kind === 'banner' ? 'Book direct and save' : 'A weekend by the sea',
  bn: kind === 'banner' ? 'সরাসরি বুক করে সাশ্রয় করুন' : 'সমুদ্রের পাশে একটা সপ্তাহান্ত',
  bodyEn: '', bodyBn: '', ctaEn: '', ctaBn: '', link: '/offers', image: '', scope: 'all', from: '', to: '', active: false,
})

function Text({ label, value, set, long, hint, ...rest }: {
  label: string; value: string; set: (v: string) => void; long?: boolean; hint?: string
} & Record<string, unknown>) {
  return <label className="mField">
    <span>{label}</span>
    {long ? <textarea value={value} onChange={(e) => set(e.target.value)} {...rest} />
      : <input value={value} onChange={(e) => set(e.target.value)} {...rest} />}
    {hint && <small>{hint}</small>}
  </label>
}

export function MarketingStudio({ ui, images, offers }: { ui: Ui; images: string[]; offers: Row[] }) {
  const { t } = ui
  const [data, setData] = useState<Marketing | null>(null)
  const [report, setReport] = useState<Row[]>([])
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [utm, setUtm] = useState({ campaign: '', source: 'facebook', medium: 'paid-social' })
  const load = () => api('admin', { action: 'marketingBoard' })
    .then((r) => { setData(r.marketing); setReport(r.report) })
    .catch((e) => setMsg(readable(e)))
  useEffect(() => { load() }, [])
  if (!data) return <p role="status">{msg || t('Loading…', 'লোড হচ্ছে…')}</p>

  const patch = (next: Partial<Marketing>) => setData({ ...data, ...next })
  const editCampaign = (i: number, v: Partial<Campaign>) =>
    patch({ campaigns: data.campaigns.map((c, j) => (j === i ? { ...c, ...v } : c)) })
  const editPromo = (i: number, v: Partial<Promotion>) =>
    patch({ promotions: data.promotions.map((p, j) => (j === i ? { ...p, ...v } : p)) })
  async function save() {
    setBusy(true)
    setMsg('')
    try {
      await api('admin', { action: 'marketing', data })
      setMsg(t('Saved. Changes are live on the website.', 'সংরক্ষিত। ওয়েবসাইটে পরিবর্তন চালু হয়েছে।'))
      await load()
    } catch (e) {
      setMsg(readable(e))
    } finally {
      setBusy(false)
    }
  }
  const origin = typeof location === 'undefined' ? '' : location.origin
  const chosen = data.campaigns.find((c) => c.slug === utm.campaign)
  const link = chosen
    ? origin + '/offers/' + chosen.slug + '?' + new URLSearchParams({ utm_source: utm.source, utm_medium: utm.medium, utm_campaign: chosen.slug })
    : ''
  const totals = report.reduce((n, r) => ({ bookings: n.bookings + r.bookings, revenue: n.revenue + r.revenue }), { bookings: 0, revenue: 0 })
  const dates = (o: { from: string; to: string }, set: (v: { from?: string; to?: string }) => void) => <>
    <label className="mField"><span>{t('Starts', 'শুরু')}</span><input type="date" value={o.from} onChange={(e) => set({ from: e.target.value })} /></label>
    <label className="mField"><span>{t('Ends', 'শেষ')}</span><input type="date" value={o.to} onChange={(e) => set({ to: e.target.value })} /></label>
  </>

  return (
    <div className="marketing">
      <p className="marketingLead"><Megaphone size={18} />{t(
        'Build campaign pages and publish offers for guests. Changes go live when you save.',
        'অতিথিদের জন্য ক্যাম্পেইন পেজ বানান এবং অফার প্রকাশ করুন। সেভ করলে পরিবর্তন দেখা যাবে।'
      )}</p>

      <section className="opsCard">
        <div className="opsCardHeading"><h2>{t('Results, last 180 days', 'ফলাফল, গত ১৮০ দিন')}</h2></div>
        <div className="chartStats">
          <div><span>{t('Confirmed bookings', 'নিশ্চিত বুকিং')}</span><strong>{totals.bookings}</strong></div>
          <div><span>{t('Room revenue', 'রুম আয়')}</span><strong>{ui.money(totals.revenue)}</strong></div>
        </div>
        {report.length ? (
          <div className="tableScroll"><table>
            <thead><tr><th>{t('Campaign', 'ক্যাম্পেইন')}</th><th>{t('Source', 'উৎস')}</th><th>{t('Bookings', 'বুকিং')}</th><th>{t('Nights', 'রাত')}</th><th>{t('Revenue', 'আয়')}</th></tr></thead>
            <tbody>{report.map((r) => (
              <tr key={r.campaign + r.source}><td>{r.campaign}</td><td>{r.source}</td><td>{r.bookings}</td><td>{r.nights}</td><td>{ui.money(r.revenue)}</td></tr>
            ))}</tbody>
          </table></div>
        ) : <p className="caption">{t('Bookings will appear here once guests book.', 'অতিথিরা বুক করলে এখানে দেখা যাবে।')}</p>}
      </section>

      {!ui.site.demo ? <p className="notice">{t(
        'External tracking scripts are disabled on the hosted site. Campaign links and booking reports still work.',
        'হোস্টেড সাইটে বাইরের ট্র্যাকিং স্ক্রিপ্ট বন্ধ। ক্যাম্পেইন লিংক ও বুকিং রিপোর্ট ব্যবহার করতে পারবেন।'
      )}</p> : <section className="opsCard">
        <div className="opsCardHeading"><h2>{t('Ad tracking', 'বিজ্ঞাপন ট্র্যাকিং')}</h2></div>
        <p className="caption">{t(
          'Paste the IDs from Meta Events Manager and Google. Tags load only after a guest accepts cookies, and never on staff or account pages.',
          'Meta Events Manager ও Google থেকে ID বসান। অতিথি কুকিতে রাজি হলে তবেই ট্যাগ চালু হয়; স্টাফ বা অ্যাকাউন্ট পেজে কখনো নয়।'
        )}</p>
        <div className="mGrid">
          <Text label="Meta Pixel ID" value={data.tracking.metaPixel || ''} placeholder="123456789012345" inputMode="numeric"
            set={(v) => patch({ tracking: { ...data.tracking, metaPixel: v.trim() } })} />
          <Text label="Google Analytics 4" value={data.tracking.ga4 || ''} placeholder="G-XXXXXXXXXX"
            set={(v) => patch({ tracking: { ...data.tracking, ga4: v.trim().toUpperCase() } })} />
          <Text label="Google Ads" value={data.tracking.googleAds || ''} placeholder="AW-123456789"
            set={(v) => patch({ tracking: { ...data.tracking, googleAds: v.trim().toUpperCase() } })} />
          <Text label={t('Google Ads conversion label', 'Google Ads কনভার্শন লেবেল')} value={data.tracking.googleAdsLabel || ''}
            hint={t('Counts each paid booking as a conversion.', 'প্রতিটি পেইড বুকিং কনভার্শন হিসেবে গোনা হবে।')}
            set={(v) => patch({ tracking: { ...data.tracking, googleAdsLabel: v.trim() } })} />
        </div>
      </section>}

      <section className="opsCard">
        <div className="opsCardHeading">
          <h2>{t('Campaign landing pages', 'ক্যাম্পেইন ল্যান্ডিং পেজ')}</h2>
          <button className="outline compact" onClick={() => patch({ campaigns: [...data.campaigns, blankCampaign()] })}><Plus size={15} />{t('Add', 'যোগ করুন')}</button>
        </div>
        {data.campaigns.map((c, i) => (
          <fieldset key={i} className="mItem">
            <legend>{c.en} <span className={'pill ' + (c.active ? 'confirmed' : 'cancelled')}>{c.active ? t('Live', 'চালু') : t('Draft', 'খসড়া')}</span></legend>
            <div className="mGrid">
              <Text label={t('Web address', 'ওয়েব ঠিকানা')} value={c.slug} hint={'/offers/' + c.slug}
                set={(v) => editCampaign(i, { slug: v.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} />
              <label className="mField"><span>{t('Promo code', 'প্রোমো কোড')}</span>
                <select value={c.promo} onChange={(e) => editCampaign(i, { promo: e.target.value })}>
                  <option value="">{t('None', 'নেই')}</option>
                  {offers.map((o) => <option key={o.id} value={o.id}>{o.id} · {o.percent}%</option>)}
                </select>
              </label>
              <Text label={t('Headline (English)', 'শিরোনাম (ইংরেজি)')} value={c.en} set={(v) => editCampaign(i, { en: v })} maxLength={160} />
              <Text label="শিরোনাম (বাংলা)" value={c.bn} set={(v) => editCampaign(i, { bn: v })} maxLength={160} />
              <Text long label={t('Text (English)', 'লেখা (ইংরেজি)')} value={c.bodyEn} set={(v) => editCampaign(i, { bodyEn: v })} maxLength={1200} />
              <Text long label="লেখা (বাংলা)" value={c.bodyBn} set={(v) => editCampaign(i, { bodyBn: v })} maxLength={1200} />
              <label className="mField"><span>{t('Photo', 'ছবি')}</span>
                <select value={c.image} onChange={(e) => editCampaign(i, { image: e.target.value })}>
                  {images.map((x) => <option key={x}>{x}</option>)}
                </select>
              </label>
              {dates(c, (v) => editCampaign(i, v))}
              <label className="mCheck"><input type="checkbox" checked={c.active} onChange={(e) => editCampaign(i, { active: e.target.checked })} />{t('Live on the website', 'ওয়েবসাইটে চালু')}</label>
            </div>
            <div className="actions">
              <a className="textlink" href={'/offers/' + c.slug} target="_blank" rel="noreferrer">{t('Preview after saving', 'সংরক্ষণের পর দেখুন')}</a>
              <button className="outline compact danger" onClick={() => patch({ campaigns: data.campaigns.filter((_, j) => j !== i) })}><Trash2 size={15} />{t('Remove', 'মুছুন')}</button>
            </div>
          </fieldset>
        ))}
        {data.campaigns.length > 0 && (
          <div className="utmBuilder">
            <h3>{t('Link for your ad', 'বিজ্ঞাপনের লিংক')}</h3>
            <div className="mGrid">
              <label className="mField"><span>{t('Campaign', 'ক্যাম্পেইন')}</span>
                <select value={utm.campaign} onChange={(e) => setUtm({ ...utm, campaign: e.target.value })}>
                  <option value="">—</option>
                  {data.campaigns.map((c) => <option key={c.slug} value={c.slug}>{c.en}</option>)}
                </select>
              </label>
              <label className="mField"><span>{t('Where the ad runs', 'বিজ্ঞাপন কোথায়')}</span>
                <select value={utm.source + '|' + utm.medium} onChange={(e) => { const [source, medium] = e.target.value.split('|'); setUtm({ ...utm, source, medium }) }}>
                  <option value="facebook|paid-social">Facebook / Instagram</option>
                  <option value="google|cpc">Google Search</option>
                  <option value="google|display">Google Display / YouTube</option>
                  <option value="email|newsletter">{t('Email', 'ইমেইল')}</option>
                  <option value="sms|text">SMS</option>
                </select>
              </label>
            </div>
            {link && <div className="utmLink"><code>{link}</code>
              <button className="outline compact" onClick={() => navigator.clipboard?.writeText(link).then(() => setMsg(t('Link copied', 'লিংক কপি হয়েছে')))}><Copy size={15} />{t('Copy', 'কপি')}</button>
            </div>}
          </div>
        )}
      </section>

      <section className="opsCard">
        <div className="opsCardHeading">
          <h2>{t('Banners and popups', 'ব্যানার ও পপআপ')}</h2>
          <div className="actions">
            <button className="outline compact" onClick={() => patch({ promotions: [...data.promotions, blankPromotion('banner')] })}><Plus size={15} />{t('Banner', 'ব্যানার')}</button>
            <button className="outline compact" onClick={() => patch({ promotions: [...data.promotions, blankPromotion('popup')] })}><Plus size={15} />{t('Popup', 'পপআপ')}</button>
          </div>
        </div>
        <p className="caption">{t(
          'A banner sits above the menu. A popup opens once per visit after five seconds, never during checkout.',
          'ব্যানার মেনুর ওপরে থাকে। পপআপ প্রতি ভিজিটে একবার, পাঁচ সেকেন্ড পরে খোলে; চেকআউটের সময় কখনো নয়।'
        )}</p>
        {data.promotions.map((p, i) => (
          <fieldset key={p.id} className="mItem">
            <legend>{p.kind === 'banner' ? t('Banner', 'ব্যানার') : t('Popup', 'পপআপ')} · {p.en} <span className={'pill ' + (p.active ? 'confirmed' : 'cancelled')}>{p.active ? t('Live', 'চালু') : t('Draft', 'খসড়া')}</span></legend>
            <div className="mGrid">
              <Text label={t('Headline (English)', 'শিরোনাম (ইংরেজি)')} value={p.en} set={(v) => editPromo(i, { en: v })} maxLength={160} />
              <Text label="শিরোনাম (বাংলা)" value={p.bn} set={(v) => editPromo(i, { bn: v })} maxLength={160} />
              <Text label={t('Short text (English)', 'ছোট লেখা (ইংরেজি)')} value={p.bodyEn} set={(v) => editPromo(i, { bodyEn: v })} maxLength={400} />
              <Text label="ছোট লেখা (বাংলা)" value={p.bodyBn} set={(v) => editPromo(i, { bodyBn: v })} maxLength={400} />
              <Text label={t('Button (English)', 'বাটন (ইংরেজি)')} value={p.ctaEn} set={(v) => editPromo(i, { ctaEn: v })} maxLength={40} />
              <Text label="বাটন (বাংলা)" value={p.ctaBn} set={(v) => editPromo(i, { ctaBn: v })} maxLength={40} />
              <Text label={t('Button opens', 'বাটন খুলবে')} value={p.link} set={(v) => editPromo(i, { link: v.trim() })}
                hint={t('A page on this site, e.g. /offers/eid-break', 'এই সাইটের একটি পেজ, যেমন /offers/eid-break')} />
              <label className="mField"><span>{t('Show on', 'কোথায় দেখাবে')}</span>
                <select value={p.scope} onChange={(e) => editPromo(i, { scope: e.target.value as Promotion['scope'] })}>
                  <option value="all">{t('Every guest page', 'সব অতিথি পেজে')}</option>
                  <option value="home">{t('Homepage only', 'শুধু হোমপেজে')}</option>
                </select>
              </label>
              {p.kind === 'popup' && <label className="mField"><span>{t('Photo', 'ছবি')}</span>
                <select value={p.image} onChange={(e) => editPromo(i, { image: e.target.value })}>
                  <option value="">{t('No photo', 'ছবি নেই')}</option>
                  {images.map((x) => <option key={x}>{x}</option>)}
                </select>
              </label>}
              {dates(p, (v) => editPromo(i, v))}
              <label className="mCheck"><input type="checkbox" checked={p.active} onChange={(e) => editPromo(i, { active: e.target.checked })} />{t('Live on the website', 'ওয়েবসাইটে চালু')}</label>
            </div>
            <div className="actions">
              <button className="outline compact danger" onClick={() => patch({ promotions: data.promotions.filter((_, j) => j !== i) })}><Trash2 size={15} />{t('Remove', 'মুছুন')}</button>
            </div>
          </fieldset>
        ))}
      </section>

      <div className="marketingSave">
        {msg && <p role="status">{msg}</p>}
        <button className="button" disabled={busy} onClick={save}>{busy ? t('Saving…', 'সংরক্ষণ হচ্ছে…') : t('Save marketing', 'মার্কেটিং সংরক্ষণ')}</button>
      </div>
    </div>
  )
}
