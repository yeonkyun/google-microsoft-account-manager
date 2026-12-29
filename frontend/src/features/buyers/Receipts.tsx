import { useState } from 'react'
import { useSave } from '../../app/useSave'
import { timestamp } from '../../shared/dates'
import { won } from '../../shared/money'
import { Button } from '../../shared/ui/Button'
import { Dialog } from '../../shared/ui/Dialog'
import { SelectField, TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import { type Buyer, type Payment, unpaid } from './model'
import { RefundDialog } from './RefundDialog'
import { pendingRefund, reasons, refundable } from './refunds'
import { PaymentFields, paymentFrom } from './PaymentFields'

function Recorder({b,orderId,close}:{b:Buyer;orderId:string;close:() => void}) {
  const {saveOnce,error,busy,recovery} = useSave()
  const [version] = useState(b.version)
  const [id,set] = useState('')
  const amounts = b.terms.filter(t => !t.canceled && t.orderId === orderId)
  const total = amounts.reduce((n,t) => n+t.amount,0)
  const options = b.payments.filter(p => !p.orderId && !p.refunds?.some(r => r.status !== 'withdrawn'))
  const saved = options.find(p => p.id === id)
  async function submit(form:HTMLFormElement) {
    const data = new FormData(form)
    const body = saved ? {paymentId:saved.id,agreed:data.has('agreed'),memo:data.get('memo')} :
      { ...paymentFrom(data),payer:data.get('payer') }
    if (await saveOnce(`/buyers/${b.id}/payments`,{version,orderId,...body})) close()
  }
  return <Dialog title={orderId ? '입금 확인':'미배정 입금 등록'} close={close} busy={busy} recovery={recovery(close)}>
    <form className={s.page} onSubmit={e => {e.preventDefault();void submit(e.currentTarget)}}>
      {amounts.map(t => <div className={s.heading} key={t.id}>
        {t.name} · {t.end}까지<strong>{won(t.amount)}</strong>
      </div>)}
      {orderId ? <h2>청구 합계 {won(total)}</h2>:<p className={s.note}>새 청구나 자리 배정 없이 확인한 입금만 기록합니다.</p>}
      {!!orderId && options.length > 0 && <SelectField label="입금 선택" value={id} onChange={e => set(e.target.value)}>
        <option value="">새로 입금한 금액</option>
        {options.map(p => <option key={p.id} value={p.id}>{p.date} · {p.payer} · {won(p.amount)}</option>)}
      </SelectField>}
      {saved ? <div className={s.page} key={id}>
        <p>차액 {won(saved.amount-total)} · 기존 입금액은 한 번만 집계됩니다.</p>
        <TextField label="연결 메모" name="memo" required={saved.amount !== total} />
        <label className={s.check}>구매자와 대조하고 기존 입금 연결에 합의했습니다.<input type="checkbox" required name="agreed" /></label>
      </div> : <>
        <TextField label="입금자명" required name="payer" defaultValue={b.payer} />
        <PaymentFields total={orderId ? total:undefined} />
      </>}
      {error && <p role="alert" className={s.error}>{error.message}</p>}
      <Button type="submit" loading={busy} disabled={!!id && !saved}>{saved ? '기존 입금 연결':'입금 완료'}</Button>
    </form>
  </Dialog>
}

export function Receipts({buyer:b}:{buyer:Buyer}) {
  const [id,set] = useState<string>()
  const [refund,open] = useState<Payment>()
  const orders = [...new Set(unpaid(b).map(t => t.orderId))]
  return <section className={s.panel}>
    <div className={s.heading}>
      <h2>입금 내역</h2>
      <Button variant="secondary" onClick={() => set('')}>미배정 입금 등록</Button>
    </div>
    {id !== undefined && <Recorder b={b} orderId={id} close={() => set(undefined)} />}
    {refund && <RefundDialog buyer={b} payment={refund} close={() => open(undefined)} />}
    {orders.map(key => {
      const terms = b.terms.filter(t => !t.canceled && t.orderId === key)
      return <div className={s.heading} key={key}>
        <div><strong>입금 대기 · {won(terms.reduce((n,t) => n+t.amount,0))}</strong>
          <p>{terms.map(t => t.name).join(' · ')} · {terms[0].start} 시작</p></div>
        <Button onClick={() => set(key)}>입금 확인</Button>
      </div>
    })}
    {b.payments.slice().sort((a,b) => b.date.localeCompare(a.date)).map(p => {
      const lines = b.terms.filter(t => !t.canceled && t.orderId === p.orderId)
      const diff = p.amount-lines.reduce((n,t) => n+t.amount,0)
      const status = pendingRefund(p)?.status
      return <div key={p.id}>
        <div className={s.heading}>{p.date} · {p.payer}<strong>{won(p.amount)}</strong>
          {refundable(b,p) > 0 && <Button variant="secondary" onClick={() => open(p)}>
            {status === 'confirmed' ? '송금 확인':status === 'requested' ? '환불 금액 확인':'환불 접수'}
          </Button>}
        </div>
        <p>{p.orderId ? lines.map(t => t.name).join(' · '):'미배정 입금'}
          {p.orderId && diff !== 0 && ` · ${won(Math.abs(diff))} ${diff > 0 ? '초과':'부족'}`}</p>
        {p.memo && <p>{p.memo}</p>}
        {p.confirmedAt && <small className={s.muted}>{timestamp(p.confirmedAt)} 확인</small>}
        {p.refunds?.map(r => <details key={r.id}>
          <summary>{r.status === 'sent' ? `송금 완료 · ${won(r.amount)} · ${r.date}`:
            r.status === 'withdrawn' ? '요청 철회':r.status === 'confirmed' ? `송금 대기 · ${won(r.amount)}`:'환불 접수 중'}</summary>
          <p>{reasons[r.reason]} · {r.memo}</p>
          <p>{timestamp(r.requestedAt)} 접수 · 처리 기한 {r.due}</p>
          <p>제공분 {won(r.used)} · 공제 {won(r.fee)} · {r.basis || r.withdrawn}</p>
        </details>)}
      </div>
    })}
    {!b.payments.length && <p className={s.muted}>아직 확인한 입금이 없습니다.</p>}
  </section>
}
