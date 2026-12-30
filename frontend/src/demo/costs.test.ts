import {expect,test} from 'vitest'
import {day,shiftDay} from '../shared/dates'
import {type Charge,estimate,following,previousBill} from '../features/cash/costs'
import {quote} from '../features/buyers/quote'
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
  await send('/subscriptions/2',{...input,planVersion:input.plan.version},'PATCH')
  await send('/charges',{subscriptionId:'2',version:1,due:input.nextBill,date:'2025-03-01',cost:'29000',won:29000},'POST','pay')
  expect(await read()).toMatchObject({paidThrough:'2025-03-30',nextBill:'2025-03-31'})
})

async function paid(start:string,nextBill:string) {
  const send = createDemo()
  const read = async () => (await send('/subscriptions?platformId=google') as Subscription[])[1]
  const input = {...await read(),start,nextBill,paidThrough:shiftDay(nextBill,-1),maintainUntil:'2026-12-31'}
  await send('/subscriptions/2',{...input,planVersion:input.plan.version},'PATCH')
  const charge = (due:string,version:number) => send('/charges',{
    subscriptionId:'2',version,due,date:due,cost:'29000',won:29000,
  },'POST',String(version))
  const before = await read()
  await charge(nextBill,before.version)
  return {read,charge,before,send}
}

test('2월 말 다음 결제일에서 1월 31일 회차를 복원하고 그 안의 중복 비용을 막는다',async () => {
  const {read,charge} = await paid('2024-12-31','2025-01-31')
  const row = await read()
  expect(row.nextBill).toBe('2025-02-28')
  await expect(charge('2025-02-01',row.version)).rejects.toThrow()
  expect(previousBill(row)).toBe('2025-01-31')
  await charge('2025-02-28',row.version)
  expect((await read()).nextBill).toBe('2025-03-31')
  const annual = {...row,cycle:12,start:'2024-02-29',nextBill:'2025-02-28',billingAnchor:undefined}
  expect(previousBill(annual)).toBe(annual.start)
  expect(following({...annual,nextBill:'2027-02-28'})).toBe('2028-02-29')
  const changed = {...annual,start:'2024-01-01',nextBill:'2025-02-01'}
  expect(following(changed)).toBe('2026-02-01')
  expect(previousBill(changed)).toBe(changed.start)
})

test('결제일을 바꾼 회차는 비용 확정과 구독 수정 뒤에도 같은 견적을 낸다',async () => {
  const {read,send,before} = await paid('2025-07-01','2025-08-05')
  const price = quote(before,'2025-08-05',1)
  expect(price).toMatchObject({amount:4800,end:'2025-09-04'})
  const row = await read()
  expect(quote(row,'2025-08-05',1)).toEqual(price)
  await send('/subscriptions/2',{...row,planVersion:row.plan.version,cost:'29500'},'PATCH')
  expect(quote(await read(),'2025-08-05',1)).toEqual(price)
})

test.each([
  {benefitEnd:'',endsOn:'',won:null,expected:'2025-07-31'},
  {benefitEnd:'2025-07-25',endsOn:'',won:29000,expected:'2025-07-31'},
  {benefitEnd:'2025-08-14',endsOn:'2025-08-20',won:29000,expected:'2025-08-14'},
  {benefitEnd:'2025-08-20',endsOn:'2025-08-10',won:null,expected:'2025-08-10'},
])('학생 혜택 $benefitEnd · 종료 $endsOn 조건에서 결제한 회차만 넘기고 확보 기한을 제한한다',async ({benefitEnd,endsOn,won,expected}) => {
  const send = createDemo()
  const read = async () => (await send('/subscriptions?platformId=google') as Subscription[])[1]
  const row = await read()
  await send('/subscriptions/2',{...row,planVersion:row.plan.version,deal:'student',benefitEnd,endsOn,
    start:'2025-07-01',paidThrough:'2025-07-31',nextBill:'2025-08-01'},'PATCH')
  await send('/charges',{subscriptionId:'2',version:1,due:'2025-08-01',date:'2025-08-01',cost:'29000',won},'POST','pay')
  expect(await read()).toMatchObject({version:2,nextBill:'2025-09-01',paidThrough:expected})
})

test('다음 결제일은 이미 기록한 회차보다 뒤로 지정하거나 비울 수 있다',async () => {
  const {read,send,charge} = await paid('2025-07-01','2025-08-01')
  const row = await read()
  const change = (nextBill:string) => send('/subscriptions/2',{...row,planVersion:row.plan.version,nextBill},'PATCH')
  for (const due of ['2025-08-01','2025-07-31']) {
    await expect(change(due)).rejects.toMatchObject({code:'CHARGE_CONFLICT',status:409})
  }
  await charge('2025-07-01',row.version)
  expect(await read()).toMatchObject({nextBill:'2025-09-01',version:row.version})
  await expect(change('')).resolves.toMatchObject({nextBill:''})
})
