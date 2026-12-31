import { useState } from 'react'
import { day } from '../../shared/dates'
import { won } from '../../shared/money'
import { SelectField, TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import { type Buyer, canLink } from './model'

export function receiptFrom(data:FormData) {
  const paymentId = String(data.get('paymentId') || '')
  return paymentId && paymentId !== 'new' ? {paymentId,agreed:data.has('agreed'),memo:String(data.get('memo') || '')} :
    {...paymentFrom(data),payer:String(data.get('payer') || '')}
}

export function ReceiptFields({b,total,id,set,expectedPayer}:{b:Buyer;total?:number;id:string;expectedPayer?:string;set:(id:string) => void}) {
  const options = b.payments.filter(canLink)
  const saved = options.find(p => p.id === id)
  return <>
    {total !== undefined && options.length > 0 && <SelectField label="입금 선택" name="paymentId" required value={id} onChange={e => set(e.target.value)}>
      <option value="" disabled>미배정 입금 또는 새 입금 선택</option>
      {options.map(p => <option key={p.id} value={p.id}>{p.date} {won(p.amount)} {p.payer}</option>)}
      <option value="new">새로 입금한 금액</option>
    </SelectField>}
    {saved && total !== undefined ? <div className={s.page} key={id+total}>
      <p>입금자 {saved.payer} / 차액 {won(saved.amount-total)}<br />기존 입금액은 한 번만 집계됩니다.</p>
      <TextField label="연결 메모" maxLength={300} name="memo" required={saved.amount !== total} />
      <label className={s.check}>구매자와 대조하고 기존 입금 연결에 합의했습니다.<input type="checkbox" required name="agreed" /></label>
    </div> : (total === undefined || !options.length || id === 'new') && <>
      <TextField label="입금자명" required name="payer" maxLength={80} defaultValue={expectedPayer || b.payer} />
      <PaymentFields total={total} />
    </>}
  </>
}

export function PaymentFields({total}:{total?:number}) {
  const [actual,set] = useState(String(total ?? ''))
  const diff = total === undefined ? 0:Number(actual)-total
  return <>
    <TextField type="number" label="실제 입금액" min={1} name="amount" required value={actual}
      onChange={e => set(e.target.value)} />
    <TextField type="date" label="입금일" name="date" required defaultValue={day()} max={day()} />
    {diff !== 0 && <p className={s.note}>입금액이 청구액보다 {won(Math.abs(diff))} {diff > 0 ? '많습니다':'적습니다'}. 차액은 다음 청구에 자동 반영하지 않습니다.</p>}
    <TextField label="입금 메모" name="memo" maxLength={300} required={!!diff} placeholder={diff ? '차액 처리 방법을 입력하세요':'선택'} />
  </>
}

export function paymentFrom(data:FormData) {
  return {amount:Number(data.get('amount')),date:String(data.get('date')),memo:String(data.get('memo') || '')}
}
