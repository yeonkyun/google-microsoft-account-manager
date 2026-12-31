import { Link } from '../../app/links'
import {useSearchParams} from 'react-router'
import {useView} from '../../app/Platform'
import {useCollection} from '../../app/useCollection'
import {day} from '../../shared/dates'
import {DataTable,type CardColumn,type TableColumn} from '../../shared/ui/DataTable'
import {SelectField} from '../../shared/ui/Field'
import next from '../../shared/ui/icons/metric-details.svg'
import s from '../../shared/ui/Page.module.css'
import {StatusBadge} from '../../shared/ui/StatusBadge'
import {TablePagination} from '../../shared/ui/TablePagination'
import {useViewport} from '../../shared/ui/useViewport'
import type {Task} from './tasks'
import styles from './Tasks.module.css'

export function Bell() {
  const {data,error} = useCollection<Task>('/tasks')
  const count = data?.length
  const title = error ? '오늘 할 일 · 조회 오류':count === undefined ? '오늘 할 일':`오늘 할 일 ${count}건`
  return <Link to="/tasks?show=all" className={styles.bell} aria-label={title} title={title} data-unread={!!count || !!error}>
    <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3ZM9.5 20a3 3 0 0 0 5 0" />
    </svg>
  </Link>
}

const tone = (r:Task) => r.rank <= 1 ? 'danger':r.schedule ? 'info':r.rank <= 3 ? 'warning':'neutral'
const badge = (r:Task) => <StatusBadge tone={tone(r)}>{r.category}</StatusBadge>

function taskEnd(r:Task,layout:'summary'|'list'|'card') {
  const today = day()
  const date = r.date && <time dateTime={r.date} title={r.date} className={r.date < today ? s.error : undefined}>
    {r.date === today ? '오늘' : layout === 'summary' ? r.date.slice(5).replace('-','.') : r.date}
  </time>
  return <div className={styles.end}>
    {layout === 'card' ? <div className={s.rowMeta}>{badge(r)}{date}</div> : date}
    <img src={next} width="6" height="11" alt="" />
  </div>
}

const taskLink = (r:Task,detail=false) =>
  <Link className={`${s.rowLink} ${styles.target}`} to={r.path} aria-label={detail ? undefined : `${r.target} · ${r.detail} · ${r.action}`}>
    <strong>{r.target}</strong>{detail && <small className={styles.detail}>{r.detail}</small>}
  </Link>

const compactColumns:TableColumn<Task>[] = [
  {header:'항목',min:108,max:112,cell:badge},
  {header:'관련 대상',min:208,max:380,cell:r => taskLink(r,true)},
  {header:'기준일',align:'right',min:60,max:60,cell:r => taskEnd(r,'summary')},
]
const columns:TableColumn<Task>[] = [
  {...compactColumns[0],min:132,max:184},
  {header:'관련 대상',min:186,max:400,cell:r => taskLink(r)},
  {header:'확인할 내용',min:240,max:610,cell:r => <span title={r.detail}>{r.detail}</span>},
  {header:'기준일',min:108,max:154,align:'right',cell:r => taskEnd(r,'list')},
]
const cards:CardColumn<Task>[] = [
  compactColumns[1],
  {header:'항목과 기준일',cell:r => taskEnd(r,'card')},
]

export function TaskList({compact=false}:{compact?:boolean}) {
  const previewSize = useViewport() === 'mobile' ? 3 : 5
  const {data=[],isPending,error,refetch} = useCollection<Task>('/tasks')
  const [params] = useSearchParams()
  const [view,set] = useView('tasks',{kind:'',order:'priority',page:1},params.get('show') === 'all' ? {}:undefined)
  const {kind,order} = view
  const rows = compact || !kind ? [...data]:data.filter(t => kind === 'schedule' ? t.schedule:!t.schedule)
  if (!compact && order === 'date') rows.sort((a,b) => (a.date || 'z').localeCompare(b.date || 'z'))
  const page = Math.max(1,Math.min(view.page,Math.ceil(rows.length/10)))
  const scheduled = data.filter(t => t.schedule).length
  return <div className={`${s.page} ${styles.list}`}>
    <DataTable title="오늘 할 일" heading={compact ? 'h2':'h1'} summary={compact} description={isPending || error ? '':`${rows.length}건`}
      actions={compact ? <Link to="/tasks?show=all">전체 보기 ›</Link>:<Link to="/settings/reminders" className={s.secondary}>알림 설정</Link>}
      loading={isPending} loadingRows={compact ? previewSize : undefined} error={error ? {message:'할 일을 불러오지 못했습니다.',retry:() => refetch()}:undefined}
      filters={!compact && <>
        <SelectField compact label="유형" value={kind} onChange={e => set({...view,page:1,kind:e.target.value})}>
          <option value="">전체 {!isPending && !error && data.length}</option><option value="issue">조치 필요 {!isPending && !error && data.length-scheduled}</option>
          <option value="schedule">구독 일정 {!isPending && !error && scheduled}</option>
        </SelectField>
        <SelectField compact label="정렬" value={order} onChange={e => set({...view,page:1,order:e.target.value})}>
          <option value="priority">우선순위순</option><option value="date">기준일순</option>
        </SelectField>
      </>}
      columns={compact ? compactColumns:columns} cardColumns={cards}
      rows={compact ? rows.slice(0,previewSize):rows.slice((page-1)*10,page*10)}
      emptyText="해당하는 할 일이 없습니다."
      footer={!compact && <TablePagination page={page} size={10} totalElements={rows.length} onPageChange={page => set({...view,page})} />} />
    {!compact && <Link to="/buyers/expiring">구매자 만료 일정 확인 ›</Link>}
  </div>
}
