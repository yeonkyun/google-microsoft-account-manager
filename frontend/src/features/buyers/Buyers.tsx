import { useLayoutEffect } from 'react'
import { useSearchParams } from 'react-router'
import { Link } from '../../app/links'
import { usePlatform, useView } from '../../app/Platform'
import { useCollection } from '../../app/useCollection'
import { day } from '../../shared/dates'
import { won } from '../../shared/money'
import { Button } from '../../shared/ui/Button'
import { ExportButton } from '../../shared/ui/Export'
import { type CardColumn, DataTable, type TableColumn } from '../../shared/ui/DataTable'
import { SelectField, TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { TablePagination } from '../../shared/ui/TablePagination'
import { useViewport } from '../../shared/ui/useViewport'
import { invitations,type Group } from '../groups/model'
import { inUse } from './usage'
import { useChannels } from '../settings/channels'
import { type Buyer, type Term, currentTerms, matches, unpaid } from './model'
import { balance } from './refunds'
import styles from './Buyers.module.css'

const initial = { search:'', channel:'', filter:'', sort:'number', page:1 }
const closest = (b:Buyer) => currentTerms(b)[0]?.end || ''
const activeSeat = (b:Buyer) => b.seats.find(m => m.status !== 'released')

export function Summary({buyer:b}:{buyer:Buyer | undefined}) {
  const due = b ? unpaid(b) : []
  const billed = (b?.terms || []).reduce((n,t) => t.canceled ? n:n+t.amount,0)
  const paid = (b?.payments || []).reduce((n,p) => n+p.amount,0)
  const returned = (b?.payments || []).reduce((n,p) => n+p.amount-balance(p),0)
  const email = (id:string) => b?.seats.find(m => m.id === id)?.email || '미등록'
  const status = (t:Term) => t.canceled ? '신청 취소':due.includes(t) ? '입금 대기'
    :t.declined ? '연장 안 함':!t.amount ? '무료':t.end < day() ? '만료':'입금 완료'
  return <DataTable title={b ? `입금자 ${b.payer}` : '입금자'} loading={!b} loadingRows={1} rows={b?.terms || []} summary
    cardColumns={[
      {header:'구독 · 초대 이메일 · 이용 기간',cell:t => <>
        <strong title={t.name}>{t.name}</strong>
        <span className={s.caption}><span title={email(t.memberId)}>{email(t.memberId)}</span></span>
        <span className={s.caption}>{t.start} ~ {t.end}</span>
      </>},
      {header:'이용료 · 상태',cell:t => <><strong>{won(t.amount)}</strong><span className={s.caption}>{status(t)}</span></>},
    ]}
    columns={[
      { header:'구독',min:145,max:340,cell:t => t.name },
      { header:'초대 이메일',min:195,max:350,cell:t => email(t.memberId) },
      { header:'이용 기간',min:206,max:345,cell:t => `${t.start} ~ ${t.end}` },
      { header:'상태',min:100,max:152,cell:status },
      { header:'이용료',min:100,max:150,align:'right',cell:t => won(t.amount) },
    ]} footer={`청구 합계 ${won(billed)} · 입금 합계 ${won(paid)}${returned ? ` · 환불 합계 ${won(returned)}`:''}`} />
}

export const buyerCards:CardColumn<Buyer>[] = [
  {header:'구매자',cell:b => <>
    <span className={s.caption}><span><strong>{b.contacts[0].value}</strong></span><small>{b.number}</small></span>
    <span className={s.caption}><span>{b.contacts[0].channel}</span></span>
  </>},
  {header:'가까운 만료일',cell:b => {
    const expiry = closest(b) || '이용 종료'
    return <Link to={`/buyers/${b.id}`}>
      <span>{expiry}</span><small><span className={s.srOnly}>{b.number} </span>상세 보기</small>
    </Link>
  }},
]

const contact:TableColumn<Buyer> = { header:'기본 연락처',min:140,max:225,cell:b => b.contacts[0].channel }
const payment:TableColumn<Buyer> = { header:'입금',min:88,max:144,cell:b => b.payments.some(p => !p.orderId && balance(p) > 0) ? <StatusBadge tone="warning">미배정</StatusBadge>
    :unpaid(b).length ? <StatusBadge tone="warning">대기</StatusBadge>:<StatusBadge tone="success">{b.payments.length ? '완료':'무료'}</StatusBadge> }

export const tabletBuyers:TableColumn<Buyer>[] = [
  { header:'구매자',min:132,max:274,cell:b => <><strong>{b.contacts[0].value}</strong><small>{b.number}</small></> },
  contact,
  { header:'가까운 만료일',min:120,max:185,cell:b => closest(b) || '이용 종료' },
  payment,
  { header:'동작',min:82,max:122,cell:b => <Link to={`/buyers/${b.id}`} aria-label={`${b.number} 상세 보기`}>상세 보기</Link> },
]

function BuyerLink({buyer:b,card=false}:{buyer:Buyer;card?:boolean}) {
  const [params] = useSearchParams()
  const {value,channel} = b.contacts[0]
  return <Link className={`${s.rowLink} ${styles.buyer}`} to={`/buyers/${b.id}`} state={{activeBuyers:params.get('show') === 'active'}}>
    {card ? <>
      <span className={s.caption}><span><strong>{value}</strong></span><small>{b.number}</small></span>
      <small title={`입금자 ${b.payer} · ${channel}`}><span className={styles.payerLabel}>입금자 </span>{b.payer} · {channel}</small>
    </> : <><strong>{value}</strong><small>{b.number}</small></>}
  </Link>
}

function expiry(b:Buyer) {
  const terms = currentTerms(b)
  return <div className={styles.expiry}>{terms[0]?.end || '이용 종료'}<small>구독 {terms.length}건</small></div>
}

const buyerColumns:TableColumn<Buyer>[] = [
  {header:'구매자',min:126,max:254,cell:b => <BuyerLink buyer={b} />},
  {header:'입금자',min:90,max:160,cell:b => b.payer},
  {...contact,header:'연락 채널'},
  { header:'초대 이메일',min:205,max:357,cell:b => activeSeat(b)?.email || '미등록' },
  {header:'가까운 만료일',min:120,max:185,cell:expiry},
  payment,
  { header:'초대 및 가입',min:132,max:194,cell:b => {
    const seat = activeSeat(b)
    return seat ? seat.email ? invitations[seat.status]:'이메일 미등록':'배정 없음'
  } },
]
const compact = buyerColumns.filter(c => c.header !== '초대 이메일' && c.header !== '초대 및 가입')
const cards:CardColumn<Buyer>[] = [
  {header:'구매자',cell:b => <BuyerLink buyer={b} card />},
  {header:'가까운 만료일',cell:expiry},
]

export function Buyers() {
  const tablet = useViewport() === 'tablet'
  const {data,isPending,error,refetch} = useCollection<Buyer>('/buyers')
  const channels = useChannels()
  const groups = useCollection<Group>('/groups')
  const [params,replace] = useSearchParams()
  const [view,set] = useView('buyers',initial)
  const {views} = usePlatform()
  useLayoutEffect(() => {
    const last = views.get('buyerScroll')
    const handle = requestAnimationFrame(() => window.scrollTo(0,Number(last) || 0))
    return () => {
      cancelAnimationFrame(handle)
      views.set('buyerScroll',window.scrollY)
    }
  },[views])
  const activeOnly = params.get('show') === 'active'
  const {search,channel,filter,sort} = activeOnly ? {...initial,filter:'active'}:view
  const today = day()
  const rows = (data || []).filter(b => (!channel || b.contacts.some(c => c.channelId === channel)) &&
    (!filter || (filter === 'waiting' ? unpaid(b).length : filter === 'active'
      ? inUse(b,groups.data || [],today).length:!closest(b))) && matches(b,search))
  if (sort === 'expiry') rows.sort((a,b) => (closest(a) || 'z').localeCompare(closest(b) || 'z'))
  else rows.sort((a,b) => sort === 'recent' ? b.number.localeCompare(a.number):a.number.localeCompare(b.number))
  const size = 12
  const page = activeOnly ? 1:Math.max(1,Math.min(view.page,Math.ceil(rows.length/size)))
  function change(next:Partial<typeof view>) {
    if (activeOnly) { params.delete('show'); replace(params,{replace:true}) }
    set({search,channel,filter,sort,page:1,...next})
  }
  return <div className={s.page}>
    <DataTable title="구매자 관리" heading="h1" description={`전체 ${data?.length || 0}명 · 검색 결과 ${rows.length}명`}
      tools={<>
        <ExportButton kind="buyers" rows={rows.map(b => ({id:b.id,label:`${b.number} · ${b.contacts[0].value}`}))} />
        <Link className={s.secondary} to="/buyers/expiring">만료 예정</Link>
        <Link className={s.secondary} to="/quotes">배정 후보</Link>
        <Link className={s.primary} to="/buyers/new">구매자 등록</Link>
      </>}
      rows={rows.slice((page-1)*size,page*size)} columns={tablet ? compact : buyerColumns} cardColumns={cards}
      loading={isPending || channels.isPending || groups.isPending} emptyText={data?.length ? '일치하는 구매자가 없습니다.':'등록한 구매자가 없습니다.'}
      error={error || channels.error || groups.error ? {message:'구매자와 그룹, 채널 목록을 확인하세요.',retry:() => { void refetch(); void channels.refetch(); void groups.refetch() }}:undefined}
      filters={<>
        <TextField label="구매자 검색" type="search" compact value={search} onChange={e => change({search:e.target.value})}
          placeholder="번호·닉네임·메일·입금자" />
        <SelectField label="연락 채널" compact value={channel} onChange={e => change({channel:e.target.value})}>
          <option value="">전체 채널</option>
          {channels.data?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectField>
        <SelectField label="상태" compact value={filter} onChange={e => change({filter:e.target.value})}>
          <option value="">전체 상태</option><option value="active">이용 중</option>
          <option value="waiting">입금 대기</option><option value="ended">이용 종료</option>
        </SelectField>
        <SelectField label="정렬" compact value={sort} onChange={e => change({sort:e.target.value})}>
          <option value="number">번호순</option><option value="recent">최근 등록순</option><option value="expiry">만료 임박순</option>
        </SelectField>
        <Button variant="secondary" onClick={() => change(initial)}>초기화</Button>
      </>}
      footer={<TablePagination size={size} page={page} totalElements={rows.length} onPageChange={page => change({page})} />} />
  </div>
}
