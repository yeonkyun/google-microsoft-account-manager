import { useState } from 'react'
import { useSave } from '../../app/useSave'
import { shiftDay } from '../../shared/dates'
import { won } from '../../shared/money'
import styles from './BuyerPage.module.css'
import { Button } from '../../shared/ui/Button'
import { Dialog } from '../../shared/ui/Dialog'
import { TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import type { Group } from '../groups/model'
import { type Buyer, canLink, latestTerms, unpaid } from './model'
import { Duration, Notice } from './Offer'
import { ReceiptFields, receiptFrom } from './PaymentFields'
import { type Extension, renewal } from './renewal'

export function Renew({buyer,groups,initialId,close}:{
  buyer:Buyer; groups:Group[];initialId?:string;close:() => void
}) {
  const {saveOnce,busy,error,recovery} = useSave()
  const [version] = useState(buyer.version)
  const due = unpaid(buyer)
  const terms = latestTerms(buyer).filter(t => !t.declined && buyer.seats.some(m => m.id === t.memberId && m.status !== 'released'))
  const [ids,set] = useState([initialId || terms.find(t => !due.includes(t))?.id])
  const [months,duration] = useState(1)
  const [starts,change] = useState<Record<string,string>>({})
  const [paid,pay] = useState(false)
  const [paymentId,choose] = useState('')
  const missing = !!paymentId && paymentId !== 'new' && !buyer.payments.some(p => p.id === paymentId && canLink(p))
  const chosen = terms.filter(t => ids.includes(t.id) && !due.includes(t))
  const lines = chosen.map(t => renewal(t,groups,months,starts[t.id])).filter((l):l is Extension => !!l)
  const invalid = chosen.length !== lines.length || !lines.length
  const total = lines.reduce((n,q) => n+q.amount,0)
  const message = lines.map(q => {
    const t = terms.find(t => t.id === q.previous)
    return `${q.name} (${t?.end} 만료)\n연장 기간 ${q.start} ~ ${q.end}\n연장 금액 ${won(q.amount)}` +
      (q.credit ? ` (초대 차액 ${won(q.credit)} 차감)`:'')
  }).join('\n')
  async function submit(form:HTMLFormElement) {
    if (invalid || (total && (!paid || missing))) return
    const data = new FormData(form)
    const payment = total ? receiptFrom(data):undefined
    if (await saveOnce(`/buyers/${buyer.id}/renewals`,{version,lines,payment})) close()
  }
  return <Dialog title={`${buyer.contacts[0].value} 이용 연장`} busy={busy} close={close} recovery={recovery(close)}>
    <form className={s.page} onSubmit={e => { e.preventDefault(); void submit(e.currentTarget) }}>
      <Duration months={months} onChange={duration} />
      {terms.map(t => {
        const checked = ids.includes(t.id)
        const line = lines.find(q => q.previous === t.id)
        return <div key={t.id}>
          <label className={s.check}>{t.name} ({t.end} 만료)
            <input type="checkbox" disabled={due.includes(t)} checked={checked}
              onChange={e => set(e.target.checked ? [...ids,t.id]:ids.filter(id => id !== t.id))} />
          </label>
          {due.includes(t) && <p>기존 청구의 입금을 먼저 확인하세요.</p>}
          {checked && <>
            <TextField label={`${t.name} 연장 시작일`} type="date" min={shiftDay(t.end,1)} required
              value={starts[t.id] ?? shiftDay(t.end,1)} onChange={e => change({...starts,[t.id]:e.target.value})} />
            {line ? <p>{line.end}까지 연장<br />월 {won(line.monthlyWon)} × {line.months}개월
              {line.credit > 0 && ` − 초대 차액 ${won(line.credit)}`} = {won(line.amount)}</p>
              : <p className={s.note}>공유 상태와 제공 기한, 기간 중복 여부를 확인하세요.</p>}
          </>}
        </div>
      })}
      {invalid ? <p role="status">연장 가능한 구독과 기간을 선택하세요.</p> : <>
        <h2>연장 합계 {won(total)}</h2>
        <Notice key={message} text={`${message}\n연장 합계 ${won(total)}`} />
        <p className={s.muted}>안내와 복사만으로는 만료일이 바뀌지 않습니다.</p>
        {total > 0 && <label className={s.check}>입금을 확인했습니다
          <input type="checkbox" required checked={paid} onChange={e => pay(e.target.checked)} />
        </label>}
      </>}
      {paid && total > 0 && <ReceiptFields b={buyer} total={total} id={paymentId} set={choose} />}
      {error && <p role="alert" className={s.error}>{error.message}</p>}
      <div className={styles.renewActions}>
        <Button type="submit" loading={busy} disabled={invalid || (total > 0 && (!paid || missing))}>
          {total > 0 ? '입금 및 연장 확정':'연장 확정'}
        </Button>
      </div>
    </form>
  </Dialog>
}
