import { expect, test } from 'vitest'
import { createAccounts, searchAccounts } from './accounts'

test.each([101, 500, 1000])('계정 %i개에서 다중 프로필을 중복 집계하지 않는다', count => {
  const rows = createAccounts(count)
  const result = searchAccounts(rows, { platformId: 'google', query: '', page: 1, size: 10 })
  expect(result.items[0].positions.length).toBeGreaterThan(1)
  expect(result.totalElements).toBe(count)
  expect(result.items).toHaveLength(10)
  expect(new Set(result.matchingIds).size).toBe(count)
  expect(searchAccounts(rows, { platformId: 'microsoft', query: '', page: 1, size: 10 }).items).toEqual([])
})

test('정렬과 필터를 전체 계정에 적용한 뒤 마지막 페이지를 조회한다', () => {
  const rows = createAccounts(128)
  const args = { platformId: 'google', query: '', page: 13, size: 10 }
  expect(searchAccounts(rows, args).items).toHaveLength(8)
  expect(searchAccounts(rows, { ...args, profileId: 'none', page: 1 }).totalElements).toBe(8)
  expect(searchAccounts(rows, { ...args, query: '128@', page: 1 }).items[0].id).toBe('128')
})
