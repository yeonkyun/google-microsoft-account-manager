import { expect, test } from 'vitest'
import { createAccounts, searchAccounts } from './accounts'
import { createDemo } from './server'
import type { Account, AccountDetail } from '../features/accounts/model'

test('구독 혜택과 브라우저 프로필을 함께 걸어도 계정은 하나로 센다',async () => {
  const api = createDemo()
  const find = (subscription:string,profileId='') => api('/accounts/search',{
    platformId:'google',page:1,size:10,query:'',subscription,profileId,
  })
  await expect(find('student','local')).resolves.toMatchObject({totalElements:1,items:[{id:'1'}]})
  await expect(find('student','01')).resolves.toMatchObject({matchingIds:['1']})
  await expect(find('trial')).resolves.toMatchObject({matchingIds:['8']})
  await expect(find('trial','local')).resolves.toMatchObject({totalElements:0})
  await expect(find('yes')).resolves.toMatchObject({totalElements:16})
  await expect(find('no')).resolves.toMatchObject({totalElements:112})
})

test('상태를 다시 확인해도 같은 프로필의 다른 계정은 바뀌지 않고, 메모 수정은 확인 시각을 유지한다', async () => {
  const api = createDemo()
  const account = await api('/accounts/3') as Account
  await api('/accounts/3', {version:account.version,accountStatus:'verification',checkedProfileId:'01'}, 'PATCH')
  const saved = await api('/accounts/3') as Account
  expect(saved).toMatchObject({checkedAt:expect.any(String), checkedIn:'서버 01', accountStatus:'verification'})
  await api('/accounts/3', {version:saved.version,memo:'일반 메모'}, 'PATCH')
  await expect(api('/accounts/3')).resolves.toMatchObject({checkedAt:saved.checkedAt})
  await expect(api('/accounts/2')).resolves.toMatchObject({accountStatus:'active'})
  await expect(api('/accounts/3', {version:saved.version+1,accountStatus:'active',checkedProfileId:'local'}, 'PATCH'))
    .rejects.toMatchObject({code:'INVALID_PROFILE'})
})

test('묶음 이용도 구성원 한 명으로 표시하고 구매자 상세를 연결한다',async () => {
  const api = createDemo()
  const detail = await api('/accounts/2') as AccountDetail
  expect(detail.family?.members).toHaveLength(2)
  expect(detail.family?.members[0]).toMatchObject({label:'하늘',buyerId:'buyer-00127',number:'00127'})
  await expect(api('/accounts/123')).resolves.toMatchObject({family:null})
})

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

test('최근 추가순과 상태 동률은 임의 ID나 수정 시각과 무관하게 등록 순서로 페이지를 나눈다', () => {
  const rows = createAccounts(12)
  rows[10].id = 'ff2c17de-c000-4638-9526-a88b40e860cc'
  rows[11].id = '016a84c3-3b11-4146-a660-5435ec44c3f5'
  rows[0].version++
  const args = {platformId:'google',query:'',page:1,size:2,sort:'id',direction:'desc'}
  const recent = searchAccounts(rows,args)
  expect(recent.items.map(a => a.id)).toEqual([rows[11].id,rows[10].id])
  expect(recent.matchingIds.slice(0,4)).toEqual([rows[11].id,rows[10].id,'10','9'])
  expect(searchAccounts(rows,{...args,page:2}).items.map(a => a.id)).toEqual(['10','9'])
  const active = searchAccounts(rows,{...args,sort:'accountStatus',direction:'asc',status:'active'})
  expect(active.matchingIds.slice(0,3)).toEqual(['1','2','5'])
})

test('복구 필요 상태를 검색과 할 일에 표시하고 정상 확인 후 할 일에서 뺀다', async () => {
  const api = createDemo()
  const { id, version } = await api('/accounts', {
    platformId: 'google', email: 'owner@example.invalid', accountStatus: 'recovery',
  }) as Account
  const target = { path: `/accounts/${id}`, category: '복구 필요' }
  const list = () => api('/tasks?platformId=google')
  await expect(api('/accounts/search', { platformId: 'google', query: '', status: 'recovery', page: 1, size: 10 }))
    .resolves.toMatchObject({ matchingIds: [id] })
  expect(await list()).toContainEqual(expect.objectContaining(target))
  await api(target.path, { version, accountStatus: 'active' }, 'PATCH')
  expect(await list()).not.toContainEqual(expect.objectContaining(target))
})
