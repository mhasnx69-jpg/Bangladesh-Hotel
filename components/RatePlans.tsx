import { useState } from 'react'
import type { Ui } from './types'

type Plan = {
  id: string
  en: string
  bn: string
  prepaid: boolean
  refundable: boolean
  hours: number
}
export type RateQuote = {
  ratePlan?: Plan
  termsKey?: string
  arrival: string
  checkin?: string
  cutoff?: number
  total: number
  refundUntil?: string | null
}

export function planName(ui: Ui, q: RateQuote) {
  return q.ratePlan ? (ui.lang === 'bn' ? q.ratePlan.bn : q.ratePlan.en) : ui.t('Flexible rate', 'ফ্লেক্সিবল রেট')
}

// Show the hotel's clock in both languages, including on a guest's phone in another country.
export function policyText(ui: Ui, q: RateQuote) {
  // Contract wording follows the stored booking rather than editable marketing copy.
  const t = (en: string, bn: string) => ui.lang === 'bn' ? bn : en
  if (q.ratePlan?.refundable === false) {
    return t('Payments are non-refundable if you cancel.', 'বাতিল করলে পরিশোধিত টাকা ফেরতযোগ্য নয়।')
  }
  const deadline = q.refundUntil
    ? Date.parse(q.refundUntil)
    : Date.parse(q.arrival + 'T' + (q.checkin || '14:00') + ':00+06:00') - (q.cutoff ?? 48) * 3600000
  const local = new Intl.DateTimeFormat(ui.lang === 'bn' ? 'bn-BD' : 'en-GB', {
    timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(deadline)
  return t(
    'Full refund if cancelled by ' + local + ' (Dhaka time). Payments are non-refundable after this deadline.',
    'ঢাকার সময় ' + local + ' পর্যন্ত বাতিল করলে পুরো টাকা ফেরতযোগ্য। এরপর পরিশোধিত টাকা ফেরতযোগ্য নয়।'
  )
}

export function chargeTotal(ui: Ui, amount: number) {
  return 'BDT ' + amount.toLocaleString(ui.lang === 'bn' ? 'bn-BD' : 'en-BD')
}

export function RateChoice({ ui, options, selected, choose }: {
  ui: Ui
  options: RateQuote[]
  selected: string
  choose: (q: RateQuote) => void
}) {
  const { t } = ui
  return (
    <fieldset className="rateChoice">
      <legend>{t('Choose your rate', 'রেট বেছে নিন')}</legend>
      <p>{t('Totals cover the whole stay, selected extras, tax and service.', 'পুরো থাকার খরচ, নির্বাচিত সেবা, কর ও সার্ভিস চার্জ মোট দামের অন্তর্ভুক্ত।')}</p>
      {options.map(q => (
        <label key={q.ratePlan!.id} className={'rateOption' + (selected === q.ratePlan!.id ? ' chosen' : '')}>
          <input type="radio" name="rate-plan" checked={selected === q.ratePlan!.id} onChange={() => choose(q)} />
          <span>
            <strong>{planName(ui, q)}</strong>
            <b>{chargeTotal(ui, q.total)}</b>
            {ui.currency !== 'BDT' && <small>{t('Estimated', 'আনুমানিক')} {ui.money(q.total)}</small>}
            {q.ratePlan!.prepaid && <small>{t('Full payment at booking', 'বুকিংয়ের সময় পুরো টাকা পরিশোধ')}</small>}
            <small>{policyText(ui, q)}</small>
          </span>
        </label>
      ))}
    </fieldset>
  )
}

type AdvanceSettings = {
  enabled: boolean
  en: string
  bn: string
  discount: number
  refundable: boolean
  hours: number
}

export function RatePlanEditor({ ui, initial, busy, save }: {
  ui: Ui
  initial: AdvanceSettings
  busy: boolean
  save: (p: Record<string, unknown>) => Promise<void>
}) {
  const { t } = ui
  const [draft, setDraft] = useState(initial)
  return (
    <form className="panel form planEditor" onSubmit={e => { e.preventDefault(); save({ ...draft, task: 'advance' }) }}>
      <h3>{t('Advance purchase rate', 'আগাম পরিশোধের রেট')}</h3>
      <p>{t('Offer an additional online rate for full payment at booking. The flexible rate uses the cancellation window in Settings.', 'অনলাইনে পুরো টাকা দিয়ে বুক করার জন্য একটি আলাদা রেট দিন। ফ্লেক্সিবল রেটের বাতিলের সময়সীমা Settings থেকে বদলানো যায়।')}</p>
      <label className="option"><input type="checkbox" checked={draft.enabled}
        onChange={e => setDraft({ ...draft, enabled: e.target.checked })} />
        {t('Offer advance purchase online', 'অনলাইনে আগাম পরিশোধের রেট চালু')}</label>
      <div className="fields">
        <label>{t('Rate name in English', 'রেটের ইংরেজি নাম')}<input required minLength={2} maxLength={64}
          value={draft.en} onChange={e => setDraft({ ...draft, en: e.target.value })} /></label>
        <label>{t('Rate name in Bangla', 'রেটের বাংলা নাম')}<input required minLength={2} maxLength={80}
          value={draft.bn} onChange={e => setDraft({ ...draft, bn: e.target.value })} /></label>
        <label>{t('Room discount (%)', 'রুমের ছাড় (%)')}<input type="number" min="0" max="50" step="1" required
          defaultValue={draft.discount} onChange={e => setDraft({ ...draft, discount: Number(e.target.value) })} /></label>
        <label>{t('Refund policy', 'ফেরতের নিয়ম')}<select value={draft.refundable ? 'window' : 'none'}
          onChange={e => setDraft({ ...draft, refundable: e.target.value === 'window' })}>
          <option value="none">{t('Non-refundable', 'ফেরতযোগ্য নয়')}</option>
          <option value="window">{t('Full refund before deadline', 'সময়সীমার মধ্যে পুরো টাকা ফেরত')}</option>
        </select></label>
        {draft.refundable && <label>{t('Hours before check-in', 'চেক-ইনের কত ঘণ্টা আগে')}<input type="number" min="0" max="720" step="1" required
          defaultValue={draft.hours} onChange={e => setDraft({ ...draft, hours: Number(e.target.value) })} /></label>}
      </div>
      <p>{t('The discount applies to the room after any promo, within the owner’s rate limits. Existing reservations keep their booked terms.', 'প্রোমোর পরে রুম ভাড়ায় ছাড় প্রযোজ্য। মালিকের নির্ধারিত দামের সীমা বহাল থাকে। আগের বুকিংয়ের শর্ত সংরক্ষিত থাকে।')}</p>
      <button className="button" disabled={busy}>{t('Save rate plan', 'রেট প্ল্যান সংরক্ষণ')}</button>
    </form>
  )
}

