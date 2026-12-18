import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  CircleDollarSign,
  ClipboardList,
  Globe2,
  Hotel,
  ReceiptText,
  Utensils,
  Plus,
  X,
  Printer,
  RefreshCw,
  Download,
  CalendarDays,
} from 'lucide-react'
import { RatePlanEditor } from './RatePlans'
import { api, iso, readable, type Site, type Ui } from './types'

type Row = Record<string, any>
type Props = {
  ui: Ui
  desk: Row
  site: Site
  role: string
  reload: () => Promise<void>
}
const cash = (n: number) => '৳' + Number(n).toLocaleString('en-BD')
async function mutate(action: string, id: string, data: Row) {
  return api('admin', { action, id, data })
}
function Notice({ value }: { value: string }) {
  return value ? (
    <p role="status" className="notice commerceNotice">
      {value}
    </p>
  ) : null
}
export function SalesControl({ ui, desk, site, reload }: Props) {
  const { t } = ui,
    s = desk.sales
  const blank = () => ({
    id: '',
    name: '',
    room: '*',
    channel: 'all',
    from: iso(),
    to: iso(1),
    minimum: 1,
    rate: '',
    closed: true,
  })
  const [rule, setRule] = useState<Row>(blank),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false)
  async function save(p: Row) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      await mutate('sales', '', { ...p, version: s.version })
      await reload()
      setMessage(t('Sales settings saved', 'বিক্রির সেটিংস সংরক্ষিত'))
      if (p.task === 'rule' || p.task === 'remove') setRule(blank())
    } catch (e) {
      setMessage(readable(e))
      await reload()
    } finally {
      setBusy(false)
    }
  }
  const channels = [
    ['online', 'Website rooms', 'ওয়েবসাইট বুকিং', Globe2],
    ['desk', 'Front desk rooms', 'ফ্রন্ট ডেস্ক বুকিং', Hotel],
    ['dining', 'Food orders', 'খাবারের অর্ডার', Utensils],
  ] as const
  return (
    <section className="commerce">
      <div className="areaTitle">
        <div>
          <h2>{t('Sales control', 'বিক্রি নিয়ন্ত্রণ')}</h2>
          <p>
            {t(
              'Choose which channels accept new sales. Existing reservations and open orders can still be completed.',
              'কোন মাধ্যমে নতুন বিক্রি নেওয়া হবে ঠিক করুন। আগের বুকিং ও চলমান অর্ডার শেষ করা যাবে।'
            )}
          </p>
        </div>
      </div>
      <div className="channelGrid">
        {channels.map(([k, en, bn, Icon]) => (
          <div className="channelCard" key={k}>
            <Icon size={22} />
            <h3>{t(en, bn)}</h3>
            <div>
              <span className={'statusTag ' + (s[k] ? 'positive' : 'muted')}>
                {s[k] ? t('Selling', 'চালু') : t('Paused', 'বন্ধ')}
              </span>
              <button
                role="switch"
                aria-label={en}
                aria-checked={s[k]}
                disabled={busy}
                className="switch"
                onClick={() => {
                  if (
                    confirm(
                      t(
                        'Change sales for this channel?',
                        'এই মাধ্যমের বিক্রি পরিবর্তন করবেন?'
                      )
                    )
                  )
                    save({
                      task: 'channels',
                      online: s.online,
                      desk: s.desk,
                      dining: s.dining,
                      [k]: !s[k],
                    })
                }}
              >
                <span />
              </button>
            </div>
          </div>
        ))}
      </div>
      <Notice value={message} />
      <RatePlanEditor ui={ui} key={s.version} initial={s.advance} busy={busy} save={save} />
      <div className="panel">
        <h3>{t('Dated sales rules', 'তারিখভিত্তিক নিয়ম')}</h3>
        {!s.rules.length ? (
          <p>
            {t(
              'No date restrictions are active.',
              'তারিখভিত্তিক কোনো নিয়ম নেই।'
            )}
          </p>
        ) : (
          s.rules.map((r: Row) => (
            <div className="recordLine" key={r.id}>
              <div>
                <strong>{r.name}</strong>
                <small>
                  {r.from} – {r.to} · {r.room} · {r.channel} ·{' '}
                  {r.closed
                    ? t('Stop sell', 'বিক্রি বন্ধ')
                    : r.minimum + ' ' + t('night minimum', 'রাত সর্বনিম্ন')}
                  {r.rate ? ' · ' + cash(r.rate) : ''}
                </small>
              </div>
              <button
                className="textlink"
                onClick={() => setRule({ ...r, rate: r.rate ?? '' })}
              >
                {t('Edit', 'সম্পাদনা')}
              </button>
              <button
                className="textlink danger"
                disabled={busy}
                onClick={() => {
                  if (confirm(t('Remove this sales rule?', 'এই নিয়ম সরাবেন?')))
                    save({ task: 'remove', id: r.id })
                }}
              >
                {t('Remove', 'সরান')}
              </button>
            </div>
          ))
        )}
      </div>
      <form
        className="panel form"
        onSubmit={(e) => {
          e.preventDefault()
          save({ ...rule, task: 'rule' })
        }}
      >
        <h3>
          {rule.id
            ? t('Edit sales rule', 'নিয়ম সম্পাদনা')
            : t('New sales rule', 'নতুন নিয়ম')}
        </h3>
        <div className="fields editFields">
          <label>
            {t('Rule name', 'নিয়মের নাম')}
            <input
              required
              value={rule.name}
              onChange={(e) => setRule({ ...rule, name: e.target.value })}
            />
          </label>
          <label>
            {t('Room type', 'রুমের ধরন')}
            <select
              value={rule.room}
              onChange={(e) =>
                setRule({
                  ...rule,
                  room: e.target.value,
                  rate: e.target.value === '*' ? '' : rule.rate,
                })
              }
            >
              <option value="*">{t('All rooms', 'সব রুম')}</option>
              {desk.allRooms.map((r: Row) => (
                <option key={r.id} value={r.id}>
                  {t(r.en, r.bn)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Sales channel', 'বিক্রির মাধ্যম')}
            <select
              value={rule.channel}
              onChange={(e) => setRule({ ...rule, channel: e.target.value })}
            >
              {['all', 'online', 'desk'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          {[
            ['from', 'First night', 'প্রথম রাত'],
            ['to', 'Last night (inclusive)', 'শেষ রাত (অন্তর্ভুক্ত)'],
          ].map(([k, en, bn]) => (
            <label key={k}>
              {t(en, bn)}
              <input
                type="date"
                required
                value={rule[k]}
                onChange={(e) => setRule({ ...rule, [k]: e.target.value })}
              />
            </label>
          ))}
          <label>
            {t('Minimum nights', 'সর্বনিম্ন রাত')}
            <input
              type="number"
              min={1}
              max={30}
              required
              value={rule.minimum}
              onChange={(e) =>
                setRule({ ...rule, minimum: Number(e.target.value) })
              }
            />
          </label>
          <label>
            {t('Nightly rate override (BDT)', 'বিশেষ রেট (টাকা)')}
            <input
              disabled={rule.room === '*'}
              type="number"
              min={1}
              placeholder={t('Use normal rate', 'স্বাভাবিক রেট')}
              value={rule.rate}
              onChange={(e) => setRule({ ...rule, rate: e.target.value })}
            />
          </label>
          <label className="option">
            <input
              type="checkbox"
              checked={rule.closed}
              onChange={(e) => setRule({ ...rule, closed: e.target.checked })}
            />
            {t('Stop sales for these nights', 'এই রাতগুলোতে বিক্রি বন্ধ')}
          </label>
        </div>
        <div className="actions">
          <button className="button" disabled={busy}>
            {t('Save sales rule', 'নিয়ম সংরক্ষণ')}
          </button>
          {rule.id && (
            <button
              type="button"
              className="outline"
              onClick={() => setRule(blank())}
            >
              {t('New rule', 'নতুন নিয়ম')}
            </button>
          )}
        </div>
      </form>
    </section>
  )
}

const states: Record<string, [string, string]> = {
  open: ['New', 'নতুন'],
  working: ['Preparing', 'প্রস্তুত হচ্ছে'],
  ready: ['Ready', 'প্রস্তুত'],
  done: ['Served', 'পরিবেশিত'],
  declined: ['Cancelled', 'বাতিল'],
}
function Cart({
  ui,
  site,
  desk,
  editing,
  onClose,
  onSaved,
}: {
  ui: Ui
  site: Site
  desk: Row
  editing?: Row
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { t } = ui,
    prior = editing?.order_data,
    menu = site.content.filter((c) => c.section === 'dining')
  const [channel, setChannel] = useState(prior?.channel || 'table'),
    [customer, setCustomer] = useState(prior?.customer || ''),
    [note, setNote] = useState(prior?.note || ''),
    [booking, setBooking] = useState(editing?.booking || ''),
    [pick, setPick] = useState(menu[0]?.slug || '')
  const [items, setItems] = useState<{ item: string; quantity: number }[]>(
      prior?.lines.map((l: Row) => ({ item: l.item, quantity: l.quantity })) ||
        []
    ),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const token = useRef('')
  const rooms =
    desk.inHouse || desk.bookings.filter((b: Row) => b.status === 'in_house')
  const unit = (id: string) => menu.find((x) => x.slug === id)?.price ?? 0
  const subtotal = items.reduce((n, l) => n + unit(l.item) * l.quantity, 0),
    service = Math.round((subtotal * site.settings.service) / 100),
    tax = Math.round(((subtotal + service) * site.settings.tax) / 100)
  function add() {
    if (!pick) return
    setItems((rows) =>
      rows.some((l) => l.item === pick)
        ? rows.map((l) =>
            l.item === pick
              ? { ...l, quantity: Math.min(50, l.quantity + 1) }
              : l
          )
        : [...rows, { item: pick, quantity: 1 }]
    )
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      token.current ||= crypto.randomUUID()
      await mutate(editing ? 'orderUpdate' : 'orderCreate', editing?.id || '', {
        task: 'edit',
        version: prior?.version,
        channel,
        booking,
        customer,
        note,
        items,
        requestKey: token.current,
      })
      await onSaved()
      onClose()
    } catch (e) {
      setError(readable(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="panel form orderCart" onSubmit={submit}>
      <div className="sectionHead">
        <h3>
          {editing
            ? t('Edit order', 'অর্ডার সম্পাদনা')
            : t('New order', 'নতুন অর্ডার')}
        </h3>
        <button type="button" className="outline" onClick={onClose}>
          {t('Close', 'বন্ধ করুন')}
        </button>
      </div>
      <div className="fields editFields">
        <label>
          {t('Order channel', 'অর্ডারের ধরন')}
          <select
            disabled={!!editing}
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
          >
            <option value="table">{t('Table service', 'টেবিল')}</option>
            <option value="takeaway">{t('Takeaway', 'টেকঅ্যাওয়ে')}</option>
            <option value="room">{t('Charge to room', 'রুমের বিলে যোগ')}</option>
          </select>
        </label>
        {channel === 'room' ? (
          <label>
            {t('In-house guest', 'হোটেলে থাকা অতিথি')}
            <select
              disabled={!!editing}
              value={booking}
              required
              onChange={(e) => setBooking(e.target.value)}
            >
              <option value="">{t('Select a stay', 'বুকিং বাছুন')}</option>
              {rooms.map((b: Row) => (
                <option key={b.id} value={b.id}>
                  {b.name || b.details?.name} · {b.id}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            {t('Table or customer', 'টেবিল বা ক্রেতার নাম')}
            <input
              required
              maxLength={90}
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
            />
          </label>
        )}
      </div>
      <div className="cartPick">
        <label>
          {t('Menu item', 'মেনু আইটেম')}
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            {menu.map((c) => (
              <option key={c.slug} value={c.slug}>
                {t(c.en, c.bn)} · {cash(c.price)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!pick}
          className="outline"
          onClick={add}
        >
          <Plus size={16} />
          {t('Add item', 'আইটেম যোগ')}
        </button>
      </div>
      {items.map((l) => (
        <div className="cartLine" key={l.item}>
          <div>
            <strong>
              {menu.find((x) => x.slug === l.item)?.[ui.lang] || l.item}
            </strong>
            <small>{cash(unit(l.item))}</small>
          </div>
          <label>
            {t('Qty', 'সংখ্যা')}
            <input
              type="number"
              min={1}
              max={50}
              required
              value={l.quantity || ''}
              onChange={(e) =>
                setItems(
                  items.map((x) =>
                    x.item === l.item
                      ? { ...x, quantity: Number(e.target.value) }
                      : x
                  )
                )
              }
            />
          </label>
          <b>{cash(l.quantity * unit(l.item))}</b>
          <button
            type="button"
            aria-label={t('Remove item', 'আইটেম সরান')}
            onClick={() => setItems(items.filter((x) => x.item !== l.item))}
          >
            <X size={16} />
          </button>
        </div>
      ))}
      <label>
        {t('Kitchen notes', 'রান্নাঘরের নির্দেশনা')}
        <input
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <div className="billTotal">
        <span>
          {t('Subtotal', 'উপমোট')} {cash(subtotal)} · {t('Service', 'সার্ভিস')}{' '}
          {cash(service)} · {t('Tax', 'কর')} {cash(tax)}
        </span>
        <b>{cash(subtotal + service + tax)}</b>
      </div>
      <Notice value={error} />
      <button className="button" disabled={busy || !items.length}>
        {editing
          ? t('Save order', 'অর্ডার সংরক্ষণ')
          : t('Place order', 'অর্ডার দিন')}
      </button>
    </form>
  )
}

export function Orders({ ui, desk, site, role }: Props) {
  const { t } = ui,
    [filter, setFilter] = useState('all'),
    [search, setSearch] = useState(''),
    [page, setPage] = useState(1),
    [list, setList] = useState<{ rows: Row[]; total: number } | null>(null),
    [cart, setCart] = useState<Row | null>(null),
    [selected, setSelected] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [tick, setTick] = useState(0),
    [loading, setLoading] = useState(false)
  const [method, setMethod] = useState('cash'),
    [amount, setAmount] = useState(''),
    [reason, setReason] = useState('')
  const receiptKey = useRef('')
  const operate = role !== 'accounts',
    r = list?.rows.find((x) => x.id === selected)
  useEffect(() => {
    let alive = true
    setLoading(true)
    const timer = setTimeout(() => {
      api('orders', { status: filter, query: search, page })
        .then((res) => {
          if (alive) setList(res)
        })
        .catch((e) => {
          if (alive) setMessage(readable(e))
        })
        .finally(() => {
          if (alive) setLoading(false)
        })
    }, 120)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [filter, search, page, tick])
  useEffect(() => {
    const timer = setInterval(() => setTick((i) => i + 1), 20000)
    return () => clearInterval(timer)
  }, [])
  async function refresh() {
    setTick((n) => n + 1)
  }
  async function update(p: Row) {
    if (!r || busy) return
    setBusy(true)
    setMessage('')
    try {
      await mutate('orderUpdate', r.id, { version: r.order_data.version, ...p })
      await refresh()
      receiptKey.current = ''
      setAmount('')
      setReason('')
      setMessage(t('Order updated', 'অর্ডার আপডেট হয়েছে'))
    } catch (e) {
      setMessage(readable(e))
      await refresh()
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="commerce">
      <div className="areaTitle">
        <div>
          <h2>{t('Orders & counter', 'অর্ডার ও ক্যাশ কাউন্টার')}</h2>
          <p>
            {t(
              'Table, takeaway and room-service orders in one register.',
              'টেবিল, টেকঅ্যাওয়ে ও রুম সার্ভিসের অর্ডার একই রেজিস্টারে।'
            )}
          </p>
        </div>
        {operate && (
          <button
            className="button"
            disabled={!site.channels.dining}
            onClick={() => setCart({})}
          >
            <Plus size={16} />
            {t('New order', 'নতুন অর্ডার')}
          </button>
        )}
      </div>
      {!site.channels.dining && (
        <p className="notice">
          {t('New dining sales are paused.', 'নতুন খাবারের অর্ডার বন্ধ আছে।')}
        </p>
      )}
      <Notice value={message} />
      {cart && (
        <Cart
          key={cart.id || 'new'}
          editing={cart.id ? cart : undefined}
          ui={ui}
          site={site}
          desk={desk}
          onClose={() => setCart(null)}
          onSaved={async () => {
            setFilter('all')
            setPage(1)
            setSearch('')
            await refresh()
          }}
        />
      )}
      <div className="panel">
        <div className="registerFilters">
          <label>
            {t('Find order', 'অর্ডার খুঁজুন')}
            <input
              value={search}
              placeholder={t(
                'Order, guest, table or item',
                'অর্ডার, টেবিল বা খাবার'
              )}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
            />
          </label>
          <label>
            {t('Status', 'অবস্থা')}
            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value)
                setPage(1)
              }}
            >
              <option value="all">{t('All statuses', 'সব অবস্থা')}</option>
              {Object.entries(states).map(([k, v]) => (
                <option key={k} value={k}>
                  {t(...v)}
                </option>
              ))}
              <option value="due">
                {t('Unpaid counter orders', 'কাউন্টারে বাকি')}
              </option>
            </select>
          </label>
          <button
            className="outline"
            onClick={refresh}
            aria-label="Refresh orders"
          >
            <RefreshCw size={16} />
          </button>
        </div>
        {!list ? (
          <p>{t('Loading orders…', 'অর্ডার লোড হচ্ছে…')}</p>
        ) : !list.rows.length ? (
          <div className="emptyState">
            <ClipboardList />
            <p>{t('No matching orders.', 'এখানে কোনো অর্ডার নেই।')}</p>
          </div>
        ) : (
          <div className="tableScroll">
            <table>
              <thead>
                <tr>
                  {[
                    t('Order', 'অর্ডার'),
                    t('Channel', 'ধরন'),
                    t('Status', 'অবস্থা'),
                    t('Total', 'মোট'),
                    t('Payment', 'পরিশোধ'),
                  ].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.rows.map((x) => (
                  <tr key={x.id}>
                    <td>
                      <button
                        className="textlink"
                        onClick={() => {
                          setSelected(x.id)
                          setAmount('')
                          setReason('')
                          receiptKey.current = ''
                        }}
                      >
                        {x.order_data.customer || x.booking || x.id}
                      </button>
                      <small>{x.id}</small>
                    </td>
                    <td>{x.order_data.channel}</td>
                    <td>
                      <span
                        className={
                          'statusTag ' + (x.status === 'done' ? 'positive' : '')
                        }
                      >
                        {t(...states[x.status])}
                      </span>
                    </td>
                    <td>{cash(x.charge)}</td>
                    <td>
                      {x.booking
                        ? t('Room folio', 'রুমের বিল')
                        : x.status === 'declined'
                          ? '—'
                          : cash(x.paid) + ' / ' + cash(x.charge)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="pagination">
          <button
            className="outline"
            disabled={page === 1 || loading}
            onClick={() => setPage(page - 1)}
          >
            {t('Previous', 'আগের পৃষ্ঠা')}
          </button>
          <span>
            {page} / {Math.max(page, Math.ceil((list?.total || 0) / 25))}
          </span>
          <button
            className="outline"
            disabled={loading || page * 25 >= (list?.total || 0)}
            onClick={() => setPage(page + 1)}
          >
            {t('Next', 'পরের পৃষ্ঠা')}
          </button>
        </div>
      </div>
      {r && (
        <article className="panel printOrder">
          <div className="sectionHead">
            <div>
              <div className="eyebrow">{t('ORDER TICKET', 'অর্ডার স্লিপ')}</div>
              <h3>
                {r.order_data.customer || r.booking || site.settings.name}
              </h3>
              <small>
                {r.id} ·{' '}
                {new Date(r.created).toLocaleString(
                  ui.lang === 'bn' ? 'bn-BD' : 'en-BD',
                  { timeZone: 'Asia/Dhaka' }
                )}
              </small>
            </div>
            <button className="outline noPrint" onClick={() => window.print()}>
              <Printer size={15} />
              {t('Print ticket', 'স্লিপ প্রিন্ট')}
            </button>
          </div>
          {r.order_data.lines.map((l: Row, i: number) => (
            <div className="receiptLine" key={i}>
              <span>
                {l.quantity} × {l.name}
              </span>
              <b>{cash(l.unit * l.quantity)}</b>
            </div>
          ))}
          <p>{r.order_data.note}</p>
          <div className="billTotal">
            <span>
              {t('Service', 'সার্ভিস')} {cash(r.order_data.service)} ·{' '}
              {t('Tax', 'কর')} {cash(r.order_data.tax)}
            </span>
            <b>{cash(r.charge)}</b>
          </div>
          {r.order_data.reason && (
            <p>
              {t('Cancellation reason', 'বাতিলের কারণ')} · {r.order_data.reason}
            </p>
          )}
          {r.receipts.map((v: Row) => (
            <p key={v.id}>
              {v.id} · {v.method} · {cash(v.amount)}
            </p>
          ))}
          {operate && ['open', 'working', 'ready'].includes(r.status) && (
            <div className="noPrint">
              <div className="actions">
                {r.status === 'open' && (
                  <button
                    className="outline"
                    onClick={() => {
                      setCart(r)
                      window.scrollTo({ top: 0, behavior: 'smooth' })
                    }}
                  >
                    {t('Edit items', 'আইটেম সম্পাদনা')}
                  </button>
                )}
                <button
                  disabled={busy}
                  className="button"
                  onClick={() =>
                    update({
                      task: 'status',
                      status: (
                        {
                          open: 'working',
                          working: 'ready',
                          ready: 'done',
                        } as Record<string, string>
                      )[r.status],
                    })
                  }
                >
                  {r.status === 'open'
                    ? t('Send to kitchen', 'রান্নাঘরে পাঠান')
                    : r.status === 'working'
                      ? t('Mark ready', 'প্রস্তুত করুন')
                      : t('Mark served', 'পরিবেশিত করুন')}
                </button>
              </div>
              <details>
                <summary>{t('Cancel order', 'অর্ডার বাতিল')}</summary>
                <form
                  className="form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    update({ task: 'status', status: 'declined', reason })
                  }}
                >
                  <label>
                    {t('Reason', 'কারণ')}
                    <input
                      value={reason}
                      required
                      minLength={2}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <button className="outline" disabled={busy}>
                    {t('Confirm cancellation', 'বাতিল নিশ্চিত')}
                  </button>
                </form>
              </details>
            </div>
          )}
          {!r.booking && r.status === 'done' && r.charge > r.paid && (
            <form
              className="form noPrint"
              onSubmit={(e) => {
                e.preventDefault()
                receiptKey.current ||= crypto.randomUUID()
                update({
                  task: 'collect',
                  method,
                  amount: Number(amount || r.charge - r.paid),
                  requestKey: receiptKey.current,
                })
              }}
            >
              <h3>{t('Collect payment', 'পরিশোধ নিন')}</h3>
              <div className="fields">
                <label>
                  {t('Amount (BDT)', 'পরিমাণ (টাকা)')}
                  <input
                    type="number"
                    min="1"
                    max={r.charge - r.paid}
                    value={amount || String(r.charge - r.paid)}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                <label>
                  {t('Method', 'মাধ্যম')}
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                  >
                    {['cash', 'wallet', 'card'].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              </div>
              <button className="button" disabled={busy}>
                {t('Record receipt', 'রসিদ সংরক্ষণ')}
              </button>
            </form>
          )}
        </article>
      )}
    </section>
  )
}

export function SalesLedger({ ui }: { ui: Ui }) {
  const { t } = ui,
    [from, setFrom] = useState(iso(-6)),
    [to, setTo] = useState(iso()),
    [rows, setRows] = useState<Row[]>([]),
    [error, setError] = useState('')
  useEffect(() => {
    let live = true
    setRows([])
    if (!from || !to) return
    api('salesReport', { from, to })
      .then((r) => {
        if (live) {
          setRows(r)
          setError('')
        }
      })
      .catch((e) => {
        if (live) setError(readable(e))
      })
    return () => {
      live = false
    }
  }, [from, to])
  function download() {
    const csv = [
      'Date,Booked room revenue BDT,Served dining BDT,Served orders,Collections BDT',
      ...rows.map((r) =>
        [r.day, r.rooms, r.dining, r.orders, r.collected].join(',')
      ),
    ].join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })),
      a = document.createElement('a')
    a.href = url
    a.download = 'sales-' + from + '-' + to + '.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <section className="panel">
      <div className="sectionHead">
        <h3>{t('Sales by business date', 'তারিখভিত্তিক বিক্রি')}</h3>
        <button className="outline" disabled={!rows.length} onClick={download}>
          <Download size={16} /> CSV
        </button>
      </div>
      <div className="registerFilters">
        <label>
          {t('From', 'শুরু')}
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          {t('Through', 'শেষ')}
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
      <Notice value={error} />
      <div className="channelGrid reportTotals">
        {(
          [
            ['rooms', 'Booked rooms', 'বুক করা রুম'],
            ['dining', 'Served dining', 'পরিবেশিত খাবার'],
            ['collected', 'Net collections', 'নিট আদায়'],
          ] as const
        ).map(([k, en, bn]) => (
          <div key={k}>
            <small>{t(en, bn)}</small>
            <b>{cash(rows.reduce((n, r) => n + r[k], 0))}</b>
          </div>
        ))}
      </div>
      <div className="tableScroll ledgerTable">
        <table>
          <thead>
            <tr>
              {[
                t('Date', 'তারিখ'),
                t('Rooms', 'রুম'),
                t('Dining', 'খাবার'),
                t('Orders served', 'পরিবেশিত অর্ডার'),
                t('Collected', 'আদায়'),
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.day}>
                <td>{r.day}</td>
                <td>{cash(r.rooms)}</td>
                <td>{cash(r.dining)}</td>
                <td>{r.orders}</td>
                <td>{cash(r.collected)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
