import { expect, test } from 'vitest'
import { createAccounts } from '../../demo/accounts'
import { importAccounts } from '../../demo/import'
import { mapAccounts, parseTable } from './import'

test('따옴표와 여러 줄을 보존하고 매핑하지 않은 열을 버린다', () => {
  const table = parseTable('계정 이메일,메모,별도\r\ntest@example.invalid,"a,b\nc",exclude')
  expect(mapAccounts(table, [0,-1,-1,-1,-1,1], true)).toEqual([
    { id: 2, email: 'test@example.invalid', memo: 'a,b\nc' },
  ])
  expect(() => mapAccounts(table, [0,0], true)).toThrow()
  expect(() => parseTable('a,b\n"bad,b')).toThrow()
})

test('보관함 포함 기존 3개를 건너뛰고 97개만 등록한다', () => {
  const accounts = createAccounts(3)
  accounts[0].archivedAt = '2026-02-01'
  accounts[1].allowNew = false
  accounts[2].memo = '기존'
  const before = structuredClone(accounts)
  const rows = createAccounts(100).map((a, i) => ({ id: i+1, email: a.email.toUpperCase(), memo: '새 메모' }))
  expect(importAccounts(accounts, { platformId: 'google', rows }, true)).toHaveLength(100)
  expect(accounts).toEqual(before)
  const result = importAccounts(accounts, { platformId: 'google', rows }, false)
  expect(result.filter(row => row.status === '등록 완료')).toHaveLength(97)
  expect(accounts.slice(0,3)).toEqual(before)
  expect(accounts[99]).toMatchObject({ allowNew: true, positions: [], accountStatus: 'unverified' })
})

test('중복과 형식 오류를 구분하고 최종 등록 때에도 재확인한다', () => {
  const rows = mapAccounts(parseTable('a@example.invalid\na@EXAMPLE.invalid\nbad'), [0], false)
  const result = importAccounts([], { platformId: 'google', rows }, false)
  expect(result.map(row => row.status)).toEqual(['중복', '중복', '계정 이메일 오류'])
})
