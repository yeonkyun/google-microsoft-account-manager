import {Skeleton} from '../../shared/ui/Skeleton'
import {useQuery} from '@tanstack/react-query'
import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import { useLocation } from 'react-router'
import { Link, useNavigate } from '../../app/links'
import {usePlatform,useView} from '../../app/Platform'
import {useSession} from '../../app/Session'
import {useCollection} from '../../app/useCollection'
import {day} from '../../shared/dates'
import {AccountStatus} from '../../shared/ui/AccountStatus'
import {Button} from '../../shared/ui/Button'
import {DataTable,type TableColumn} from '../../shared/ui/DataTable'
import {TablePagination} from '../../shared/ui/TablePagination'
import search from '../../shared/ui/icons/search.svg'
import calendar from '../../shared/ui/icons/calendar.svg'
import s from '../../shared/ui/Page.module.css'
import type {Account,Results} from '../accounts/model'
import {buyerCards,Summary,tabletBuyers} from '../buyers/Buyers'
import {useViewport} from '../../shared/ui/useViewport'
import {AccountCaption} from '../accounts/AccountCaption'
import {type Buyer,currentTerms,matches} from '../buyers/model'
import d from './Search.module.css'

export function SearchBox({submit}:{submit:(text:string)=>void}) {
  const {pathname} = useLocation()
  const navigate = useNavigate()
  const box = useRef<HTMLInputElement>(null)
  const visible = ['/', '/search'].includes(pathname)
  useEffect(() => {
    function focus(event:KeyboardEvent) {
      if (event.key !== '/' || event.metaKey || event.altKey || event.ctrlKey || event.isComposing ||
          document.querySelector('dialog[open]') || document.activeElement?.closest('input,textarea,select,[contenteditable]')) return
      event.preventDefault()
      if (box.current?.offsetWidth) return box.current.select()
      navigate('/search')
      requestAnimationFrame(() => box.current?.select())
    }
    window.addEventListener('keydown',focus)
    return () => window.removeEventListener('keydown',focus)
  },[navigate])
  const today = day()
  return <>
    <search className={d.search} data-show={visible}><form onSubmit={e => {
      e.preventDefault()
      const value = box.current?.value.trim()
      if (!value) return box.current?.focus()
      submit(value)
      if (pathname !== '/search') navigate('/search')
      box.current?.blur()
    }}>
      <button type="submit" aria-label="검색 실행"><img src={search} alt="" /></button>
      <input ref={box} type="search" aria-label="통합 검색" aria-keyshortcuts="/" autoComplete="off"
        placeholder="계정 이메일, 구매자, 입금자명 검색" maxLength={180}
        onChange={e => {if (!e.target.value.trim()) submit('')}} />
      <kbd>/</kbd>
    </form></search>
    {!visible && <Link to="/search" className={d.shortcut} aria-label="통합 검색 열기"><img alt="" src={search} /></Link>}
    <time className={d.date} dateTime={today}><img src={calendar} alt="" />
      {new Date(today).toLocaleDateString('ko-KR',{dateStyle:'full',timeZone:'Asia/Seoul'})}</time>
  </>
}

const columns:TableColumn<Buyer>[] = [
  {header:'구매자',min:140,max:182,cell:b => <><strong>{b.contacts[0].value}</strong><small>{b.number}</small></>},
  {header:'기본 연락처',min:132,max:185,cell:b => b.contacts[0].channel},
  {header:'입금자명',min:95,max:144,cell:b => b.payer},
  {header:'초대 이메일',min:192,max:300,cell:b => b.seats.find(m => m.status !== 'released')?.email || '미등록'},
  {header:'이용 구독',min:152,max:266,cell:b => {
    const terms = currentTerms(b)
    return terms.length > 1 ? `${terms[0].name} 외 ${terms.length-1}건`:terms[0]?.name || '—'
  }},
  {header:'가까운 만료일',min:119,max:160,cell:b => currentTerms(b)[0]?.end || '—'},
  {header:'동작',min:83,max:108,align:'right',cell:b =>
    <Link to={`/buyers/${b.id}`} aria-label={`${b.number} 상세 보기`}>상세 보기</Link>},
]

