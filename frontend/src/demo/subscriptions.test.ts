import { expect, test } from 'vitest'
import { createDemo } from './server'
import type { Plan, Subscription } from '../features/subscriptions/model'
import { seatCost } from '../features/subscriptions/calendar'

test('같은 계정의 복수 구독을 구분하고 요금제 변경이 과거 원가에 영향을 주지 않는다', async () => {
  const send = createDemo()
  const [existing] = await send('/subscriptions?platformId=google') as Subscription[]
  const input = { ...existing, planVersion:existing.plan.version, accountId:'25', cost:'0', workspaceName:'', tiers:[] }
  const saved = await send('/subscriptions',input) as Subscription
  expect(saved.id).not.toBe(existing.id)
  await send('/subscriptions',{ ...input, planId:'3' })
  await expect(send('/accounts/25')).resolves.toMatchObject({ plans:[
    { subscriptionId:saved.id,name:'Google AI Pro (JPY)' },{ name:'Google One 2TB (KRW)' },
  ] })
  await send('/plans/1',{ ...existing.plan, cost:'3000' },'PATCH')
  const updated = await send('/subscriptions?platformId=google') as Subscription[]
  expect(updated.find(row => row.id === saved.id)).toMatchObject({cost:'0',plan:{cost:'3000'}})
  await expect(send('/subscriptions',{ ...input, platformId:'microsoft' })).rejects.toMatchObject({code:'INVALID_SUBSCRIPTION'})
  await expect(send('/subscriptions',{ ...input, planVersion:1, nextBill:'2024-02-30' })).rejects.toMatchObject({code:'INVALID_SUBSCRIPTION'})
})

test('구독 수정 중 요금제 알림이 변경되면 저장을 거절한다',async () => {
  const send = createDemo()
  const [row] = await send('/subscriptions?platformId=google') as Subscription[]
  const plan = await send('/plans/1',{...row.plan,reminderIds:[]},'PATCH') as Plan
  const path = '/subscriptions/1'
  await expect(send(path,{...row,planVersion:row.plan.version},'PATCH')).rejects.toMatchObject({status:409,code:'VERSION_CONFLICT'})
  await expect(send(path,row,'PATCH')).rejects.toMatchObject({status:400})
  await expect(send(path,{...row,planVersion:plan.version},'PATCH')).resolves.toMatchObject({version:1})
})

test('좌석 단가와 수량으로 소수점 비용을 합산한다', () => {
  expect(seatCost([{ id:'a',name:'기본',cost:'15.10',count:3 },{ id:'b',name:'상위',cost:'20.20',count:1 }],'USD')).toBe('65.50')
  expect(seatCost([{ id:'a',name:'기본',cost:'12.5',count:2 }],'JPY')).toBe('')
})
