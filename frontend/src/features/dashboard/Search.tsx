import { PageNotice, PageTitle } from '../../shared/ui/PageTitle'
import {useQuery} from '@tanstack/react-query'
import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import { useLocation } from 'react-router'
import { Link, useNavigate } from '../../app/links'
import {usePlatform,useView} from '../../app/Platform'
import {useSession} from '../../app/Session'
import {useCollection} from '../../app/useCollection'
import {day} from '../../shared/dates'
import { Retry } from '../../shared/ui/Alert'
import {AccountStatus} from '../../shared/ui/AccountStatus'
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
import {SearchField} from './SearchField'
import d from './Search.module.css'

// 주소와 브라우저 이력에는 검색어를 쓰지 않고 현재 플랫폼의 메모리에서만 찾는다.
export function useSearchQuery() {
  const {platform,views} = usePlatform()
  const {pathname,key} = useLocation()
  const entry = `${platform.id}:search:${key}`
  const [latest,setLatest] = useState('')
  const saved = views.get(entry)
  const query = typeof saved === 'string' ? saved : latest
  useLayoutEffect(() => {
    if (pathname !== '/search') return
    views.set(entry,query)
    setLatest(query)
  },[entry,pathname,query,views])
  function submit(text:string) {
    if (pathname === '/search') views.set(entry,text)
    setLatest(text)
  }
  return {query,submit}
}

export function SearchBox({query,submit}:{query:string;submit:(text:string)=>void}) {
  const {pathname,key} = useLocation()
  const navigate = useNavigate()
  const box = useRef<HTMLInputElement>(null)
  const focusOnOpen = useRef(false)
  const visible = ['/', '/search'].includes(pathname)
  useLayoutEffect(() => {
    if (pathname === '/search' && focusOnOpen.current) {
      focusOnOpen.current = false
      box.current?.select()
    }
  },[pathname])
  useEffect(() => {
    function focus(event:KeyboardEvent) {
      const command = event.metaKey || event.ctrlKey
      const shortcut = command ? event.code === 'KeyK' || event.key.toLowerCase() === 'k' : event.key === '/'
      if (!shortcut || event.altKey || event.shiftKey || event.isComposing || document.querySelector('dialog[open]')) return
      if (!command && document.activeElement?.closest('input,textarea,select,[contenteditable]')) return
      event.preventDefault()
      if (box.current?.offsetWidth) return box.current.select()
      focusOnOpen.current = true
      navigate('/search')
    }
    window.addEventListener('keydown',focus)
    return () => window.removeEventListener('keydown',focus)
  },[navigate])
  const today = day()
  return <>
    <search className={d.search} data-show={visible}>
      <SearchField key={pathname === '/search' ? key : undefined} initial={query} box={box} submit={value => {
        submit(value)
        if (value && pathname !== '/search') navigate('/search')
      }} />
    </search>
    {!visible && <Link to="/search" className={d.shortcut} aria-label="통합 검색 열기"><img alt="" src={search} /></Link>}
    <time className={d.date} dateTime={today}><img src={calendar} alt="" />
      {new Date(today).toLocaleDateString('ko-KR',{dateStyle:'full',timeZone:'Asia/Seoul'})}</time>
  </>
}

const columns:TableColumn<Buyer>[] = [
  {header:'구매자',min:140,max:182,cell:b => <strong>{b.contacts[0].value}</strong>},
  {header:'기본 연락처',min:132,max:185,cell:b => b.contacts[0].channel},
  {header:'입금자명',min:95,max:144,cell:b => b.payer},
  {header:'초대 이메일',min:192,max:300,cell:b => b.seats.find(m => m.status !== 'released')?.email || '미등록'},
  {header:'이용 구독',min:152,max:266,cell:b => {
    const terms = currentTerms(b)
    return terms.length > 1 ? `${terms[0].name} 외 ${terms.length-1}건`:terms[0]?.name || '—'
  }},
  {header:'가까운 만료일',min:119,max:160,align:'center',cell:b => currentTerms(b)[0]?.end || '—'},
]