function ResultsTable({query}:{query:string}) {
  const tablet = useViewport() === 'tablet'
  const {platform,views} = usePlatform()
  const {request} = useSession()
  const [view,set] = useView('results',{query,page:1,account:1,expanded:''})
  const state = view.query === query ? view:{query,page:1,account:1,expanded:''}
  const {account,expanded,page} = state
  const {data,error,refetch,isPending} = useCollection<Buyer>('/buyers')
  const input = {query,platformId:platform.id,page:account,size:8}
  const accounts = useQuery({
    queryKey:['accounts',input],queryFn:() => request<Results>('/accounts/search',input),
  })
  const [restore] = useState(() => view.query === query && views.get('resultsScroll'))
  useLayoutEffect(() => {
    if (isPending || accounts.isPending) return
    const frame = requestAnimationFrame(() => window.scrollTo(0,Number(restore) || 0))
    return () => {
      cancelAnimationFrame(frame)
      views.set('resultsScroll',window.scrollY)
    }
  },[views,isPending,accounts.isPending,restore])
  if (error || accounts.error) return <div role="alert">검색에 실패했습니다. <Button onClick={() => {
    void refetch(); void accounts.refetch()
  }}>다시 검색</Button></div>
  const buyers = (data || []).filter(b => matches(b,query))
  const total = accounts.data?.totalElements ?? 0
  const current = Math.max(1,Math.min(page,Math.ceil(buyers.length/8)))
  function names(a:Account) {
    return a.plans.map(p => p.name).join(' · ') || '없음'
  }
  return <div className={s.page}>
    <div className={s.heading}>
      <div><h1>‘{query}’ 검색 결과</h1><p role="status" className={s.muted}>
        {isPending || accounts.isPending ? <Skeleton width={160} /> : `구매자 ${buyers.length}명 · 관리 계정 ${total}개`}
      </p></div>
      <Link to="/" className={s.secondary}>대시보드</Link>
    </div>
    <DataTable title="구매자" loading={isPending} columns={tablet ? tabletBuyers : columns} cardColumns={buyerCards} rows={buyers.slice((current-1)*8,current*8)}
      actions={<Link to="/buyers">구매자 목록 ›</Link>} emptyText="일치하는 구매자가 없습니다."
      details={{openId:expanded,onChange:id => set({...state,expanded:id || ''}),render:b => <Summary buyer={b} />}}
      footer={<TablePagination page={current} size={8} totalElements={buyers.length}
        onPageChange={page => set({...state,page,expanded:''})} />} />
    <DataTable title="관리 계정" actions={<Link to="/accounts">계정 목록 ›</Link>} loading={accounts.isPending} rows={accounts.data?.items || []}
      cardColumns={[
        {header:'계정',cell:a => <Link to={`/accounts/${a.id}`} title={a.email}>
          <span className={s.caption}><span><strong>{a.email}</strong></span></span>
          <AccountCaption account={a} />
          {a.memo?.toLowerCase().includes(query.toLowerCase()) && <small>{a.memo}</small>}
        </Link>},
        {header:'마지막 상태',cell:a => <AccountStatus status={a.accountStatus} />},
      ]}
      emptyText="일치하는 관리 계정이 없습니다." columns={[
        {header:'계정',min:205,max:330,cell:a => <Link to={`/accounts/${a.id}`} title={a.email}>{a.email}</Link>},
        {header:'브라우저 프로필',min:132,max:190,cell:a => a.positions.map(p => p.name).join(' · ') || '미배치'},
        {header:'구독 요금제',min:152,max:258,cell:a => <span title={names(a)}>{names(a)}</span>},
        {header:'일치한 메모',min:166,max:325,cell:a => a.memo?.toLowerCase().includes(query.toLowerCase()) ? a.memo:'—'},
        {header:'마지막 상태',min:108,max:160,cell:a => <AccountStatus status={a.accountStatus} />},
        {header:'동작',min:62,max:85,align:'right',cell:a => <Link to={`/accounts/${a.id}`} aria-label={`${a.email} 상세`}>상세</Link>},
      ]} footer={<TablePagination page={account} size={8} totalElements={total} onPageChange={account => set({...state,account})} />} />
  </div>
}

export function Search({query}:{query:string}) {
  return query ? <ResultsTable key={query} query={query} />:
    <div className={s.page}><h1>통합 검색</h1><p>검색어를 입력하세요.</p></div>
}
