import { expect, test } from 'vitest'
import { createDemo } from '../../demo/server'
import type { Group } from '../groups/model'
import type { Subscription } from '../subscriptions/model'
import { candidates, quote } from './quote'

async function example() {
  const list = await createDemo()('/subscriptions?platformId=google') as Subscription[]
  return {...list[1], start:'2026-07-10', paidThrough:'2026-08-09', nextBill:'2026-08-10', maintainUntil:'2026-12-09'}
}

test('초대 전 하루만 차감하고 기준일 변경·차감 없음과 제공 한도를 구분한다',async () => {
  const s = await example()
  expect(quote(s,'2026-07-11',3)).toMatchObject({start:'2026-07-11',end:'2026-10-09',amount:14240,days:1})
  expect(quote(s,'2026-07-11',3,'2026-07-12')?.amount).toBe(14080)
  expect(quote(s,'2026-07-11',3,'full')?.amount).toBe(14400)
  expect(quote({...s,deal:'student',benefitEnd:s.paidThrough},'2026-07-11',3))
    .toMatchObject({months:1,amount:4640,end:'2026-08-09'})
  expect(quote({...s,deal:'student',benefitEnd:''},'2026-07-11',3)).toBeNull()
  expect(quote(s,'2026-07-11',13)).toBeNull()
  expect(quote(s,'2026-07-11',3,'2026-08-10')).toBeNull()
})

test('중간에 혜택이 끝나면 온전히 제공할 수 있는 회차를 모두 제안한다',async () => {
  const s = {...await example(),start:'2026-07-01',nextBill:'2026-08-01',deal:'student' as const,benefitEnd:'2026-09-10'}
  expect(quote(s,'2026-07-01',3)).toMatchObject({months:2,end:'2026-08-31',amount:9600})
  expect(quote(s,'2026-07-02',12)).toMatchObject({months:2,amount:9440})
  expect(quote({...s,benefitEnd:'2026-09-30'},'2026-07-01',3)?.months).toBe(3)
})

test('연간 결제도 월 기준으로 계산하고 마지막에 한 번만 반올림한다',async () => {
  const s = {...await example(),start:'2026-01-01',cycle:12,nextBill:'2027-01-01',paidThrough:'2026-12-31'}
  expect(quote(s,'2026-07-11',1)).toMatchObject({amount:3200,end:'2026-07-31'})
  expect(quote(s,'2026-07-31',1)?.amount).toBe(0)
  expect(quote(s,'2026-07-31',3)?.amount).toBe(9600)
  expect(quote({...s,plan:{...s.plan,monthlyWon:5500}},'2026-07-11',1)?.amount).toBe(3667)
  expect(quote(s,'2026-02-30',1)).toBeNull()
})

test('배정 가능 여부를 조회할 때 자리를 잡거나 외부 정원 미확인을 빈자리로 세지 않는다',async () => {
  const groups = await createDemo()('/groups?platformId=google') as Group[]
  const before = structuredClone(groups)
  const list = candidates(groups,'2',groups[1].subscriptions[0].start,1)
  expect(list.find(c => c.group.id === '2')?.count).toBe(3)
  expect(list.find(c => c.group.id === '7')?.reason).toBe('정원 확인 필요')
  expect(groups).toEqual(before)
})
