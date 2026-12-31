import { useState } from 'react'
import { SelectField, TextField } from '../../shared/ui/Field'
import { Button } from '../../shared/ui/Button'
import s from '../../shared/ui/Page.module.css'
import { ContactFields } from './Contacts'
import { type Group, unlinkedGroups, usedAddress } from '../groups/model'
import { type Buyer, matches } from './model'

export function Identify({buyers,groups,selected,select,choice,choose}:{
  buyers:Buyer[];groups:Group[];selected?:Buyer;select:(buyer?:Buyer) => void;choice:string;choose:(value:string) => void
}) {
  const [query,search] = useState('')
  const [email,setEmail] = useState('')
  const seats = selected?.seats.filter(m => m.status !== 'released') || []
  const seat = seats.find(m => m.id === choice)
  const address = seat ? '':email.toLowerCase().trim()
  const known = address ? buyers.filter(b => b.seats.some(m => usedAddress(m,address))):[]
  const manual = address ? unlinkedGroups(groups,address):[]
  const found = query.trim() ? buyers.filter(b => matches(b,query)):known
  return <section className={s.panel}>
    <h2>구매자 정보</h2>
    <TextField label="기존 구매자 검색" type="search" value={query} onChange={e => search(e.target.value)}
      placeholder="번호, 연락처, 입금자" />
    {known.length > 0 && <p className={s.note}>일치하는 초대 이메일이 있습니다. 이전 기록과 연락처를 대조하세요.</p>}
    {manual.length > 0 && <p className={s.note}>같은 주소를 직접 등록한 그룹은 {manual.join(', ')}입니다.</p>}
    {found.slice(0,6).map(b => <div className={s.heading} key={b.id}>
      <div><strong>{b.contacts[0].value} ({b.number})</strong>
        <p className={s.muted}>{b.contacts[0].channel}, 입금자 {b.payer} (이용 기록 {b.terms.length}건)</p>
      </div>
      <Button size="small" variant="secondary" aria-label={`${b.contacts[0].value} ${b.number} 선택`} onClick={() => select(b)}>선택</Button>
    </div>)}
    {found.length > 6 && <p>{found.length}명을 찾았습니다. 검색어를 더 입력해 주세요.</p>}
    {selected ? <div className={s.heading}>
      <input type="hidden" name="buyerId" value={selected.id} />
      <strong>기존 구매자 {selected.contacts[0].value} ({selected.number})</strong>
      <Button size="small" variant="secondary" onClick={() => select(undefined)}>신규로 전환</Button>
    </div> : <div className={s.criteria} data-contact><ContactFields /></div>}
    {seats.length > 0 && <SelectField label="배정할 자리" required value={choice} onChange={e => choose(e.target.value)}>
      <option disabled value="">기존 자리 또는 새 자리를 선택하세요</option>
      {seats.map(m => <option key={m.id} value={m.id}>{m.group} (자리 {m.slot}) {m.email || '이메일 미등록'}</option>)}
      <option value="new">새 자리 배정</option>
    </SelectField>}
    <div className={s.fields}>
      <TextField key={selected?.id || 'new'} label="입금자명" defaultValue={selected?.payer} required name="payer" maxLength={80} />
      <TextField label="초대 이메일" name="email" value={seat?.email ?? email} type="email" readOnly={!!seat}
        onChange={e => setEmail(e.target.value)} hint={seat ? '기존 초대와 가입 상태를 유지합니다.':'입금이 먼저라면 상세에서 나중에 등록할 수 있습니다.'} />
    </div>
    {(selected || known.length > 0 || manual.length > 0) && <label className={s.check}>
      {selected ? '기존 정보와 대조해 같은 구매자로 확인했습니다.':known.length ? '별개의 구매자로 확인했습니다.':'가족 명단과 대조했습니다.'}
      <input key={`${selected?.id}-${choice}-${address}`} name="confirmed" type="checkbox" required />
    </label>}
  </section>
}
