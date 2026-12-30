import { expect, test } from 'vitest'
import type { Buyer } from '../features/buyers/model'
import { quote } from '../features/buyers/quote'
import { invitationPrice } from '../features/buyers/invitation'
import type { Group } from '../features/groups/model'
import { day, shiftDay } from '../shared/dates'
import { createDemo } from './server'
import { renewal } from '../features/buyers/renewal'

test('회차가 바뀌면 새 만료일과 한도를 제시하고 기존 회차의 일수를 차감하지 않는다',async () => {
  const api = createDemo()
  const group = (await api('/groups?platformId=google') as Group[])[1]
  const sub = {...group.subscriptions[0],start:'2026-07-01',paidThrough:'2026-07-31',
    nextBill:'2026-08-01',maintainUntil:'2026-10-31'}
  const line = quote(sub,sub.start,1)
  if (!line) throw Error('회차 없음')
  expect(invitationPrice(line,'2026-07-02')).toMatchObject({amount:4640,sentOn:'2026-07-02'})
  expect(invitationPrice({...line,basis:'full'},'2026-07-02')).toBeUndefined()
  expect(invitationPrice(line,'2026-08-02',sub)).toEqual({sentOn:'2026-08-02',review:true,end:'2026-08-31'})
  expect(invitationPrice(line,'2026-08-02',{...sub,maintainUntil:''})).toEqual({sentOn:'2026-08-02',review:true})
})

async function setup() {
  const api = createDemo()
  const group = (await api('/groups?platformId=google') as Group[])[1]
  const sub = group.subscriptions[0]
  const line = quote(sub,shiftDay(day(),-2),3)
  if (!line) throw Error('회차 없음')
  const email = 'contact@example.invalid'
  const payer = '예시'
  const result = await api('/enrollments',{platformId:'google',groupId:group.id,version:group.version,
    email,payer,contact:{channelId:'open',value:payer},lines:[line],payment:{amount:line.amount,date:day(),memo:''}},
    'POST','book') as {id:string}
  const load = async () => (await api('/buyers?platformId=google') as Buyer[]).find(b => b.id === result.id) as Buyer
  const before = await load()
  const input = {id:before.seats[0].id,label:payer,email,status:'sent',sent:true}
  await api('/groups/2/members',{...input,version:1,sentOn:shiftDay(day(),-1)})
  await api('/groups/2/members',{...input,version:2,sentOn:day()})
  const after = await load()
  const post = (action:string,data:object,key=crypto.randomUUID()) =>
    api(`/buyers/${after.id}/${action}`,data,'POST',key)
  const resolution = {termId:after.terms[0].id,version:after.version,memo:'구매자와 확인',agreed:true}
  const request = {paymentId:after.payments[0].id,...resolution,due:day(),reason:'delay',action:'request'}
  const current = (await api('/groups?platformId=google') as Group[])[1]
  const pending = async () => (await api('/tasks?platformId=google') as {id:string}[]).some(t => t.id === `a${resolution.termId}`)
  return {api,group:current,line,before,after,post,load,resolution,request,pending}
}

test('최초 발송일로 한 번만 비교하고 안내액, 입금액과 이용 기간은 보존한다',async () => {
  const {before,after,line} = await setup()
  expect(after.payments).toEqual(before.payments)
  expect(after.terms[0]).toMatchObject({...before.terms[0],adjustment:{sentOn:shiftDay(day(),-1),amount:line.amount-160}})
  expect(after.seats[0].events.filter(e => e.sentOn)).toHaveLength(2)
})

test('합의한 차액을 다음 연장에 한 번만 반영하고 같은 차액의 환불을 막는다',async () => {
  const {api,post,group,load,resolution,request} = await setup()
  const credit = {...resolution,kind:'credit'}
  await expect(post('adjustments',{...credit,agreed:false})).rejects.toMatchObject({status:409})
  const key = crypto.randomUUID()
  const result = await post('adjustments',credit,key)
  expect(await post('adjustments',credit,key)).toEqual(result)
  const buyer = await load()
  const line = renewal(buyer.terms[0],[group],1)
  expect(line).toMatchObject({amount:4640,credit:160})
  await expect(post('refunds',{...request,version:buyer.version})).rejects.toMatchObject({status:409})
  await post('renewals',{version:buyer.version,lines:[line],payment:{payer:'예시',date:day(),amount:4640,memo:''}})
  const updated = await load()
  expect(renewal(updated.terms[1],[group],1)?.amount).toBe(4800)
  await expect(post('adjustments',{...resolution,version:updated.version,kind:'reopen'})).rejects.toMatchObject({status:409})

  const refund = async (action:string,data:object) => post('refunds',{
    version:(await load()).version,action,paymentId:updated.payments[1].id,...data,
  })
  const {id} = await refund('request',{reason:'failure',due:day(),memo:'연장 취소'}) as {id:string}
  await refund('confirm',{id,amount:4640,fee:0,used:0})
  await refund('send',{id,amount:4640,date:day(),verified:true})
  await api(`/buyers/${buyer.id}/terms`,{id:updated.terms[1].id,cancel:true,reason:'전액 환불',version:(await load()).version},'PATCH')
  const restored = await load()
  expect(renewal(restored.terms[0],[group],1)).toMatchObject({amount:4800,credit:0})
  await expect(post('adjustments',{...resolution,version:restored.version,kind:'reopen'})).rejects.toMatchObject({status:409})
})

test('차액 환불 접수 후에는 중복 조정을 막고 철회 후 다시 결정한다',async () => {
  const {post,load,resolution,request,pending} = await setup()
  expect(await pending()).toBe(true)
  const {id} = await post('refunds',request) as {id:string}
  expect(await pending()).toBe(false)
  const {version} = await load()
  await expect(post('adjustments',{...resolution,version,kind:'credit'})).rejects.toMatchObject({status:409})
  const confirm = {...request,id,version,action:'confirm',used:0,fee:0}
  await expect(post('refunds',{...confirm,amount:161})).rejects.toThrow()
  await post('refunds',{...confirm,amount:160})
  await post('refunds',{...request,id,version:version+1,action:'withdraw'})
  expect(await pending()).toBe(true)
  await post('adjustments',{...resolution,kind:'keep',version:version+2})
  expect(await pending()).toBe(false)
  expect((await load()).terms[0].adjustment?.decision?.kind).toBe('keep')
})
