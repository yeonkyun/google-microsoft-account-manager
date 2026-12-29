import { expect, test } from 'vitest'
import type { Buyer } from '../features/buyers/model'
import { day } from '../shared/dates'
import { createDemo } from './server'

async function setup() {
  const send = createDemo()
  const load = () => send('/buyers?platformId=google') as Promise<Buyer[]>
  const [a,b] = (await load()).filter(item => !item.payments.length)
  const pay = (buyer:Buyer,data:object,key='one') => send(`/buyers/${buyer.id}/payments`,
    {version:buyer.version,orderId:buyer.terms[0].orderId,...data},'POST',key)
  return {load,pay,a,b}
}

test('입금액 차이는 메모로 남긴다. 입금 확인 후 같은 청구를 중복 처리할 수 없다',async () => {
  const {a,load,pay} = await setup()
  const data = {amount:2760,date:day(),payer:a.payer,memo:''}
  await expect(pay(a,data)).rejects.toMatchObject({code:'INVALID_PAYMENT'})
  const payment = {...data,memo:'240원 차이'}
  const saved = await pay(a,payment,'two')
  expect(await pay(a,payment,'two')).toEqual(saved)
  const updated = (await load()).find(b => b.id === a.id) as Buyer
  expect(updated.payments).toMatchObject([payment])
  expect(updated.terms).toEqual(a.terms)
  await expect(pay(updated,payment,'three')).rejects.toMatchObject({code:'BILL_CLOSED'})
})

test('미배정 입금은 해당 구매자의 청구 한 건에만 연결한다',async () => {
  const {a,b,load,pay} = await setup()
  const saved = await pay(a,{orderId:'',amount:3000,payer:a.payer,date:day(),memo:''}) as {id:string}
  const existing = {paymentId:saved.id,agreed:true,memo:''}
  await expect(pay(b,existing,'two')).rejects.toMatchObject({code:'INVALID_LINK'})
  const current = (await load()).find(item => item.id === a.id) as Buyer
  await expect(pay(current,{...existing,agreed:false},'three')).rejects.toMatchObject({code:'INVALID_LINK'})
  await pay(current,existing,'four')
  const next = (await load()).find(item => item.id === a.id) as Buyer
  expect(next.payments).toMatchObject([{id:saved.id,orderId:a.terms[0].orderId,amount:3000}])
  await expect(pay(next,existing,'five')).rejects.toMatchObject({code:'BILL_CLOSED'})
})
