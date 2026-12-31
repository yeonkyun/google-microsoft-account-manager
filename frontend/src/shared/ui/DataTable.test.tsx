import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { DataTable, RowChoice } from './DataTable'

afterEach(cleanup)

const props = {
  title: '배정 후보',
  rows: [{ id: 1, name: `${'a'.repeat(56)}@example.invalid` }],
  columns: [
    { header: '계정', min: 274, max: 548, cell: (row: { name: string }) => row.name },
    { header: '금액', min: 104, max: 300, align: 'right' as const, cell: () => '14,240원' },
  ],
}

test('페이지 제목은 표 밖에, 부분 목록의 제목은 패널 안에 두고 표 이름을 연결한다', () => {
  const view = render(<DataTable {...props} heading="h1" loading filters={<input type="search" />} />)
  const panel = () => screen.getByRole('table', { name: props.title }).closest('section')
  const heading = screen.getByRole('heading', { level: 1, name: props.title })
  expect(panel()?.contains(heading)).toBe(false)
  expect(panel()?.contains(screen.getByRole('searchbox'))).toBe(true)
  view.rerender(<DataTable {...props} heading="h1" rows={[]} description="후보 0개" help="같은 자리는 한 번만 셉니다." />)
  expect(panel()?.contains(screen.getByText('후보 0개'))).toBe(true)
  expect(panel()?.contains(screen.getByRole('button',{name:'배정 후보 도움말'}))).toBe(true)
  expect(screen.getByRole('heading')).toBe(heading)
  view.rerender(<DataTable {...props} />)
  expect(panel()?.contains(screen.getByRole('heading', { level: 2, name: props.title }))).toBe(true)
})

test('제목을 숨긴 표도 이름과 열을 유지하고 행의 버튼으로만 편집한다', () => {
  const edit = vi.fn()
  render(<DataTable {...props} heading="hidden" description="후보 1개" rowAction={row => ({label:`${row.id}번 수정`,onClick:edit})} />)
  const table = within(screen.getByRole('table', { name: props.title }))
  expect(screen.queryByRole('heading')).toBeNull()
  expect(screen.getByText('후보 1개').closest('section')).toBe(screen.getByRole('table').closest('section'))
  expect(table.getAllByRole('columnheader')).toHaveLength(props.columns.length)
  expect(edit).not.toHaveBeenCalled()
  fireEvent.click(table.getByRole('button', { name: '1번 수정' }))
  expect(edit).toHaveBeenCalledTimes(1)
})

test('표와 열에 이름이 있고 긴 원문과 열 순서를 유지한다', () => {
  render(<DataTable {...props} />)
  const table = within(screen.getByRole('table', { name: props.title }))
  expect(table.getAllByRole('columnheader').map(node => node.textContent)).toEqual(['계정', '금액'])
  expect(table.getAllByRole('cell').map(node => node.textContent)).toEqual([props.rows[0].name, '14,240원'])
  for (const [index, th] of table.getAllByRole('columnheader').entries()) {
    const { min, max } = props.columns[index]
    const td = table.getAllByRole('cell')[index]
    expect([th.style.minWidth, th.style.maxWidth]).toEqual([`${min}px`, `${max}px`])
    expect(td.style.cssText).toEqual(th.style.cssText)
  }
})

test('불러오는 중과 오류에서는 이전 결과를 숨기고 재시도 후 빈 결과를 안내한다', () => {
  const retry = vi.fn()
  const view = render(<DataTable {...props} loading />)
  expect(screen.getByRole('status').textContent).toContain('불러오는 중')
  expect(screen.queryByRole('cell')).toBeNull()
  view.rerender(<DataTable {...props} error={{ message: '조회 실패', retry }} />)
  expect(screen.getByRole('alert').textContent).toContain('조회 실패')
  expect(screen.queryByRole('cell')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
  expect(retry).toHaveBeenCalledOnce()
  view.rerender(<DataTable {...props} rows={[]} emptyText="조건에 맞는 계정이 없습니다." />)
  expect(screen.getByRole('status').textContent).toBe('조건에 맞는 계정이 없습니다.')
})

test('조회 중에는 필터와 열 너비를 유지하고 임시 행을 실제 데이터로 읽거나 선택하지 않는다', () => {
  const cell = vi.fn(() => '저장한 이름')
  const table = (loading:boolean) => <DataTable {...props} loading={loading}
    filters={<input type="search" aria-label="계정 검색" />} description={loading ? '0건':'1건'}
    columns={[{...props.columns[0],cell},props.columns[1]]} />
  const view = render(table(true))
  const input = screen.getByRole('searchbox')
  fireEvent.change(input,{target:{value:'예시'}})
  const grid = screen.getByRole('table',{name:'배정 후보'})
  expect(grid.getAttribute('aria-busy')).toBe('true')
  expect(cell).not.toHaveBeenCalled()
  expect(screen.queryByText('0건')).toBeNull()
  expect(screen.getAllByRole('row')).toHaveLength(1)
  const rows = grid.querySelectorAll<HTMLTableRowElement>('tbody tr')
  expect(rows.length).toBeGreaterThan(1)
  for (const row of rows) {
    expect([...row.cells].map(c => c.style.cssText)).toEqual([...grid.querySelectorAll('th')].map(c => c.style.cssText))
    expect(row.querySelector('button,input,a')).toBeNull()
  }
  view.rerender(table(false))
  expect(grid.getAttribute('aria-busy')).not.toBe('true')
  expect(screen.getByRole('searchbox')).toBe(input)
  expect(screen.getByDisplayValue('예시')).toBe(input)
  expect(grid.querySelectorAll('tbody tr')).toHaveLength(1)
  expect(screen.getByText('저장한 이름')).toBeTruthy()
})

test('선택 가능한 항목에만 변경을 알리고 단일 선택과 다중 선택을 구분한다', () => {
  const select = vi.fn()
  render(<>
    <RowChoice label="가" checked={false} onChange={select} />
    <RowChoice label="나" radioGroup="대상" checked={false} disabled onChange={select} />
  </>)
  fireEvent.click(screen.getByRole('checkbox', { name: '가' }))
  expect(select).toHaveBeenCalledOnce()
  expect(screen.getByRole('radio', { name: '나' }).hasAttribute('disabled')).toBe(true)
})

test('같은 이름이 있어도 한 행의 요약만 열고, 다시 누르면 닫는다', () => {
  const onChange = vi.fn()
  const rows = [{ id: 7, name: '하늘' }, { id: 8, name: '하늘' }]
  const table = (openId: number | null, items = rows) => (
    <DataTable {...props} rows={items} details={{ openId, onChange, render: row => `구독 ${row.id}` }} />
  )
  const view = render(table(null))
  const [first, second] = screen.getAllByRole('button', { name: '하늘', expanded: false })
  fireEvent.click(first)
  expect(onChange).toHaveBeenLastCalledWith(7)
  view.rerender(table(7, [...rows].reverse()))
  expect(screen.getAllByRole('button', { name: '하늘' })[1]).toBe(first)
  expect(first.getAttribute('aria-expanded')).toBe('true')
  expect(document.getElementById(first.getAttribute('aria-controls') ?? '')?.textContent).toBe('구독 7')
  fireEvent.click(second)
  expect(onChange).toHaveBeenLastCalledWith(8)
  view.rerender(table(8))
  expect(screen.queryByText('구독 7')).toBeNull()
  expect(screen.getByText('구독 8')).toBeTruthy()
  fireEvent.click(second)
  expect(onChange).toHaveBeenLastCalledWith(null)
})
