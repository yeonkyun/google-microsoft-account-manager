import { expect, test } from 'vitest'
import { createDemo } from './server'
import { quote } from '../features/buyers/quote'
import { type Buyer, matches } from '../features/buyers/model'
import type { Group } from '../features/groups/model'
import { day, shiftDay } from '../shared/dates'

async function setup() {
  const send = createDemo()
  const groups = () => send('/groups?platformId=google') as Promise<Group[]>
  const buyers = () => send('/buyers?platformId=google') as Promise<Buyer[]>
  const group = (await groups())[1]
  const lines = group.subscriptions.map(s => quote(s,day(),3))
  const amount = lines.reduce((v,q) => v+(q?.amount || 0),0)
  const order = {groupId:group.id,version:group.version,platformId:'google',lines,email:'',
    contact:{channelId:'open',value:'하늘'},payer:'새 입금자',payment:{amount,date:day(),memo:''}}
  const submit = (body:object,key='request') => send('/enrollments',body,'POST',key) as Promise<{id:string;unassigned:boolean}>
  return {groups,buyers,submit,order,send}
}

test('정원이 찬 그룹도 기존 자리에 다른 구독을 추가할 때 재초대나 이중 점유가 없다',async () => {
  const {groups,buyers,send,submit,order} = await setup()
  await send('/groups/2',{...(await groups())[1],capacity:2},'PATCH')
  const group = (await groups())[1]
  const seat = group.members[1]
  const line = order.lines[1]
  const input = {...order,version:group.version,lines:[line],buyerId:seat.buyerId,memberId:seat.id,
    confirmed:true,email:seat.email,payment:{...order.payment,amount:line?.amount}}
  const result = await submit(input)
  expect(result).toEqual({id:seat.buyerId,unassigned:false})
  expect(await submit(input)).toEqual(result)
  expect((await groups())[1].members).toEqual(group.members)
  const saved = (await buyers()).find(b => b.id === seat.buyerId)
  expect(saved?.terms.map(t => t.memberId)).toEqual([seat.id,seat.id])
  expect(saved?.payments).toHaveLength(2)
  expect(saved?.events.at(-1)?.title).toBe('입금 확인')
  await expect(submit({...input,payment:undefined},'again')).rejects.toThrow()
})

test('기존 구매자의 추가 신청은 입금 대기 중에도 신청별 입금자명으로 찾을 수 있다',async () => {
  const {groups,buyers,submit,order} = await setup()
  const seat = (await groups())[1].members[1]
  const before = (await buyers()).find(b => b.id === seat.buyerId)
  await submit({...order,buyerId:seat.buyerId,memberId:seat.id,email:seat.email,confirmed:true,
    payer:'추가 신청인',lines:order.lines.slice(1),payment:undefined})
  const saved = (await buyers()).find(b => b.id === seat.buyerId)
  expect(saved?.payer).toBe(before?.payer)
  expect(saved?.payments).toEqual(before?.payments)
  expect(saved?.terms.at(-1)).toMatchObject({expectedPayer:'추가 신청인'})
  expect(saved && matches(saved,'추가 신청인')).toBe(true)
})

test('현재 자리는 이용 기간이 끝난 뒤에도 같은 상품의 추가 신청으로 연장을 대신할 수 없다',async () => {
  const {groups,buyers,submit,order} = await setup()
  const group = (await groups())[1]
  const seat = group.members[1]
  const sub = group.subscriptions[0]
  const line = quote(sub,shiftDay(sub.paidThrough,5),1)
  expect(line).not.toBeNull()
  const before = await buyers()
  await expect(submit({...order,lines:[line],payment:undefined,buyerId:seat.buyerId,
    memberId:seat.id,email:seat.email,confirmed:true})).rejects.toMatchObject({code:'SEAT_TAKEN'})
  expect(await buyers()).toEqual(before)
})

