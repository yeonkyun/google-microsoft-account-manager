import { PageNotice, PageTitle } from '../../shared/ui/PageTitle'
import { Alert, Retry } from '../../shared/ui/Alert'
import { LoadingField, LoadingPanel, LoadingStatus } from '../../shared/ui/Skeleton'
import { useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { Link, useNavigate } from '../../app/links'
import { usePlatform } from '../../app/Platform'
import { useCollection } from '../../app/useCollection'
import { useSave } from '../../app/useSave'
import { day } from '../../shared/dates'
import { won } from '../../shared/money'
import { Button } from '../../shared/ui/Button'
import { Dialog, DialogActions } from '../../shared/ui/Dialog'
import { SelectField, TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import { useViewport } from '../../shared/ui/useViewport'
import { type Group, vacancies } from '../groups/model'
import { through } from '../subscriptions/calendar'
import { type Plan, planName } from '../subscriptions/model'
import styles from './EnrollmentPage.module.css'
import { LoadingContacts } from './Contacts'
import { Identify } from './Identify'
import {type Buyer, canLink, type Enrollment, existingSeat} from './model'
import { Adjust, Duration, PriceSummary } from './Offer'
import { PaymentFields, paymentFrom } from './PaymentFields'
import { candidates, firstPlan, quote, type Quote } from './quote'

type Options = {plan:string; id:string; months:number; date:string; basis:string; buyer?:string; choice?:string}

export function EnrollmentPage() {
  const { state } = useLocation()
  const {platform} = usePlatform()
  const navigate = useNavigate()
  const mobile = useViewport() === 'mobile'
  const [step,go] = useState(1)
  const heading = useRef<HTMLHeadingElement>(null)
  const groups = useCollection<Group>('/groups')
  const buyers = useCollection<Buyer>('/buyers')
  const plans = useCollection<Plan>('/plans')
  const {busy,error,clear,saveOnce,recovery} = useSave()
  const [draft,set] = useState<Options>({plan:'',id:'',months:3,date:day(),basis:'',...state})
  const [more,add] = useState<string[]>([])
  const [paid,pay] = useState(false)
  const [pending,confirm] = useState<Enrollment>()
  const {date,months,id,basis,choice = ''} = draft
  const buyer = buyers.data?.find(b => b.id === draft.buyer)
  const memberId = choice && choice !== 'new' ? choice:undefined
  const seat = buyer?.seats.find(m => m.id === memberId)
  const reuse = seat && groups.data?.find(g => g.id === seat.groupId)
  const existing = reuse && buyer && memberId ? existingSeat(reuse,buyer,memberId):undefined
  const pool = existing ? [existing.group]:groups.data || []
  const available = plans.data?.filter(p => !p.workspace && p.mode !== 'none' &&
    (!existing || existing.group.subscriptions.some(s => s.planId === p.id))) || []
  const plan = draft.plan || firstPlan(available,pool)
  const rows = candidates(pool,plan,date,months).filter(r => r.count > 0)
  const selected = id ? rows.find(r => r.id === id):rows[0]
  const group = selected?.group
  const seatInfo = (count:number) => existing ? `기존 ${existing.seat.slot}번 자리`:`빈자리 ${count}석`
  const extras = group?.subscriptions.filter(s => s.id !== selected?.id && vacancies(group,s.id,date).count > 0) || []
  const lines = [selected && quote(selected.sub,date,months,basis || date),
    ...extras.filter(s => more.includes(s.id)).map(s => quote(s,date,months))].filter((q):q is Quote => !!q)
  const needsSeat = buyer?.seats.some(m => m.status !== 'released') && !choice
  const invalid = !selected || lines.length !== 1+more.length || needsSeat || (!!memberId && !existing) || (!!draft.buyer && !buyer)
  const total = lines.reduce((n,q) => n+q.amount,0)

  function update(change:Partial<Options>) {
    add([])
    set({...draft,plan,id:'',basis:'',...change})
  }
  function move(next:number) {
    go(next)
    heading.current?.focus({preventScroll:true})
    window.scrollTo(0,0)
  }
  function review(form:HTMLFormElement) {
    if (!buyer && !form.elements.namedItem('value')) return
    if (mobile) {
      const field = form.querySelector<HTMLInputElement | HTMLSelectElement>('input:invalid, select:invalid')
      const target = Number(field?.closest<HTMLElement>('[data-step]')?.dataset.step)
      if (field && target <= step) {
        if (target !== step) move(target)
        requestAnimationFrame(() => field.reportValidity())
        return
      }
      if (step < 3) {
        if (step === 1 || !invalid) move(step + 1)
        return
      }
    }
    if (!group || invalid) return
    clear()
    const data = new FormData(form)
    const buyerId = String(data.get('buyerId') || '')
    confirm({platformId:platform.id,groupId:group.id,version:group.version,lines,
      memberId,newSeat:choice === 'new',
      email:String(data.get('email')).trim(),payer:String(data.get('payer')).trim(),
      buyerId:buyerId || undefined,confirmed:data.has('confirmed'),
      contact:buyerId ? undefined:{channelId:String(data.get('channelId')),value:String(data.get('value'))},
      payment:paid ? paymentFrom(data):undefined})
  }
  function showBuyer(saved:{id:string}) {
    navigate(`/buyers/${saved.id}`,{replace:true})
  }
  async function submit(input:Enrollment) {
    const saved = await saveOnce<{id:string}>('/enrollments',input)
    if (saved) showBuyer(saved)
  }
  const unresolved = recovery(showBuyer)
  const loading = buyers.isPending || groups.isPending || plans.isPending
  const header = <div className={s.heading} aria-busy={loading}>
    <PageTitle ref={heading} tabIndex={-1}>구매자 등록</PageTitle>
    {loading && <LoadingStatus>구매자 등록 정보를 불러오는 중입니다.</LoadingStatus>}
    <div className={s.actions}>
      {mobile && <strong className={styles.position} aria-live="polite">{step} / 3</strong>}
      <Link className={s.secondary} to="/buyers">취소</Link>
      {!mobile && <Button type="submit" form="enroll" disabled={loading || invalid}>금액 확인</Button>}
    </div>
  </div>
  if (loading) return <div className={`${s.page} ${s.wide}`}>
    {header}
    {mobile && <div className={styles.progress} aria-hidden="true"><span data-complete="true" /><span /><span /></div>}
    <div className={`${s.split} ${styles.form}`}>
      <div className={s.page}>
        <section className={s.panel}>
          <h2>구매자 정보</h2>
          <TextField label="기존 구매자 검색" type="search" disabled />
          <div className={s.criteria} data-contact><LoadingContacts /></div>
          <div className={s.fields}>
            <LoadingField label="입금자명" /><LoadingField label="초대 이메일" />
          </div>
        </section>
        {!mobile && <LoadingPanel title="구독 및 자리 배정" />}
      </div>
      {!mobile && <LoadingPanel title="청구 내역" />}
    </div>
  </div>
  if (buyers.error || groups.error || plans.error) return <PageNotice><Retry message="구매자 등록 정보를 불러오지 못했습니다." onClick={() => {
    void buyers.refetch(); void groups.refetch(); void plans.refetch()
  }}>등록 정보 다시 불러오기</Retry></PageNotice>
  return <div className={`${s.page} ${s.wide}`}>
    {header}
    {mobile && <div className={styles.progress} aria-hidden="true">
      {[1,2,3].map(n => <span key={n} data-complete={step >= n} />)}
    </div>}
    <form className={`${s.split} ${styles.form}`} noValidate={mobile} onSubmit={e => {e.preventDefault(); review(e.currentTarget)}} id="enroll">
      <div className={s.page} hidden={mobile && step === 3}>
        <div data-step="1" hidden={mobile && step !== 1}>
          <Identify groups={groups.data || []} buyers={buyers.data || []} selected={buyer} choice={choice}
            select={b => draft.choice ? update({buyer:b?.id,choice:'',plan:''}):set({...draft,buyer:b?.id})}
            choose={choice => choice === 'new' && !draft.choice ? set({...draft,choice}):update({choice,plan:''})} />
        </div>
        <section data-step="2" hidden={mobile && step !== 2} className={s.panel}>
          <h2>구독 및 자리 배정</h2>
          <div className={styles.options}>
            <SelectField label="요금제" value={plan} onChange={e => update({plan:e.target.value})}>
              {available.map(p => <option value={p.id} key={p.id}>{planName(p)}</option>)}
            </SelectField>
            <TextField label={existing ? '이용 시작일':'초대 예정일'} type="date" required value={date} onChange={e => update({date:e.target.value})} />
            <Duration months={months} onChange={months => update({months})} />
          </div>
          <SelectField label="가족 그룹 관리 계정" value={selected?.id || ''} onChange={e => update({id:e.target.value})}>
            {!selected && <option value="">배정할 계정을 확인하세요</option>}
            {rows.map(r => <option key={r.id} value={r.id}>
              {r.group.email}{!mobile && ` (${seatInfo(r.count)}${r.price ? `, 첫 회차 종료 ${r.price.firstEnd}`:''})`}
            </option>)}
          </SelectField>
          {selected?.price ? <>
            <p className={s.muted}>{group?.name}{mobile
              ? <> / {seatInfo(selected.count)}<br />첫 회차 종료 {selected.price.firstEnd}<br />제공 가능 기한 {through(selected.sub)}</>
              : ` (${through(selected.sub)}까지 제공 가능)`}
            </p>
            <Adjust basis={basis || date} price={selected.price} change={basis => set({...draft,basis})} />
            {extras.map(sub => <label key={sub.id} className={s.check}>{planName(sub.plan)} 함께 신청
              <input type="checkbox" checked={more.includes(sub.id)}
                onChange={e => add(e.target.checked ? [...more,sub.id] : more.filter(i => i !== sub.id))} />
            </label>)}
          </> : existing && !available.length ? <p className={s.note}>이 자리에 추가할 수 있는 구독이 없습니다. 기존 구독은 상세에서 연장하세요.</p> :
            <p className={s.note}>해당 기간에 배정 가능한 계정을 선택하세요. <Link to="/quotes"><u>후보와 제외 사유 확인</u></Link></p>}
          {mobile && !invalid && <div className={s.heading}>예상 청구액<strong className={styles.position}>{won(total)}</strong></div>}
        </section>
      </div>
      <div className={s.page} data-step="3" hidden={mobile && step !== 3}>
        <section className={s.panel}>
          <h2>청구 내역</h2>
          {invalid ? <p role="status">{needsSeat ? '구매자 정보에서 배정할 자리를 선택하세요.':'배정 후보와 차감 기준일을 확인하세요.'}</p> :
            lines.map(q => <div className={s.page} key={q.subscriptionId}>
              {q.months < months && <p className={s.note}>제공 기한에 따라 요청한 {months}개월 중 {q.months}개월만 청구합니다.</p>}
              <PriceSummary item={q} />
            </div>)}
          {!invalid && lines.length > 1 && <div className={s.heading}>합계<strong>{won(total)}</strong></div>}
        </section>
        <section className={s.panel}>
          <h2>입금 정보</h2>
          {buyer?.payments.some(canLink) && <p className={s.note}>미배정 입금이 있습니다. 기존 입금을 쓰려면 입금 대기로 등록하고 구매자 상세에서 연결하세요.</p>}
          {total || paid ? <>
            <label className={s.check}>입금을 확인했습니다<input type="checkbox" checked={paid} onChange={e => pay(e.target.checked)} /></label>
            {paid && <div className={styles.payment}><PaymentFields total={total} /></div>}
          </>:<p>{invalid ? '배정 조건을 먼저 확인하세요.':'0원 회차는 입금 기록 없이 등록합니다.'}</p>}
        </section>
      </div>
      {mobile && <div className={styles.footer}>
        {step > 1 && <Button variant="secondary" onClick={() => move(step - 1)}>이전</Button>}
        <Button type="submit" disabled={step > 1 && invalid}>
          {step === 1 ? '구독과 자리 선택' : step === 2 ? '금액과 입금 확인':'금액 확인'}
        </Button>
      </div>}
    </form>
    {pending && <Dialog title="금액과 배정 확인" busy={busy} recovery={unresolved}
      close={() => unresolved ? navigate('/buyers',{replace:true}) : confirm(undefined)}>
      <p>{pending.payer} ({pending.email || '초대 이메일 미등록'})</p>
      <p>{groups.data?.find(g => g.id === pending.groupId)?.email} ({existing ? `기존 ${existing.seat.slot}번 자리 사용, 추가 점유 없음`:'새 자리 1석'})</p>
      {pending.lines.map(q => <PriceSummary key={q.subscriptionId} item={q} showAmount={pending.lines.length > 1} />)}
      <strong>청구 합계 {won(pending.lines.reduce((n,q) => n+q.amount,0))}</strong>
      <p>{pending.payment ? `실제 입금 ${won(pending.payment.amount)} (${pending.payment.date})` :
        pending.lines.some(q => q.amount) ? '입금 대기':'입금 불필요'}</p>
      <p className={s.muted}>{existing ? '기존 초대와 가입 상태를 유지합니다.':'초대는 상세에서 별도로 기록합니다.'} 자리나 금액이 바뀌면 확인한 입금은 미배정으로 남깁니다.</p>
      {error && <Alert className={s.error}>{error.message}</Alert>}
      <DialogActions>
        {error?.status === 409 ? <Button onClick={() => { void groups.refetch(); void buyers.refetch(); confirm(undefined) }}>다시 확인</Button> :
          <Button loading={busy} onClick={() => void submit(pending)}>등록 확정</Button>}
      </DialogActions>
    </Dialog>}
  </div>
}
