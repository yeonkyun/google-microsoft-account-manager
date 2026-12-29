import { useLayoutEffect } from 'react'
import { Link, useParams } from 'react-router'
import { useCollection } from '../../app/useCollection'
import { timestamp } from '../../shared/dates'
import { won } from '../../shared/money'
import { Button } from '../../shared/ui/Button'
import { CopyValue } from '../../shared/ui/CopyValue'
import s from '../../shared/ui/Page.module.css'
import { invitations } from '../groups/model'
import { Summary } from './Buyers'
import type { Buyer } from './model'

export function BuyerPage() {
  const {id} = useParams()
  const {data,isPending,error,refetch} = useCollection<Buyer>('/buyers')
  useLayoutEffect(() => { window.scrollTo(0,0) },[])
  const b = data?.find(row => row.id === id)
  if (error) return <Button onClick={() => refetch()}>구매자 다시 불러오기</Button>
  if (isPending) return <p role="status">구매자 정보를 불러오는 중입니다.</p>
  const back = <Link to="/buyers" className={s.secondary}>구매자 목록</Link>
  if (!b) return <p>구매자를 찾을 수 없습니다. {back}</p>
  const events = [...b.events,...b.seats.flatMap(m => m.events.map(e => ({
    title:`${invitations[e.status]} · ${e.email || '이메일 미등록'}${e.previous ? ` · 이전 주소 ${e.previous} · ${e.reason} · ${e.confirmation}`:''}`,
    time:e.time,
  })))].sort((a,b) => Date.parse(b.time)-Date.parse(a.time))
  return <div className={s.page}>
    <div className={s.heading}><h1>{b.contacts[0].value} · {b.number}</h1>{back}</div>
    <Summary buyer={b} />
    <div className={s.split}>
      <div className={s.page}>
        <section className={s.panel}><h2>초대와 가입</h2>
          {b.seats.map(m => <div key={m.id} className={s.heading}>
            <Link to={`/groups/${m.groupId}`}>{m.group} · 자리 {m.slot}</Link>
            {m.email ? <CopyValue label="초대 이메일" value={m.email} />:'이메일 미등록'}
            <strong>{invitations[m.status]}</strong>
          </div>)}
        </section>
        <section className={s.panel}>
          <h2>입금 내역</h2>
          {b.payments.map(p => <div key={p.id}>
            <div className={s.heading}>{p.date} · {p.payer}<strong>{won(p.amount)}</strong></div>
            {p.memo && <p>{p.memo}</p>}
          </div>)}
          {!b.payments.length && <p className={s.muted}>아직 확인한 입금이 없습니다.</p>}
        </section>
        <section className={s.panel}><h2>메모</h2><p>{b.memo || '기록한 메모가 없습니다.'}</p></section>
      </div>
      <div className={s.page}>
        <section className={s.panel}><h2>연락처</h2>
          {b.contacts.map((c,i) => <div key={c.id}>
            <CopyValue value={c.value} label={c.channel} />
            <small>{c.channel}{i === 0 ? ' · 기본':''}</small>
          </div>)}
        </section>
        <section className={s.panel}><h2>최근 활동</h2>
          {events.map(e => <div key={e.time+e.title}><p>{e.title}</p><small className={s.muted}>{timestamp(e.time)}</small></div>)}
        </section>
      </div>
    </div>
  </div>
}
