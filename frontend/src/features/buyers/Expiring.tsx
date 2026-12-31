import {useState} from 'react'
import {useSearchParams} from 'react-router'
import { Link } from '../../app/links'
import {useView} from '../../app/Platform'
import {useCollection} from '../../app/useCollection'
import {day,shiftDay} from '../../shared/dates'
import {won} from '../../shared/money'
import {Button} from '../../shared/ui/Button'
import {DataTable,type TableColumn} from '../../shared/ui/DataTable'
import {SelectField} from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import {Skeleton} from '../../shared/ui/Skeleton'
import {StatusBadge} from '../../shared/ui/StatusBadge'
import {TablePagination} from '../../shared/ui/TablePagination'
import type {Group} from '../groups/model'
import type {Reminder} from '../settings/reminders'
import type {Buyer} from './model'
import {Renew} from './Renew'
import {type Expiration,expirations,people} from './usage'

export function ExpiryTable({rows,groups,days,preview,filters,paging,loading}:{
  rows:Expiration[];groups:Group[];days:number;preview?:'overview'|'period';filters?:React.ReactNode
  loading?:boolean; paging?:{page:number;change:(n:number)=>void}
}) {
  const [selected,select] = useState<Expiration>()
  const compact = !!preview
  const page = Math.max(1,Math.min(paging?.page || 1,Math.ceil(rows.length/10)))
  const visible = paging ? rows.slice((page-1)*10,page*10):preview === 'overview' ? rows.slice(0,4):rows
  const today = day()
  const name = ({b}:Expiration) => <Link to={`/buyers/${b.id}`} title={b.contacts[0].value}>
    <strong>{b.contacts[0].value}</strong><small>{compact ? b.contacts[0].channel:b.number}</small></Link>
  const expires = ({t}:Expiration) => {
    const soon = t.end === today || t.end === shiftDay(today,1)
    return <time dateTime={t.end} title={t.end}>
      {soon ? <>{!compact && `${t.end.slice(5).replace('-','.')} `}
        <StatusBadge tone={t.end === today ? 'danger':'warning'}>{t.end === today ? '오늘':'내일'}</StatusBadge></>:t.end}
    </time>
  }
  const action = (r:Expiration) => r.next
    ? <Button variant="soft" aria-label={`${r.b.number} ${r.t.name} 연장`} onClick={() => select(r)}>연장</Button>
    : <Link className={s.secondary} to={`/buyers/${r.b.id}`} aria-label={`${r.b.number} ${r.t.name} 조회`}>조회</Link>
  const columns:TableColumn<Expiration>[] = [
    {header:'구매자',min:compact ? 148:116,max:compact ? 320:190,cell:name},
    {header:'요금제',min:145,max:compact ? 390:240,cell:({t}) => <span title={t.name}>{t.name}</span>},
    {header:'만료일',min:compact ? 98:144,max:200,cell:expires},
    {header:'동작',min:78,max:103,align:'right',cell:action},
  ]
  if (!compact) {
    columns.splice(1,0,{header:'기본 연락처',min:142,max:211,cell:({b}) => b.contacts[0].channel})
    columns.splice(-1,0,
      {header:'1개월 연장 시',min:116,max:178,cell:r => r.next?.end || '확인 필요'},
      {header:'1개월 연장료',min:108,max:172,align:'right',cell:r => r.next ? won(r.next.amount):'—'})
  }
  return <>
    <DataTable title="만료 예정 구매자" heading={compact ? 'h2':'h1'} summary={compact}
      description={`${people(rows)}명 · 구독 ${rows.length}건`}
      hint={!compact && <span className={s.period}>{loading ? <Skeleton width={136} /> : `${today} ~ ${shiftDay(today,days)}`}</span>}
      actions={compact ? <Link to="/buyers/expiring?show=all">전체 보기 ›</Link>:<Link className={s.secondary} to="/settings/reminders">알림 설정</Link>}
      filters={filters} rows={visible} columns={columns} loading={loading} loadingRows={compact ? 4 : undefined}
      cardColumns={compact ? undefined : [
        {header:'구매자와 연장 조건',cell:({b,t,next}) => <>
          <Link className={next ? undefined:s.rowLink} to={`/buyers/${b.id}`} title={b.contacts[0].value}>
            <span className={s.caption}><span><strong>{b.contacts[0].value}</strong></span><span>{b.number}</span></span>
            <small>{t.name}</small>
            <span className={s.caption}><span>{b.contacts[0].channel}</span></span>
          </Link>
          {next && <span className={s.caption}>
            <span>1개월 {won(next.amount)}</span><time dateTime={next.end}>~{next.end}</time>
          </span>}
        </>},
        {header:'만료일과 연장',cell:r => <div className={s.rowMeta}>
          {expires(r)}{r.next ? action(r):<small>연장 조건 확인 필요</small>}
        </div>},
      ]}
      emptyText="선택한 기간에 만료 예정인 구매자가 없습니다."
      footer={paging && <TablePagination page={page} size={10} totalElements={rows.length} onPageChange={paging.change} />} />
    {selected && <Renew buyer={selected.b} initialId={selected.id} groups={groups} close={() => select(undefined)} />}
  </>
}

export function Expiring() {
  const buyers = useCollection<Buyer>('/buyers')
  const groups = useCollection<Group>('/groups')
  const reminders = useCollection<Reminder>('/reminders')
  const [params] = useSearchParams()
  const [view,update] = useView('expiring',{date:'',name:'',order:'asc',page:1},params.get('show') === 'all' ? {}:undefined)
  const set = (v:typeof view) => update({...v,page:1})
  const failed = [buyers,groups,reminders].find(q => q.error)
  if (failed) return <div role="alert">만료 내역을 불러오지 못했습니다. <Button onClick={() => failed.refetch()}>다시 시도</Button></div>
  const loading = buyers.isPending || groups.isPending || reminders.isPending
  const days = reminders.data?.find(r => r.kind === 'buyer')?.days ?? 0
  const all = loading ? [] : expirations(buyers.data || [],groups.data || [],days)
  const date = days === 0 ? '':view.date
  const name = all.some(r => r.t.name === view.name) ? view.name:''
  const rows = all.filter(({t}) => (!name || t.name === name) && (!date || t.end === shiftDay(day(),Number(date))))
  if (view.order === 'desc') rows.reverse()
  return <div className={s.page}>
    <ExpiryTable loading={loading} rows={rows} groups={groups.data || []} days={days} paging={{page:view.page,change:page => update({...view,page})}} filters={<>
      <SelectField compact label="조회 기간" disabled={loading} value={date} onChange={e => set({...view,date:e.target.value})}>
        <option value="">{loading ? '조회 기간' : days ? `${days}일 이내`:'오늘'}</option>
        {days > 0 && <><option value="0">오늘</option><option value="1">내일</option></>}
      </SelectField>
      <SelectField compact label="요금제" disabled={loading} value={name} onChange={e => set({...view,name:e.target.value})}>
        <option value="">모든 요금제</option>
        {[...new Set(all.map(r => r.t.name))].map(n => <option key={n}>{n}</option>)}
      </SelectField>
      <SelectField compact label="정렬" value={view.order} onChange={e => set({...view,order:e.target.value})}>
        <option value="asc">만료 임박순</option><option value="desc">만료 늦은순</option>
      </SelectField>
    </>} />
    <p className={s.muted}>연장료는 현재 요금으로 계산한 예상액입니다. 입금을 확인한 후에 만료일이 바뀝니다.</p>
  </div>
}
