import { Alert, Retry } from '../../shared/ui/Alert'
import { Skeleton, LoadingStatus } from '../../shared/ui/Skeleton'
import {type ReactNode,useState} from 'react'
import {usePlatform} from '../../app/Platform'
import {useCollection} from '../../app/useCollection'
import {useSave} from '../../app/useSave'
import {day} from '../../shared/dates'
import {money,validCost,won} from '../../shared/money'
import {Button} from '../../shared/ui/Button'
import {Dialog,DialogActions} from '../../shared/ui/Dialog'
import {TextField,SelectField} from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import type {Subscription} from '../subscriptions/model'
import {type Charge,type Rate,alreadyRecorded,estimate,following,initialRate,previousBill,rateLabel} from './costs'

export function RateFields({rate,set,required}:{rate:Rate;set:(r:Rate)=>void;required?:boolean}) {
  return <div className={s.fields}>
    <SelectField label="고시 단위" value={rate.unit} onChange={e => set({...rate,unit:Number(e.target.value)})}>
      {[1,100,1000].map(n => <option key={n} value={n}>{n} {rate.currency}당</option>)}
    </SelectField>
    <TextField label="적용 환율 (원)" required={required} inputMode="decimal" value={rate.rate}
      onChange={e => set({...rate,rate:e.target.value})} />
    <TextField label="환율 기준일" type="date" required={!!rate.rate} value={rate.date} max={day()}
      onChange={e => set({...rate,date:e.target.value})} />
  </div>
}

export function RateDialog({title,rate,close,children}:{title:string;rate:Rate;close:()=>void;children:ReactNode}) {
  const {platform} = usePlatform()
  const {busy,save,error} = useSave()
  const valid = rate.currency !== 'KRW' && estimate('1',rate.currency,rate) !== null
  return <Dialog title={title} close={close} busy={busy}>
    <form className={s.page} onSubmit={async e => {
      e.preventDefault()
      if (valid && await save('/rates',{...rate,platformId:platform.id},'PUT')) close()
    }}>
      {children}
      {!valid && rate.rate && <Alert className={s.error}>오늘까지의 기준일과 0보다 큰 환율을 입력하세요. 환율은 소수점 여섯 자리까지 저장합니다.</Alert>}
      <p className={s.muted}>{platform.name}의 {rate.currency} 결제 예정액에 적용합니다. 이미 기록한 비용은 유지합니다.</p>
      {error && <Alert className={s.error}>{error.message}</Alert>}
      <DialogActions><Button type="submit" disabled={!valid} loading={busy}>예상 환율 저장</Button></DialogActions>
    </form>
  </Dialog>
}

