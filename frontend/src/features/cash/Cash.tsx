import { PageNotice, PageTitle } from '../../shared/ui/PageTitle'
import {type ReactNode,useLayoutEffect,useMemo,useRef,useState} from 'react'
import { useSearchParams } from 'react-router'
import { Link } from '../../app/links'
import {usePlatform,useView} from '../../app/Platform'
import {useCollection} from '../../app/useCollection'
import {day,shiftMonth} from '../../shared/dates'
import {money,won} from '../../shared/money'
import { Retry } from '../../shared/ui/Alert'
import {Button} from '../../shared/ui/Button'
import down from '../../shared/ui/icons/row-open.svg'
import {ExportButton} from '../../shared/ui/Export'
import {Skeleton} from '../../shared/ui/Skeleton'
import {DataTable} from '../../shared/ui/DataTable'
import {TextField,SelectField} from '../../shared/ui/Field'
import {Metric,MetricGroup} from '../../shared/ui/MetricGroup'
import s from '../../shared/ui/Page.module.css'
import {StatusBadge} from '../../shared/ui/StatusBadge'
import {TablePagination} from '../../shared/ui/TablePagination'
import type {Buyer} from '../buyers/model'
import type {Subscription} from '../subscriptions/model'
import {CashChart,type ChartView} from './CashChart'
import c from './CashChart.module.css'
import {CostDialog,RateDialog,RateFields} from './CostDialog'
import {type Rate,type Charge,initialRate,rateLabel} from './costs'
import {monthly} from './monthly'

const initialChart:ChartView = {period:'월',type:'입금'}

function ForecastPanel({title,amount,children}:{title:string;amount?:string;children:ReactNode}) {
  const list=useRef<HTMLElement>(null)
  const [more,setMore]=useState(false)
  useLayoutEffect(() => {
    const el=list.current
    if (!el || !window.ResizeObserver) return
    const update=() => {
      const overflow=el.scrollHeight-el.clientHeight
      el.tabIndex=overflow > 1 ? 0:-1
      setMore(overflow > 1 && overflow-el.scrollTop > 1)
    }
    const resize=new ResizeObserver(update)
    resize.observe(el)
    if (el.firstElementChild) resize.observe(el.firstElementChild)
    el.addEventListener('scroll',update)
    return () => {
      resize.disconnect()
      el.removeEventListener('scroll',update)
    }
  },[])
  function advance() {
    const el=list.current
    if (!el) return
    // 끊긴 항목의 계정과 금액을 다음 화면에서도 함께 읽도록 한 줄을 남긴다.
    el.scrollBy({top:Math.max(1,el.clientHeight-48)})
    if (el.scrollHeight-el.clientHeight-el.scrollTop <= 1) el.focus({preventScroll:true})
  }
  return <section className={`${s.scrollPanel} ${c.forecast}`} aria-label={title} aria-busy={!amount}>
    <div className={c.forecastHeader}>
      <h2>{title}</h2>
      {amount ? <strong>{amount}</strong>:<Skeleton width={130} height={18} />}
      <Button variant="soft" size="small" onClick={advance} disabled={!more}>아래 더 보기<img src={down} alt="" /></Button>
    </div>
    <section className={c.schedule} ref={list} data-more={more || undefined} aria-label="결제 예정 목록">
      <div className={s.page}>{amount ? children:<><Skeleton width="80%" /><Skeleton width="55%" /></>}</div>
    </section>
  </section>
}

