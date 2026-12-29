import { expect, test } from 'vitest'
import { createDemo } from './server'
import { type Group, matchingGroups, vacancies } from '../features/groups/model'
import { candidates } from '../features/buyers/quote'
import { day,shiftDay } from '../shared/dates'

test('같은 그룹의 다른 상품이 가능해도 선택한 상품이 미확인이면 후보에서 제외한다',async () => {
  const [group] = await createDemo()('/groups?platformId=google') as Group[]
  expect(vacancies(group).count).toBeGreaterThan(0)
  const filter = {search:'',plan:'1',state:'open'}
  expect(matchingGroups([group],filter)).toEqual([])
  const [blocked] = matchingGroups([group],{...filter,state:'blocked'})
  expect(blocked.vacancy).toEqual({count:0,reason:'제공 조건 확인'})
  expect(candidates([group],filter.plan,day(),1)[0].count).toBe(blocked.vacancy.count)
})

test('혜택이 첫 회차 중간에 끝나면 그룹과 배정 후보의 남은 자리 수가 일치한다',async () => {
  const api = createDemo()
  const [group] = await api('/groups?platformId=google') as Group[]
  const [sub] = group.subscriptions
  const row = {...group,subscriptions:[{...sub,verified:true,benefitEnd:shiftDay(day(),1)}]}
  expect(vacancies(row)).toEqual({count:0,reason:'제공 기한 확인'})
  expect(candidates([row],sub.planId,day(),1)[0].count).toBe(0)
})

test('약정이 남은 구독은 그룹에서 해제할 수 없고 다른 내용도 변경되지 않는다',async () => {
  const api = createDemo()
  const list = async () => (await api('/groups?platformId=google') as Group[])[1]
  const group = await list()
  const edit = {...group,name:'변경 시도',subscriptionIds:[group.subscriptionIds[0]]}
  await expect(api('/groups/2',edit,'PATCH')).rejects.toMatchObject({code:'LIVE_TERM'})
  expect(await list()).toEqual(group)
})

test('공유 구독 두 개가 같은 자리를 쓰며 확인하지 못한 정원과 외부 점유는 제외한다', async () => {
  const send = createDemo()
  const groups = await send('/groups?platformId=google') as Group[]
  const row = groups.find(g => g.accountId === '2') as Group
  expect(row.subscriptions).toHaveLength(2)
  expect(vacancies(row).count).toBe(row.capacity-row.members.length)
  expect(vacancies({ ...row, extra:1 }).count).toBe(row.capacity-row.members.length-1)
  expect(vacancies({ ...row, extra:null })).toMatchObject({ count:0, reason:'정원 확인 필요' })
  expect(vacancies({ ...row,allowNew:false }).count).toBe(0)
  expect(vacancies(row,'unknown').count).toBe(0)
  await expect(send(`/groups/${row.id}`,{ ...row,subscriptionIds:['1'] },'PATCH')).rejects.toMatchObject({code:'INVALID_GROUP'})
  await expect(send(`/groups/${row.id}`,{ ...row,capacity:1 },'PATCH')).rejects.toMatchObject({code:'INVALID_GROUP'})
  await expect(send('/accounts/2')).resolves.toMatchObject({used:row.members.length,capacity:row.capacity})
})
