import {expect,test} from 'vitest'
import {createDemo} from '../../demo/server'
import type {Group} from '../groups/model'
import type {Buyer} from './model'
import {expirations,inUse,people} from './usage'

async function example() {
  const send = createDemo()
  const buyers = await send('/buyers?platformId=google') as Buyer[]
  const groups = await send('/groups?platformId=google') as Group[]
  return {b:buyers[0],groups}
}

test('한 구매자의 여러 만료일을 개별 표시하고 겹치는 사람은 한 번 센다',async () => {
  const {b,groups} = await example()
  const [a,c] = b.terms
  a.end = '2026-07-10'
  c.end = '2026-07-17'
  const run = (days=7) => expirations([b],groups,days,'2026-07-10')
  expect(run(0)).toHaveLength(1)
  expect(run()).toHaveLength(2)
  expect(people(run())).toBe(1)
  b.terms.push({...a,id:'extended',start:'2026-07-11',end:'2026-10-10'})
  expect(run().map(r => r.id)).toEqual([c.id])
  c.declined = true
  expect(run()).toHaveLength(0)
})

test('입금이나 초대 발송만으로 이용 중이 되지 않고 구성원별 접근 상태를 확인한다',async () => {
  const {b,groups} = await example()
  const t = b.terms[0]
  b.terms = [t]
  const sub = groups.flatMap(g => g.subscriptions).find(s => s.id === t.subscriptionId)
  if (!sub) throw Error('missing subscription')
  expect(inUse(b,groups)).toHaveLength(1)
  sub.plan.mode = 'member'
  expect(inUse(b,groups)).toHaveLength(0)
  b.seats[0].access[t.subscriptionId] = 'active'
  expect(inUse(b,groups)).toHaveLength(1)
  b.seats[0].status = 'sent'
  expect(inUse(b,groups)).toHaveLength(0)
})
