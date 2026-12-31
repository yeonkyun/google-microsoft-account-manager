import { PageTitle } from '../../shared/ui/PageTitle'
import { Alert } from '../../shared/ui/Alert'
import { Skeleton } from '../../shared/ui/Skeleton'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Link } from '../../app/links'
import { useView } from '../../app/Platform'
import { useCollection } from '../../app/useCollection'
import { day } from '../../shared/dates'
import { won } from '../../shared/money'
import { Button } from '../../shared/ui/Button'
import { DataTable, RowChoice } from '../../shared/ui/DataTable'
import { SelectField, TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import styles from './EnrollmentPage.module.css'
import type { Group } from '../groups/model'
import { through } from '../subscriptions/calendar'
import { type Plan, planName } from '../subscriptions/model'
import { candidates, firstPlan, type Quote, quote } from './quote'

export function Duration({months,onChange}:{months:number;onChange:(n:number) => void}) {
  const [custom,set] = useState(![1,3,6,9,12].includes(months))
  return <>
    <SelectField label="이용 기간" value={custom ? 'custom':months} onChange={e => {
      set(e.target.value === 'custom')
      if (e.target.value !== 'custom') onChange(Number(e.target.value))
    }}>
      {[1,3,6,9,12].map(n => <option key={n} value={n}>{n}개월</option>)}
      <option value="custom">직접 입력</option>
    </SelectField>
    {custom && <TextField label="개월 수" type="number" required min={1} max={12} value={months || ''}
      onChange={e => onChange(Number(e.target.value))} />}
  </>
}

export function PriceSummary({item:q,showAmount=true}:{item:Quote;showAmount?:boolean}) {
  return <div className={s.page}>
    <div className={s.heading}><strong>{q.name}</strong>{q.months}개월</div>
    <div className={s.heading}>월 {won(q.monthlyWon)} × {q.months}개월{q.deduction > 0 && <strong>{won(q.base)}</strong>}</div>
    {q.deduction > 0 && <div className={s.heading}>첫 회차 {q.days}일 차감<strong>−{won(q.deduction)}</strong></div>}
    <p className={s.muted}>{q.start} ~ {q.end}{q.firstEnd !== q.end && <><br />(첫 회차 종료 {q.firstEnd})</>}</p>
    {showAmount && <h2>안내 금액 {won(q.amount)}</h2>}
  </div>
}

export function Adjust({price,basis,change}:{price:Quote; basis:string; change:(value:string) => void}) {
  return <details open={basis !== price.start || undefined}>
    <summary>계산 변경</summary>
    <div className={s.page}>
      <TextField label="차감 기준일" type="date" min={price.cycleStart} max={price.firstEnd}
        value={basis === 'full' ? price.start:basis} disabled={basis === 'full'} onChange={e => change(e.target.value)} />
      <label className={s.check}>차감 없이 전액<input type="checkbox" checked={basis === 'full'}
        onChange={e => change(e.target.checked ? 'full':price.start)} /></label>
      <p className={s.muted}>{price.cycleStart}부터 기준일 전날까지 월 이용료의 1/30씩 뺍니다. 이용 시작일은 유지됩니다.</p>
    </div>
  </details>
}

export function Notice({text,expanded}:{text:string;expanded?:boolean}) {
  const [feedback,set] = useState('')
  const [failed,show] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      set('복사했습니다.')
      show(false)
    } catch {
      show(true)
      set('안내문을 직접 선택해 복사하세요.')
    }
  }
  return <>
    <Button variant="secondary" onClick={copy}>안내문 복사</Button>
    <span role="status">{feedback}</span>
    <details open={expanded || failed || undefined}>
      <summary>안내문 미리보기</summary>
      <textarea readOnly rows={expanded ? 7:4} aria-label="안내문" value={text} onFocus={e => e.target.select()} />
    </details>
  </>
}

