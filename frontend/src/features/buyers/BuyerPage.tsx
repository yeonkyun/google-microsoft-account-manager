import { useState } from 'react'
import { useParams } from 'react-router'
import { Link } from '../../app/links'
import { useCollection } from '../../app/useCollection'
import { useSave } from '../../app/useSave'
import { timestamp } from '../../shared/dates'
import { won } from '../../shared/money'
import { Receipts } from './Receipts'
import { Renew } from './Renew'
import { Button } from '../../shared/ui/Button'
import { CopyValue } from '../../shared/ui/CopyValue'
import s from '../../shared/ui/Page.module.css'
import { type Group, invitations } from '../groups/model'
import { MemberDialog } from '../groups/Members'
import { ProfileDialog } from './Contacts'
import { Summary } from './Buyers'
import { type Buyer, latestTerms } from './model'
import { TermEditor } from './TermEditor'
import { balance } from './refunds'

export function BuyerPage() {
  const {id} = useParams()
  const {data,isPending,error,refetch} = useCollection<Buyer>('/buyers')
  const groups = useCollection<Group>('/groups')
  const [edit,set] = useState<'add'|'memo'>()
  const [renew,open] = useState(false)
  const [correct,manage] = useState(false)
  const [invite,select] = useState<Buyer['seats'][number]>()
  const group = groups.data?.find(g => g.id === invite?.groupId)
  const {save,error:failure,busy} = useSave()
  const b = data?.find(row => row.id === id)
  if (error) return <Button onClick={() => refetch()}>구매자 다시 불러오기</Button>
  if (isPending) return <p role="status">구매자 정보를 불러오는 중입니다.</p>
  const back = <Link to="/buyers" className={s.secondary}>구매자 목록</Link>
  if (!b) return <p>구매자를 찾을 수 없습니다. {back}</p>
  const terms = latestTerms(b)
  const events = [...b.events,...b.seats.flatMap(m => m.events.map(e => ({
      title:`${invitations[e.status]} · ${e.email || '이메일 미등록'}${e.sentOn ? ` · 발송일 ${e.sentOn}`:''}${e.previous ? ` · 이전 주소 ${e.previous} · ${e.reason} · ${e.confirmation}`:''}`,
    time:e.time,
  })))].sort((a,b) => Date.parse(b.time)-Date.parse(a.time))
  return <div className={s.page}>
    {edit && <ProfileDialog buyer={b} contact={edit === 'add'} close={() => set(undefined)} />}
    {renew && <Renew buyer={b} groups={groups.data || []} close={() => open(false)} />}
    {correct && terms.length > 0 && <TermEditor buyer={b} close={() => manage(false)} />}
    {invite && group && <MemberDialog group={group} member={invite} send={invite.status === 'ready' && !!invite.email} close={() => select(undefined)} />}
    <div className={s.heading}><h1>{b.contacts[0].value} · {b.number}</h1>
      <div className={s.actions}>{back}<Link className={s.secondary} to="/buyers/new" state={{buyer:b.id}}>추가 신청</Link>
        {terms.length > 0 && <Button variant="secondary" onClick={() => manage(true)}>기간 관리</Button>}
        {terms.some(t => !t.declined && b.seats.some(m => m.id === t.memberId && m.status !== 'released')) &&
          <Button disabled={!groups.data} onClick={() => open(true)}>이용 연장</Button>}
      </div>
    </div>
    {b.payments.some(p => !p.orderId && balance(p) > 0) && <p role="status" className={s.note}>미배정 입금이 있습니다. 배정 조건을 확인한 뒤 기존 입금을 연결하거나 환불을 기록하세요.</p>}
    <Summary buyer={b} />
    {b.terms.map(t => {
      const change = t.adjustment
      if (!change || t.canceled) return null
      const paid = b.payments.find(p => p.orderId === t.orderId)
      return <section key={t.id} className={s.panel}>
        <h2>초대일 변경 · {t.name}</h2>
        <p>예정 {t.start} → 발송 {change.sentOn} · 기존 안내 {won(t.amount)} · 주문 입금 {paid ? won(paid.amount) : '대기'}</p>
        {change.review
          ? <p className={s.note}>회차가 바뀌었습니다. {change.end ? `새 종료일 후보 ${change.end}` : '제공 기간 미확인'} · 이용 기간과 제공 한도를 다시 확인하세요.</p>
          : <p className={s.note}>재계산 {won(change.amount)} · 안내액보다 {won(Math.abs(t.amount-change.amount))} {change.amount < t.amount ? '적음':'많음'}</p>}
        <p className={s.muted}>기존 이용 기간과 입금 내역은 그대로입니다. 처리 방법을 구매자와 확인하세요.</p>
      </section>
    })}
    <div className={s.split}>
      <div className={s.page}>
        <section className={s.panel}><h2>초대와 가입</h2>
          {groups.error && <Button onClick={() => groups.refetch()}>그룹 다시 불러오기</Button>}
          {b.seats.map(m => <div key={m.id} className={s.page}>
            <Link to={`/groups/${m.groupId}`}>{m.group} · 자리 {m.slot}</Link>
            <div className={s.heading}>
              <span>관리 계정</span><span>{groups.data?.find(g => g.id === m.groupId)?.email}</span>
            </div>
            <div className={s.heading}>
              {m.email ? <CopyValue label="초대 이메일" value={m.email} />:'이메일 미등록'}
              <strong>{invitations[m.status]}</strong>
              {m.status !== 'released' && <Button variant="secondary" onClick={() => select(m)}
                disabled={!groups.data?.some(g => g.id === m.groupId)}>
                {!m.email ? '이메일 등록':m.status === 'ready' ? '직접 발송 기록':'초대 관리'}
              </Button>}
            </div>
          </div>)}
        </section>
        <Receipts buyer={b} />
        <section className={s.panel}>
          <div className={s.heading}><h2>메모</h2><Button variant="secondary" onClick={() => set('memo')}>메모 수정</Button></div>
          <p>{b.memo || '기록한 메모가 없습니다.'}</p>
        </section>
      </div>
      <div className={s.page}>
        <section className={s.panel}>
          <div className={s.heading}><h2>연락처</h2><Button variant="secondary" onClick={() => set('add')}>연락처 추가</Button></div>
          {b.contacts.map((c,i) => <div key={c.id}>
            <CopyValue value={c.value} label={c.channel} />
            <div className={s.heading}><small>{c.channel}{i === 0 ? ' · 기본':''}</small>
              {i > 0 && <Button variant="secondary" disabled={busy} aria-label={`${c.value} 기본으로 지정`}
                onClick={() => void save(`/buyers/${b.id}/profile`,{version:b.version,primary:c.id},'PATCH')}>기본으로 지정</Button>}
            </div>
          </div>)}
          {failure && <p role="alert" className={s.error}>{failure.message}</p>}
        </section>
        <section className={s.panel}><h2>최근 활동</h2>
          {events.map(e => <div key={e.time+e.title}><p>{e.title}</p><small className={s.muted}>{timestamp(e.time)}</small></div>)}
        </section>
      </div>
    </div>
  </div>
}
