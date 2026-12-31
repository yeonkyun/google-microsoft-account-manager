import { PageNotice, PageTitle } from '../../shared/ui/PageTitle'
import { LoadingHeader, LoadingPanel, Skeleton } from '../../shared/ui/Skeleton'
import { useParams } from 'react-router'
import { Link } from '../../app/links'
import { useView } from '../../app/Platform'
import { useCollection } from '../../app/useCollection'
import { day, shiftDay } from '../../shared/dates'
import { money, won } from '../../shared/money'
import { Retry } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { DataTable } from '../../shared/ui/DataTable'
import { SelectField, TextField } from '../../shared/ui/Field'
import {Metric,MetricGroup} from '../../shared/ui/MetricGroup'
import { HelpHeading } from '../../shared/ui/Help'
import s from '../../shared/ui/Page.module.css'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { TablePagination } from '../../shared/ui/TablePagination'
import type { Reminder } from '../settings/reminders'
import { Files } from './Files'
import { ExportButton } from '../../shared/ui/Export'
import { Costs } from '../cash/CostDialog'
import { Workspace } from './Workspace'
import { active, deals, reminderDates, shareLabel, through } from './calendar'
import { modes, planName, type Subscription } from './model'

const initial = { search:'', plan:'', deal:'', share:'', focus:'', page:1, order:'nextBill' }