function ResultsTable({query}:{query:string}) {
  const tablet = useViewport() === 'tablet'
  const {platform,views} = usePlatform()
  const {key} = useLocation()
  const scrollKey = `${platform.id}:resultsScroll:${key}`
  const {request} = useSession()
  const [view,set] = useView(`results:${key}`,{query,page:1,account:1,expanded:''})
  const state = view.query === query ? view:{query,page:1,account:1,expanded:''}
  const {account,expanded,page} = state
  const {data,error,refetch,isPending} = useCollection<Buyer>('/buyers')
  const input = {query,platformId:platform.id,page:account,size:8}
  const accounts = useQuery({
    queryKey:['accounts',input],queryFn:() => request<Results>('/accounts/search',input),
  })
  const [restore] = useState(() => view.query === query && views.get(scrollKey))
  useLayoutEffect(() => {
    if (isPending || accounts.isPending) return
    // 모바일에서 화면을 떠날 때 검색창이 먼저 사라져 맨 아래 스크롤 위치가 바뀐다.
    let position = Number(restore) || 0
    const remember = () => { position = window.scrollY }
    const frame = requestAnimationFrame(() => {
      window.scrollTo(0,position)
      window.addEventListener('scroll',remember)
    })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll',remember)
      views.set(scrollKey,position)
    }
  },[views,isPending,accounts.isPending,restore,scrollKey])
  if (error || accounts.error) return <PageNotice><Retry message="검색에 실패했습니다." onClick={() => {
    void refetch(); void accounts.refetch()
  }}>다시 검색</Retry></PageNotice>
  const buyers = (data || []).filter(b => matches(b,query))
  const total = accounts.data?.totalElements ?? 0
  const current = Math.max(1,Math.min(page,Math.ceil(buyers.length/8)))
  function names(a:Account) {
    return a.plans.map(p => p.name).join(', ') || '없음'
  }
  return <div className={s.page}>
    <div className={s.heading}>
      <div><PageTitle>‘{query}’ 검색 결과</PageTitle></div>
      <Link to="/" className={s.secondary}>대시보드</Link>
    </div>
    <DataTable title="구매자" description={<span role="status">구매자 {buyers.length}명</span>} loading={isPending} columns={tablet ? tabletBuyers : columns} cardColumns={buyerCards} rows={buyers.slice((current-1)*8,current*8)}
      actions={<Link to="/buyers">구매자 목록 ›</Link>} emptyText="일치하는 구매자가 없습니다."
      rowAction={b => ({to:`/buyers/${b.id}`,label:`${b.contacts[0].value} 입금자 ${b.payer} 상세 보기`})}
      details={{label:b => `${b.contacts[0].value} 입금자 ${b.payer} 요약`,openId:expanded,onChange:id => set({...state,expanded:id || ''}),render:b => <Summary buyer={b} />}}
      footer={<TablePagination page={current} size={8} totalElements={buyers.length}
        onPageChange={page => set({...state,page,expanded:''})} />} />
    <DataTable title="관리 계정" description={<span role="status">관리 계정 {total}개</span>} actions={<Link to="/accounts">계정 목록 ›</Link>} loading={accounts.isPending} rows={accounts.data?.items || []}
      rowAction={a => ({to:`/accounts/${a.id}`,label:`${a.email} 상세`,title:`${a.email}\n${names(a)}`})}
      cardColumns={[
        {header:'계정',cell:a => <div className={s.rowLink} title={a.email}>
          <span className={s.caption}><span><strong>{a.email}</strong></span></span>
          <AccountCaption account={a} />
          {a.memo?.toLowerCase().includes(query.toLowerCase()) && <small>{a.memo}</small>}
        </div>},
        {header:'마지막 상태',cell:a => <AccountStatus status={a.accountStatus} />},
      ]}
      emptyText="일치하는 관리 계정이 없습니다." columns={[
        {header:'계정',min:205,max:330,cell:a => <strong title={a.email}>{a.email}</strong>},
        {header:'브라우저 프로필',min:132,max:190,cell:a => a.positions.map(p => p.name).join(', ') || '미배치'},
        {header:'구독 요금제',min:152,max:258,cell:a => <span title={names(a)}>{names(a)}</span>},
        {header:'일치한 메모',min:166,max:325,cell:a => a.memo?.toLowerCase().includes(query.toLowerCase()) ? a.memo:'—'},
        {header:'마지막 상태',min:108,max:160,cell:a => <AccountStatus status={a.accountStatus} />},
      ]} footer={<TablePagination page={account} size={8} totalElements={total} onPageChange={account => set({...state,account})} />} />
  </div>
}

export function Search({query}:{query:string}) {
  return query ? <ResultsTable key={query} query={query} />:
    <div className={s.page}><PageTitle>통합 검색</PageTitle><p className={s.panel}>검색어를 입력하세요.</p></div>
}
