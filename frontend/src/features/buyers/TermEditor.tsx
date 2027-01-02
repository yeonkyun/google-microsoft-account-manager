import { useState } from 'react'
import { useSave } from '../../app/useSave'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { Dialog, DialogActions } from '../../shared/ui/Dialog'
import { SelectField, TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import { type Buyer, latestTerms, unpaid } from './model'
import { freeBeforeUse, refundedBeforeUse } from './refunds'

export function TermEditor({buyer,close}:{buyer:Buyer;close:() => void}) {
  const {save,busy,error,clear} = useSave()
  const [version] = useState(buyer.version)
  const options = latestTerms(buyer)
  const [id,select] = useState(options[0].id)
  const [cancel,set] = useState(false)
  const t = options.find(t => t.id === id)
  const free = t && freeBeforeUse(t)
  const refunded = t && refundedBeforeUse(buyer,t)
  async function submit(form:HTMLFormElement) {
    const data = new FormData(form)
    if (await save(`/buyers/${buyer.id}/terms`,{
      id,version,cancel,end:data.get('end'),declined:data.has('declined'),reason:data.get('reason'),
    },'PATCH')) close()
  }
  return <Dialog title="이용 기간과 연장 여부" close={close} busy={busy}>
    <SelectField label="이용 내역" value={id} onChange={e => {clear(); set(false); select(e.target.value)}}>
      {options.map(item => <option key={item.id} value={item.id}>
        {item.name} ({buyer.seats.find(m => m.id === item.memberId)?.group || '그룹 정보 없음'})
      </option>)}
    </SelectField>
    {!t ? <DialogActions /> : <form key={t.id} className={s.page} onSubmit={e => {e.preventDefault(); void submit(e.currentTarget)}}>
      <p>{t.start} ~ {t.end}
        {t.originalEnd && t.originalEnd !== t.end && <small> (최초 만료일 {t.originalEnd})</small>}
      </p>
      {(free || refunded || unpaid(buyer).includes(t)) && <label className={s.check}>
        {refunded ? '전액 환불한 신청 취소':free ? '이용 전 0원 신청 취소':'입금 대기 신청 취소'}
        <input type="checkbox" checked={cancel} onChange={e => set(e.target.checked)} /></label>}
      {!cancel && <>
        <TextField label="만료일" name="end" type="date" required defaultValue={t.end} min={t.start} />
        <label className={s.check}>연장하지 않음<input type="checkbox" name="declined" defaultChecked={t.declined} /></label>
      </>}
      <TextField label="변경 사유" name="reason" maxLength={300} required />
      <p className={s.note}>{cancel && refunded ? '이용을 시작하지 않은 구독만 취소하세요. 입금과 환불 이력은 남습니다. 자리 반환은 별도로 확인하세요.' :
        '이 작업으로 환불하거나 자리를 반환하지 않습니다. 같은 자리의 다른 구독을 확인하세요.'}</p>
      {error && <Alert className={s.error}>{error.message}</Alert>}
      <DialogActions><Button type="submit" loading={busy}>기간 변경 저장</Button></DialogActions>
    </form>}
  </Dialog>
}
