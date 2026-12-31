import { PageNotice } from '../../shared/ui/PageTitle'
import { Alert, Retry } from '../../shared/ui/Alert'
import { LoadingField, LoadingHeader, LoadingPanel, Skeleton } from '../../shared/ui/Skeleton'
import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { Link, useNavigate } from '../../app/links'
import { usePlatform } from '../../app/Platform'
import { useCollection } from '../../app/useCollection'
import { useSave } from '../../app/useSave'
import { day, shiftDay, shiftMonth } from '../../shared/dates'
import { money, validCost, won } from '../../shared/money'
import { Button } from '../../shared/ui/Button'
import { SelectField, TextField } from '../../shared/ui/Field'
import { HelpHeading } from '../../shared/ui/Help'
import s from '../../shared/ui/Page.module.css'
import type { Reminder } from '../settings/reminders'
import { AccountPicker } from '../accounts/AccountPicker'
import { deals, reminderDates, seatCost, through } from './calendar'
import { type Contract, modes, type Plan, planName, type SeatTier, type Subscription, type SubscriptionInput } from './model'

type Owner = { id:string; email:string }
type Draft = Contract & { plan:Plan }
const tier = (name:string):SeatTier => ({ id:crypto.randomUUID(), name, count:1, cost:'0' })

export function SubscriptionEditor() {
  const { id } = useParams()
  const accounts = useCollection<Owner>('/account-options')
  const plans = useCollection<Plan>('/plans')
  const rules = useCollection<Reminder>('/reminders')
  const items = useCollection<Subscription>('/subscriptions')
  const queries = [accounts,plans,rules,items]
  if (queries.some(q => q.error)) return <PageNotice><Retry message="구독 등록 정보를 불러오지 못했습니다." onClick={() => queries.forEach(q => { void q.refetch() })}>다시 시도</Retry></PageNotice>
  if (!accounts.data || !plans.data || !rules.data || !items.data) return <div className={s.page}>
    <LoadingHeader title={id ? '구독 수정':'구독 추가'} actions={['취소',id ? '변경 저장':'구독 저장']} />
    <div className={s.split}>
      <div className={s.page}>
        <section className={s.panel}>
          <div className={s.fields}>
            <LoadingField label="관리 계정" /><LoadingField label="요금제" />
          </div>
          <p className={s.muted}><Skeleton width="76%" /></p>
          <Skeleton height={44} />
          {id && <Skeleton height={44} />}
        </section>
        <section className={s.panel}><h2>결제와 혜택 일정</h2>
          <div className={s.fields}>{['결제 주기','실제 구독료','구독 시작일','확보한 마지막 이용일','다음 결제일','유지 계획 종료일','적용 혜택','실제 종료일'].map(label =>
            <LoadingField key={label} label={label} />)}</div>
        </section>
      </div>
      <LoadingPanel title="오늘 할 일 표시" />
    </div>
  </div>
  const current = items.data.find(r => r.id === id)
  if (current?.deleted) return <PageNotice><Link to={`/subscriptions/${current.id}`}>삭제된 계정의 구독 이력 보기</Link></PageNotice>
  if (id && !current) return <PageNotice><Link to="/subscriptions">구독 목록으로 돌아가기</Link></PageNotice>
  if (!accounts.data.length && !current) return <PageNotice><Link to="/accounts/new">먼저 관리 계정을 등록하세요</Link></PageNotice>
  if (!plans.data.length) return <PageNotice><Link to="/plans/new">먼저 요금제를 등록하세요</Link></PageNotice>
  return <Editor key={id || 'new'} accounts={accounts.data} plans={plans.data} rules={rules.data} current={current} />
}

function firstSchedule(start:string,cycle:number) {
  if (start.length !== 10 || start > shiftMonth('9999-12-31',-cycle)) return { nextBill:'',paidThrough:'' }
  const nextBill = shiftMonth(start,cycle)
  return { nextBill,paidThrough:shiftDay(nextBill,-1) }
}

