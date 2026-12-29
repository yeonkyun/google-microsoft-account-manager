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
