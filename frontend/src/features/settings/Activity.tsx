import { useState } from 'react'
import { useCollection } from '../../app/useCollection'
import { day, timestamp } from '../../shared/dates'
import { type List, listNames } from '../../shared/spreadsheet'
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

const initial = { search:'', action:'', start:'', end:'' }

const item = (e:Activity) => e.action === '내보내기' && Object.hasOwn(listNames,e.item) ? listNames[e.item as List] : e.item

export function ActivityLog() {
  const { data, isPending, refetch, error } = useCollection<Activity>('/activity')
  const [values,set] = useState(initial)
  const [page,move] = useState(1)
  const { search, action, start, end } = values
  const size = 10
  function filter(next: Partial<typeof initial>) { set({ ...values,...next }); move(1) }
  const results = data?.filter(e => {
    const date = day(new Date(e.time))
    return (!action || action === e.action) && (!start || date >= start) && (!end || date <= end) &&
      [e.actor,item(e),e.item,e.target].some(field => field.toLowerCase().includes(search.trim().toLowerCase()))
  }) || []
  const time = (e:Activity) => <time dateTime={e.time}>{timestamp(e.time,'second')}</time>
  const badge = (e:Activity) => <StatusBadge tone={e.action === '삭제' ? 'danger' : 'neutral'}>{e.action}</StatusBadge>
  return <div className={s.page}>
    <SettingsTabs />
    <DataTable title="열람 기록" heading="hidden" summary description={error ? undefined : `조회 결과 ${results.length.toLocaleString('ko-KR')}건`}
      help="대상 번호와 항목만 기록하고 실제 값은 저장하지 않습니다."
      rows={results.slice((page-1)*size, page*size)} loading={isPending} emptyText="조건에 맞는 기록이 없습니다."
      error={error ? { message:'기록을 가져오지 못했습니다.', retry:() => void refetch() } : undefined}
      filters={<search aria-label="열람 기록 필터" className={styles.filters}>
        <TextField compact label="기록 검색" placeholder="번호, 항목, 작업자" type="search" value={search} onChange={e => filter({ search:e.target.value })} />
        <div className={styles.period}>
          <TextField compact label="시작일" title="시작일" type="date" max={end || undefined} value={start} onChange={e => filter({start:e.target.value})} />
          <span aria-hidden="true">~</span>
          <TextField compact label="종료일" title="종료일" type="date" min={start || undefined} value={end} onChange={e => filter({end:e.target.value})} />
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
        { header:'작업', min:96, max:168, align:'center', cell:badge },
      ]}
      footer={<TablePagination page={page} size={size} totalElements={results.length} onPageChange={move} />}
    />
  </div>
}
