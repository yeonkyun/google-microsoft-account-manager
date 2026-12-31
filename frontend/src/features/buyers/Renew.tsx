import { useState } from 'react'
import { useSave } from '../../app/useSave'
import { shiftDay } from '../../shared/dates'
import { won } from '../../shared/money'
import styles from './BuyerPage.module.css'
import r from './Renew.module.css'
import { Alert, Retry } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { Dialog } from '../../shared/ui/Dialog'
import { TextField } from '../../shared/ui/Field'
import { Help } from '../../shared/ui/Help'
import s from '../../shared/ui/Page.module.css'
import { Skeleton } from '../../shared/ui/Skeleton'
import type { Group } from '../groups/model'
import { defaultMessage, renewalMessage, useRenewalMessage } from '../settings/renewalMessage'
import { type Buyer, canLink, latestTerms, unpaid } from './model'
import { Notice } from './Offer'
import { ReceiptFields, receiptFrom } from './PaymentFields'
import { type Extension, renewal } from './renewal'

export function Renew({buyer,groups,initialId,close}:{
  buyer:Buyer; groups:Group[];initialId?:string;close:() => void
}) {
  const {saveOnce,busy,error,recovery} = useSave()
  const notice = useRenewalMessage()
  const [version] = useState(buyer.version)
  const due = unpaid(buyer)
  const terms = latestTerms(buyer).filter(t => !t.declined && buyer.seats.some(m => m.id === t.memberId && m.status !== 'released'))
  const [ids,set] = useState([initialId || terms.find(t => !due.includes(t))?.id])
  const [months,duration] = useState(1)
  const [custom,show] = useState(false)
  const [starts,change] = useState<Record<string,string>>({})
  const [paid,pay] = useState(false)
  const [paymentId,choose] = useState('')
  const missing = !!paymentId && paymentId !== 'new' && !buyer.payments.some(p => p.id === paymentId && canLink(p))
  const chosen = terms.filter(t => ids.includes(t.id) && !due.includes(t))
  const lines = chosen.map(t => renewal(t,groups,months,starts[t.id])).filter((l):l is Extension => !!l)
  const total = lines.reduce((n,q) => n+q.amount,0)
  const rates = lines.map(line => won(line.monthlyWon)).join(' + ')
  const credit = lines.reduce((sum,line) => sum+line.credit,0)
  const invalid = chosen.length !== lines.length || !lines.length || !Number.isSafeInteger(total)
  const message = !invalid && notice.data && renewalMessage(notice.data.template ?? defaultMessage,buyer.contacts[0].value,
    lines.map((line,i) => ({...line,expiry:chosen[i].end})))
  async function submit(form:HTMLFormElement) {
    if (invalid || (total && (!paid || missing))) return
    const data = new FormData(form)
    const payment = total ? receiptFrom(data):undefined
    if (await saveOnce(`/buyers/${buyer.id}/renewals`,{version,lines,payment})) close()
  }
  return <Dialog title={`${buyer.contacts[0].value} 이용 연장`} busy={busy} close={close} recovery={recovery(close)}>
    <form className={s.page} onSubmit={e => { e.preventDefault(); void submit(e.currentTarget) }}>
      <div className={r.section}>
        <div className={s.withHelp}>
          <strong>연장할 구독</strong>
          <Help label="연장할 구독">기본 시작일은 각 구독의 만료일 다음 날입니다. 안내문을 복사해도 발송되거나 만료일이 바뀌지 않습니다.</Help>
        </div>
        {terms.map(t => {
          const checked = ids.includes(t.id)
          const line = lines.find(q => q.previous === t.id)
          return <label className={r.item} key={t.id}>
            <input type="checkbox" disabled={due.includes(t)} checked={checked} onChange={e => {
              pay(false)
              set(e.target.checked ? [...ids,t.id]:ids.filter(id => id !== t.id))
            }} />
            <span>
              <strong>{t.name}</strong>
              <span>{t.end} 만료{line && <> → <strong>{line.end}까지</strong></>}</span>
            </span>
            {line && <span className={r.price}>
              <strong>{won(line.amount)}</strong>
              <span>월 {won(line.monthlyWon)} × {line.months}개월</span>
              {line.credit > 0 && <span>초대 차액 {won(line.credit)} 차감</span>}
            </span>}
            {due.includes(t) ? <span className={r.warning}>기존 청구의 입금을 먼저 확인하세요.</span> :
              checked && !line && <span className={r.warning}>공유 상태와 제공 기한, 기간 중복 여부를 확인하세요.</span>}
          </label>
        })}
      </div>
      <fieldset className={r.duration}>
        <legend>연장 기간</legend>
        <div>{([1,3,6,9,12,'직접 입력'] as const).map(value =>
          <label key={value}>
            <input type="radio" name="duration" value={value} checked={typeof value === 'number' ? !custom && months === value:custom}
              onChange={() => {
                pay(false)
                show(typeof value !== 'number')
                if (typeof value === 'number') duration(value)
              }} />
            {typeof value === 'number' ? `${value}개월`:value}
          </label>)}</div>
      </fieldset>
      {custom && <TextField label="개월 수" type="number" required min={1} max={12} value={months || ''}
        onChange={e => { pay(false); duration(Number(e.target.value)) }} hint="1~12개월 사이로 입력하세요." />}
      {invalid ? <p role="status">연장 가능한 구독과 기간을 선택하세요.</p> :
        <div className={r.total} aria-live="polite" aria-atomic="true">
          <h2>연장 합계 <strong>{won(total)}</strong></h2>
          <p>{lines.length > 1 ? `(${rates})`:rates} × {months}개월{credit > 0 && ` − ${won(credit)}`}</p>
        </div>}
      {chosen.length > 0 && <details className={r.correction}>
        <summary>연장 시작일 조정</summary>
        <div className={s.page}>
          {chosen.map(t => <TextField key={t.id} label={`${t.name} 연장 시작일`} type="date" min={shiftDay(t.end,1)} required
            value={starts[t.id] ?? shiftDay(t.end,1)} onChange={e => { pay(false); change({...starts,[t.id]:e.target.value}) }} />)}
        </div>
      </details>}
      {!invalid && <>
        {notice.error ? <Retry message="연장 안내문을 불러오지 못했습니다." variant="secondary" onClick={() => notice.refetch()}>안내문 다시 불러오기</Retry> :
          message ? <div className={r.preview}><Notice expanded key={message} text={message} /></div> : <Skeleton height={100} />}
        {total > 0 && <label className={s.check}>입금을 확인했습니다
          <input type="checkbox" required checked={paid} onChange={e => pay(e.target.checked)} />
        </label>}
      </>}
      {paid && total > 0 && <ReceiptFields b={buyer} total={total} id={paymentId} set={choose} />}
      {error && <Alert className={s.error}>{error.message}</Alert>}
      <div className={styles.renewActions}>
        <Button type="submit" loading={busy} disabled={invalid || (total > 0 && (!paid || missing))}>
          {total > 0 ? '입금 및 연장 확정':'연장 확정'}
        </Button>
      </div>
    </form>
  </Dialog>
}
