import { useQuery } from '@tanstack/react-query'
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { useViewport } from '../../shared/ui/useViewport'
import { useSearchParams } from 'react-router'
import { Link } from '../../app/links'
import { usePlatform, useView } from '../../app/Platform'
import { useSession } from '../../app/Session'
import { AccountStatus } from '../../shared/ui/AccountStatus'
import { Button } from '../../shared/ui/Button'
import { ExportButton } from '../../shared/ui/Export'
import { DataTable, RowChoice, type TableColumn } from '../../shared/ui/DataTable'
import { SelectField, TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import styles from './AccountList.module.css'
import { TablePagination } from '../../shared/ui/TablePagination'
import { deals } from '../subscriptions/calendar'
import { type Account, type Results, statuses } from './model'
import { Assign } from './Profiles'
import { AccountCaption } from './AccountCaption'

const initial = { query: '', status: '', profileId: '', subscription: '' }

export function AccountList() {
  const { request } = useSession()
  const { platform } = usePlatform()
  const viewport = useViewport()
  const tablet = viewport === 'tablet'
  const [params, setParams] = useSearchParams()
  const status = params.get('status')
  const [filters, setFilters] = useView('accounts', initial,status ? {status:Object.hasOwn(statuses,status) ? status:''}:undefined)
  const [selecting, setSelecting] = useState(!!params.get('target'))
  const [selected, setSelected] = useState(new Set<string>())
  const search = useRef<HTMLInputElement>(null)
  const modeButton = useRef<HTMLButtonElement>(null)
  const [assigning, assign] = useState(false)
  const size = 10
  const number = Number(params.get('page'))
  const page = Number.isSafeInteger(number) && number > 0 ? number : 1
  const requested = params.get('sort')
  const sort = requested === 'accountStatus' || requested === 'id' ? requested : 'email'
  const direction = sort !== 'accountStatus' && params.get('direction') === 'desc' ? 'desc' : 'asc'
  const input = { ...filters, page, size, sort, direction, platformId: platform.id }
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['accounts', input], queryFn: () => request<Results>('/accounts/search', input),
  })
  useEffect(() => {
    if (data && !data.items.length && page > 1) {
      const current = new URLSearchParams(params)
      current.set('page', String(Math.max(1, Math.ceil(data.totalElements / size))))
      setParams(current, { replace: true })
    }
  }, [data, page, params, setParams])
  function move(next: number, order = `${sort}-${direction}`) {
    const [key, dir] = order.split('-')
    setParams({ ...Object.fromEntries(params), platform: platform.id, sort: key, direction: dir, page: String(next) }, { replace: true })
  }
  function filter(values: Partial<typeof initial>) {
    params.delete('status')
    setFilters({ ...filters, ...values })
    setSelected(new Set())
    move(1)
  }
  const rows = data?.items || []
  const exportIds = selecting && !selected.size ? [] : data?.matchingIds ?? []
  const reset = Object.values(filters).some(Boolean) && <Button className={styles.reset}
    variant="secondary" onClick={event => {
      filter(initial)
      if (event.detail === 0) search.current?.focus()
    }}>초기화</Button>
  function toggleSelection(event:MouseEvent<HTMLButtonElement>) {
    if (!rows.length && event.detail === 0) search.current?.focus()
    if (selecting && params.has('target')) {
      params.delete('target')
      setParams(params, { replace:true })
    }
    setSelecting(!selecting)
    setSelected(new Set())
  }
  function choice(row:Account,description?:ReactNode) {
    if (!selecting) return <span className={s.rowLink} title={row.email}>
      <strong>{row.email}</strong>{description && <small>{description}</small>}
    </span>
    return <RowChoice label={row.email} checked={selected.has(row.id)} description={description}
      onChange={() => {
        const next = new Set(selected)
        if (!next.delete(row.id)) next.add(row.id)
        setSelected(next)
      }} />
  }
  const profileLabels = (row:Account) => row.positions.map(p => `${p.name} (${p.slot}번)`)
  const subscriptions = (row:Account) => row.plans.map(p => p.name).join(', ') || '구독 없음'
  const columns: TableColumn<Account>[] = [
    {
      header: '계정 이메일', min: tablet ? 180 : 231, max: 331,
      sort: sort === 'email' ? direction === 'asc' ? 'ascending' : 'descending' : undefined,
      cell: choice,
    },
    {
      header: '프로필 순서', min: 112, max: 196, cell: row => {
        const positions = profileLabels(row)
        const i = row.positions.findIndex(p => p.id === filters.profileId)
        return <span title={positions.join(', ')}>{positions[Math.max(0, i)] || '미배정'}
          {positions.length > 1 && ` +${positions.length - 1}`}</span>
      },
    },
    {
      header: '상태', min: 96, max: 142,
      sort: sort === 'accountStatus' ? 'ascending' : undefined,
      cell: row => <AccountStatus status={row.accountStatus} />,
    },
    { header: '구독 요금제', min: tablet ? 132 : 145, max: 244, cell: row => (
      <span className={s.caption} title={subscriptions(row)}>
        <span><strong>{row.plans[0]?.name || '구독 없음'}</strong></span>
        {row.plans.length > 1 && <b>+{row.plans.length - 1}</b>}
      </span>
    ) },
    { header: '자리 사용', min: 74, max: 110, align: 'center', cell: row => row.capacity ? `${row.used} / ${row.capacity}` : '—' },
    { header: '신규 배정', min: 72, max: 104, cell: row => row.allowNew ? '허용' : '중지' },
  ]
  return (
    <>
    {assigning && <Assign ids={selected} close={() => assign(false)} />}
    <DataTable title="계정 관리" heading="h1" summary rows={rows}
      rowAction={row => selecting ? undefined : ({to:`/accounts/${row.id}?${params}`,label:`${row.email} 상세`,
        title:[row.email,profileLabels(row).join(', '),subscriptions(row)].filter(Boolean).join('\n')})}
      cardColumns={[
        {header:'계정 이메일',cell:row => choice(row,<AccountCaption account={row} profile={filters.profileId} />)},
        ...columns.filter(c => c.header === '상태'),
      ]}
      columns={tablet ? columns.filter(col => col.header !== '신규 배정') : columns}
      description={`${platform.name} ${data?.totalAccounts ?? '…'}개 (프로필 미배정 ${data?.unassigned ?? '…'}개)`}
      hint={selecting && <strong aria-live="polite" className={styles.count}>{selected.size}개 선택</strong>}
      actions={<div className={s.actions}>
        <Link className={s.secondary} to={`/accounts/archive?${params}`}>보관함</Link>
        <Link className={s.secondary} to={`/accounts/import?${params}`}>가져오기</Link>
        <Link className={s.primary} to={`/accounts/new?${params}`}>계정 등록</Link>
      </div>}
      tools={<>
        <Button ref={modeButton} className={styles.toggle} variant={selecting ? 'soft' : 'secondary'}
          disabled={!selecting && !rows.length} onClick={toggleSelection}>
          {selecting ? '선택 취소' : '계정 선택'}
        </Button>
        <ExportButton kind="accounts" rows={exportIds.map(id => ({id}))} selection={[...selected]} />
        {selecting && <>
          <Button variant="secondary" disabled={!selected.size} onClick={() => {
            setSelected(new Set())
            modeButton.current?.focus()
          }}>모두 해제</Button>
          <Button disabled={!selected.size} onClick={() => assign(true)}>프로필에 배치</Button>
        </>}
      </>}
      filters={<>
        <div className={styles.query}>
          <TextField ref={search} type="search" compact label="계정 검색" placeholder="이메일, 이름, 메모"
            value={filters.query} onChange={e => filter({ query: e.currentTarget.value })} />
          {viewport === 'mobile' && reset}
        </div>
        <SelectField compact label="상태" value={filters.status} onChange={e => filter({ status: e.currentTarget.value })}>
          <option value="">전체 상태</option>
          {Object.entries(statuses).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
        </SelectField>
        <SelectField compact label="구독 여부" value={filters.subscription}
          onChange={e => filter({ subscription: e.currentTarget.value })}>
          <option value="">구독 여부</option><option value="yes">구독 중</option><option value="no">구독 없음</option>
          <optgroup label="혜택 구분">
            {Object.entries(deals).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
          </optgroup>
        </SelectField>
        <SelectField compact label="프로필별 보기" value={filters.profileId}
          onChange={e => filter({ profileId: e.currentTarget.value })}>
          <option value="">모든 프로필</option><option value="none">미배정</option>
          {data?.profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </SelectField>
        <SelectField compact label="정렬" value={`${sort}-${direction}`} onChange={e => move(1, e.currentTarget.value)}>
          <option value="email-asc">이메일 A–Z</option><option value="email-desc">이메일 Z–A</option>
          <option value="accountStatus-asc">상태순</option>
          <option value="id-desc">최근 추가순</option><option value="id-asc">오래된순</option>
        </SelectField>
        {viewport !== 'mobile' && reset}
      </>}
      loading={isPending} error={error ? { message: '계정 목록을 불러오지 못했습니다.', retry: refetch } : undefined}
      emptyText={data?.totalAccounts ? '조건에 맞는 계정이 없습니다.' : '등록한 계정이 없습니다.'}
      rowState={row => selected.has(row.id) ? 'selected' : undefined}
      footer={<TablePagination page={page} size={size} totalElements={data?.totalElements || 0}
        onPageChange={move} selection={selecting ? {
          pageIds: rows.map(row => row.id), allIds: data?.matchingIds,
          add: ids => setSelected(current => new Set([...current, ...ids])),
        } : undefined} />}
    />
    </>
  )
}
