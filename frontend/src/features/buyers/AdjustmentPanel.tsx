import { useState } from 'react'
import { useSave } from '../../app/useSave'
import { won } from '../../shared/money'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { Dialog, DialogActions } from '../../shared/ui/Dialog'
import { TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import { difference } from './invitation'
import { type Buyer, latestTerms, type Term } from './model'
import { RefundDialog } from './RefundDialog'
import { pendingRefund, refundable } from './refunds'

const labels = {keep:'협의 내용 기록',credit:'다음 연장 차감',reopen:'처리 결정 취소',refund:'차액 환불 접수'}

export function AdjustmentPanel({buyer:b,term:t}:{buyer:Buyer;term:Term}) {
  const [choice,choose] = useState<keyof typeof labels>()
  const {saveOnce,busy,error,clear,recovery} = useSave()
  const change = t.adjustment
  if (!change || t.canceled) return null
  const paid = b.payments.find(p => p.orderId === t.orderId)
  const refund = paid?.refunds?.find(r => r.termId === t.id && r.status !== 'withdrawn')
  const current = latestTerms(b).includes(t)
  const decision = change.decision
  const applied = decision?.kind === 'credit' && (decision.applied || !current)
  const amount = difference(t)
  const available = amount && paid && !pendingRefund(paid) && refundable(b,paid) >= amount
  function close() { choose(undefined); clear() }
  async function submit(form:HTMLFormElement) {
    const data = new FormData(form)
    if (await saveOnce(`/buyers/${b.id}/adjustments`,{
      version:b.version,termId:t.id,kind:choice,agreed:data.has('agreed'),memo:data.get('memo'),
    })) close()
  }
  return <section className={s.panel}>
    <h2>{t.name} 초대일 변경</h2>
    <p>예정 {t.start} → 발송 {change.sentOn}</p>
      <p>기존 안내 {won(t.amount)}, 주문 입금 {paid ? won(paid.amount) : '대기'}</p>
    {change.review
      ? <p className={s.note}>회차가 바뀌었습니다. {change.end ? `새 종료일 후보 ${change.end}` : '제공 기간 미확인'}. 이용 기간과 제공 한도를 다시 확인하세요.</p>
      : <p className={s.note}>재계산 {won(change.amount)} (안내액보다 {won(Math.abs(t.amount-change.amount))} {change.amount < t.amount ? '적음':'많음'})</p>}
    {refund ? <p>차액 환불 {refund.status === 'sent' ? '완료':'진행 중'} ({won(refund.amount)})</p>
      : decision ? <div className={s.heading}>
        <p>{labels[decision.kind]}{applied && ' 적용 완료'} {decision.memo && `(${decision.memo})`}</p>
        {!applied &&
          <Button size="small" variant="secondary" onClick={() => choose('reopen')}>{labels.reopen}</Button>}
      </div> : <>
        <p className={s.muted}>기존 이용 기간과 입금 내역은 그대로입니다. 환불 여부와 처리 조건을 먼저 확인하세요.</p>
        <div className={s.actions}>
          {!!available && <Button size="small" variant="soft" onClick={() => choose('refund')}>{labels.refund}</Button>}
          {!!available && current && !t.declined &&
            <Button size="small" variant="secondary" onClick={() => choose('credit')}>{labels.credit}</Button>}
          <Button size="small" variant="secondary" onClick={() => choose('keep')}>{labels.keep}</Button>
        </div>
      </>}
    {choice === 'refund' && paid && <RefundDialog payment={paid} buyer={b} term={t} close={close} />}
    {choice && choice !== 'refund' && <Dialog title={labels[choice]} close={close} busy={busy} recovery={recovery(close)}>
      <p>{choice === 'credit' ? `${t.name} 다음 연장 시 ${won(amount)}을 한 번 차감합니다.` :
        choice === 'keep' ? '기존 청구액을 유지합니다. 이용 기간은 기간 관리에서 조정하세요.' : '처리 방법을 다시 정할 수 있습니다.'}</p>
      <form className={s.page} onSubmit={e => {e.preventDefault();void submit(e.currentTarget)}}>
        <TextField label="합의 내용과 처리 사유" name="memo" required maxLength={300} />
        <label className={s.check}>적용 조건과 구매자 동의를 확인했습니다.<input type="checkbox" required name="agreed" /></label>
        {error && <Alert className={s.error}>{error.message}</Alert>}
        <DialogActions><Button type="submit" loading={busy}>처리 방법 저장</Button></DialogActions>
      </form>
    </Dialog>}
  </section>
}
