import { expect, test } from 'vitest'
import { createDemo } from './server'
import type { Plan } from '../features/subscriptions/model'
import {day,shiftDay} from '../shared/dates'

test('아직 사용 계정이 없어도 계약을 참조하는 요금제의 통화와 공유 방식은 잠근다',async () => {
  const send = createDemo()
  const plan = await send('/plans',{name:'예정',platformId:'google',currency:'KRW',cost:'29000',monthlyWon:4800,
    cycle:1,mode:'group',workspace:false,perSeat:false,reminderIds:[]}) as Plan
  await send('/subscriptions',{accountId:'25',planId:plan.id,planVersion:plan.version,platformId:'google',cycle:1,deal:'regular',cost:'29000',
    start:shiftDay(day(),1),paidThrough:shiftDay(day(),21),nextBill:'',maintainUntil:'',endsOn:'',custom:{}})
  const path = `/plans/${plan.id}`
  await expect(send(path,{...plan,currency:'USD',cost:'20'},'PATCH')).rejects.toMatchObject({code:'PLAN_IN_USE'})
  await expect(send(path,{...plan,mode:'member'},'PATCH')).rejects.toMatchObject({code:'PLAN_IN_USE'})
  const rows = await send('/plans?platformId=google') as Plan[]
  expect(rows.find(p => p.id === plan.id)).toMatchObject({accountCount:0,hasSubscriptions:true})
  await expect(send(path,{...plan,monthlyWon:5100},'PATCH')).resolves.toMatchObject({monthlyWon:5100})
})

test('같은 이름의 통화별 요금제를 분리하고 플랫폼과 변경 버전을 확인한다', async () => {
  const send = createDemo()
  const item = { name:'New', platformId:'microsoft', cost:'1000', monthlyWon:4800, currency:'KRW', cycle:1, mode:'group', workspace:false }
  const a = await send('/plans', item) as Plan
  const b = await send('/plans', { ...item, currency:'JPY' }) as Plan
  expect(a.id).not.toBe(b.id)
  await expect(send('/plans', { ...item,name:' new ' })).rejects.toMatchObject({ code:'PLAN_DUPLICATE' })
  const path = `/plans/${a.id}`
  await send(path, { ...item, monthlyWon:5500, version:0 }, 'PATCH')
  await expect(send(path, { ...item, version:0 }, 'PATCH')).rejects.toMatchObject({ code:'VERSION_CONFLICT' })
  await expect(send('/plans', { ...item, workspace:true })).rejects.toMatchObject({ code:'INVALID_PLAN' })
  await expect(send('/plans', { ...item, cost:'1.45' })).rejects.toMatchObject({ code:'INVALID_PLAN' })
  expect((await send('/plans?platformId=google') as Plan[]).some(p => p.id === a.id)).toBe(false)
})
