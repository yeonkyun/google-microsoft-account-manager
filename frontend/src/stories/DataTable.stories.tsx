import { useId, useState } from 'react'
import preview from '../../.storybook/preview'
import { DataTable, RowChoice, type TableColumn } from '../shared/ui/DataTable'
import { TextField } from '../shared/ui/Field'
import styles from './Overview.module.css'

const rows = [
  { id: 7, email: 'orbit.07@example.com', seats: 2, end: '8월 23일', amount: '14,240원' },
  { id: 11, email: 'orbit.11@example.com', seats: 3, end: '8월 19일', amount: '13,600원' },
  { id: 8, email: 'orbit.08@example.com', seats: 0, end: '8월 9일', amount: '기간 부족' },
]

type Example = 'default' | 'search' | 'loading' | 'failed' | 'empty' | 'summary'

function CandidateList({ example = 'default' }: { example?: Example }) {
  const group = useId()
  const [selected, setSelected] = useState<number | null>(7)
  const [query, setQuery] = useState('')
  const [failed, setFailed] = useState(example === 'failed')
  const items = example === 'empty' ? [] : rows.filter(row => row.email.includes(query.trim()))
  const columns: TableColumn<typeof rows[number]>[] = [
    {
      header: '관리 계정', min: 274, max: 548,
      cell: row => <RowChoice label={row.email} radioGroup={group} disabled={!row.seats}
        checked={selected === row.id} onChange={() => setSelected(row.id)} />,
    },
    {
      header: '빈자리', min: 76, max: 176,
      cell: row => row.seats ? <span className={styles.seats}>{row.seats}석</span> : '배정 불가',
    },
    { header: '첫 회차 종료', min: 115, max: 304, cell: row => row.end },
    {
      header: '3개월 이용료', min: 104, max: 300, align: 'right',
      cell: row => row.seats ? <strong>{row.amount}</strong> : <span className={styles.reason}>{row.amount}</span>,
    },
  ]
  return (
    <div className={styles.canvas}>
      <DataTable
        title="배정 후보 및 금액 확인"
        description="후보별 빈자리와 첫 회차 종료일, 안내할 금액을 비교하세요."
        filters={example === 'search' &&
          <TextField compact type="search" label="관리 계정 검색" placeholder="관리 계정 검색"
            value={query} onChange={event => { setQuery(event.currentTarget.value); setSelected(null) }} />}
        columns={columns} rows={items} summary={example === 'summary'}
        loading={example === 'loading'}
        error={failed ? { message: '목록을 불러오지 못했습니다.', retry: () => setFailed(false) } : undefined}
        emptyText="조건에 맞는 관리 계정이 없습니다."
        rowState={row => !row.seats ? 'excluded' : row.id === selected ? 'selected' : undefined}
      />
    </div>
  )
}

const meta = preview.meta({
  title: 'Orbit/DataTable',
  component: CandidateList,
  parameters: { layout: 'fullscreen' },
})

export const Candidates = meta.story({ name: '배정 후보 선택' })
export const Search = meta.story({ name: '검색 필터', args: { example: 'search' } })
export const Summary = meta.story({ name: '요약 행', args: { example: 'summary' } })
export const Loading = meta.story({ name: '불러오는 중', args: { example: 'loading' } })
export const Failed = meta.story({ name: '조회 실패와 재시도', args: { example: 'failed' } })
export const Empty = meta.story({ name: '빈 결과', args: { example: 'empty' } })
