import { type KeyboardEvent, useId, useState } from 'react'
import { useView } from '../../app/Platform'
import { useCollection } from '../../app/useCollection'
import { day, timestamp } from '../../shared/dates'
import { type List, listNames } from '../../shared/spreadsheet'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { DataTable } from '../../shared/ui/DataTable'
import { SelectField, TextField } from '../../shared/ui/Field'
import { TablePagination } from '../../shared/ui/TablePagination'
import s from '../../shared/ui/Page.module.css'
import { SettingsTabs } from './SettingsTabs'
import styles from './Activity.module.css'
import { StatusBadge } from '../../shared/ui/StatusBadge'

export type Activity = {
  id:string; platformId:string; time:string; actor:string; target:string; item:string; action:string
}

const initial = { search:'', action:'', start:'', end:'', page:1 }
type Dates = Pick<typeof initial,'start'|'end'>

const item = (e:Activity) => e.action === '내보내기' && Object.hasOwn(listNames,e.item) ? listNames[e.item as List] : e.item

export function ActivityLog() {
  const { data, isPending, refetch, error } = useCollection<Activity>('/activity')
  const [values,set] = useView('activity',initial)
  const { search, action, start, end } = values
  // 날짜를 타이핑할 때의 중간값은 화면에만 두고 Enter나 포커스 이동 시 반영한다.
  const [typing,setTyping] = useState<Dates>()
  const dates = typing ?? values
  function filter(next: Partial<typeof initial>) { set({ ...values,...next,page:1 }) }
  function editDate(next: Partial<Dates>) {
    if (typing) setTyping({ ...typing,...next })
    else filter(next)
  }
  function applyDates() {
    if (typing && (typing.start !== start || typing.end !== end)) filter(typing)
    setTyping(undefined)
  }
  const rangeId = useId()
  const reversed = !isPending && !!start && !!end && start > end
  const rangeProps = {
    'aria-invalid':reversed || undefined, 'aria-describedby':reversed ? rangeId : undefined,
    onKeyDown:(e:KeyboardEvent<HTMLInputElement>) => {
      if (!typing && /^\d$/.test(e.key)) setTyping({start,end})
      if (e.key === 'Enter') applyDates()
    },
    onBlur:applyDates,
  }
  const size = 10
  const results = reversed ? [] : data?.filter(e => {
    const date = day(new Date(e.time))
    return (!action || action === e.action) && (!start || date >= start) && (!end || date <= end) &&
      [e.actor,item(e),e.item,e.target].some(field => field.toLowerCase().includes(search.trim().toLowerCase()))
  }) || []
  const page = Math.min(values.page,Math.ceil(results.length/size) || 1)
  const summary = reversed
    ? <Alert as="span" id={rangeId} className={s.error}>종료일이 시작일보다 빠릅니다.</Alert>
    : error ? undefined : `조회 결과 ${results.length.toLocaleString('ko-KR')}건`
  const time = (e:Activity) => <time dateTime={e.time}>{timestamp(e.time,'second')}</time>
  const badge = (e:Activity) => <StatusBadge tone={e.action === '삭제' ? 'danger' : 'neutral'}>{e.action}</StatusBadge>
  return <div className={s.page}>
    <SettingsTabs />
    <DataTable title="열람 기록" heading="hidden" summary description={summary}
      help="대상 번호와 항목만 기록하고 실제 값은 저장하지 않습니다."
      rows={results.slice((page-1)*size, page*size)} loading={isPending}
      emptyText={reversed ? '조회 기간을 수정하거나 초기화해 주세요.' : '조건에 맞는 기록이 없습니다.'}
      error={error ? { message:'기록을 가져오지 못했습니다.', retry:() => void refetch() } : undefined}
      filters={<search aria-label="열람 기록 필터" className={styles.filters}>
        <TextField compact label="기록 검색" placeholder="번호, 항목, 작업자" type="search" value={search} onChange={e => filter({ search:e.target.value })} />
        <div className={styles.period}>
          <TextField compact label="시작일" title="시작일" type="date" {...rangeProps} max={end || undefined} value={dates.start} onChange={e => editDate({start:e.target.value})} />
          <span aria-hidden="true">~</span>
          <TextField compact label="종료일" title="종료일" type="date" {...rangeProps} min={start || undefined} value={dates.end} onChange={e => editDate({end:e.target.value})} />
        </div>
        <SelectField compact label="작업" value={action} onChange={e => filter({action:e.target.value})}>
          <option value="">모든 작업</option>
          {Array.from(new Set(data?.map(e => e.action)), a => <option key={a}>{a}</option>)}
        </SelectField>
        <Button variant="secondary" onClick={() => filter(initial)}>초기화</Button>
      </search>}
      cardColumns={[
        {header:'항목과 대상 번호',cell:e => <>
          <strong>{item(e)}</strong>
          <span className={s.caption}><span title={e.target}>대상 {e.target}</span></span>
          <span className={s.caption}>{time(e)}</span>
        </>},
        {header:'작업과 작업자',cell:e => <div className={s.rowMeta}>{badge(e)}<small>{e.actor}</small></div>},
      ]}
      columns={[
        { header:'시각', min:166, max:241, cell:time },
        { header:'작업자', min:96, max:183, cell:e => e.actor },
        { header:'대상 번호', min:128, max:400, cell:e => <span title={e.target}>{e.target}</span> },
        { header:'항목', min:120, max:260, cell:item },
        { header:'작업', min:96, max:168, cell:badge },
      ]}
      footer={<TablePagination page={page} size={size} totalElements={results.length} onPageChange={page => set({ ...values,page })} />}
    />
  </div>
}
