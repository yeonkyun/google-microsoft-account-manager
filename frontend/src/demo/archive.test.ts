import { expect, test, vi } from 'vitest'
import { day, shiftDay } from '../shared/dates'
import type { Buyer } from '../features/buyers/model'
import type { Group } from '../features/groups/model'
import type { Subscription } from '../features/subscriptions/model'
import { createDemo } from './server'
import type { Account, Results } from '../features/accounts/model'
import {billable} from '../features/cash/costs'

test('카드 청구가 미확정이면 삭제를 보류하고 확정 후에도 거래 건수를 유지한다',async () => {
  const send = createDemo()
  await send('/accounts/4/archive',{version:0})
  const read = async () => (await send('/archive?platformId=google') as {id:string;trades:number;blockers:string[]}[])
    .find(a => a.id === '4')
  const before = await read()
  expect(before?.blockers).toContain('청구 미확정')
  expect(before?.trades).toBeGreaterThan(0)
  await send('/charges',{id:'4',won:9350},'POST','confirm')
  const after = await read()
  expect(after?.blockers).not.toContain('청구 미확정')
  expect(after?.trades).toBe(before?.trades)
})

test('보관은 구독을 해지하지 않아 결제 예정과 알림을 유지한다',async () => {
  const send = createDemo()
  const read = async () => (await send('/subscriptions?platformId=google') as Subscription[])[1]
  const sub = await read()
  expect(billable(sub)).toBe(true)
  await send('/accounts/2/archive',{version:0})
  const archived = await read()
  expect(archived.archived).toBe(true)
  expect(billable(archived)).toBe(true)
  expect(await send('/tasks?platformId=google')).toContainEqual(expect.objectContaining({id:'s2/billing'}))
  await send('/subscriptions/2',{...archived,planVersion:archived.plan.version,endsOn:shiftDay(sub.nextBill,-1)},'PATCH')
  expect(billable(await read())).toBe(false)
  expect(await send('/tasks?platformId=google')).not.toContainEqual(expect.objectContaining({id:'s2/billing'}))
})

test('묶음 주문을 한 번 세고 미처리 업무가 남은 동안 삭제를 차단한다', async () => {
  const api = createDemo()
  await api('/buyers/buyer-00127/refunds',{version:0,paymentId:'buyer-00127',action:'request',
    reason:'failure',due:day(),memo:'서비스 확인'},'POST','refund')
  await api('/accounts/2/archive',{version:0})
  const rows = await api('/archive?platformId=google') as {id:string;trades:number;blockers:string[]}[]
  expect(rows.find(a => a.id === '2')).toMatchObject({
    trades:2, blockers:expect.arrayContaining(['이용 중인 구독','남은 이용 기간','반환할 자리','처리 중인 환불']),
  })
  await api('/session/confirm',{action:'erase',target:'2'})
  await expect(api('/accounts/2/erase',{version:1})).rejects.toMatchObject({code:'ACTIVE'})
})

test('기한 종료와 자리 반환 후 삭제하면 관리 정보만 지우고 구매 이력을 유지한다',async () => {
  const api = createDemo()
  const [g] = await api('/groups?platformId=google') as Group[]
  const subs = await api('/subscriptions?platformId=google') as Subscription[]
  const buyer = async () => (await api('/buyers?platformId=google') as Buyer[]).find(b => b.id === g.members[0].buyerId)
  const original = await buyer()
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date(shiftDay(day(),60)))
    for (const s of subs.filter(s => s.accountId === '1')) await api(`/subscriptions/${s.id}`,{...s,planVersion:s.plan.version,endsOn:s.paidThrough},'PATCH')
    await api('/groups/1/members',{...g.members[0],version:g.version,status:'released',returned:true})
    await api('/accounts/1/archive',{version:0})
    await api('/session/confirm',{action:'erase',target:'1'})
    await api('/accounts/1/erase',{version:1})
    await expect(api('/accounts/1')).rejects.toMatchObject({status:404})
    expect(await buyer()).toMatchObject({terms:original?.terms,payments:original?.payments,seats:[{status:'released'}]})
    await expect(api('/groups/1/members',{label:'신규',email:'',status:'ready',version:1})).rejects.toMatchObject({status:409})
    const records = await api('/subscriptions?platformId=google') as Subscription[]
    expect(records[0]).toMatchObject({deleted:true,email:'삭제된 계정'})
    const {id,version,start,cost} = records[0]
    await expect(api('/charges',{subscriptionId:id,version,due:start,date:start,cost,won:0},'POST','deleted'))
      .rejects.toMatchObject({code:'CHARGE_CONFLICT'})
  } finally { vi.useRealTimers() }
})

test('보관·복원은 묶음을 보존하고 버전, 보관 여부와 재확인을 검사한다', async () => {
  const send = createDemo()
  const id = '30'
  const path = `/accounts/${id}`
  const archive = `${path}/archive`
  await expect(send(`${path}/erase`, { version:0 })).rejects.toMatchObject({ code:'NOT_ARCHIVED' })
  await send(archive, { version:0 })
  const query = { platformId:'google', query:'orbit.030', page:1, size:10 }
  expect((await send('/accounts/search', query) as Results).items).toEqual([])
  await expect(send(path,{ version:1, email:'other@example.invalid' },'PATCH')).rejects.toMatchObject({ code:'ARCHIVED' })
  await expect(send(`${path}/restore`,{ version:0 })).rejects.toMatchObject({ code:'VERSION_CONFLICT' })
  await send(`${path}/restore`,{ version:1 })
  expect((await send(path) as Account).positions[0].slot).toBe(10)
  await send(archive, { version:2 })
  await expect(send(`${path}/erase`, { version:3 })).rejects.toMatchObject({ code:'RECONFIRM_REQUIRED' })
  await send('/session/confirm', { action:'erase', target:id })
  await send(`${path}/erase`, { version:3 })
  await expect(send(path)).rejects.toMatchObject({ code:'ACCOUNT_NOT_FOUND' })
})