export function Offer() {
  const [params] = useSearchParams()
  const groups = useCollection<Group>('/groups')
  const plans = useCollection<Plan>('/plans')
  const loading = plans.isPending || groups.isPending
  const available = plans.data?.filter(p => !p.workspace && p.mode !== 'none') || []
  const target = params.get('plan')
  const [view,set] = useView('offer',{plan:'',months:3,date:day(),id:'',basis:''},target ? {plan:target}:undefined)
  const planId = view.plan || params.get('plan') || firstPlan(available,groups.data || [])
  const {date,months} = view
  const rows = candidates(groups.data || [],planId,date,months)
  const selected = rows.find(r => r.id === view.id && r.count) || rows.find(r => r.count)
  const choice = (r:typeof rows[number],card=false) => <RowChoice
    label={card ? r.group.email : `${r.group.email} (${r.group.name})`}
    description={card && <>{r.group.name} / 빈자리 {r.count}석</>}
    checked={selected?.id === r.id} radioGroup="candidate" disabled={!r.count} onChange={() => update({id:r.id})} />
  const basis = view.basis || date
  const q = selected && quote(selected.sub,date,months,basis)
  function update(next:Partial<typeof view>) { set({...view,plan:planId,id:'',basis:'',...next}) }
  return <div className={s.page}>
    <div className={s.heading}><PageTitle>배정 후보 및 금액 확인</PageTitle><Link to="/buyers" className={s.secondary}>구매자 목록</Link></div>
    <div className={s.split}>
      <div className={s.page}>
        <section className={s.panel}><div className={styles.options}>
          <SelectField label="요금제" disabled={plans.isPending} value={planId} onChange={e => update({plan:e.target.value})}>
            {available.map(p => <option key={p.id} value={p.id}>{planName(p)}</option>)}
          </SelectField>
          <TextField label="초대 예정일" type="date" required value={date} onChange={e => update({date:e.target.value})} />
          <Duration months={months} onChange={months => update({months})} />
        </div></section>
        <DataTable title="관리 계정 선택" rows={rows} description={`배정 후보 ${rows.reduce((n,r) => n+r.count,0)}석 (기본 차감 기준)`}
          loading={loading} error={plans.error || groups.error
            ? {message:'배정 후보를 불러오지 못했습니다.',retry:() => { void groups.refetch(); void plans.refetch() }}:undefined}
          emptyText="이 요금제에 연결한 그룹이 없습니다."
          rowState={r => !r.count ? 'excluded':selected?.id === r.id ? 'selected':undefined}
          cardColumns={[
            {header:'그룹과 빈자리',cell:r => <div className={s.rowLink}>
              {choice(r,true)}
              {r.price && <small>첫 회차 종료 {r.price.firstEnd}</small>}
            </div>},
            {header:'금액과 제공 조건',cell:r => <div className={s.rowMeta}>
              {r.count && r.price ? <strong>{won(r.price.amount)}</strong> : null}
              <Link to={`/subscriptions/${r.id}`}>{r.reason}</Link>
            </div>},
          ]}
          columns={[
            {header:'가족 그룹 관리 계정',min:250,max:443,cell:r => choice(r)},
            {header:'빈자리',min:64,max:88,align:'center',cell:r => r.count ? `${r.count}석`:'—'},
            {header:'첫 회차 종료',min:100,max:126,align:'center',cell:r => r.price?.firstEnd || '—'},
            {header:'차감액',min:83,max:118,align:'right',cell:r => r.count && r.price ? won(r.price.deduction):'—'},
            {header:'예상 금액',min:86,max:128,align:'right',cell:r => r.count && r.price ? won(r.price.amount):'—'},
            {header:'제공 조건',min:110,max:142,cell:r => <Link to={`/subscriptions/${r.id}`}>{r.reason}</Link>},
          ]} help="조회와 복사로는 자리를 잡지 않습니다. 저장할 때 남은 자리를 다시 확인합니다." />
        <Link className={s.textLink} to="/groups">그룹과 정원 확인</Link>
      </div>
      <section className={s.panel}>
        <h2>예상 이용료</h2>
        {loading ? <><Skeleton width="64%" /><Skeleton height={28} width={110} /><Skeleton width="80%" /></> : selected?.price ? <>
          <strong>{selected.group.email}</strong>
          {selected.price.months !== months && <p className={s.note}>{through(selected.sub)}까지 제공 가능해 요청한 {months}개월 중 {selected.price.months}개월만 안내할 수 있습니다.</p>}
          {q ? <PriceSummary item={q} />:<Alert>첫 회차 안에서 기준일을 선택하세요.</Alert>}
          <Adjust price={selected.price} basis={basis} change={basis => set({...view,basis})} />
          {q && <Link className={s.primary} to="/buyers/new"
            state={{...view,plan:planId,id:selected.id,basis}}>구매자 등록</Link>}
          {q && <Notice key={q.amount} text={`${q.name} ${q.months}개월\n이용 기간 ${q.start} ~ ${q.end}\n안내 금액 ${won(q.amount)}`} />}
        </> : <p className={s.muted}>배정 가능한 상품과 날짜를 확인하세요.</p>}
      </section>
    </div>
  </div>
}
