import { expect,test } from 'vitest'
import { type Buyer, latestTerms, unpaid } from '../features/buyers/model'
import type { Group } from '../features/groups/model'
import { day,shiftDay } from '../shared/dates'
import { createDemo } from './server'
import { quote } from '../features/buyers/quote'
import { refundedBeforeUse } from '../features/buyers/refunds'
import { editTerm } from './terms'

test('0원 신청은 시작 당일까지 사유를 남겨 취소하고 입금과 자리에는 손대지 않는다',async () => {
  const send = createDemo()
  const b = (await send('/buyers?platformId=google') as Buyer[])[0]
  const item = b.terms[0]
  b.terms = [item]
  b.payments = []
  item.amount = 0
  const seats = structuredClone(b.seats)
  const change = {id:item.id,version:b.version,cancel:true,end:item.end,reason:'이용 전 취소',declined:false}
  item.start = shiftDay(day(),-1)
  expect(() => editTerm(b,[],change)).toThrow()
  item.start = day()
  expect(() => editTerm(b,[],{...change,reason:' '})).toThrow()
  editTerm(b,[],change)
  expect(latestTerms(b)).toEqual([])
  expect(b.payments).toEqual([])
  expect(b.seats).toEqual(seats)
  expect(b.events.at(-1)?.title).toBe(`${item.name} 신청 취소 (만료일 ${item.end}, ${change.reason})`)
})

test('전액 송금 뒤 제공 전 약정을 각각 취소하고 다른 구독이 없을 때만 자리를 돌려준다',async () => {
  const send = createDemo()
  const group = async () => (await send('/groups?platformId=google') as Group[])[1]
  const g = await group()
  const lines = g.subscriptions.map(s => quote(s,shiftDay(day(),3),3))
  const amount = lines.reduce((n,l) => n+(l?.amount || 0),0)
  const {id} = await send('/enrollments',{platformId:'google',groupId:g.id,version:g.version,lines,
    contact:{channelId:'open',value:'달'},email:'',payer:'달',payment:{amount,date:day(),memo:''}},'POST','create') as {id:string}
  const load = async () => (await send('/buyers?platformId=google') as Buyer[]).find(b => b.id === id) as Buyer
  const b = await load()
  const change = async (index:number) => send(`/buyers/${id}/terms`,{
    version:(await load()).version,id:b.terms[index].id,cancel:true,reason:'개시 전 환불 확인',
  },'PATCH')
  const refund = async (action:string,data:object) => send(`/buyers/${id}/refunds`,{
    version:(await load()).version,paymentId:b.payments[0].id,action,...data,
  },'POST',action)
  const request = await refund('request',{reason:'failure',due:day(),memo:'제공 불가'}) as {id:string}
  await refund('confirm',{id:request.id,amount,used:0,fee:0})
  await expect(change(0)).rejects.toMatchObject({code:'PAID'})
  await refund('send',{id:request.id,amount,date:day(),verified:true})
  const sent = await load()
  const first = sent.payments[0].refunds?.[0]
  expect(first).toMatchObject({status:'sent',amount})
  const partial = {...sent,payments:[{...sent.payments[0],amount:amount+1}]}
  expect(refundedBeforeUse(partial,sent.terms[0])).toBe(false)
  await change(0)
  const release = async () => send('/groups/2/members',{...b.seats[0],status:'released',returned:true,version:(await group()).version})
  await expect(release()).rejects.toMatchObject({code:'LIVE_TERM'})
  await change(1)
  expect(latestTerms(await load())).toEqual([])
  expect((await load()).payments).toEqual(sent.payments)
  const tasks = await send('/tasks?platformId=google') as {path:string;category:string}[]
  expect(tasks.filter(t => t.path === `/buyers/${id}`).map(t => t.category)).toEqual(['이용 종료'])
  await release()
  expect((await load()).seats[0].status).toBe('released')
})

test('연장 거절이나 한 구독의 만료만으로 자리가 반환되지 않는다',async () => {
  const send = createDemo()
  const load = async () => (await send('/buyers?platformId=google') as Buyer[])[0]
  const b = await load()
  const [a,c] = b.terms
  const path = `/buyers/${b.id}/terms`
  await send(path,{id:a.id,version:0,end:a.end,declined:true,reason:'의사 확인'},'PATCH')
  expect(latestTerms(await load())[0]).toMatchObject({declined:true,end:a.end})
  const end = shiftDay(day(),-1)
  await send(path,{id:a.id,version:1,end,declined:true,reason:'중도 종료'},'PATCH')
  const group = (await send('/groups?platformId=google') as Group[])[1]
  const release = () => send('/groups/2/members',{...group.members[0],status:'released',returned:true,version:group.version})
  await expect(release()).rejects.toMatchObject({code:'LIVE_TERM'})
  const updated = await load()
  expect(updated.terms[0]).toMatchObject({end,originalEnd:a.end})
  expect(updated.terms[1]).toEqual(c)
  expect(updated.payments).toEqual(b.payments)
  await send(path,{id:c.id,version:2,end,reason:'사용 종료'},'PATCH')
  await release()
  expect((await load()).seats[0].status).toBe('released')
})

test('입금 대기 신청 취소와 만료일 조정은 이력을 남기며 결제 사실을 만들지 않는다',async () => {
  const send = createDemo()
  const load = async () => (await send('/buyers?platformId=google') as Buyer[]).find(b => b.number === '00416') as Buyer
  const b = await load()
  const path = `/buyers/${b.id}/terms`
  const request = {id:b.terms[0].id,version:0,reason:'문의 취소'}
  await expect(send(path,{...request,end:'2099-12-01'},'PATCH')).rejects.toThrow()
  await send(path,{...request,cancel:true},'PATCH')
  const item = await load()
  expect(unpaid(item)).toEqual([])
  expect(item.payments).toEqual([])
  expect(item.events.at(-1)?.title).toContain('문의 취소')
})
