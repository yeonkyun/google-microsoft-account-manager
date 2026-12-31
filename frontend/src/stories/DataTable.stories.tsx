import { useId, useState } from 'react'
import preview from '../../.storybook/preview'
import layout from '../app/Navigation.module.css'
import { Button } from '../shared/ui/Button'
import { DataTable, RowChoice, type TableColumn } from '../shared/ui/DataTable'
import { SelectField, TextField } from '../shared/ui/Field'
import { StatusBadge } from '../shared/ui/StatusBadge'
import { TablePagination } from '../shared/ui/TablePagination'
import { BuyerResults } from './BuyerResults'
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
        filters={(example === 'search' || example === 'loading') &&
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

const accounts = Array.from({ length: 128 }, (_, index) => ({
  id: index + 1,
  email: `orbit.${String(index + 1).padStart(3, '0')}@example.com`,
  profile: `프로필 ${String(Math.floor(index / 10) + 1).padStart(2, '0')}`,
  plan: ['Google AI Pro', 'Google One 2TB', '구독 없음'][index % 3],
  seats: (index + 3) % 6,
  status: index === 127 ? '정지' : index % 40 === 7 ? '인증 필요' : '정상',
}))

function PagedAccounts() {
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [selected, setSelected] = useState(new Set<number>())
  const size = 10
  const results = accounts.filter(row => row.email.includes(query.trim()) && (!status || row.status === status))
  const visible = results.slice((page - 1) * size, page * size)
  function reset() {
    setPage(1)
    setSelected(new Set())
  }
  const columns: TableColumn<typeof accounts[number]>[] = [
    {
      header: '관리 계정', min: 221, max: 500,
      cell: row => <RowChoice label={row.email} description={row.profile} checked={selected.has(row.id)} onChange={() => {
        const next = new Set(selected)
        if (!next.delete(row.id)) next.add(row.id)
        setSelected(next)
      }} />,
    },
    { header: '구독', min: 142, max: 300, cell: row => row.plan },
    {
      header: '자리 사용', min: 97, max: 168,
      cell: row => row.plan === '구독 없음' ? '—' : (
        <span className={styles.capacity}>
          {[1, 2, 3, 4, 5].map(i => <span key={i} data-used={i <= row.seats} />)}
          {row.seats} / 5
        </span>
      ),
    },
    {
      header: '상태', min: 106, max: 166,
      cell: row => <StatusBadge tone={row.status === '정상' ? 'success' : row.status === '정지' ? 'danger' : 'warning'}>
        {row.status}
      </StatusBadge>,
    },
  ]
  return (
    <div className={`${styles.canvas} ${layout.pageText}`}>
      <DataTable title="계정 목록" heading="h1" description={`가상 계정 ${accounts.length}개 · 검색 결과 ${results.length}개`}
        tools={<>
          <span role="status">{selected.size}개 선택</span>
          <Button variant="secondary" disabled={!selected.size} onClick={() => setSelected(new Set())}>선택 해제</Button>
        </>}
        filters={<>
          <TextField compact type="search" label="계정 검색" placeholder="계정 이메일 검색" value={query}
            onChange={event => { setQuery(event.currentTarget.value); reset() }} />
          <SelectField compact label="상태" value={status}
            onChange={event => { setStatus(event.currentTarget.value); reset() }}>
            <option value="">전체 상태</option>
            <option>정상</option><option>인증 필요</option><option>정지</option>
          </SelectField>
        </>}
        rows={visible} columns={columns} summary
        rowState={row => selected.has(row.id) ? 'selected' : undefined}
        footer={<TablePagination page={page} size={size} totalElements={results.length} onPageChange={setPage}
          selection={{
            pageIds: visible.map(row => row.id),
            allIds: results.map(row => row.id),
            add: ids => setSelected(current => new Set([...current, ...ids])),
          }} />}
      />
    </div>
  )
}

export const Pages = meta.story({ name: '페이지 이동과 범위 선택', render: () => <PagedAccounts /> })
export const Details = meta.story({ name: '통합 검색에서 구매자 요약 펼치기', render: () => <BuyerResults /> })
