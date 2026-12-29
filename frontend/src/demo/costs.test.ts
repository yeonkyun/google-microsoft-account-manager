import {expect,test} from 'vitest'
import {day,shiftDay} from '../shared/dates'
import {type Charge,estimate,following} from '../features/cash/costs'
import type {Subscription} from '../features/subscriptions/model'
import {createDemo} from './server'

test('환율과 고시 단위로만 반올림하고 미확인·과대 금액은 합계에서 뺀다',() => {
  const rate = {currency:'JPY',unit:100,rate:'920.25',date:day()}
  expect(estimate('1000','JPY',rate)).toBe(9203)
  expect(estimate('1000','JPY')).toBeNull()
  expect(estimate('1000','KRW')).toBe(1000)
  expect(estimate('0','JPY')).toBe(0)
  expect(estimate('1000','USD',rate)).toBeNull()
  expect(estimate('1000','JPY',{...rate,rate:'0'})).toBeNull()
  expect(estimate('9007199254740991','JPY',rate)).toBeNull()
})

test('지출은 원결제일에 한 번만 확정하고 외화, 적용 환율, 금액은 보존한다',async () => {
  const send = createDemo()
  const data = {subscriptionId:'6',due:day(),date:day(),cost:'1000',version:0,won:null,
    rate:{currency:'JPY',unit:100,date:day(),rate:'920'}}
  const charge = (input:object,k:string) => send('/charges',input,'POST',k) as Promise<Charge>
  const first = await charge(data,'a')
  expect(await charge(data,'a')).toEqual(first)
  await expect(charge(data,'b')).rejects.toThrow()
  await expect(charge({...data,due:shiftDay(day(),-1),date:shiftDay(day(),1)},'c')).rejects.toThrow()
  await charge({id:first.id,won:9350},'d')
  await expect(charge({id:first.id,won:9350},'e')).rejects.toThrow()
  const saved = await send('/charges?platformId=google') as Charge[]
  expect(saved.filter(c => c.id === first.id)).toMatchObject([{cost:'1000',won:9350,date:day(),rate:data.rate}])
  expect(await send('/charges?platformId=microsoft')).toEqual([])
})

test('월말 보정으로 원래 결제일을 잃지 않고 결제한 회차만 갱신한다',async () => {
  const send = createDemo()
  const read = async () => (await send('/subscriptions?platformId=google') as Subscription[])[1]
  const input = {...await read(),start:'2024-12-31',nextBill:'2025-02-28',paidThrough:'2025-02-27'}
  expect(following(input)).toBe('2025-03-31')
  await send('/subscriptions/2',input,'PATCH')
  await send('/charges',{subscriptionId:'2',version:1,due:input.nextBill,date:'2025-03-01',cost:'29000',won:29000},'POST','pay')
  expect(await read()).toMatchObject({paidThrough:'2025-03-30',nextBill:'2025-03-31'})
})
