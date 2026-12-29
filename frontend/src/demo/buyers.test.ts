import { expect, test } from 'vitest'
import { createDemo } from './server'
import { type Buyer, matches } from '../features/buyers/model'
import type { Group } from '../features/groups/model'

test('연락처와 결제 기록으로 동명이인을 구분하고 조회로는 합치지 않는다',async () => {
  const send = createDemo()
  const list = await send('/buyers?platformId=google') as Buyer[]
  const find = (text:string) => list.filter(b => matches(b,text)).map(b => b.number).sort()
  expect(find('하늘')).toEqual(['00127','00381'])
  expect(find('파랑')).toEqual(['00127'])
  expect(find('김지우 3,000원')).toEqual(['00381'])
  expect(find('김지우 4,800원')).toEqual([])
  const linked = list.find(b => b.number === '00127') as Buyer
  expect(linked.terms).toHaveLength(2)
  expect(linked.payments).toHaveLength(1)
  expect(await send('/buyers?platformId=microsoft')).toEqual([])
})

test('주소를 바꿔도 예전 초대 이메일로 같은 구매자를 찾는다',async () => {
  const send = createDemo()
  const group = (await send('/groups?platformId=google') as Group[])[1]
  const member = group.members[0]
  await send('/groups/2/members',{ ...member, version:group.version,
    email:'changed@example.invalid',reason:'변경',confirmation:'대조 완료' })
  const buyer = (await send('/buyers?platformId=google') as Buyer[]).find(b => b.id === member.buyerId) as Buyer
  expect(matches(buyer,member.email)).toBe(true)
  expect(matches(buyer,'changed@')).toBe(true)
})
