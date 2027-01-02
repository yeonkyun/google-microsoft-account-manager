import {useState} from 'react'
import { Link } from '../../app/links'
import {useCollection} from '../../app/useCollection'
import {day} from '../../shared/dates'
import {won} from '../../shared/money'
import { Retry } from '../../shared/ui/Alert'
import {Button} from '../../shared/ui/Button'
import {Skeleton} from '../../shared/ui/Skeleton'
import {SelectField} from '../../shared/ui/Field'
import {useViewport} from '../../shared/ui/useViewport'
import down from '../../shared/ui/icons/row-open.svg'
import plus from '../../shared/ui/icons/plus.svg'
import search from '../../shared/ui/icons/search.svg'
import {Metric,MetricGroup} from '../../shared/ui/MetricGroup'
import { HelpHeading } from '../../shared/ui/Help'
import s from '../../shared/ui/Page.module.css'
import {statuses,type Account} from '../accounts/model'
import {ExpiryTable} from '../buyers/Expiring'
import type {Buyer} from '../buyers/model'
import {type Expiration,expirations,inUse,people} from '../buyers/usage'
import type {Charge,Rate} from '../cash/costs'
import {monthly} from '../cash/monthly'
import type {Group} from '../groups/model'
import type {Reminder} from '../settings/reminders'
import type {Subscription,Plan} from '../subscriptions/model'
import {TaskList} from './TaskList'
import {ForecastOrbit} from './ForecastOrbit'
import {buckets,capacity} from './summary'
import d from './Dashboard.module.css'

function watchCashEnd(list:HTMLDivElement | null) {
  const last = list?.lastElementChild
  if (!list || !last || !window.IntersectionObserver) return
  let observer:IntersectionObserver
  const observe = () => {
    observer?.disconnect()
    observer = new IntersectionObserver(([entry]) => {
      list.toggleAttribute('data-more',entry.intersectionRatio < 1)
    },{threshold:1,rootMargin:`0px 0px -${getComputedStyle(list).scrollMarginBottom}`})
    observer.observe(last)
  }
  observe()
  window.addEventListener('resize',observe)
  return () => {
    window.removeEventListener('resize',observe)
    observer.disconnect()
  }
}

function DashboardPreviews({rows,groups,days,loading,enabled}:{
  loading:boolean;enabled:boolean;rows:Expiration[];groups:Group[];days:number
}) {
  const viewport = useViewport()
  const [date,select] = useState('')
  const bars = buckets(rows.map(r => r.t.end),days)
  const active = bars.find(b => b.start === date && b.count)
  const shown = active ? rows.filter(r => r.t.end >= active.start && r.t.end <= active.end):rows
  const max = Math.max(1,...bars.map(b => b.count))
  const short = (d:string) => d.slice(5).replace('-','.')
  function label(start:string,end:string) {
    if (start === end) return start === bars[0].start ? '오늘':short(start)
    return `${short(start)}~${start.slice(0,7) === end.slice(0,7) ? end.slice(-2):short(end)}`
  }
  const filters = viewport === 'mobile'
    ? <SelectField compact label="만료 기간" disabled={loading} value={active?.start || ''} onChange={e => select(e.target.value)}>
        <option value="">전체 기간{!loading && ` (${rows.length}건)`}</option>
        {bars.filter(b => b.count).map(({start,end,count}) =>
          <option value={start} key={start}>{label(start,end)} ({count}건)</option>)}
      </SelectField>
    : loading ? <figure className={d.chart} aria-hidden="true">
        {[1,2,3,4,5,6,7,8].map(n => <div key={n}><Skeleton height={44} width="56%" /><Skeleton width="64%" /></div>)}
      </figure> : <figure className={d.chart} aria-label="기간별 만료 구독 수">
        {bars.map(({start,end,count}) => {
          const pressed = active?.start === start
          const period = start === end ? start:`${start} ~ ${end}`
          return <button key={start} type="button" data-peak={count === max || undefined}
            disabled={!count} aria-pressed={pressed}
            title={pressed ? '전체 기간 보기':`${period} 만료 ${count}건`}
            onClick={() => select(pressed ? '':start)}>
            <span><strong>{count}</strong>건</span><i style={{height:count*44/max}} />
            <time dateTime={start}>{label(start,end)}</time>
          </button>
        })}
      </figure>
  const previewSize = active ? shown.length : 4
  // PC에서 차트는 두 행 높이이고 만료 목록은 열 행을 넘으면 내부에서 스크롤한다.
  const visible = loading ? previewSize : Math.min(previewSize,shown.length,10)
  const taskSize = viewport === 'mobile' ? 3 :
    viewport === 'desktop' && enabled && visible > 0 ? visible + 2 : 5
  return <>
    <div className={d.expiry}>
      {enabled ? <ExpiryTable previewSize={previewSize} rows={shown} groups={groups}
        days={days} loading={loading} filters={(loading || rows.length > 0) && filters} /> :
        <section className={s.panel}><h2>만료 예정 구매자</h2><Link to="/settings/reminders">만료 알림이 꺼져 있습니다. 알림 설정 열기</Link></section>}
    </div>
    <div className={d.tasks}><TaskList previewSize={taskSize} /></div>
  </>
}

