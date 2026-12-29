import { useState } from 'react'
import { day } from '../../shared/dates'
import { won } from '../../shared/money'
import { TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'

export function PaymentFields({total}:{total?:number}) {
  const [actual,set] = useState(String(total ?? ''))
  const diff = total === undefined ? 0:Number(actual)-total
  return <>
    <TextField type="number" label="실제 입금액" min={1} name="amount" required value={actual}
      onChange={e => set(e.target.value)} />
    <TextField type="date" label="입금일" name="date" required defaultValue={day()} max={day()} />
    {diff !== 0 && <p className={s.note}>{won(Math.abs(diff))} {diff > 0 ? '초과':'부족'} · 다음 청구에 자동 반영하지 않습니다.</p>}
    <TextField label="입금 메모" name="memo" maxLength={300} required={!!diff} placeholder={diff ? '차액 처리 방법을 입력하세요':'선택'} />
  </>
}

export function paymentFrom(data:FormData) {
  return {amount:Number(data.get('amount')),date:String(data.get('date')),memo:String(data.get('memo') || '')}
}
