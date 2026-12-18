import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Printer, ReceiptText, X } from 'lucide-react'
import { planName, policyText } from './RatePlans'
import { api, readable, type Ui } from './types'

type Row = Record<string, any>
export function StayBill({ ui, booking, collect = false, reload }: {
  ui: Ui, booking: string, collect?: boolean, reload?: () => Promise<void>
}) {
  const { t } = ui
  const [open, setOpen] = useState(false), [bill, setBill] = useState<Row | null>(null)
  const [amount, setAmount] = useState(''), [method, setMethod] = useState('cash')
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const retry = useRef({ signature: '', key: '' })
  const bdt = (v: number) => '৳' + v.toLocaleString('en-BD')
  const refresh = async () => {
    const result = await api('folio', { id: booking })
    setBill(result)
    setAmount(String(Math.max(0, result.balance)))
  }
  useEffect(() => {
    if (open) dialog.current?.showModal()
  }, [open])
  async function show() {
    setOpen(true)
    setBill(null)
    setMessage('')
    setBusy(true)
    try {
      await refresh()
    } catch (e) {
      setMessage(readable(e))
    } finally {
      setBusy(false)
    }
  }
  async function receive() {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      // Reuse the reference after a lost response so a partial payment cannot be collected twice.
      const signature = [booking, amount, method].join('/')
      if (retry.current.signature !== signature)
        retry.current = { signature, key: crypto.randomUUID() }
      const receipt = await api('admin', {
        action: 'settle',
        id: booking,
        data: { method, amount: Number(amount), requestKey: retry.current.key }
      })
      await refresh()
      retry.current = { signature: '', key: '' }
      setMessage(t('Receipt recorded', 'রসিদ সংরক্ষিত') + ' · ' + receipt.id)
      if (reload) await reload()
    } catch (e) {
      setMessage(readable(e))
    } finally {
      setBusy(false)
    }
  }
  const row = (label: string, value: number, key = label) => <div className="folioLine" key={key}>
    <span>{label}</span>
    <span>{bdt(value)}</span>
  </div>
  return <>
    <button className="outline" onClick={show}>
      <ReceiptText size={16} />
      {t('Stay bill', 'বিল ও রসিদ')}
    </button>
    {open && createPortal(<dialog
      className="folioDialog"
      ref={dialog}
      onClose={() => setOpen(false)}
      aria-label={t('Stay bill', 'বিল ও রসিদ')}>
      <div className="folioTools noPrint">
        <button
          className="outline"
          disabled={busy || !bill}
          onClick={() => window.print()}>
          <Printer size={16} />
          {t('Print bill', 'বিল প্রিন্ট')}
        </button>
        <button
          className="outline"
          aria-label={t('Close bill', 'বিল বন্ধ করুন')}
          onClick={() => dialog.current?.close()}>
          <X size={16} />
        </button>
      </div>
      <div className="folioPaper">
        <p className="eyebrow">{ui.site.settings.name}</p>
        <h2>{t('Stay statement', 'অতিথির বিল')}</h2>
        <p className="break">{booking}</p>
        {bill ? <>
          <h3>{bill.name}</h3>
          <p>{t(bill.quote.roomName, bill.quote.roomNameBn)} {bill.assigned_number && ' · ' + bill.assigned_number}<br />{bill.quote.arrival} — {bill.quote.departure}</p>
          <p className="rateTerms"><strong>{planName(ui, bill.quote)}</strong><br />{policyText(ui, bill.quote)}</p>
          <h3>{t('Charges', 'খরচ')}</h3>
          {bill.quote.nightly.map((n: Row) => row(n.date, n.rate))}
          {bill.quote.extras.map((e: Row) => row(({
            breakfast: t('Breakfast', 'নাশতা'),
            extraBed: t('Extra bed', 'অতিরিক্ত বিছানা'),
            pickup: t('Pickup', 'পিকআপ')
          } as Record<string, string>)[e.key] || e.key, e.amount))}
          {row(t('Service charge', 'সার্ভিস চার্জ'), bill.quote.service)}
          {row(t('Tax', 'কর'), bill.quote.tax)}
          {bill.dining.map((d: Row) => row(d.message, d.charge, d.id))}
          <div className="folioTotal">
            {row(t('Total charges', 'মোট খরচ'), bill.total)}
          </div>
          <h3>{t('Payments', 'পরিশোধ')}</h3>
          {bill.payments.map((p: Row) => row([p.id, p.method, p.status, new Date(p.created).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka' })].join(' · '), p.amount, p.id))}
          {row(t('Net received', 'নিট আদায়'), bill.paid)}
          <div className="folioDue">
            {row(t('Balance due', 'বকেয়া'), bill.balance)}
          </div>
        </> : busy && <p>{t('Loading bill…', 'বিল লোড হচ্ছে…')}</p>}
      </div>
      {message && <p className="notice noPrint" role="status">{message}</p>}
      {collect && bill && bill.balance > 0 && <form
        className="form folioCollect noPrint"
        onSubmit={e => {
          e.preventDefault()
          receive()
        }}>
        <label>
          {t('Received BDT', 'আদায় (টাকা)')}
          <input
            required
            type="number"
            min="1"
            max={bill.balance}
            step="1"
            value={amount}
            onChange={e => setAmount(e.target.value)} />
        </label>
        <label>
          {t('Payment method', 'পরিশোধ পদ্ধতি')}
          <select value={method} onChange={e => setMethod(e.target.value)}>
            <option value="cash">{t('Cash', 'নগদ টাকা')}</option>
            <option value="wallet">{t('Mobile wallet', 'মোবাইল ওয়ালেট')}</option>
            <option value="card">{t('Card', 'কার্ড')}</option>
          </select>
        </label>
        <button className="button" disabled={busy}>
          {t('Record payment', 'আদায় লিখুন')}
        </button>
      </form>}
    </dialog>, document.body)}
  </>
}