test('다른 그룹에 이용 중인 자리가 있는 구매자도 새 자리를 직접 골라야 한다',async () => {
  const {groups,submit,order} = await setup()
  const seat = (await groups())[0].members[0]
  await expect(submit({...order,payment:undefined,buyerId:seat.buyerId,confirmed:true})).rejects.toMatchObject({code:'SEAT_TAKEN'})
})

test('다른 구매자 자리나 같은 구독을 재사용할 수 없고 새 자리는 명시적으로 고른다',async () => {
  const {groups,submit,order} = await setup()
  const g = (await groups())[1]
  const seat = g.members[1]
  const input = {...order,buyerId:seat.buyerId,confirmed:true,lines:order.lines.slice(1),payment:undefined}
  for (const changes of [{},{memberId:g.members[0].id,email:g.members[0].email},{memberId:seat.id,email:'wrong@example.invalid'},
    {memberId:seat.id,email:seat.email,lines:order.lines.slice(0,1)}]) {
    await expect(submit({...input,...changes})).rejects.toThrow()
  }
  expect((await groups())[1].members).toEqual(g.members)
  expect(await submit({...input,newSeat:true})).toEqual({id:seat.buyerId,unassigned:false})
  expect((await groups())[1].members).toHaveLength(3)
})

test('구매자와 연결되지 않은 가족 명단의 주소도 대조 후 등록한다',async () => {
  const {send,order,submit} = await setup()
  const email = 'manual@example.invalid'
  await send('/groups/1/members',{version:0,status:'joined',label:'직접 등록',email})
  await expect(submit({...order,email})).rejects.toMatchObject({code:'CHECK_BUYER'})
  await expect(submit({...order,email,confirmed:true})).resolves.toMatchObject({unassigned:false})
})

test('선입금 후 이메일 미등록, 구독 2개에 한 자리와 입금 한 건만 만든다',async () => {
  const {groups,buyers,submit,order} = await setup()
  const result = await submit(order)
  expect(await submit(order)).toEqual(result)
  await expect(submit({...order,payer:'다른 이름'})).rejects.toMatchObject({code:'REQUEST_KEY_REUSED'})
  const item = (await buyers()).find(b => b.id === result.id)
  expect(item?.terms).toHaveLength(2)
  expect(item?.payments).toHaveLength(1)
  expect(item?.seats).toMatchObject([{email:'',status:'ready'}])
  expect((await groups())[1].members).toHaveLength(3)
})

test('자리 충돌 시 이미 들어온 돈을 미배정 입금 한 건으로 보존한다',async () => {
  const {groups,buyers,submit,order} = await setup()
  const pending = {...order,payment:undefined}
  await submit(pending)
  await expect(submit(pending,'second')).rejects.toMatchObject({code:'SEAT_TAKEN'})
  const stored = await submit(order,'third')
  expect(stored.unassigned).toBe(true)
  expect(await submit(order,'third')).toEqual(stored)
  const b = (await buyers()).find(b => b.id === stored.id)
  expect(b).toMatchObject({seats:[],terms:[],payments:[{amount:order.payment.amount}]})
  expect(b?.payments[0].orderId).toBeUndefined()
  expect((await groups())[1].members).toHaveLength(3)
})

test('확인 전 이메일 중복, 금액 변경과 잘못된 입금은 배정하지 않는다',async () => {
  const {groups,buyers,submit,order} = await setup()
  const before = await buyers()
  await expect(submit({...order,email:before[0].seats[0].email})).rejects.toMatchObject({code:'CHECK_BUYER'})
  await expect(submit({...order,payment:undefined,lines:[{...order.lines[0],amount:1}]})).rejects.toMatchObject({code:'QUOTE_CHANGED'})
  await expect(submit({...order,payment:{...order.payment,amount:-1}})).rejects.toMatchObject({code:'INVALID_PAYMENT'})
  expect((await groups())[1].members).toHaveLength(2)
  expect(await buyers()).toEqual(before)
})