export function Subscriptions() {
  const { data, error, refetch, isPending } = useCollection<Subscription>('/subscriptions')
  const [view,set] = useView('subscriptions',initial)
  const { search, plan, deal, share, focus, order } = view
  const all = data || []
  const today = day()
  const within = (date:string, days:number) => date >= today && date <= shiftDay(today,days)
  const filters = [
    { key:'', name:'전체 구독', match:() => true },
    { key:'shared', name:'가족 공유 중', match:(r:Subscription) => shareLabel(r,today) === '공유 중' },
    { key:'bill', name:'3일 내 결제 예정', match:(r:Subscription) => within(r.nextBill,3) && (!r.endsOn || r.nextBill <= r.endsOn) },
    { key:'benefit', name:'30일 내 혜택 종료', match:(r:Subscription) => within(r.benefitEnd,30) && active(r) },
  ]
  const predicate = filters.find(f => f.key === focus)?.match || filters[0].match
  const items = all.filter(row => predicate(row) &&
    (!share || share === shareLabel(row,today)) && (!plan || plan === row.planId) &&
    (!deal || deal === row.deal) && [row.email, row.plan.name,row.workspaceName].some(v => v.toLowerCase().includes(search.trim().toLowerCase())))
  const key = order === 'benefitEnd' ? 'benefitEnd' : 'nextBill'
  items.sort((a,b) => (a[key] || 'z').localeCompare(b[key] || 'z') || a.id.localeCompare(b.id))
  const shared = (r:Subscription) => {
    const label = shareLabel(r,today)
    return <StatusBadge tone={label === '공유 중' ? 'success':'neutral'}>{label}</StatusBadge>
  }
  const cycle = (r:Subscription) => r.cycle === 12 ? '매년':'매월'
  const benefit = (r:Subscription) => r.benefitEnd || (r.deal === 'regular' ? '—':'미확인')
  const size = 10
  const page = Math.max(1, Math.min(view.page,Math.ceil(items.length/size)))
  function filter(change:Partial<typeof view>) { set({ ...view, ...change, page:1 }) }
  return <div className={s.page}>
    <div className={s.heading}>
      <div><PageTitle>구독 관리</PageTitle></div>
      <div className={s.actions}>
        <ExportButton kind="subscriptions" rows={items.map(s => ({id:s.id,label:`${s.email} ${planName(s.plan)}`}))} />
        <Link className={s.secondary} to="/plans">요금제 목록</Link>
        <Link className={s.primary} to="/subscriptions/new">구독 추가</Link></div>
    </div>
    {(data || isPending) && <MetricGroup label="구독 요약" loading={isPending}>
      {filters.map(f => <button key={f.key} disabled={isPending} type="button" aria-pressed={focus === f.key}
        onClick={() => set({ ...initial,focus:f.key })}>
        <Metric label={f.name} value={all.filter(f.match).length} unit="건" loading={isPending} />
      </button>)}
    </MetricGroup>}
    <DataTable title="계정별 구독" heading="hidden" summary rows={items.slice((page-1)*size,page*size)}
      description={`계정 ${new Set(items.map(r => r.accountId)).size}개의 구독 ${items.length}건`}
      rowAction={r => ({to:`/subscriptions/${r.id}`,label:`${r.email} ${planName(r.plan)} 상세`,title:`${r.email}\n${planName(r.plan)}`})}
      loading={isPending} error={error ? {message:'구독을 불러오지 못했습니다.',retry:() => void refetch()}:undefined}
      emptyText={all.length ? '일치하는 구독이 없습니다.':'등록한 구독이 없습니다.'}
      filters={<>
        <TextField label="구독 검색" type="search" compact value={search} placeholder="계정, 요금제, 팀명" onChange={e => filter({search:e.target.value})} />
        <SelectField label="요금제" compact value={plan} onChange={e => filter({plan:e.target.value})}>
          <option value="">전체 요금제</option>
          {Array.from(new Map(all.map(r => [r.planId,planName(r.plan)])),([id,label]) => <option key={id} value={id}>{label}</option>)}
        </SelectField>
        <SelectField label="공유 여부" compact value={share} onChange={e => filter({share:e.target.value})}>
          <option value="">공유 여부</option>
          {['공유 중','개인','워크스페이스','시작 전','종료','보관'].map(label => <option key={label}>{label}</option>)}
        </SelectField>
        <SelectField label="혜택 구분" compact value={deal} onChange={e => filter({deal:e.target.value})}>
          <option value="">모든 혜택</option>
          {Object.entries(deals).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
        </SelectField>
        <SelectField label="정렬" compact value={order} onChange={e => filter({order:e.target.value})}>
          <option value="nextBill">결제일순</option><option value="benefitEnd">혜택 종료순</option>
        </SelectField>
        {(search || plan || share || deal || focus || order!==initial.order || page>1) &&
          <Button variant="secondary" onClick={() => set(initial)}>초기화</Button>}
      </>}
      cardColumns={[
        {header:'구독과 비용',cell:r => <div className={s.rowLink}>
          <strong>{planName(r.plan)}</strong><small>{r.email}</small>
          <small>{cycle(r)} {money(r.cost,r.plan.currency)}</small>
        </div>},
        {header:'공유와 일정',cell:r => <div className={s.rowMeta}>
          {shared(r)}<small>결제 {r.nextBill || '—'}</small><small>혜택 종료 {benefit(r)}</small>
        </div>},
      ]}
      columns={[
        { header:'관리 계정',min:199,max:325,cell:r => r.email },
        { header:'요금제',min:167,max:322,cell:r => <strong title={planName(r.plan)}>{planName(r.plan)}</strong> },
        { header:'결제 주기',min:95,max:160,cell:cycle },
        { header:'공급사 비용',min:116,max:187,align:'right',cell:r => money(r.cost,r.plan.currency) },
        { header:'공유',min:120,max:169,cell:shared },
        { header:'다음 결제일',min:110,max:211,align:'center',cell:r => r.nextBill || '—' },
        { header:'혜택 종료일',min:110,max:188,align:'center',cell:benefit },
      ]}
      footer={<TablePagination page={page} size={size} totalElements={items.length} onPageChange={next => set({ ...view,page:next })} />} />
  </div>
}

export function SubscriptionDetail() {
  const { id } = useParams()
  const { data, isPending, error, refetch } = useCollection<Subscription>('/subscriptions')
  const rules = useCollection<Reminder>('/reminders')
  if (isPending) return <div className={s.page}>
    <LoadingHeader title="구독 상세" actions={['구독 목록','요금제 보기','구독 수정']} />
    <div className={s.split}>
      <div className={s.page}>
        <LoadingPanel title="결제와 제공 기간" labels={['관리 계정','공유 방식','구독 시작일','확보한 이용일','다음 결제일','공급사 비용','유지 계획','실제 종료일','구매자 월 이용료']} />
        <LoadingPanel title="구독비 내역" action="구독비 기록" />
        <LoadingPanel title="증빙 파일" action="파일 업로드" />
      </div>
      <LoadingPanel title="구독 일정" />
    </div>
  </div>
  if (error) return <PageNotice><Retry message="구독 정보를 불러오지 못했습니다." onClick={() => void refetch()}>다시 시도</Retry></PageNotice>
  const row = data?.find(r => r.id === id)
  if (!row) return <PageNotice><Link to="/subscriptions">구독 목록으로 돌아가기</Link></PageNotice>
  const { plan } = row
  const dates = reminderDates(row,rules.data || [])
  return <div className={s.page}>
    <div className={s.heading}>
      <div><PageTitle>{planName(plan)}</PageTitle></div>
      <div className={s.actions}>
        <Link className={s.secondary} to="/subscriptions">구독 목록</Link>
        <Link className={s.secondary} to={`/plans/${row.planId}/edit`}>요금제 보기</Link>
        {!row.deleted && <Link className={s.primary} to={`/subscriptions/${row.id}/edit`}>구독 수정</Link>}
      </div>
    </div>
    {row.deleted && <p className={s.note}>관리 계정이 삭제되어 구독과 거래 이력만 남아 있습니다.</p>}
    {row.archived && !row.deleted && <p className={s.note}>보관한 계정의 구독입니다. 결제 일정과 알림은 구독의 실제 종료일을 따릅니다.</p>}
    {plan.workspace && !row.deleted && <Workspace key={row.id} row={row} />}
    {row.deal !== 'regular' && <p className={s.note}>혜택 종료일은 {row.benefitEnd || '미확인'}입니다. 일반 요금 전환 여부는 결제처에서 확인하세요.</p>}
    <div className={s.split}>
      <div className={s.page}>
        <section className={s.panel}>
        <div className={s.heading}><h2>결제와 제공 기간</h2><StatusBadge>{shareLabel(row)}</StatusBadge></div>
        <dl className={s.values}>
          <div><dt>관리 계정</dt><dd>{row.archived ? row.email :
            <Link to={`/accounts/${row.accountId}`}>{row.email}</Link>} ({deals[row.deal]})</dd></div>
          {plan.workspace && <div><dt>워크스페이스</dt><dd>{row.workspaceName}</dd></div>}
          {row.tiers.map(t => <div key={t.id}><dt>{t.name}</dt><dd>{t.count}석 {plan.perSeat && `(좌석당 ${money(t.cost,plan.currency)})`}</dd></div>)}
          <div><dt>공유 방식</dt><dd>{modes[plan.mode]}</dd></div>
          <div><dt>구독 시작일</dt><dd>{row.start}</dd></div>
          <div><dt>확보한 이용일</dt><dd>{row.paidThrough}까지</dd></div>
          <div><dt>다음 결제일</dt><dd>{row.nextBill || '미정'} ({row.cycle === 12 ? '매년':'매월'})</dd></div>
          <div><dt>공급사 비용</dt><dd>{money(row.cost,plan.currency)}</dd></div>
          <div><dt>유지 계획</dt><dd>{row.maintainUntil || '미정'}</dd></div>
          <div><dt>실제 종료일</dt><dd>{row.endsOn || '미정'}</dd></div>
          {!plan.workspace && plan.mode !== 'none' && <div><dt>구매자 월 이용료</dt><dd>{won(plan.monthlyWon)}</dd></div>}
        </dl>
        </section>
        <Costs key={`costs-${row.id}`} row={row} />
        {!row.deleted && <Files key={row.id} id={row.id} />}
      </div>
      <div className={s.page}>
        {plan.mode !== 'none' && <section className={s.panel}>
          <HelpHeading title="제공 가능 기한">확보한 기간과 유지 계획에 혜택 종료일과 실제 종료일을 반영합니다.</HelpHeading>
          <strong>{through(row) || '확인 필요'}</strong>
        </section>}
        <section className={s.panel}>
          <h2>구독 일정</h2>
          {dates.map(d => <div key={d.id}><strong>{d.name} {d.date}</strong><p className={s.muted}>{d.from}부터 표시</p></div>)}
          {rules.error ? <Retry message="알림 설정을 불러오지 못했습니다." onClick={() => rules.refetch()}>알림 다시 불러오기</Retry> :
            rules.isPending ? <Skeleton width="65%" /> : !dates.length && <p>표시할 알림이 없습니다.</p>}
          <Link className={s.secondary} to="/settings/reminders">알림 설정</Link>
        </section>
      </div>
    </div>
  </div>
}
