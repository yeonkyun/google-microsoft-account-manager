import { useState } from 'react'
import { CopyValue } from '../shared/ui/CopyValue'
import { DataTable, type TableColumn } from '../shared/ui/DataTable'
import { SelectField, TextField } from '../shared/ui/Field'
import { StatusBadge } from '../shared/ui/StatusBadge'
import styles from './Overview.module.css'

const buyers = [
  {
    id: '00127', name: '하늘', channel: '카카오톡 오픈채팅', payer: '이서진', paid: 7800, email: 'sky.127@example.com',
    plans: [
      { id: 'Google AI Pro 5TB', start: '2026-07-01', end: '2026-07-31', fee: 4800 },
      { id: 'YouTube Premium', start: '2026-07-10', end: '2026-08-09', fee: 3000 },
    ],
  },
  {
    id: '00381', name: '하늘', channel: '중고나라 채팅', payer: '김지우', paid: 3000,
    email: 'blue.381.very-long-address-for-layout-check@example.invalid',
    plans: [{ id: 'Google One 2TB', start: '2026-07-25', end: '2026-08-24', fee: 3000 }],
  },
]

type Buyer = typeof buyers[number]
const date = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', timeZone: 'UTC' })
const won = (amount: number) => `${amount.toLocaleString('ko-KR')}원`
const nearest = (buyer: Buyer) => buyer.plans.map(plan => plan.end).sort()[0]

const planColumns: TableColumn<Buyer['plans'][number]>[] = [
  { header: '구독', min: 155, max: 341, cell: plan => <strong>{plan.id}</strong> },
  { header: '현재 이용 기간', min: 206, max: 451, align: 'center', cell: plan => `${date(plan.start)} ~ ${date(plan.end)}` },
  { header: '이용료', min: 95, max: 162, align: 'right', cell: plan => won(plan.fee) },
]

function summary(buyer: Buyer) {
  return (
    <DataTable title={`입금자 ${buyer.payer}`} columns={planColumns} rows={buyer.plans} summary
      actions={<CopyValue label="초대 이메일" value={buyer.email} />}
      footer={<div className={styles.receipt}>입금 합계 <strong>{won(buyer.paid)}</strong></div>} />
  )
}

export function BuyerResults() {
  const [openId, setOpenId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [descending, setDescending] = useState(false)
  const rows = buyers.filter(buyer => [buyer.name, buyer.id, buyer.email]
    .some(value => value.includes(query.trim())))
  rows.sort((a, b) => nearest(a).localeCompare(nearest(b)))
  if (descending) rows.reverse()
  const columns: TableColumn<Buyer>[] = [
    { header: '구매자', min: 181, max: 343, cell: row => <strong>{row.name}</strong> },
    { header: '기본 연락처', min: 139, max: 225, cell: row => row.channel },
    { header: '초대 이메일', min: 205, max: 357, cell: row => <span title={row.email}>{row.email}</span> },
    {
      header: '가까운 만료일', min: 124, max: 216, align: 'center', sort: descending ? 'descending' : 'ascending',
      cell: row => date(nearest(row)),
    },
    { header: '입금', min: 71, max: 151, align: 'center', cell: () => <StatusBadge tone="success">완료</StatusBadge> },
  ]
  return (
    <div className={styles.canvas}>
      <DataTable title="구매자 검색 결과" description={`가상 구매자 ${rows.length}명`} help="이름을 눌러 요약을 확인하세요."
        rows={rows} columns={columns} details={{ label: buyer => `${buyer.name} 입금자 ${buyer.payer} 요약`, openId, onChange: setOpenId, render: summary }}
        filters={<>
          <TextField compact type="search" label="구매자 검색" placeholder="이름, 구매자 번호, 초대 이메일"
            value={query} onChange={event => { setQuery(event.currentTarget.value); setOpenId(null) }} />
          <SelectField compact label="정렬" value={descending ? 'desc' : 'asc'}
            onChange={event => setDescending(event.currentTarget.value === 'desc')}>
            <option value="asc">만료일 가까운 순</option>
            <option value="desc">만료일 먼 순</option>
          </SelectField>
        </>} />
    </div>
  )
}
