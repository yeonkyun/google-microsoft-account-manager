import { useState } from 'react'
import { TextField } from '../../shared/ui/Field'
import { Button } from '../../shared/ui/Button'
import s from '../../shared/ui/Page.module.css'
import { ContactFields } from './Contacts'
import { type Buyer, matches } from './model'

export function Identify({buyers,initial}:{buyers:Buyer[];initial?:Buyer}) {
  const [query,search] = useState('')
  const [email,setEmail] = useState('')
  const [selected,select] = useState(initial)
  const address = email.toLowerCase().trim()
  const known = address && buyers.filter(b => b.seats.some(m =>
    [m.email,...m.events.flatMap(e => [e.previous,e.email])].some(a => a?.toLowerCase() === address)))
  const found = query.trim() ? buyers.filter(b => matches(b,query)):known || []
  return <section className={s.panel}>
    <h2>구매자 정보</h2>
    <TextField label="기존 구매자 검색" type="search" value={query} onChange={e => search(e.target.value)}
      placeholder="구매자 번호, 연락처, 입금자명" />
    {known && known.length > 0 && <p className={s.note}>일치하는 초대 이메일이 있습니다. 이전 기록과 연락처를 대조하세요.</p>}
    {found.slice(0,6).map(b => <div className={s.heading} key={b.id}>
      <div><strong>{b.contacts[0].value} · {b.number}</strong>
        <p className={s.muted}>{b.contacts[0].channel} · 입금자 {b.payer} · 이용 기록 {b.terms.length}건</p>
      </div>
      <Button variant="secondary" aria-label={`${b.contacts[0].value} ${b.number} 선택`} onClick={() => select(b)}>선택</Button>
    </div>)}
    {found.length > 6 && <p>검색 결과 {found.length}명 · 검색어를 더 입력해 주세요.</p>}
    {selected ? <div className={s.heading}>
      <input type="hidden" name="buyerId" value={selected.id} />
      <strong>기존 구매자 · {selected.contacts[0].value} {selected.number}</strong>
      <Button variant="secondary" onClick={() => select(undefined)}>신규로 전환</Button>
    </div> : <div className={s.criteria}><ContactFields /></div>}
    <div className={s.fields}>
      <TextField key={selected?.id || 'new'} label="입금자명" defaultValue={selected?.payer} required name="payer" maxLength={80} />
      <TextField label="초대 이메일" name="email" value={email} type="email"
        onChange={e => setEmail(e.target.value)} hint="입금이 먼저라면 상세에서 나중에 등록할 수 있습니다." />
    </div>
    {(selected || (known && known.length > 0)) && <label className={s.check}>
      {selected ? '기존 정보와 대조해 같은 구매자로 확인했습니다.':'별개의 구매자로 확인했습니다.'}
      <input key={`${selected?.id}-${address}`} name="confirmed" type="checkbox" required />
    </label>}
  </section>
}