export function CostDialog({row,charge,close,defaultRate,scheduled}:{
  row:Subscription; charge?:Charge; close:()=>void; defaultRate?:Rate; scheduled?:boolean
}) {
  const {busy,error,saveOnce,recovery} = useSave()
  const currency = charge?.currency || row.plan.currency
  const today = day()
  const [due,setDue] = useState(charge?.due || (row.nextBill && (scheduled || row.nextBill <= today) ? row.nextBill : previousBill(row)))
  const {data:charges} = useCollection<Charge>('/charges')
  const duplicate = !charge && alreadyRecorded(row,due,charges || [])
  const [date,setDate] = useState(charge?.date || (scheduled && due < today ? due:today))
  const [cost,setCost] = useState(charge?.cost || row.cost)
  const [rate,setRate] = useState((charge ? charge.rate:defaultRate) || initialRate(currency))
  const [actual,setActual] = useState(!charge && currency === 'KRW' ? cost:'')
  const [pending,setPending] = useState(false)
  const projected = estimate(cost,currency,rate)
  const invalid = !validCost(cost,currency) || (!!rate.rate && projected === null)
  const next = !charge && !!due && due === row.nextBill && (!row.endsOn || due <= row.endsOn)
  return <Dialog title={charge ? '카드 청구액 확정':'구독비 기록'} busy={busy} close={close} recovery={recovery(close)}>
    <p>{row.email} ({charge?.name || row.plan.name})</p>
    <form className={s.page} onSubmit={async e => {
      e.preventDefault()
      const value = pending ? null:Number(actual)
      if (await saveOnce('/charges',charge ? {id:charge.id,won:value} :
        {subscriptionId:row.id,version:row.version,due,date,cost,rate:rate.rate ? rate:undefined,won:value})) close()
    }}>
      {charge ? <p>{charge.date} 결제 {money(cost,currency)}{charge.rate &&
        ` (${charge.rate.date} 기준 ${rateLabel(charge.rate)})`}</p> : <>
        <div className={s.fields}>
          <TextField label="회차 기준일" type="date" value={due} min={row.start} max={row.nextBill || today} required onChange={e => setDue(e.target.value)} />
          <TextField label="실제 결제일" type="date" value={date} max={today} required onChange={e => setDate(e.target.value)} />
          <TextField label={`결제 금액 (${currency})`} inputMode="decimal" value={cost} required onChange={e => {
            setCost(e.target.value)
            if (currency === 'KRW') setActual(e.target.value)
          }} />
        </div>
        {currency !== 'KRW' && <RateFields rate={rate} set={setRate} />}
      </>}
      <p className={s.muted} aria-live="polite">예상 원화 비용 {projected === null ? '금액 또는 환율 미확인':won(projected)}</p>
      {!charge && <label className={s.check}><input type="checkbox" checked={pending}
        onChange={e => setPending(e.target.checked)} />결제는 끝났고 카드 청구액은 나중에 입력</label>}
      {!pending && <TextField label="실제 청구액 (원)" required pattern="[0-9]+" inputMode="numeric" value={actual} onChange={e => setActual(e.target.value)} />}
      {duplicate ? <p role="status" className={s.note}>이미 기록한 회차입니다. 다른 회차 기준일을 선택하세요.</p> :
        <p className={s.note}>{pending ? '청구액을 확정할 때까지 지출 합계에서 제외합니다.':'확정액만 결제일의 지출에 반영합니다.'}
          {next && ` 다음 결제일을 ${following(row)}로 갱신합니다.`}</p>}
      {invalid && <p className={s.error}>통화별 소수 자릿수와 환율을 확인하세요.</p>}
      {error && <Alert className={s.error}>{error.message}</Alert>}
      <DialogActions><Button type="submit" disabled={invalid || duplicate} loading={busy}>{pending ? '결제 기록':'지출 확정'}</Button></DialogActions>
    </form>
  </Dialog>
}

export function Costs({row}:{row:Subscription}) {
  const {data,error,refetch} = useCollection<Charge>('/charges')
  const rates = useCollection<Rate>('/rates')
  const [edit,setEdit] = useState<{row:Subscription;charge?:Charge}>()
  const records = data?.filter(c => c.subscriptionId === row.id).sort((a,b) => b.date.localeCompare(a.date))
  return <section className={s.scrollPanel}>
    <div className={s.heading}><h2>구독비 내역</h2>
      {!row.deleted && <Button variant="secondary" disabled={row.plan.currency !== 'KRW' && rates.isPending} onClick={() => setEdit({row})}>구독비 기록</Button>}</div>
    {error ? <Retry message="결제 기록을 불러오지 못했습니다." onClick={() => refetch()}>다시 불러오기</Retry> :
      !records ? <><LoadingStatus>결제 내역을 불러오는 중입니다.</LoadingStatus>
        <div className={s.heading}><Skeleton width="42%" /><Skeleton width="22%" /></div></> :
        !records.length && <p className={s.muted}>기록한 결제가 없습니다.</p>}
    {records?.map(c => <div className={s.heading} key={c.id}>
      <span>{c.date} {money(c.cost,c.currency)}</span>
      {c.won === null ? <Button size="small" variant="soft" onClick={() => setEdit({row,charge:c})}>카드 청구액 입력</Button>:<strong>확정 {won(c.won)}</strong>}
    </div>)}
    {edit && <CostDialog {...edit}
      defaultRate={rates.data?.find(r => r.currency === edit.row.plan.currency)} close={() => setEdit(undefined)} />}
  </section>
}
