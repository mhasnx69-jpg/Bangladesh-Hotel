import { ArrowDownLeft, ArrowUpRight, BedDouble, ConciergeBell, CreditCard, Globe, KeyRound, Store, Utensils } from 'lucide-react'
import { physicalRoomStatus } from './RoomBoard'
import type { Ui } from './types'

type Row = Record<string, any>
type Props = {
  ui: Ui
  desk: Row
  kpis: (string | number)[][]
  financialView: boolean
  open: (tab: string) => void
}

const indicators = [
  { bn: 'আজকের আগমন', icon: ArrowDownLeft },
  { bn: 'আজকের প্রস্থান', icon: ArrowUpRight },
  { bn: 'রুম দখলের হার', icon: BedDouble },
  { bn: 'গড় দৈনিক রুম দর', icon: KeyRound },
  { bn: 'প্রতি উপলভ্য রুমের আয়', icon: CreditCard },
]
const roomGroups = [
  { key: 'ready', en: 'Ready', bn: 'প্রস্তুত', color: '#327364' },
  { key: 'occupied', en: 'Occupied', bn: 'অতিথি আছেন', color: '#789bad' },
  { key: 'turnover', en: 'Housekeeping', bn: 'হাউসকিপিং', color: '#c4a06a' },
  { key: 'blocked', en: 'Maintenance', bn: 'মেরামত', color: '#b67767' },
]
const channels = [
  { key: 'online', en: 'Website rooms', bn: 'ওয়েবসাইট বুকিং', icon: Globe },
  { key: 'desk', en: 'Front desk rooms', bn: 'রিসেপশন বুকিং', icon: Store },
  { key: 'dining', en: 'Food orders', bn: 'খাবারের অর্ডার', icon: Utensils },
]

function RoomReadiness({ rooms, ui, open }: { rooms: Row[]; ui: Ui; open: () => void }) {
  const counts: Record<string, number> = { ready: 0, occupied: 0, turnover: 0, blocked: 0 }
  for (const room of rooms) {
    const state = physicalRoomStatus(room)
    counts[['dirty', 'cleaning', 'inspection'].includes(state) ? 'turnover' : state]++
  }
  let offset = 0
  const segments = roomGroups.map(({ key, color }) => {
    const start = offset
    offset += rooms.length ? counts[key] * 100 / rooms.length : 0
    return color + ' ' + start + '% ' + offset + '%'
  })
  const number = (n: number) => n.toLocaleString(ui.lang === 'bn' ? 'bn-BD' : 'en')
  return <section className="opsCard readinessCard">
    <div className="opsCardHeading"><h2>{ui.t('Room readiness', 'রুমের অবস্থা')}</h2><BedDouble size={19} /></div>
    <div className="readinessBody">
      <div className="readinessRing" style={{ background: rooms.length ? 'conic-gradient(' + segments.join(',') + ')' : '#dedcd2' }}>
        <div><strong>{number(rooms.length)}</strong><span>{ui.t('Rooms', 'রুম')}</span></div>
      </div>
      <dl className="roomLegend">{roomGroups.map(g => <div key={g.key}>
        <dt><i style={{ backgroundColor: g.color }} />{ui.t(g.en, g.bn)}</dt><dd>{number(counts[g.key])}</dd>
      </div>)}</dl>
    </div>
    <button className="opsCardLink" onClick={open}>{ui.t('Open room board', 'রুম বোর্ড খুলুন')} <ArrowUpRight size={16} /></button>
  </section>
}

export function StaffOverview({ ui, desk, kpis, financialView, open }: Props) {
  const { t } = ui
  const pending = desk.requests.filter((r: Row) => !['done', 'declined'].includes(r.status)).length
  return <div className="shiftOverview">
    {financialView && <section aria-label={t('Booking indicators', 'বুকিং সূচক')} className="shiftIndicators">
      {kpis.map(([label, value], i) => {
        const { bn, icon: Icon } = indicators[i]
        return <div className="shiftIndicator" key={label}>
          <div><Icon size={17} aria-hidden="true" /><span>{t(String(label), bn)}</span></div>
          <strong>{typeof value === 'number' ? value.toLocaleString(ui.lang === 'bn' ? 'bn-BD' : 'en') : value}</strong>
        </div>
      })}
    </section>}
    {financialView && desk.bookings.length >= 500 && <p className="caption">{t('Indicators use the 500 most recent booking records.', 'সূচকগুলো সর্বশেষ ৫০০টি বুকিং থেকে নেওয়া।')}</p>}
    <div className="shiftPanels">
      {desk.physicalRooms && <RoomReadiness rooms={desk.physicalRooms} ui={ui} open={() => open('Room board')} />}
      {desk.sales && <section className="opsCard">
        <div className="opsCardHeading"><h2>{t('Sales channels', 'বিক্রির মাধ্যম')}</h2><Store size={19} /></div>
        <div className="channelList">{channels.map(c => <div key={c.key}>
          <c.icon size={16} /><span>{t(c.en,c.bn)}</span><b className={desk.sales[c.key] ? 'channelOn' : 'channelOff'}>
            {desk.sales[c.key] ? t('Open', 'চালু') : t('Paused', 'বন্ধ')}
          </b>
        </div>)}</div>
        <button className="opsCardLink" onClick={() => open('Sales control')}>{t('Manage sales', 'বিক্রি নিয়ন্ত্রণ')} <ArrowUpRight size={16} /></button>
      </section>}
    </div>
    <section className="shiftService">
      <ConciergeBell size={24} /><div><h2>{t('Open service requests', 'চলমান সেবার অনুরোধ')}</h2>
        <p>{pending.toLocaleString(ui.lang === 'bn' ? 'bn-BD' : 'en')} {t('in the service queue', 'সেবার তালিকায়')}</p></div>
      <button className="opsCardLink" onClick={() => open('Service desk')}>{t('Open service desk', 'সেবা ডেস্ক খুলুন')} <ArrowUpRight size={16}/></button>
    </section>
  </div>
}