export function Cash() {
  const {platform} = usePlatform()
  const buyers = useCollection<Buyer>('/buyers')
  const subs = useCollection<Subscription>('/subscriptions')
  const charges = useCollection<Charge>('/charges')
  const rates = useCollection<Rate>('/rates')
  const today = day()
  const now = today.slice(0,7)
  const [params] = useSearchParams()
  const initial = params.get('show')
  const [view,set] = useView('cash',{month:now,search:'',type:'',page:1,chart:initialChart},
    initial ? {type:['입금','환불','구독비'].includes(initial) ? initial:''}:undefined)
  const {month,search,type,chart} = view
  const [rate,setRate] = useState<Rate>()
  const [edit,setEdit] = useState<{row:Subscription;charge?:Charge}>()
  const data = useMemo(() => monthly(month,buyers.data || [],subs.data || [],charges.data || [],rates.data || [],today),
    [month,buyers.data,subs.data,charges.data,rates.data,today])
  const failed = [buyers,subs,charges,rates].find(q => q.error)
  if (failed) return <PageNotice><Retry message="정산 자료를 불러오지 못했습니다." onClick={() => failed.refetch()}>다시 시도</Retry></PageNotice>
  const loading = buyers.isPending || subs.isPending || charges.isPending || rates.isPending
  const all = subs.data || []
  const {rows,income,refund,expense,net,upcoming,overdue,forecast,unknown,pending} = data
  const amount = (r:typeof rows[number]) => <strong title={won(r.value)} className={r.value > 0 ? s.success:undefined}>{r.value > 0 && '+'}{won(r.value)}</strong>
  const results = loading ? [] : rows.filter(r => (!type || r.type === type) && r.target.toLowerCase().includes(search.trim().toLowerCase()))
  const page = Math.min(view.page,Math.ceil(results.length/10) || 1)
  const months = new Set([month,...Array.from({length:14},(_,i) => shiftMonth(today,1-i).slice(0,7))])
  for (const b of buyers.data || []) for (const p of b.payments) {
    months.add(p.date.slice(0,7))
    for (const r of p.refunds || []) if (r.date) months.add(r.date.slice(0,7))
  }
  for (const c of charges.data || []) months.add(c.date.slice(0,7))
  for (const sub of all) if (sub.nextBill) months.add(sub.nextBill.slice(0,7))
  const currencies = loading ? [] : [...new Set(all.map(r => r.plan.currency))].filter(c => c !== 'KRW')
  const current = (currency:string) => rates.data?.find(r => r.currency === currency)
  function selectMonth(month:string) {
    set({...view,month,page:1,chart:{period:chart.period,type:chart.type}})
  }
  const show = (type:string) => set({...view,type,search:'',page:1})
  return <div className={`${s.page} ${s.wide}`}>
    <div className={s.heading}>
      <div><PageTitle>월별 정산</PageTitle></div>
      <div className={s.actions}>
        <SelectField compact label="정산 월" value={month} onChange={e => selectMonth(e.target.value)}>
          {[...months].sort().reverse().map(m => <option value={m} key={m}>{m.slice(0,4)}년 {Number(m.slice(-2))}월</option>)}
        </SelectField>
        <Link to="/subscriptions" className={s.secondary}>구독비 기록</Link>
      </div>
    </div>
    <MetricGroup label="입출금 요약" loading={loading}>
      <button type="button" disabled={loading} aria-pressed={type==='입금'} onClick={() => show('입금')}>
        <Metric label="실제 입금" value={won(income)} className={s.success} hint="선납과 미배정 포함" loading={loading} />
      </button>
      <button type="button" disabled={loading} aria-pressed={type==='환불'} onClick={() => show('환불')}>
        <Metric label="송금한 환불" value={won(refund)} className={s.error} hint="송금 완료일 기준" loading={loading} />
      </button>
      <button type="button" disabled={loading} aria-pressed={type==='구독비'} onClick={() => show('구독비')}>
        <Metric label="확정 구독비" value={won(expense)} hint={`청구 미확정 ${pending.length}건 제외`} loading={loading} />
      </button>
      <button type="button" disabled={loading} onClick={() => show('')}>
        <Metric label="기록 기준 입출금 차액" value={won(net)} hint="입금 − 환불 − 구독비" loading={loading} />
      </button>
    </MetricGroup>
    <div className={`${s.split} ${c.layout}`}>
      <CashChart key={month} month={month} today={today} ledger={data.ledger} unconfirmed={data.unconfirmed} loading={loading}
        view={chart} onChange={chart => set({...view,chart})} />
      <div className={`${s.page} ${c.transactions}`}>
        <DataTable title="거래 내역" heading="hidden" summary loading={loading}
          description={`${platform.name} 거래 ${results.length}건 (거래일 기준)`}
          rowAction={r => r.path ? {to:r.path,label:`${r.target} ${r.date} ${r.type} 상세`,title:`${r.target}\n${won(r.value)}`} : undefined}
          filters={<>
            <TextField compact type="search" label="거래 검색" value={search} placeholder="구매자, 입금자, 계정" onChange={e => set({...view,search:e.target.value,page:1})} />
            <SelectField compact label="거래 구분" value={type} onChange={e => set({...view,type:e.target.value,page:1})}>
              <option value="">전체 거래</option><option>입금</option><option>환불</option><option>구독비</option>
            </SelectField>
            <ExportButton kind="cash" month={month}
              rows={results.map(r => ({id:r.id,label:`${r.date} ${r.type} ${won(r.value)} (${r.target})`}))} />
          </>} rows={results.slice((page-1)*10,page*10)}
          cardColumns={[
            {header:'대상과 거래일',cell:r => <div className={s.rowLink}>
              <strong>{r.target}</strong><small><time dateTime={r.date}>{r.date.slice(5).replace('-','.')}</time> {r.type}</small>
            </div>},
            {header:'금액과 상태',cell:r => <div className={s.rowMeta}>{amount(r)}<small>{r.status}</small></div>},
          ]}
          columns={[
            {header:'거래일',min:80,max:153,cell:r => <time dateTime={r.date}>{r.date.slice(5).replace('-','.')}</time>},
            {header:'구분',min:82,max:132,cell:r => <StatusBadge tone={r.type === '입금' ? 'success':r.type === '환불' ? 'danger':'neutral'}>{r.type}</StatusBadge>},
            {header:'대상',min:190,max:475,cell:r => <span title={r.target}>{r.target}</span>},
            {header:'거래 금액',min:110,max:182,align:'right',cell:amount},
            {header:'상태',min:95,max:144,cell:r => r.status},
          ]} emptyText="조건에 맞는 거래가 없습니다."
          footer={<TablePagination page={page} totalElements={results.length} size={10} onPageChange={page => set({...view,page})} />} />
        <p className={s.muted}>메모로 남긴 반환이나 미확정 구독비가 있으면 실제 잔액과 다를 수 있습니다.</p>
      </div>
      <div className={s.page}>
        {!loading && pending.length > 0 && <section className={s.scrollPanel}>
          <h2>카드 청구 미확정 {pending.length}건</h2>
          {pending.map(c => {
            const row = all.find(s => s.id === c.subscriptionId)
            return <div key={c.id} className={s.page}>
              <div>{row?.email || c.name}<p className={s.muted}>{c.date} {money(c.cost,c.currency)} 결제</p></div>
              {row && <Button variant="soft" size="small" onClick={() => setEdit({row,charge:c})}>실제 청구액 입력</Button>}
            </div>
          })}
        </section>}
        {month >= now && <ForecastPanel key={month} title={`${month === now ? '월말까지':'선택한 달'} 결제 예정`}
          amount={loading ? undefined:`${unknown === upcoming.length && unknown ? '환율 확인 필요':`약 ${won(forecast)}`} (${upcoming.length}건)`}>
          {unknown > 0 && <p className={s.note}>환율 미확인 {unknown}건은 합계에서 제외했습니다.</p>}
          {upcoming.map(({s:row,value,rate}) => <div key={row.id}>
            <div className={s.heading}><Link to={`/subscriptions/${row.id}`}>{row.email}</Link>
              <strong>{value === null ? '미확인':won(value)}</strong></div>
            <p className={s.muted}>{row.nextBill} {money(row.cost,row.plan.currency)} {rate && `(${rate.date} 환율)`}</p>
            {row.nextBill === today && <Button variant="soft" size="small" onClick={() => setEdit({row})}>결제 확인</Button>}
          </div>)}
          {currencies.map(c => {
            const stored = current(c)
            return <Button key={c} variant="secondary" onClick={() => setRate(stored || initialRate(c))}>
              {stored ? `${rateLabel(stored)} 변경`:`${c} 환율 입력`}
            </Button>
          })}
        </ForecastPanel>}
        {!loading && month === now && overdue.length > 0 && <section className={s.scrollPanel}><h2>기한 지난 결제 {overdue.length}건</h2>
          {overdue.map(row => <div className={s.heading} key={row.id}>
            <div>{row.email}<p className={s.muted}>{row.nextBill} {row.plan.name}</p></div>
            <Button variant="secondary" size="small" onClick={() => setEdit({row})}>결제 확인</Button>
          </div>)}
        </section>}
      </div>
    </div>
    {edit && <CostDialog {...edit} scheduled defaultRate={current(edit.row.plan.currency)} close={() => setEdit(undefined)} />}
    {rate && <RateDialog title={`${rate.currency} 예상 환율`} rate={rate} close={() => setRate(undefined)}>
      <RateFields rate={rate} set={setRate} required />
    </RateDialog>}
  </div>
}