export function Dashboard() {
  const accounts = useCollection<Pick<Account,'id'|'accountStatus'>>('/account-options')
  const groups = useCollection<Group>('/groups')
  const plans = useCollection<Plan>('/plans')
  const buyers = useCollection<Buyer>('/buyers')
  const subscriptions = useCollection<Subscription>('/subscriptions')
  const rules = useCollection<Reminder>('/reminders')
  const charges = useCollection<Charge>('/charges')
  const rates = useCollection<Rate>('/rates')
  const failed = [accounts,groups,plans,buyers,subscriptions,rules,charges,rates].find(q => q.error)
  if (failed) return <Retry message="대시보드를 불러오지 못했습니다." onClick={() => failed.refetch()}>다시 시도</Retry>
  const buyersPending = buyers.isPending || groups.isPending
  const duePending = buyersPending || rules.isPending
  const seatsPending = groups.isPending || plans.isPending
  const cashPending = buyers.isPending || subscriptions.isPending || charges.isPending || rates.isPending
  const caption = <Skeleton width={112} />
  const today = day()
  const members = groups.data || []
  const reminder = rules.data?.find(r => r.kind === 'buyer')
  const days = reminder?.days ?? 0
  const due = duePending ? [] : expirations(buyers.data || [],members,days,today)
  const todayCount = people(due.filter(r => r.t.end === today))
  const active = buyersPending ? [] : (buyers.data || []).map(b => inUse(b,members,today)).filter(terms => terms.length)
  const flags = Object.entries(statuses).map(([status,name]) => ({
    status,name,count:(accounts.data || []).filter(a => a.accountStatus === status).length,
  }))
  const seats = capacity(members,plans.data || [],today)
  const cash = monthly(today.slice(0,7),buyers.data || [],subscriptions.data || [],charges.data || [],rates.data || [],today)
  const {income,expense,refund,forecast,unknown,pending,upcoming,overdue} = cash
  const estimated = upcoming.some(({s,value}) => s.plan.currency !== 'KRW' && value !== null && value > 0)
  return <div className={`${s.page} ${s.wide} ${d.dashboard}`}>
    <div className={`${s.heading} ${d.head}`}>
      <h1>대시보드</h1>
      <div className={s.actions}>
        <Link to="/quotes" className={s.secondary}><img src={search} height="16" alt="" />배정 후보</Link>
        <Link to="/buyers/new" className={s.primary}><img src={plus} alt="" />구매자 등록</Link>
      </div>
    </div>
    <MetricGroup className={d.metrics} label="운영 현황" loading={accounts.isPending || duePending || seatsPending}>
      <div>
        <Link to="/accounts?status=all"><Metric label="계정" value={accounts.data?.length ?? 0} unit="개" loading={accounts.isPending} /></Link>
        <div className={d.flags}>{accounts.isPending ? caption : flags.filter(f => f.count || f.status === 'active').map(f =>
          <Link key={f.status} data-status={f.status} to={`/accounts?status=${f.status}`}>{f.name} <span>{f.count}</span></Link>)}</div>
      </div>
      <Link to="/buyers/expiring?show=all">
        <Metric label={rules.isPending ? '만료 예정' : days ? `${days}일 내 만료 예정`:'오늘 만료 예정'}
          value={people(due)} unit="명" loading={duePending} hint={`오늘 ${todayCount}명 / 총 구독 ${due.length}건`} />
      </Link>
      <Link to="/buyers?show=active">
        <Metric label="이용 중인 구매자" value={active.length} unit="명" loading={buyersPending}
          hint={`이용 중인 구독 ${active.flat().length}건`} />
      </Link>
      <Link to="/groups?show=open">
        <Metric label="신규 배정 후보" value={seats.count} unit="석" loading={seatsPending}
          hint={`후보 ${seats.groups}그룹 / 확인 필요 ${seats.unknown}그룹`} />
      </Link>
    </MetricGroup>
    <div className={d.content}>
      <DashboardPreviews enabled={rules.isPending || !!reminder?.active} loading={duePending}
        rows={due} groups={members} days={days} />
      <section aria-busy={seatsPending} className={`${d.supply} ${s.panel}`}>
        <div className={s.heading}><HelpHeading title="상품별 배정 후보">같은 자리가 여러 상품에 포함될 수 있습니다.</HelpHeading><Link className={s.textLink} to="/quotes">금액 확인 ›</Link></div>
        {seatsPending ? <div className={d.plans}>
          {[1,2,3].map(n => <div key={n}><Skeleton width="72%" /><Skeleton height={5} /><Skeleton width="48%" /></div>)}
        </div> : seats.plans.length ? <div className={d.plans}>
          {seats.plans.map(p => <Link key={p.id} to={`/quotes?plan=${p.id}`}>
            <span title={p.name}>{p.name}</span><b>{p.count}석</b>
            <i><i style={{width:`${p.count*100/seats.count}%`}} /></i>
            <small>후보 그룹 {p.groups}개</small>
          </Link>)}
        </div> : <p>배정 가능한 자리가 없습니다. <Link className={s.textLink} to="/groups"><u>가족 그룹 확인</u></Link></p>}
      </section>
      <section aria-label="이번 달 입출금" aria-busy={cashPending} className={d.ledger}>
        <Link className={d.forecast} to="/cash?show=all">월말까지 결제 예정
          <strong>{cashPending ? <Skeleton width={134} height={24} /> : unknown && upcoming.length === unknown ? '환율 확인 필요':<>{estimated && '약 '}{won(forecast)}</>}</strong>
          <small>
            {cashPending ? caption : !upcoming.length && !overdue.length ? '이번 달 남은 결제가 없습니다.' :
              <span>예정 {upcoming.length}건{unknown > 0 && ` (환율 미확인 ${unknown}건 제외)`}</span>}
            {!cashPending && overdue.length > 0 && <span>기한 지난 결제 {overdue.length}건</span>}
          </small>
          <ForecastOrbit />
        </Link>
        <div className={d.cash} ref={watchCashEnd}>
          {!cashPending && <Button variant="secondary" size="small" onClick={e => {
            const list = e.currentTarget.parentElement
            list?.querySelector('a')?.focus({preventScroll:true})
            list?.scrollIntoView({block:'end'})
          }}>입출금 보기<img src={down} alt="" /></Button>}
          <Link to="/cash?show=입금">{Number(today.slice(5,7))}월 입금 <strong className={s.success}>{cashPending ? caption : won(income)}</strong></Link>
          <Link to="/cash?show=환불">환불 완료 <strong>{cashPending ? caption : won(refund)}</strong></Link>
          <Link to="/cash?show=구독비">확정 구독비{!cashPending && pending.length > 0 && ` (미확정 ${pending.length}건 제외)`} <strong>{cashPending ? caption : won(expense)}</strong></Link>
        </div>
      </section>
    </div>
  </div>
}
