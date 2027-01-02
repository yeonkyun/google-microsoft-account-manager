import { useState } from 'react'
import { useSave } from '../../app/useSave'
import { day, timestamp } from '../../shared/dates'
import { won } from '../../shared/money'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { Dialog, DialogActions } from '../../shared/ui/Dialog'
import { SelectField, TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import type { Buyer, Payment, Term } from './model'
import { balance,pendingRefund,reasons,refundable } from './refunds'
import { difference } from './invitation'

export function RefundDialog({buyer,payment:p,term,close}:{buyer:Buyer;payment:Payment;term?:Term;close:() => void}) {
  const { saveOnce,busy,error,recovery } = useSave()
  const [version] = useState(buyer.version)
  const [cancel,set] = useState(false)
  const [used,change] = useState(0)
  const [fee,deduct] = useState(0)
  const [loss,check] = useState(0)
  const r = pendingRefund(p)
  const action = cancel ? 'withdraw':!r ? 'request':r.status === 'requested' ? 'confirm':'send'
  const submitLabel = {withdraw:'철회 기록',request:'접수 저장',confirm:'금액 확정',send:'송금 완료 기록'}[action]
  const remaining = refundable(buyer,p)
  const limit = Math.max(0,Math.min(loss,Math.floor((remaining-used)/10)))
  async function submit(form:HTMLFormElement) {
    const data = new FormData(form)
    if (await saveOnce(`/buyers/${buyer.id}/refunds`,{
      ...Object.fromEntries(data),action,version,paymentId:p.id,id:r?.id,verified:data.has('verified'),
      amount:Number(data.get('amount')),...(action === 'confirm' && {used,fee,loss}),
    })) close()
  }
  return <Dialog title={`환불 처리 (구매자 ${buyer.number})`} busy={busy} close={close} recovery={recovery(close)}>
    <p>{p.date} 입금 {won(p.amount)} ({p.payer})</p>
    {buyer.terms.filter(t => t.orderId === p.orderId && !t.canceled).map(t =>
      <small key={t.id}>{t.name} {won(t.amount)} ({t.start} ~ {t.end})</small>)}
    <strong>남은 입금액 {won(remaining)}{balance(p) > remaining && ` (연장 차감액 ${won(balance(p)-remaining)} 제외)`}</strong>
    {r && <>
      <p><strong>{reasons[r.reason]}</strong><br />{r.memo}</p>
      <small className={s.muted}>{timestamp(r.requestedAt)} 접수 (처리 기한 {r.due})</small>
    </>}
    <form className={s.page} onSubmit={e => {e.preventDefault();void submit(e.currentTarget)}}>
      {action === 'request' && <>
        {term ? <>
          <input type="hidden" name="reason" value="delay" />
          <input type="hidden" name="termId" value={term.id} />
          <strong>{term.name} 초대 지연 차액 {won(difference(term))}</strong>
        </> : <SelectField label="환불 사유" name="reason" required defaultValue="">
          <option value="" disabled>사유를 선택하세요</option>
          {Object.entries(reasons).map(([v,k]) => v !== 'delay' && <option key={v} value={v}>{k}</option>)}
        </SelectField>}
        <TextField label="처리 기한" name="due" type="date" required defaultValue={day()} />
        <TextField label="접수 메모" name="memo" required maxLength={300} />
      </>}
      {r?.status === 'requested' && <fieldset disabled={cancel} hidden={cancel} className={cancel ? undefined:s.dialogFields}>
        <TextField label="정상 제공분" name="used" type="number" min={0} max={remaining} required defaultValue={0}
          onChange={e => change(Number(e.target.value))} />
        {r?.reason === 'cancel' && <>
          <TextField label="확인한 미회수 손실" type="number" min={0} defaultValue={0} onChange={e => check(Number(e.target.value))} />
          <TextField label="공제액" type="number" defaultValue={0} min={0} max={limit} onChange={e => deduct(Number(e.target.value))}
            hint={`내부 검토 한도 ${won(limit)} (손실과 공제 전 잔액의 10% 중 작은 금액)`} />
          {fee > 0 && <label className={s.check}>약정과 적용 요건 및 더 낮은 한도를 확인했습니다.
            <input name="verified" type="checkbox" required /></label>}
        </>}
        <TextField label="환불 예정액" name="amount" type="number" min={1} max={remaining-used-fee}
          readOnly={!!r?.termId} defaultValue={r?.termId ? r.amount:undefined}
          hint={r?.termId ? '접수한 초대 지연 차액으로 고정됩니다.' : `입금 잔액에서 제공분과 공제액을 뺀 금액 ${won(Math.max(0,remaining-used-fee))}`} required />
        <TextField label="산정 근거" name="basis" required={!!fee} maxLength={300} placeholder="대상 구독, 제공 기간과 공제 내역" />
      </fieldset>}
      {r?.status === 'confirmed' && <fieldset disabled={cancel} hidden={cancel} className={cancel ? undefined:s.dialogFields}>
        <p><strong>환불 예정 {won(r.amount)}</strong> (제공분 {won(r.used)}, 공제액 {won(r.fee)})</p>
        {r.basis && <p>{r.basis}</p>}
        <TextField label="실제 환불액" type="number" name="amount" min={r.amount} max={r.amount} required defaultValue={r.amount} />
        <TextField label="실제 송금일" type="date" name="date" min={p.date} max={day()} defaultValue={day()} required />
        <label className={s.check}>은행에서 실제 송금 완료를 확인했습니다.<input type="checkbox" name="verified" required /></label>
      </fieldset>}
      {cancel && <TextField label="철회 사유" name="memo" required maxLength={300} />}
      <p className={s.note}>완료된 환불만 실제 송금일 기준으로 정산합니다. 이용 기간과 자리 상태는 따로 확인하세요.</p>
      {error && <Alert className={s.error}>{error.message}</Alert>}
      {r && <Button variant="secondary" disabled={busy} onClick={() => set(!cancel)}>{cancel ? '돌아가기':'요청 철회'}</Button>}
      <DialogActions><Button type="submit" loading={busy}>{submitLabel}</Button></DialogActions>
    </form>
  </Dialog>
}
