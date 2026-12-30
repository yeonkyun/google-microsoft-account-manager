import { useState } from 'react'
import { useCollection } from '../../app/useCollection'
import { timestamp } from '../../shared/dates'
import { Button } from '../../shared/ui/Button'
import { DataTable } from '../../shared/ui/DataTable'
import { SelectField, TextField } from '../../shared/ui/Field'
import { TablePagination } from '../../shared/ui/TablePagination'
import { StatusBadge } from '../../shared/ui/StatusBadge'

export type Activity = {
  id:string; platformId:string; time:string; actor:string; target:string; item:string; action:string
}

const initial = { search:'', action:'', start:'', end:'' }

export function ActivityLog() {
  const { data, isPending, refetch, error } = useCollection<Activity>('/activity')
  const [values,set] = useState(initial)
  const [page,move] = useState(1)
  const { search, action, start, end } = values
  const size = 10
  function filter(next: Partial<typeof initial>) { set({ ...values,...next }); move(1) }
  const results = data?.filter(e => {
    const date = timestamp(e.time).slice(0,10)
    return (!action || action === e.action) && (!start || date >= start) && (!end || date <= end) &&
      [e.actor,e.item,e.target].some(field => field.toLowerCase().includes(search.trim().toLowerCase()))
  }) || []
  return <DataTable title="열람 기록" heading="h1" summary description="값을 저장하지 않고 작업자, 대상 번호와 항목을 기록합니다. 한국 시각 기준입니다."
    rows={results.slice((page-1)*size, page*size)} loading={isPending} emptyText="조건에 맞는 기록이 없습니다."
    error={error ? { message:'기록을 가져오지 못했습니다.', retry:() => void refetch() } : undefined}
    filters={<>
      <TextField label="기록 검색" placeholder="번호, 항목, 작업자 검색" type="search" value={search} onChange={e => filter({ search:e.target.value })} />
      <SelectField label="작업" value={action} onChange={e => filter({action:e.target.value})}>
        <option value="">모든 작업</option>
        {Array.from(new Set(data?.map(e => e.action)), a => <option key={a}>{a}</option>)}
      </SelectField>
      <TextField label="시작일" type="date" max={end || undefined} value={start} onChange={e => filter({start:e.target.value})} />
      <TextField label="종료일" type="date" min={start || undefined} value={end} onChange={e => filter({end:e.target.value})} />
      <Button variant="secondary" onClick={() => filter(initial)}>초기화</Button>
    </>}
    columns={[
      { header:'시각', min:166, max:241, cell:e => timestamp(e.time) },
      { header:'작업자', min:105, max:183, cell:e => e.actor },
      { header:'대상 번호', min:168, max:400, cell:e => <span title={e.target}>{e.target}</span> },
      { header:'항목', min:134, max:260, cell:e => e.item },
      { header:'작업', min:105, max:168, cell:e => <StatusBadge tone={e.action === '삭제' ? 'danger' : 'neutral'}>{e.action}</StatusBadge> },
    ]}
    footer={<TablePagination page={page} size={size} totalElements={results.length} onPageChange={move} />}
  />
}
