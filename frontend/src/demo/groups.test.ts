import { expect, test } from 'vitest'
import { createDemo } from './server'
import { type Group, vacancies } from '../features/groups/model'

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
