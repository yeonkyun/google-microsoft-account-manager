import { PageNotice, PageTitle } from '../../shared/ui/PageTitle'
import { useState } from 'react'
import { useLocation, useParams } from 'react-router'
import { Link } from '../../app/links'
import { useCollection } from '../../app/useCollection'
import { useSave } from '../../app/useSave'
import { timestamp } from '../../shared/dates'
import { AdjustmentPanel } from './AdjustmentPanel'
import { Receipts } from './Receipts'
import { Renew } from './Renew'
import { Alert, Retry } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import styles from './BuyerPage.module.css'
import { LoadingHeader, LoadingPanel, Skeleton } from '../../shared/ui/Skeleton'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { CopyValue } from '../../shared/ui/CopyValue'
import s from '../../shared/ui/Page.module.css'
import { type Group, invitations, type Member } from '../groups/model'
import { MemberDialog } from '../groups/Members'
import { ProfileDialog } from './Contacts'
import { Summary } from './Buyers'
import { type Buyer, latestTerms } from './model'
import { TermEditor } from './TermEditor'
import { balance } from './refunds'

export function BuyerPage() {
  const {id} = useParams()
  const {state} = useLocation()
  const {data,isPending,error,refetch} = useCollection<Buyer>('/buyers')
  const groups = useCollection<Group>('/groups')
  const [edit,set] = useState<'add'|'memo'>()
  const [renew,open] = useState(false)
  const [correct,manage] = useState(false)
  const [target,select] = useState<{group:Group; member:Member}>()
  const invite = target?.member
  const {save,error:failure,busy} = useSave()
  const buyer = data?.find(row => row.id === id)
  if (error) return <PageNotice><Retry message="구매자 정보를 불러오지 못했습니다." onClick={() => refetch()}>구매자 다시 불러오기</Retry></PageNotice>
  if (isPending) return <div className={s.page}>
    <LoadingHeader title="구매자 상세" actions={['구매자 목록','추가 신청','기간 관리','이용 연장']} />
    <Summary buyer={undefined} />
    <div className={s.split}>
      <div className={s.page}>
        <section className={s.panel} aria-busy="true">
          <h2>초대와 가입</h2>
          <div className={styles.seat}>
            <div><Skeleton width={110} /><Skeleton width={62} height={25} /></div>
            <dl>
              <dt>관리 계정</dt><dd><Skeleton width={152} /></dd>
              <dt>초대 이메일</dt><dd><Skeleton width={118} /></dd>
            </dl>
            <Button disabled variant="secondary">초대 관리</Button>
          </div>
        </section>
        <LoadingPanel title="입금 내역" action="미배정 입금 등록" />
        <LoadingPanel title="메모" action="메모 수정" />
      </div>
      <div className={s.page}><LoadingPanel title="연락처" action="연락처 추가" /><LoadingPanel title="최근 활동" /></div>
    </div>
  </div>
  const back = <Link to={state?.activeBuyers ? '/buyers?show=active':'/buyers'} className={s.secondary}>구매자 목록</Link>
  if (!buyer) return <PageNotice><p>구매자를 찾을 수 없습니다. {back}</p></PageNotice>
  const seats = buyer.seats.map(seat => {
    const group = groups.data?.find(g => g.id === seat.groupId)
    const member = group?.members.find(m => m.id === seat.id && m.buyerId === buyer.id)
    if (!group || !member || member.events.length < seat.events.length) return { ...seat, edit:undefined }
    return { ...seat,...member,group:group.name,edit:{group,member} }
  })
  const refreshGroup = groups.error || (!groups.isPending && seats.some(m => m.status !== 'released' && !m.edit))
  const b = {...buyer,seats}
  const terms = latestTerms(b)
  const pendingInvite = seats.find(m => m.status === 'ready' && m.edit && terms.some(t =>
    t.memberId === m.id && b.payments.some(p => p.orderId === t.orderId && balance(p) > 0)))
  const withoutTerms = (memberId:string) => !terms.some(t => t.memberId === memberId)
  const single = seats.length === 1 && seats[0].status !== 'ready' && seats[0].email ? seats[0] : undefined
  const inviteButton = (m:typeof seats[number]) => m.status !== 'released' &&
    <Button variant={m === pendingInvite ? 'primary':'secondary'} onClick={() => select(m.edit)} disabled={!m.edit}>
      {withoutTerms(m.id) ? '자리 반환 확인':!m.email ? '이메일 등록':m.status === 'ready' ? '직접 발송 기록':'초대 관리'}
    </Button>
  const events = [...b.events,...b.seats.flatMap(m => m.events.map(e => ({
      title:`${invitations[e.status]} (${e.email || '이메일 미등록'})${e.sentOn ? ` 발송일 ${e.sentOn}`:''}${e.previous ? `, 이전 주소 ${e.previous}, 변경 사유 ${e.reason}, 확인 내용 ${e.confirmation}`:''}`,
    time:e.time,
  })))].sort((a,b) => Date.parse(b.time)-Date.parse(a.time))
  return <div className={s.page}>
    {edit && <ProfileDialog buyer={b} contact={edit === 'add'} close={() => set(undefined)} />}
    {renew && <Renew buyer={b} groups={groups.data || []} close={() => open(false)} />}
    {correct && terms.length > 0 && <TermEditor buyer={b} close={() => manage(false)} />}
    {target && invite && <MemberDialog group={target.group} member={invite} close={() => select(undefined)}
      initial={withoutTerms(invite.id) ? 'released':invite.status === 'ready' && invite.email ? 'sent':invite.status} />}
    <div className={s.heading}><PageTitle>{b.contacts[0].value} ({b.number})</PageTitle>
      <div className={s.actions}>{back}<Link className={s.secondary} to="/buyers/new" state={{buyer:b.id}}>추가 신청</Link>
        {terms.length > 0 && <Button variant="secondary" onClick={() => manage(true)}>기간 관리</Button>}
        {terms.some(t => !t.declined && b.seats.some(m => m.id === t.memberId && m.status !== 'released')) &&
          <Button variant={pendingInvite ? 'secondary':'primary'} disabled={!groups.data} onClick={() => open(true)}>이용 연장</Button>}
      </div>
    </div>
    {b.payments.some(p => !p.orderId && balance(p) > 0) && <p role="status" className={s.note}>미배정 입금이 있습니다. 배정 조건을 확인한 뒤 기존 입금을 연결하거나 환불을 기록하세요.</p>}
    <Summary buyer={b} />
    {b.terms.filter(t => t.adjustment).map(t => <AdjustmentPanel key={t.id} buyer={b} term={t} />)}
    <div className={s.split}>
      <div className={s.page}>
        <section className={s.scrollPanel} aria-labelledby="buyer-invitations">
          <div className={s.heading}><h2 id="buyer-invitations">초대와 가입</h2>{single && inviteButton(single)}</div>
          {groups.error && <Alert className={s.error}>그룹 목록을 불러오지 못했습니다.</Alert>}
          {refreshGroup && <Button loading={groups.isFetching} onClick={() => groups.refetch()}>그룹 다시 불러오기</Button>}
          {b.seats.map(m => <div key={m.id} className={styles.seat}>
            <div>
              <Link className={s.textLink} to={`/groups/${m.groupId}`}>{m.group} (자리 {m.slot})</Link>
              <StatusBadge tone={m.status === 'joined' ? 'success' : 'neutral'}>{invitations[m.status]}</StatusBadge>
            </div>
            <dl>
              <dt>관리 계정</dt>
              <dd>{groups.isPending ? <Skeleton width={148} /> : groups.data?.find(g => g.id === m.groupId)?.email || '—'}</dd>
              <dt>초대 이메일</dt>
              <dd>{m.email ? <CopyValue label="초대 이메일" value={m.email} /> : '미등록'}</dd>
            </dl>
            {!single && inviteButton(m)}
          </div>)}
        </section>
        <Receipts buyer={b} />
        <section className={s.panel}>
          <div className={s.heading}><h2>메모</h2><Button variant="secondary" onClick={() => set('memo')}>메모 수정</Button></div>
          <p className={styles.history}>{b.memo || '기록한 메모가 없습니다.'}</p>
        </section>
      </div>
      <div className={s.page}>
        <section className={s.scrollPanel}>
          <div className={s.heading}><h2>연락처</h2><Button variant="secondary" onClick={() => set('add')}>연락처 추가</Button></div>
          {b.contacts.map((c,i) => <div key={c.id}>
            <CopyValue value={c.value} label={c.channel} />
            <div className={s.heading}><small>{c.channel}{i === 0 ? ' (기본)':''}</small>
              {i > 0 && <Button size="small" variant="secondary" disabled={busy} aria-label={`${c.value} 기본으로 지정`}
                onClick={() => void save(`/buyers/${b.id}/profile`,{version:b.version,primary:c.id},'PATCH')}>기본으로 지정</Button>}
            </div>
          </div>)}
          {failure && <Alert className={s.error}>{failure.message}</Alert>}
        </section>
        <section className={s.panel}><h2>최근 활동</h2>
          <ol className={styles.history} aria-label="최근 활동 목록" ref={list => {
            if (!list || !window.ResizeObserver) return
            const observer = new ResizeObserver(() => {
              list.tabIndex = list.scrollHeight > list.clientHeight ? 0 : -1
            })
            observer.observe(list)
            return () => observer.disconnect()
          }}>
            {events.map(e => <li key={e.time+e.title}><p>{e.title}</p><small className={s.muted}>{timestamp(e.time)}</small></li>)}
          </ol>
        </section>
      </div>
    </div>
  </div>
}
