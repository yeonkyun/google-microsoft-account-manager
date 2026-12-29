import { expect, test } from 'vitest'
import { createAccounts, searchAccounts } from './accounts'
import { createDemo } from './server'
import type { Account } from '../features/accounts/model'

test('최소 등록, 중복과 이전 버전 충돌을 구분하고 다른 플랫폼은 허용한다', async () => {
  const api = createDemo()
  const payload = { email: 'nonplan@example.invalid', platformId: 'google' }
  const saved = await api('/accounts', payload) as Account
  expect(saved).toMatchObject({ version: 0, accountStatus: 'unverified', allowNew: true, plans: [], positions: [] })
  await expect(api('/accounts', payload)).rejects.toMatchObject({ code: 'ACCOUNT_DUPLICATE' })
  await expect(api('/accounts', { ...payload, platformId: 'microsoft' })).resolves.toMatchObject({ email: payload.email })
  const path = `/accounts/${saved.id}`
  await api(path, { version: 0, memo: '관리용' }, 'PATCH')
  await expect(api(path, { version: 0, memo: '변경' }, 'PATCH')).rejects.toMatchObject({ code: 'VERSION_CONFLICT' })
  await expect(api(path)).resolves.toMatchObject({ version: 1, memo: '관리용' })
})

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
