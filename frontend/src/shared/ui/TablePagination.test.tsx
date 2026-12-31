import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { TablePagination } from './TablePagination'

afterEach(cleanup)

const base = { totalElements: 128, size: 10, page: 1, onPageChange: vi.fn() }
const button = (name: string) => screen.getByRole('button', { name })

test('1부터 시작해 마지막 페이지의 실제 범위까지 이동한다', () => {
  const view = render(<TablePagination {...base} />)
  expect(screen.getByText('128개 중 1–10개')).toBeTruthy()
  expect(button('이전 페이지').hasAttribute('disabled')).toBe(true)
  expect(button('페이지 1').getAttribute('aria-current')).toBe('page')
  fireEvent.click(button('다음 페이지'))
  expect(base.onPageChange).toHaveBeenLastCalledWith(2)
  fireEvent.click(button('페이지 13'))
  expect(base.onPageChange).toHaveBeenLastCalledWith(13)
  view.rerender(<TablePagination {...base} page={13} />)
  expect(screen.getByText('128개 중 121–128개')).toBeTruthy()
  expect(button('다음 페이지').hasAttribute('disabled')).toBe(true)
  fireEvent.click(button('이전 페이지'))
  expect(base.onPageChange).toHaveBeenLastCalledWith(12)
})

test('페이지가 많아도 양 끝과 현재 주변만 표시하고 한 페이지면 이동을 숨긴다', () => {
  const view = render(<TablePagination {...base} page={75} totalElements={10000} />)
  expect(screen.getAllByRole('button').length).toBeLessThanOrEqual(9)
  expect(button('페이지 75').getAttribute('aria-current')).toBe('page')
  expect(button('페이지 1000')).toBeTruthy()
  view.rerender(<TablePagination {...base} totalElements={4} />)
  expect(screen.queryByRole('navigation')).toBeNull()
  expect(screen.getByText('4개 중 1–4개')).toBeTruthy()
  view.rerender(<TablePagination {...base} totalElements={0} />)
  expect(screen.queryByText(/개 중/)).toBeNull()
})

test('선택 가능한 ID만 전달하고 전체 ID가 없으면 전체 선택을 노출하지 않는다', () => {
  const add = vi.fn()
  const selection = { pageIds: [3, 5], add }
  const view = render(<TablePagination {...base} selection={selection} />)
  fireEvent.click(button('이 페이지 선택 (2개)'))
  expect(add).toHaveBeenCalledWith([3, 5])
  expect(screen.queryByText(/검색 결과 전체 선택/)).toBeNull()
  view.rerender(<TablePagination {...base} selection={{ ...selection, allIds: [3, 5, 8] }} />)
  expect(screen.getAllByRole('button').every(item => item.dataset.size === 'small')).toBe(true)
  fireEvent.click(button('검색 결과 전체 선택 (3개)'))
  expect(add).toHaveBeenLastCalledWith([3, 5, 8])
})
