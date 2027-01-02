import styles from './BuyerPage.module.css'
import { useState } from 'react'
import { useSave } from '../../app/useSave'
import { timestamp } from '../../shared/dates'
import { won } from '../../shared/money'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { Dialog, DialogActions } from '../../shared/ui/Dialog'
import s from '../../shared/ui/Page.module.css'
import { type Buyer, canLink, type Payment, unpaid } from './model'
import { RefundDialog } from './RefundDialog'
import { balance, pendingRefund, reasons, refundable } from './refunds'
import { ReceiptFields, receiptFrom } from './PaymentFields'

function Recorder({b,orderId,close}:{b:Buyer;orderId:string;close:() => void}) {
  const {saveOnce,error,busy,recovery} = useSave()
  const [version] = useState(b.version)
  const [id,set] = useState('')
  const amounts = b.terms.filter(t => !t.canceled && t.orderId === orderId)
  const total = amounts.reduce((n,t) => n+t.amount,0)
  const saved = b.payments.some(p => p.id === id && canLink(p))
  async function submit(form:HTMLFormElement) {
    const body = receiptFrom(new FormData(form))
    if (await saveOnce(`/buyers/${b.id}/payments`,{version,orderId,...body})) close()
  }
  return <Dialog title={orderId ? '입금 확인':'미배정 입금 등록'} close={close} busy={busy} recovery={recovery(close)}>
    <form className={s.page} onSubmit={e => {e.preventDefault();void submit(e.currentTarget)}}>
      {amounts.map(t => <div className={s.heading} key={t.id}>
        {t.name} ({t.end}까지)<strong>{won(t.amount)}</strong>
      </div>)}
      {orderId ? <h2>청구 합계 {won(total)}</h2>:<p className={s.note}>새 청구나 자리 배정 없이 확인한 입금만 기록합니다.</p>}
      <ReceiptFields b={b} expectedPayer={amounts[0]?.expectedPayer} total={orderId ? total:undefined} id={id} set={set} />
      {error && <Alert className={s.error}>{error.message}</Alert>}
      <DialogActions><Button type="submit" loading={busy} disabled={!!id && id !== 'new' && !saved}>{saved ? '기존 입금 연결':'입금 완료'}</Button></DialogActions>
    </form>
  </Dialog>
}

export function Receipts({buyer:b}:{buyer:Buyer}) {
  const [id,set] = useState<string>()
  const [refund,open] = useState<Payment>()
  const orders = [...new Set(unpaid(b).map(t => t.orderId))]
  return <section className={s.scrollPanel}>
    <div className={s.heading}>
      <h2>입금 내역</h2>
      <Button variant="secondary" onClick={() => set('')}>미배정 입금 등록</Button>
    </div>
    {id !== undefined && <Recorder b={b} orderId={id} close={() => set(undefined)} />}
    {refund && <RefundDialog buyer={b} payment={refund} close={() => open(undefined)} />}
    {orders.map(key => {
      const terms = b.terms.filter(t => !t.canceled && t.orderId === key)
      return <article key={key}>
        <div className={styles.payment}>
          <span>입금 대기</span><strong>{won(terms.reduce((n,t) => n+t.amount,0))}</strong>
          <Button variant="secondary" onClick={() => set(key)}>입금 확인</Button>
        </div>
        <p>{terms.map(t => t.name).join(', ')} ({terms[0].start} 시작)</p>
        <p className={s.muted}>입금 예정자 {terms[0].expectedPayer || b.payer}</p>
      </article>
    })}
    {b.payments.slice().sort((a,b) => b.date.localeCompare(a.date)).map(p => {
      const returned = balance(p) === 0
      const lines = b.terms.filter(t => t.orderId === p.orderId && (returned || !t.canceled))
      const diff = p.amount-lines.reduce((n,t) => n+t.amount,0)
      const status = pendingRefund(p)?.status
      return <article key={p.id}>
        <div className={styles.payment}><span>{p.date} {p.payer}</span><strong>{won(p.amount)}</strong>
          {refundable(b,p) > 0 && <Button variant="secondary" aria-describedby={`receipt-${p.id}`} onClick={() => open(p)}>
            {status === 'confirmed' ? '송금 확인':status === 'requested' ? '환불 금액 확인':'환불 접수'}
          </Button>}
        </div>
        <div id={`receipt-${p.id}`}>
          {p.orderId ? lines.map(t => <div key={t.id}>
            <p>{t.name}{t.canceled && ' (취소)'}</p>
            <small className={s.muted}>{t.previous ? '연장':'신규'} {t.start} ~ {t.end}</small>
          </div>) : <p>미배정 입금</p>}
          {returned ? <p>전액 환불</p> : p.orderId && diff !== 0 && <p>{won(Math.abs(diff))} {diff > 0 ? '초과':'부족'}</p>}
        </div>
        {p.memo && <p>{p.memo}</p>}
        {p.confirmedAt && <small className={s.muted}>{timestamp(p.confirmedAt)} 확인</small>}
        {p.refunds?.map(r => <details key={r.id}>
          <summary>{r.status === 'sent' ? `송금 완료 ${won(r.amount)} (${r.date})`:
            r.status === 'withdrawn' ? '요청 철회':r.status === 'confirmed' ? `송금 대기 ${won(r.amount)}`:'환불 접수 중'}</summary>
          <p>{reasons[r.reason]} {r.memo && `(${r.memo})`}</p>
          <p>{timestamp(r.requestedAt)} 접수 (처리 기한 {r.due})</p>
          <p>제공분 {won(r.used)}, 공제 {won(r.fee)}{!!r.loss && ` (확인한 미회수 손실 ${won(r.loss)})`}</p>
          {r.basis && <p>산정 근거 {r.basis}</p>}
          {r.withdrawn && <p>철회 사유 {r.withdrawn}{r.amount > 0 && ` (철회한 금액 ${won(r.amount)})`}</p>}
        </details>)}
      </article>
    })}
    {!b.payments.length && <p className={s.muted}>아직 확인한 입금이 없습니다.</p>}
  </section>
}
