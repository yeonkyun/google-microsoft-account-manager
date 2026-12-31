import { expect, test } from 'vitest'
import { createDemo } from './server'
import type { Plan, Subscription } from '../features/subscriptions/model'
import { seatCost } from '../features/subscriptions/calendar'

test('체험 계정은 Google 저장용량 상품을 하나만 쓰고 YouTube Premium은 함께 구독한다', async () => {
  const rows = await createDemo()('/subscriptions?platformId=google') as Subscription[]
  const storage = rows.filter(s => /^Google (AI Pro|One)\b/.test(s.plan.name))
  expect(new Set(storage.map(s => s.accountId)).size).toBe(storage.length)
  expect(new Set(storage.map(s => s.plan.name))).toEqual(new Set(['Google AI Pro 5TB','Google One 2TB']))
  expect(rows.filter(s => s.accountId === '2').map(s => s.plan.name)).toEqual(['Google AI Pro 5TB','YouTube Premium'])
  for (const row of rows.filter(s => s.deal === 'regular')) expect(row.cost).toBe(row.plan.cost)
})

test('같은 계정의 복수 구독을 구분하고 요금제 변경이 과거 원가에 영향을 주지 않는다', async () => {
  const send = createDemo()
  const [existing] = await send('/subscriptions?platformId=google') as Subscription[]
  const input = { ...existing, planVersion:existing.plan.version, accountId:'25', cost:'0', workspaceName:'', tiers:[] }
  const saved = await send('/subscriptions',input) as Subscription
  expect(saved.id).not.toBe(existing.id)
  await send('/subscriptions',{ ...input, planId:'5', deal:'regular', benefitEnd:'', cost:'9500' })
  await expect(send('/accounts/25')).resolves.toMatchObject({ plans:[
    { subscriptionId:saved.id,name:'Google AI Pro 5TB (JPY)' },{ name:'YouTube Premium (KRW)' },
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

test('다른 통화의 Google 저장용량 상품은 실제 종료일 다음 날부터 등록할 수 있다', async () => {
  const send = createDemo()
  const [base] = await send('/subscriptions?platformId=google') as Subscription[]
  const pro = { ...base, accountId:'25', planVersion:0, deal:'regular', benefitEnd:'', start:'2026-01-01',
    paidThrough:'2026-01-30', nextBill:'', maintainUntil:'2026-01-01', endsOn:'2026-01-10' }
  const saved = await send('/subscriptions',pro) as Subscription
  const one = { ...pro, planId:'3', start:'2026-01-10', maintainUntil:'', endsOn:'' }
  const conflict = {code:'GOOGLE_STORAGE_OVERLAP',status:409}
  await expect(send('/subscriptions',{...one,cost:'0.1'})).rejects.toMatchObject({code:'INVALID_SUBSCRIPTION'})
  await expect(send('/subscriptions',one)).rejects.toMatchObject(conflict)
  const next = await send('/subscriptions',{...one,start:'2026-01-11'}) as Subscription
  await expect(send(`/subscriptions/${next.id}`,one,'PATCH')).rejects.toMatchObject(conflict)
  await expect(send(`/subscriptions/${saved.id}`,{...pro,endsOn:''},'PATCH')).rejects.toMatchObject(conflict)
  await send(`/subscriptions/${saved.id}`,{...pro,endsOn:'2026-01-09'},'PATCH')
  await send(`/subscriptions/${next.id}`,one,'PATCH')
})

test('사용자 지정 상품은 허용하고 기존 구독이 겹쳐도 실제 종료일을 기록할 수 있다', async () => {
  const send = createDemo()
  const [base] = await send('/subscriptions?platformId=google') as Subscription[]
  const plan = await send('/plans',{...base.plan,name:'Google One Custom'}) as Plan
  const input = {...base,planId:plan.id,planVersion:0}
  const saved = await send('/subscriptions',input) as Subscription
  await send(`/plans/${plan.id}`,{...plan,name:'GOOGLE  One 100 GB'},'PATCH')
  const path = `/subscriptions/${saved.id}`
  await send(path,{...input,planVersion:1,endsOn:base.paidThrough},'PATCH')
  await expect(send(path,{...input,planVersion:1,version:1},'PATCH')).rejects.toMatchObject({code:'GOOGLE_STORAGE_OVERLAP'})
})

test('다른 플랫폼에서는 같은 상품명이라도 저장용량 중복을 검사하지 않는다', async () => {
  const send = createDemo()
  const platformId = 'microsoft'
  const owner = await send('/accounts',{platformId,email:'owner@example.invalid'}) as {id:string}
  const [base] = await send('/subscriptions?platformId=google') as Subscription[]
  for (const name of ['Google One','Google AI Pro']) {
    const plan = await send('/plans',{...base.plan,platformId,name}) as Plan
    await send('/subscriptions',{...base,platformId,accountId:owner.id,planId:plan.id,planVersion:0})
  }
  expect(await send('/subscriptions?platformId=microsoft')).toHaveLength(2)
})
