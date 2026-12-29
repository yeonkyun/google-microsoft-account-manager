import { expect, test } from 'vitest'
import { createDemo } from './server'
import { quote } from '../features/buyers/quote'
import type { Buyer } from '../features/buyers/model'
import type { Group } from '../features/groups/model'
import { day } from '../shared/dates'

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