function initial(plan:Plan, accountId:string):Draft {
  const start = day()
  return { plan, platformId:plan.platformId, planId:plan.id, accountId, version:0, id:'',
    start, ...firstSchedule(start,plan.cycle), maintainUntil:'', endsOn:'', cost:plan.cost, cycle:plan.cycle,
    benefitEnd:'', deal:'regular', custom:{}, sharing:false, verified:false, workspaceName:'', tiers:plan.workspace ? [tier('Standard')] : [] }
}

function Editor({ accounts,plans,rules,current }: {
  accounts:Owner[]; plans:Plan[]; rules:Reminder[]; current?:Subscription
}) {
  const [params] = useSearchParams()
  const { platform, views } = usePlatform()
  const { save, busy, error } = useSave()
  const navigate = useNavigate()
  const [{plan,...draft},set] = useState<Draft>(() => {
    if (!current) return initial(plans[0],params.get('account') || '')
    const { email,archived,...data } = current
    return data
  })
  const { workspace,perSeat,currency } = plan
  const cost = perSeat ? seatCost(draft.tiers,currency) : draft.cost
  const valid = validCost(cost,currency)
  const linked = rules.filter(r => plan.reminderIds.includes(r.id))
  const preview = { ...draft,plan,email:'',archived:false }
  const dates = reminderDates(preview,linked)
  function update(changes:Partial<Contract>) { set({ ...draft,plan,...changes }) }
  function price(id:string, changes:Partial<SeatTier>) {
    update({ tiers:draft.tiers.map(t => t.id === id ? { ...t,...changes } : t) })
  }
  function timing(start:string,cycle:number) {
    update({ start,cycle,...(current ? {} : firstSchedule(start,cycle)) })
  }
  async function submit() {
    const result = await save<Contract>(current ? `/subscriptions/${draft.id}`:'/subscriptions',
      { ...draft,cost,planVersion:plan.version } satisfies SubscriptionInput,current ? 'PATCH':'POST')
    if (!result) return
    if (!current) views.delete(`${platform.id}:subscriptions`)
    navigate(`/subscriptions/${result.id}`,{replace:true})
  }

  return <form className={s.page} onSubmit={e => { e.preventDefault(); void submit() }}>
    <div className={s.heading}>
      <HelpHeading level="h1" title={current ? '구독 수정':'구독 추가'}>이미 등록한 구독과 결제 일정을 기록합니다.</HelpHeading>
      <div className={s.actions}>
        <Link className={s.secondary} to={current ? `/subscriptions/${current.id}`:'/subscriptions'}>취소</Link>
        <Button type="submit" loading={busy} disabled={!valid}>{current ? '변경 저장':'구독 저장'}</Button>
      </div>
    </div>
    {error && <Alert className={s.error}>{error.message}</Alert>}
    <div className={s.split}>
      <div className={s.page}>
        <section className={s.panel}>
          <div className={s.fields}>
            <AccountPicker accounts={accounts} value={draft.accountId} lockedEmail={current?.email}
              onChange={accountId => update({accountId})} />
            <SelectField label="요금제" value={draft.planId} disabled={!!current} onChange={e => {
              const next = plans.find(p => p.id === e.target.value)
              if (next) set(initial(next,draft.accountId))
            }}>
              {plans.map(p => <option key={p.id} value={p.id}>{planName(p.id === plan.id ? plan : p)}</option>)}
            </SelectField>
          </div>
          <p className={s.muted}>{platform.name} {modes[plan.mode]} ({perSeat ? '좌석별 과금' : money(plan.cost,currency)})
            {!workspace && plan.mode !== 'none' && `, 구매자 월 ${won(plan.monthlyWon)}`}
          </p>
          {linked.length > 0 && <p className={s.muted}>알림 {linked.map(r => r.name).join(', ')}</p>}
          {workspace ? <TextField required label="워크스페이스 이름" value={draft.workspaceName} onChange={e => update({workspaceName:e.target.value})} /> :
            plan.mode !== 'none' && <>
              <label className={s.check}>가족 공유 사용<input type="checkbox" checked={draft.sharing} onChange={e => update({sharing:e.target.checked})} /></label>
              {draft.sharing && <label className={s.check}>유료 제공 권한과 상품 조건을 확인함<input type="checkbox" checked={draft.verified}
                onChange={e => update({verified:e.target.checked})} /></label>}
            </>}
        </section>
        {workspace && <section className={s.panel}>
          <div className={s.heading}><h2>구매한 좌석</h2>
            <Button size="small" variant="secondary" onClick={() => update({tiers:[...draft.tiers,tier('')]})}>등급 추가</Button></div>
          {draft.tiers.map((t,i) => <div className={s.fields} key={t.id}>
            <TextField required label={`좌석 등급 ${i+1}`} name="tierName" value={t.name} onChange={e => price(t.id,{ name:e.target.value })} />
            <TextField required type="number" label={`구매 수량 ${i+1}`} min={1} step={1} name="quantity" value={t.count || ''} onChange={e => price(t.id,{count:Number(e.target.value)})} />
            {perSeat && <TextField required label={`좌석 단가 ${i+1} (${currency})`} name="unitCost" inputMode="decimal" value={t.cost}
              onChange={e => price(t.id,{cost:e.target.value})} error={validCost(t.cost,currency) ? '' : '단가를 확인하세요.'} />}
            {draft.tiers.length > 1 && <Button size="small" variant="secondary" onClick={() => update({tiers:draft.tiers.filter(other => t.id !== other.id)})}>등급 제거</Button>}
          </div>)}
        </section>}
        <section className={s.panel}>
          <h2>결제와 혜택 일정</h2>
          <div className={s.fields}>
            <SelectField label="결제 주기" value={draft.cycle} onChange={e => timing(draft.start,Number(e.target.value))}>
              <option value={1}>매월</option><option value={12}>매년</option>
            </SelectField>
            {!perSeat && <TextField label={`실제 구독료 (${currency})`} required inputMode="decimal" name="cost" value={draft.cost}
              error={valid ? '' : '금액을 확인하세요.'} onChange={e => update({cost:e.target.value})} />}
            <TextField label="구독 시작일" required type="date" value={draft.start} onChange={e => timing(e.target.value,draft.cycle)} />
            <TextField label="확보한 마지막 이용일" required type="date" min={draft.start} value={draft.paidThrough} onChange={e => update({paidThrough:e.target.value})} />
            <TextField label="다음 결제일" type="date" min={draft.start} value={draft.nextBill} onChange={e => update({nextBill:e.target.value})} />
            <TextField label="유지 계획 종료일" type="date" min={draft.start} value={draft.maintainUntil} onChange={e => update({maintainUntil:e.target.value})} />
            <SelectField label="적용 혜택" value={draft.deal} onChange={e => update({deal:e.target.value as Contract['deal'],benefitEnd:''})}>
              {Object.entries(deals).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
            </SelectField>
            {draft.deal !== 'regular' && <TextField label="혜택 종료일" type="date" min={draft.start} value={draft.benefitEnd} onChange={e => update({benefitEnd:e.target.value})} />}
            {linked.filter(r => r.kind === 'custom').map(r => <TextField key={r.id} type="date" label={r.name} value={draft.custom[r.id] || ''}
              onChange={e => update({custom:{ ...draft.custom,[r.id]:e.target.value }})} />)}
            <TextField label="실제 종료일" type="date" min={draft.start} value={draft.endsOn} onChange={e => update({endsOn:e.target.value})} />
          </div>
        </section>
      </div>
      <aside className={s.panel} aria-label="구독 미리보기">
        {plan.mode !== 'none' && <>
          <HelpHeading title={workspace ? '구독 비용 예상':'제공 가능 기한'}>
            {workspace ? '구매한 전체 좌석을 합산합니다. 저장해도 실제 좌석 수는 바뀌지 않습니다.'
              : '유지 계획과 확인한 혜택 한도, 종료일을 함께 반영합니다.'}
          </HelpHeading>
          <strong>{workspace ? `${draft.tiers.reduce((sum,t) => sum+t.count,0)}석 (${valid ? money(cost,currency):'단가 확인'})`
            : through(preview) || '확인 필요'}</strong>
        </>}
        <h2>오늘 할 일 표시</h2>
        {dates.map(d => <p key={d.id}>{d.name} ({d.from}부터)</p>)}
        {!dates.length && <p>날짜를 입력한 알림이 없습니다.</p>}
      </aside>
    </div>
  </form>
}
