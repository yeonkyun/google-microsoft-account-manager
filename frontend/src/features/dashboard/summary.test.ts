import {expect,test} from 'vitest'
import {createDemo} from '../../demo/server'
import {day,shiftDay} from '../../shared/dates'
import type {Group} from '../groups/model'
import type {Plan} from '../subscriptions/model'
import {buckets,capacity} from './summary'

test('같은 그룹의 공유 구독이 두 개여도 잔여 자리는 한 번만 계산한다',async () => {
  const send = createDemo()
  const g = (await send('/groups?platformId=google') as Group[])[1]
  const plans = await send('/plans?platformId=google') as Plan[]
  const read = () => capacity([g],plans)
  expect(read().count).toBe(3)
  expect(read().plans.map(item => item.count)).toEqual([3,3])
  g.allowNew = false
  expect(read().count).toBe(0)
  g.allowNew = true
  g.extra = null
  expect(read().unknown).toBe(1)
  g.extra = 0
  for (const s of g.subscriptions) s.endsOn = day()
  expect(read().count).toBe(0)
})

test('날짜별 막대는 오늘과 마지막 날을 포함하고 긴 알림 기간의 합계를 유지한다',() => {
  expect(buckets([day(),day()],0).map(b => b.count)).toEqual([2])
  const list = buckets([day(),shiftDay(day(),7)],7)
  expect(list.map(b => b.count)).toEqual([1,0,0,0,0,0,0,1])
  const long = buckets([day(),shiftDay(day(),365)],365)
  expect(long.length).toBeLessThanOrEqual(8)
  expect(long.reduce((n,b) => n+b.count,0)).toBe(2)
})
